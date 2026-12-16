import { z } from 'zod';
import {
  getComponentSpec,
  getDefaultAnalogParams,
  getDefaultComponentDomain,
  snapToGrid,
} from '../data/components';
import { runSimulationTick } from '../engine/simulator';
import type {
  AgentSlashCommand,
  CircuitNode,
  CircuitWire,
  SimulationStatus,
} from '../types/circuit';
import {
  MAX_CIRCUIT_NODES,
  MAX_CIRCUIT_WIRES,
  sanitizeJsonValue,
} from '../utils/security';
import { recomputeWireWaypoints } from '../utils/wireRouter';

/**
 * Zod-validated declarative circuit tool schemas (Phase 5).
 * Prevents arbitrary JS execution or hallucinated IC/pin mutations.
 */
export const CircuitToolActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('add_node'),
    refId: z
      .string()
      .min(1)
      .max(48)
      .regex(/^[A-Za-z0-9_-]+$/),
    type: z
      .string()
      .min(1)
      .max(40)
      .refine((t) => Boolean(getComponentSpec(t)), {
        message: 'Unknown component or 74xx IC type.',
      }),
    label: z.string().min(1).max(32).optional(),
    x: z.number().finite().min(-10000).max(10000),
    y: z.number().finite().min(-10000).max(10000),
    rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
    switchValue: z.union([z.literal(0), z.literal(1)]).optional(),
    keyBind: z
      .string()
      .regex(/^(?:[A-Z]|Space)$/)
      .optional(),
    domain: z.enum(['digital', 'analog', 'hybrid']).optional(),
    analogParams: z
      .record(
        z.string().min(1).max(32).regex(/^[A-Za-z0-9_]+$/),
        z.union([z.number().finite(), z.string().max(128), z.boolean()]),
      )
      .refine((obj) => Object.keys(obj).length <= 16, {
        message: 'Too many analog parameters.',
      })
      .optional(),
  }),
  z.object({
    action: z.literal('connect_wire'),
    fromRef: z.string().min(1).max(64),
    fromPinId: z.string().min(1).max(32),
    toRef: z.string().min(1).max(64),
    toPinId: z.string().min(1).max(32),
  }),
  z.object({
    action: z.literal('remove_node'),
    nodeId: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal('remove_wire'),
    wireId: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal('set_switch'),
    nodeId: z.string().min(1).max(64),
    value: z.union([z.literal(0), z.literal(1)]),
  }),
  z.object({
    action: z.literal('clear_canvas'),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal('noop'),
    reason: z.string().max(240),
  }),
]);

export type CircuitToolAction = z.infer<typeof CircuitToolActionSchema>;

export const AgentPlanResponseSchema = z.object({
  summary: z.string().min(1).max(280),
  explanation: z.string().min(1).max(4000),
  actions: z.array(CircuitToolActionSchema).max(150),
});

export type AgentPlanResponse = z.infer<typeof AgentPlanResponseSchema>;

export interface AgentPlanDiff {
  clearedExisting: boolean;
  addedNodes: CircuitNode[];
  removedNodes: CircuitNode[];
  addedWires: CircuitWire[];
  removedWires: CircuitWire[];
  updatedSwitches: Array<{ nodeId: string; label: string; value: 0 | 1 }>;
}

export interface CompiledAgentPlan {
  summary: string;
  explanation: string;
  actions: CircuitToolAction[];
  diff: AgentPlanDiff;
  nextNodes: CircuitNode[];
  nextWires: CircuitWire[];
  hasMutations: boolean;
}

export interface CircuitDiagnostics {
  nodeCount: number;
  wireCount: number;
  oscillationDetected: boolean;
  unpoweredIcLabels: string[];
  floatingInputs: Array<{ nodeId: string; nodeLabel: string; pinId: string }>;
  contentionOutputs: Array<{ nodeId: string; nodeLabel: string; pinId: string }>;
  probeReadings: Array<{ label: string; value: string }>;
}

/**
 * Extracts a JSON payload cleanly from raw text (supports fenced ```json blocks)
 * without executing code.
 */
function parseJsonFromAgentOutput(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Agent returned an empty response.');
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Attempt bounded outermost object extraction if commentary surrounded JSON
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      return JSON.parse(sliced);
    }
    throw new Error('Agent response did not contain valid declarative JSON.');
  }
}

function makeAgentEntityId(prefix: string, seq: number): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 6)
      : Math.random().toString(36).slice(2, 8);
  return `${prefix}_ai_${seq}_${rand}`;
}

/**
 * Parses, prototype-sanitizes, Zod-validates, and cross-checks all component types,
 * pin IDs, and canvas bounds into an immutable Diff Preview before user confirmation.
 */
export function extractAndValidateAgentPlan(
  rawTextOrObject: string | unknown,
  existingNodes: CircuitNode[],
  existingWires: CircuitWire[],
  startingInstanceIndex = 1,
): { ok: true; plan: CompiledAgentPlan } | { ok: false; error: string } {
  let rawJson: unknown;
  try {
    rawJson =
      typeof rawTextOrObject === 'string'
        ? parseJsonFromAgentOutput(rawTextOrObject)
        : rawTextOrObject;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON from AI provider.',
    };
  }

  const sanitized = sanitizeJsonValue(rawJson);
  const parsed = AgentPlanResponseSchema.safeParse(sanitized);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const pathText = issue?.path?.join('.') || 'root';
    return {
      ok: false,
      error: `Tool schema validation rejected (${pathText}): ${issue?.message ?? 'invalid payload'}`,
    };
  }

  const response = parsed.data;
  let workingNodes: CircuitNode[] = existingNodes.map((n) => ({
    ...n,
    pins: n.pins.map((p) => ({ ...p })),
    dipValues: n.dipValues ? [...n.dipValues] : undefined,
  }));
  let workingWires: CircuitWire[] = existingWires.map((w) => ({
    ...w,
    waypoints: w.waypoints ? w.waypoints.map((pt) => ({ ...pt })) : undefined,
  }));

  const refToRealId = new Map<string, string>();
  const addedNodes: CircuitNode[] = [];
  const removedNodes: CircuitNode[] = [];
  const addedWires: CircuitWire[] = [];
  const removedWires: CircuitWire[] = [];
  const updatedSwitches: Array<{ nodeId: string; label: string; value: 0 | 1 }> = [];
  let clearedExisting = false;
  let instanceCounter = Math.max(1, startingInstanceIndex);
  let seq = 1;

  const resolveNode = (refOrId: string): CircuitNode | undefined => {
    const mappedId = refToRealId.get(refOrId) ?? refOrId;
    return workingNodes.find((n) => n.id === mappedId);
  };

  for (const act of response.actions) {
    switch (act.action) {
      case 'clear_canvas': {
        if (workingNodes.length > 0 || workingWires.length > 0) {
          clearedExisting = true;
          removedNodes.push(...workingNodes);
          removedWires.push(...workingWires);
        }
        workingNodes = [];
        workingWires = [];
        addedNodes.length = 0;
        addedWires.length = 0;
        updatedSwitches.length = 0;
        refToRealId.clear();
        break;
      }

      case 'remove_node': {
        const idx = workingNodes.findIndex((n) => n.id === act.nodeId);
        if (idx === -1) {
          return {
            ok: false,
            error: `Tool validation rejected remove_node: unknown node ID "${act.nodeId}".`,
          };
        }
        const [removed] = workingNodes.splice(idx, 1);
        removedNodes.push(removed);
        const stillWires: CircuitWire[] = [];
        for (const w of workingWires) {
          if (w.fromNodeId === removed.id || w.toNodeId === removed.id) {
            removedWires.push(w);
          } else {
            stillWires.push(w);
          }
        }
        workingWires = stillWires;
        break;
      }

      case 'remove_wire': {
        const idx = workingWires.findIndex((w) => w.id === act.wireId);
        if (idx === -1) {
          return {
            ok: false,
            error: `Tool validation rejected remove_wire: unknown wire ID "${act.wireId}".`,
          };
        }
        const [removed] = workingWires.splice(idx, 1);
        removedWires.push(removed);
        break;
      }

      case 'add_node': {
        if (refToRealId.has(act.refId)) {
          return {
            ok: false,
            error: `Tool validation rejected add_node: duplicate refId "${act.refId}".`,
          };
        }
        if (workingNodes.length >= MAX_CIRCUIT_NODES) {
          return {
            ok: false,
            error: `Tool validation rejected add_node: exceeds ${MAX_CIRCUIT_NODES} node limit.`,
          };
        }
        const spec = getComponentSpec(act.type);
        if (!spec) {
          return {
            ok: false,
            error: `Tool validation rejected add_node: unsupported component "${act.type}".`,
          };
        }
        const newId = makeAgentEntityId('node', seq++);
        const label = act.label?.trim() || `${spec.shortLabel}${instanceCounter++}`;
        const defaultParams = getDefaultAnalogParams(spec.type);
        const mergedAnalogParams =
          defaultParams || act.analogParams
            ? { ...(defaultParams ?? {}), ...(act.analogParams ?? {}) }
            : undefined;
        const newNode: CircuitNode = {
          id: newId,
          type: spec.type,
          label,
          x: snapToGrid(act.x),
          y: snapToGrid(act.y),
          rotation: act.rotation ?? 0,
          pins: spec.pins.map((p) => ({ ...p })),
          domain: act.domain ?? getDefaultComponentDomain(spec.type),
          analogParams: mergedAnalogParams,
          switchValue:
            spec.type === 'SWITCH' || spec.type === 'PUSH_BTN' || spec.type === 'CLK'
              ? act.switchValue ?? 0
              : undefined,
          dipValues: spec.type === 'DIP_SW4' ? [0, 0, 0, 0] : undefined,
          internalState: spec.type === 'SEVEN_SEG' ? { polarity: 0 } : undefined,
          keyBind: act.keyBind,
        };
        refToRealId.set(act.refId, newId);
        workingNodes.push(newNode);
        addedNodes.push(newNode);
        break;
      }

      case 'set_switch': {
        const target = resolveNode(act.nodeId);
        if (!target) {
          return {
            ok: false,
            error: `Tool validation rejected set_switch: unknown node "${act.nodeId}".`,
          };
        }
        if (
          target.type !== 'SWITCH' &&
          target.type !== 'PUSH_BTN' &&
          target.type !== 'CLK'
        ) {
          return {
            ok: false,
            error: `Tool validation rejected set_switch: "${target.label}" (${target.type}) is not switchable.`,
          };
        }
        target.switchValue = act.value;
        updatedSwitches.push({ nodeId: target.id, label: target.label, value: act.value });
        break;
      }

      case 'connect_wire': {
        if (workingWires.length >= MAX_CIRCUIT_WIRES) {
          return {
            ok: false,
            error: `Tool validation rejected connect_wire: exceeds ${MAX_CIRCUIT_WIRES} wire limit.`,
          };
        }
        const fromNode = resolveNode(act.fromRef);
        if (!fromNode) {
          return {
            ok: false,
            error: `Tool validation rejected connect_wire: unknown source ref "${act.fromRef}".`,
          };
        }
        const toNode = resolveNode(act.toRef);
        if (!toNode) {
          return {
            ok: false,
            error: `Tool validation rejected connect_wire: unknown target ref "${act.toRef}".`,
          };
        }
        const hasFromPin = fromNode.pins.some((p) => p.id === act.fromPinId);
        if (!hasFromPin) {
          return {
            ok: false,
            error: `Invalid pin "${act.fromPinId}" on component ${fromNode.label} (${fromNode.type}). Valid pins: ${fromNode.pins.map((p) => p.id).join(', ')}`,
          };
        }
        const hasToPin = toNode.pins.some((p) => p.id === act.toPinId);
        if (!hasToPin) {
          return {
            ok: false,
            error: `Invalid pin "${act.toPinId}" on component ${toNode.label} (${toNode.type}). Valid pins: ${toNode.pins.map((p) => p.id).join(', ')}`,
          };
        }
        if (fromNode.id === toNode.id && act.fromPinId === act.toPinId) {
          return {
            ok: false,
            error: `Self-loop on identical pin ${fromNode.label}.${act.fromPinId} is not permitted.`,
          };
        }
        const duplicate = workingWires.some(
          (w) =>
            (w.fromNodeId === fromNode.id &&
              w.fromPinId === act.fromPinId &&
              w.toNodeId === toNode.id &&
              w.toPinId === act.toPinId) ||
            (w.fromNodeId === toNode.id &&
              w.fromPinId === act.toPinId &&
              w.toNodeId === fromNode.id &&
              w.toPinId === act.fromPinId),
        );
        if (duplicate) continue;

        const wire = recomputeWireWaypoints(
          {
            id: makeAgentEntityId('wire', seq++),
            fromNodeId: fromNode.id,
            fromPinId: act.fromPinId,
            toNodeId: toNode.id,
            toPinId: act.toPinId,
          },
          workingNodes,
        );
        workingWires.push(wire);
        addedWires.push(wire);
        break;
      }

      case 'noop':
        break;
    }
  }

  const routedNextWires = workingWires.map((w) => recomputeWireWaypoints(w, workingNodes));
  const hasMutations =
    clearedExisting ||
    addedNodes.length > 0 ||
    removedNodes.length > 0 ||
    addedWires.length > 0 ||
    removedWires.length > 0 ||
    updatedSwitches.length > 0;

  return {
    ok: true,
    plan: {
      summary: response.summary,
      explanation: response.explanation,
      actions: response.actions,
      diff: {
        clearedExisting,
        addedNodes,
        removedNodes,
        addedWires,
        removedWires,
        updatedSwitches,
      },
      nextNodes: workingNodes,
      nextWires: routedNextWires,
      hasMutations,
    },
  };
}

/**
 * Evaluates current schematic via the simulation engine cleanly to ground AI
 * /debug, /explain, and /optimize answers in real pin/wire telemetry.
 */
export function inspectCircuitDiagnostics(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  requirePower: boolean,
): CircuitDiagnostics {
  const sim = runSimulationTick(nodes, wires, { requirePower });
  const unpoweredIcLabels: string[] = [];
  const floatingInputs: Array<{ nodeId: string; nodeLabel: string; pinId: string }> = [];
  const contentionOutputs: Array<{ nodeId: string; nodeLabel: string; pinId: string }> = [];
  const probeReadings: Array<{ label: string; value: string }> = [];

  for (const node of nodes) {
    const spec = getComponentSpec(node.type);
    const pinStates = sim.nodeStates[node.id] ?? {};

    if (spec?.packageType && requirePower) {
      if (pinStates.VCC !== 1 || pinStates.GND !== 0) {
        unpoweredIcLabels.push(node.label);
      }
    }

    if (node.type === 'PROBE') {
      probeReadings.push({
        label: node.label,
        value: String(pinStates.IN ?? 'Z'),
      });
    }

    for (const pin of node.pins) {
      const val = pinStates[pin.id] ?? 'Z';
      if (pin.direction === 'input' && (val === 'Z' || val === 'X')) {
        floatingInputs.push({
          nodeId: node.id,
          nodeLabel: node.label,
          pinId: pin.id,
        });
      }
      if (pin.direction === 'output' && val === 'X') {
        contentionOutputs.push({
          nodeId: node.id,
          nodeLabel: node.label,
          pinId: pin.id,
        });
      }
    }
  }

  return {
    nodeCount: nodes.length,
    wireCount: wires.length,
    oscillationDetected: sim.oscillationDetected,
    unpoweredIcLabels,
    floatingInputs,
    contentionOutputs,
    probeReadings,
  };
}

/**
 * Serializes compact node/wire netlist & hardware diagnostics as plain text context
 * for the AI provider (contains zero secrets or personal storage data).
 */
export function buildCircuitContextPrompt(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  requirePower: boolean,
  simulationStatus: SimulationStatus,
  command: AgentSlashCommand | null,
  userPrompt: string,
): string {
  const diag = inspectCircuitDiagnostics(nodes, wires, requirePower);

  const compactNodes = nodes.map((n) => ({
    id: n.id,
    type: n.type,
    label: n.label,
    x: n.x,
    y: n.y,
    rotation: n.rotation,
    switchValue: n.switchValue,
    pins: n.pins.map((p) => ({
      id: p.id,
      dir: p.direction,
      val: n.state?.[p.id] ?? 'Z',
    })),
  }));

  const compactWires = wires.map((w) => ({
    id: w.id,
    from: `${w.fromNodeId}.${w.fromPinId}`,
    to: `${w.toNodeId}.${w.toPinId}`,
    val: w.value ?? 'Z',
  }));

  return JSON.stringify(
    {
      command: command ?? 'freeform',
      userRequest: userPrompt,
      workspaceState: {
        simulationStatus,
        requirePower,
        diagnostics: diag,
        nodes: compactNodes,
        wires: compactWires,
      },
    },
    null,
    2,
  );
}
