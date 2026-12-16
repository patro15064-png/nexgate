import { z } from 'zod';
import {
  getPinBusWidth,
  MAX_SUBCIRCUIT_DEPTH,
  MAX_SUBCIRCUIT_NODES,
  MAX_SUBCIRCUIT_PORTS,
  MAX_SUBCIRCUIT_WIRES,
  type CircuitNode,
  type SavedCircuit,
} from '../types/circuit.ts';

/**
 * Security utilities enforcing PRD Section 6 controls from Day 1:
 * - Prototype-pollution key stripping (__proto__, constructor, prototype)
 * - XML entity escaping for safe SVG exports
 * - Import size (2 MB), aggregate entity limits (500 nodes / 1,500 wires), and bounded hierarchy depth
 * - Strict Zod schema validation on imported .nexgate.json circuits
 */

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CIRCUIT_NODES = 500;
export const MAX_CIRCUIT_WIRES = 1500;
export const MAX_ROM_BYTES = 64 * 1024; // 64 KB hard DoS cap (PRD Part 2 Sec 5)

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively clones plain JSON data while stripping prototype-pollution keys.
 */
export function sanitizeJsonValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonValue(item)) as unknown as T;
  }

  const clean: Record<string, unknown> = Object.create(null);
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      continue;
    }
    clean[key] = sanitizeJsonValue(val);
  }
  return clean as T;
}

/**
 * Escapes XML special characters (<, >, &, ", ') to prevent SVG/XSS injection.
 */
export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LogicValueSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal('Z'),
  z.literal('X'),
]);

const SignalDomainSchema = z.enum(['digital', 'analog', 'hybrid']);

const AnalogParamValueSchema = z.union([
  z.number().finite().min(-1e12).max(1e12),
  z.string().max(256),
  z.boolean(),
]);

const AnalogParamsRecordSchema = z
  .record(z.string().regex(/^[a-zA-Z0-9_]{1,32}$/), AnalogParamValueSchema)
  .refine((rec) => Object.keys(rec).length <= 32, {
    message: 'Too many analog parameters on node.',
  });

const AnalogNodeTelemetrySchema = z.object({
  pinVoltages: z.record(z.string().max(32), z.number().finite()),
  branchCurrents: z.record(z.string().max(32), z.number().finite()),
  powerWatts: z.number().finite().optional(),
  operatingRegion: z.string().max(32).optional(),
  blown: z.boolean().optional(),
});

const PinDefinitionSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().min(1).max(32),
  direction: z.enum(['input', 'output', 'bidirectional', 'power']),
  domain: SignalDomainSchema.optional(),
  busWidth: z.literal(4).optional(),
  pinNumber: z.number().int().min(1).max(64).optional(),
  offsetX: z.number().finite().min(-2000).max(2000),
  offsetY: z.number().finite().min(-2000).max(2000),
});

const BusTupleSchema = z.tuple([
  LogicValueSchema,
  LogicValueSchema,
  LogicValueSchema,
  LogicValueSchema,
]);

const WirePointSchema = z.object({
  x: z.number().finite().min(-100000).max(100000),
  y: z.number().finite().min(-100000).max(100000),
});

const CircuitWireSchema = z.object({
  id: z.string().min(1).max(64),
  fromNodeId: z.string().min(1).max(64),
  fromPinId: z.string().min(1).max(32),
  toNodeId: z.string().min(1).max(64),
  toPinId: z.string().min(1).max(32),
  domain: SignalDomainSchema.optional(),
  waypoints: z.array(WirePointSchema).max(64).optional(),
  value: LogicValueSchema.optional(),
  busValue: BusTupleSchema.optional(),
  voltage: z.number().finite().optional(),
  current: z.number().finite().optional(),
});

const SubCircuitPortMappingSchema = z.object({
  pinId: z.string().min(1).max(32),
  label: z.string().min(1).max(32),
  direction: z.enum(['input', 'output']),
  busWidth: z.literal(4).optional(),
  internalNodeId: z.string().min(1).max(64),
  internalPinId: z.string().min(1).max(32),
  extraTargets: z
    .array(
      z.object({
        nodeId: z.string().min(1).max(64),
        pinId: z.string().min(1).max(32),
      }),
    )
    .max(32)
    .optional(),
});

const PinFaultTypeSchema = z.enum(['SA0', 'SA1', 'OPEN']);

const MemoryArrayConfigSchema = z.object({
  addressBits: z.union([z.literal(4), z.literal(5), z.literal(6), z.literal(8)]),
  dataBits: z.union([z.literal(4), z.literal(8)]),
  table: z.array(z.number().int().min(0).max(255)).max(MAX_ROM_BYTES),
}).superRefine((config, ctx) => {
  const maxDepth = 1 << config.addressBits;
  const maxWord = config.dataBits === 4 ? 0xf : 0xff;
  if (config.table.length > maxDepth) {
    ctx.addIssue({
      code: 'custom',
      path: ['table'],
      message: `Memory table cannot exceed ${maxDepth} words for this address width.`,
    });
  }
  const invalidWordIndex = config.table.findIndex((word) => word > maxWord);
  if (invalidWordIndex >= 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['table', invalidWordIndex],
      message: `Memory word exceeds the ${config.dataBits}-bit data width.`,
    });
  }
});

const BaseCircuitNodeFields = {
  id: z.string().min(1).max(64),
  type: z.string().min(1).max(40),
  label: z.string().min(1).max(64),
  x: z.number().finite().min(-100000).max(100000),
  y: z.number().finite().min(-100000).max(100000),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  pins: z.array(PinDefinitionSchema).min(1).max(40),
  domain: SignalDomainSchema.optional(),
  propDelayNs: z.number().finite().min(0).max(1000).optional(),
  analogParams: AnalogParamsRecordSchema.optional(),
  analogState: AnalogNodeTelemetrySchema.optional(),
  state: z.record(z.string(), LogicValueSchema).optional(),
  internalState: z.record(z.string(), z.number().finite()).optional(),
  busState: z.record(z.string(), BusTupleSchema).optional(),
  switchValue: z.union([z.literal(0), z.literal(1)]).optional(),
  dipValues: z
    .tuple([
      z.union([z.literal(0), z.literal(1)]),
      z.union([z.literal(0), z.literal(1)]),
      z.union([z.literal(0), z.literal(1)]),
      z.union([z.literal(0), z.literal(1)]),
    ])
    .optional(),
  keyBind: z
    .string()
    .regex(/^(?:[A-Z]|Space)$/)
    .optional(),
  romConfig: MemoryArrayConfigSchema.optional(),
  ramConfig: MemoryArrayConfigSchema.optional(),
  pinFaults: z.record(z.string().max(32), PinFaultTypeSchema).optional(),
};

function makeCircuitNodeSchema(depth: number): z.ZodType<CircuitNode> {
  const subCircuitSchema =
    depth < MAX_SUBCIRCUIT_DEPTH
      ? z.object({
          name: z.string().min(1).max(64),
          nodes: z.array(makeCircuitNodeSchema(depth + 1)).max(MAX_SUBCIRCUIT_NODES),
          wires: z.array(CircuitWireSchema).max(MAX_SUBCIRCUIT_WIRES),
          ports: z.array(SubCircuitPortMappingSchema).min(1).max(MAX_SUBCIRCUIT_PORTS),
        }).optional()
      : z.undefined().optional();

  return z.object({
    ...BaseCircuitNodeFields,
    subCircuit: subCircuitSchema,
  }) as z.ZodType<CircuitNode>;
}

export const CircuitNodeSchema = makeCircuitNodeSchema(0);

export const SavedCircuitSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  schemaVersion: z.number().int().min(1).max(10),
  createdAt: z.string().max(64),
  updatedAt: z.string().max(64),
  nodes: z.array(CircuitNodeSchema).max(MAX_CIRCUIT_NODES),
  wires: z.array(CircuitWireSchema).max(MAX_CIRCUIT_WIRES),
});

export function validateCircuitGraphIntegrity(
  circuit: SavedCircuit,
): { ok: true } | { ok: false; error: string } {
  const pending = [{ nodes: circuit.nodes, wires: circuit.wires, depth: 0 }];
  let totalNodes = 0;
  let totalWires = 0;

  while (pending.length > 0) {
    const graph = pending.pop()!;
    if (graph.depth > MAX_SUBCIRCUIT_DEPTH) {
      return { ok: false, error: 'Import rejected: sub-circuit nesting exceeds depth limit.' };
    }

    totalNodes += graph.nodes.length;
    totalWires += graph.wires.length;
    if (totalNodes > MAX_CIRCUIT_NODES || totalWires > MAX_CIRCUIT_WIRES) {
      return { ok: false, error: 'Import rejected: sub-circuit hierarchy exceeds size limits.' };
    }

    const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
    if (nodesById.size !== graph.nodes.length) {
      return { ok: false, error: 'Import rejected: duplicate component node ID.' };
    }
    const pinIdsByNode = new Map<string, Set<string>>();
    for (const node of graph.nodes) {
      const pinIds = new Set(node.pins.map((pin) => pin.id));
      if (pinIds.size !== node.pins.length) {
        return { ok: false, error: `Import rejected: duplicate pin ID on "${node.label}".` };
      }
      pinIdsByNode.set(node.id, pinIds);
    }

    const wireIds = new Set<string>();
    for (const wire of graph.wires) {
      if (wireIds.has(wire.id)) {
        return { ok: false, error: 'Import rejected: duplicate wire ID.' };
      }
      wireIds.add(wire.id);
      if (
        !pinIdsByNode.get(wire.fromNodeId)?.has(wire.fromPinId) ||
        !pinIdsByNode.get(wire.toNodeId)?.has(wire.toPinId)
      ) {
        return { ok: false, error: 'Import rejected: wire references a missing node or pin.' };
      }
    }

    for (const node of graph.nodes) {
      if (node.romConfig && node.type !== 'ROM_LUT') {
        return {
          ok: false,
          error: `Import rejected: "${node.label}" has ROM configuration on a non-ROM component.`,
        };
      }
      if (node.ramConfig && node.type !== 'RAM_LUT') {
        return {
          ok: false,
          error: `Import rejected: "${node.label}" has RAM configuration on a non-RAM component.`,
        };
      }
      if (node.type === 'ROM_LUT' && node.ramConfig) {
        return { ok: false, error: 'Import rejected: ROM component has RAM configuration.' };
      }
      if (node.type === 'RAM_LUT' && node.romConfig) {
        return { ok: false, error: 'Import rejected: RAM component has ROM configuration.' };
      }
      if (node.type === 'SUB_CIRCUIT' && !node.subCircuit) {
        return {
          ok: false,
          error: `Import rejected: sub-circuit node "${node.label}" is missing definition.`,
        };
      }
      if (node.subCircuit && node.type !== 'SUB_CIRCUIT') {
        return {
          ok: false,
          error: `Import rejected: "${node.label}" has a sub-circuit definition but is not a custom IC.`,
        };
      }
      if (!node.subCircuit) continue;
      if (graph.depth >= MAX_SUBCIRCUIT_DEPTH) {
        return { ok: false, error: 'Import rejected: sub-circuit nesting exceeds depth limit.' };
      }

      const sub = node.subCircuit;
      const innerNodesById = new Map(sub.nodes.map((innerNode) => [innerNode.id, innerNode]));
      const shellPinsById = new Map(node.pins.map((pin) => [pin.id, pin]));
      const portIds = new Set<string>();
      const mappedPins = new Set<string>();
      if (shellPinsById.size !== node.pins.length || node.pins.length !== sub.ports.length) {
        return {
          ok: false,
          error: `Import rejected: sub-circuit "${sub.name}" shell ports do not match its definition.`,
        };
      }

      for (const port of sub.ports) {
        if (portIds.has(port.pinId)) {
          return { ok: false, error: `Import rejected: sub-circuit "${sub.name}" has duplicate port IDs.` };
        }
        portIds.add(port.pinId);
        const shellPin = shellPinsById.get(port.pinId);
        const innerNode = innerNodesById.get(port.internalNodeId);
        const innerPin = innerNode?.pins.find((pin) => pin.id === port.internalPinId);
        if (
          !shellPin ||
          shellPin.direction !== port.direction ||
          !innerNode ||
          !innerPin
        ) {
          return {
            ok: false,
            error: `Import rejected: sub-circuit "${sub.name}" port references an invalid node or pin.`,
          };
        }
        const validInputTarget =
          port.direction !== 'input' ||
          innerPin.direction === 'input' ||
          innerPin.direction === 'bidirectional' ||
          innerPin.direction === 'power' ||
          ((innerNode.type === 'SWITCH' || innerNode.type === 'PUSH_BTN') &&
            innerPin.direction === 'output');
        if (!validInputTarget) {
          return {
            ok: false,
            error: `Import rejected: sub-circuit "${sub.name}" input port maps to an invalid target pin.`,
          };
        }

        const shellWidth = getPinBusWidth(node.type, shellPin);
        const innerWidth = getPinBusWidth(innerNode.type, innerPin);
        const widths = [port.busWidth, shellWidth, innerWidth].filter(
          (width): width is 4 => width !== undefined,
        );
        if (
          widths.some((width) => width !== widths[0]) ||
          ((port.busWidth === 4 || shellWidth === 4) &&
            (shellWidth !== 4 || innerWidth !== 4))
        ) {
          return {
            ok: false,
            error: `Import rejected: sub-circuit "${sub.name}" port bus widths do not match.`,
          };
        }

        const mappedKey = `${port.direction}:${port.internalNodeId}:${port.internalPinId}`;
        if (mappedPins.has(mappedKey)) {
          return { ok: false, error: `Import rejected: sub-circuit "${sub.name}" has duplicate port mappings.` };
        }
        mappedPins.add(mappedKey);

        const extraTargets = port.extraTargets ?? [];
        if (port.direction === 'output' && extraTargets.length > 0) {
          return { ok: false, error: `Import rejected: sub-circuit "${sub.name}" output port has extra targets.` };
        }
        for (const target of extraTargets) {
          const targetNode = innerNodesById.get(target.nodeId);
          const targetPin = targetNode?.pins.find((pin) => pin.id === target.pinId);
          const targetKey = `input:${target.nodeId}:${target.pinId}`;
          const targetWidth =
            targetNode && targetPin
              ? getPinBusWidth(targetNode.type, targetPin)
              : undefined;
          if (
            !targetPin ||
            targetWidth !== (widths[0] ?? undefined) ||
            (targetPin.direction !== 'input' &&
              targetPin.direction !== 'bidirectional' &&
              targetPin.direction !== 'power') ||
            mappedPins.has(targetKey)
          ) {
            return {
              ok: false,
              error: `Import rejected: sub-circuit "${sub.name}" has an invalid or duplicate fanout target.`,
            };
          }
          mappedPins.add(targetKey);
        }
      }

      pending.push({ nodes: sub.nodes, wires: sub.wires, depth: graph.depth + 1 });
    }
  }

  return { ok: true };
}

export function parseSafeCircuitJson(
  rawText: string,
  byteSize: number,
): { ok: true; circuit: SavedCircuit } | { ok: false; error: string } {
  const actualBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(rawText).byteLength
      : rawText.length * 2;

  if (Math.max(byteSize, actualBytes) > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Import rejected: file exceeds ${MAX_IMPORT_BYTES / (1024 * 1024)} MB limit.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Import rejected: invalid JSON syntax.' };
  }

  const sanitized = sanitizeJsonValue(parsed);
  const result = SavedCircuitSchema.safeParse(sanitized);

  if (!result.success) {
    const issue = result.error.issues[0];
    return {
      ok: false,
      error: `Import rejected: ${issue?.path.join('.') || 'schema'} ${issue?.message || 'validation failed'}.`,
    };
  }

  const circuit = result.data as SavedCircuit;
  const integrity = validateCircuitGraphIntegrity(circuit);
  if (!integrity.ok) {
    return integrity;
  }

  return { ok: true, circuit };
}
