import { getNodeDimensions, snapToGrid } from '../data/components.ts';
import {
  getPinBusWidth,
  MAX_SUBCIRCUIT_NODES,
  MAX_SUBCIRCUIT_PORTS,
  MAX_SUBCIRCUIT_WIRES,
} from '../types/circuit.ts';
import type {
  CircuitNode,
  CircuitWire,
  PinDefinition,
  SubCircuitDefinition,
  SubCircuitPortMapping,
} from '../types/circuit.ts';
import { recomputeWireWaypoints } from './wireRouter.ts';

function makeSubEntityId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function uniquePortId(base: string, used: Set<string>): string {
  const clean = base.replace(/[^A-Za-z0-9_]/g, '').slice(0, 14) || 'P';
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  let idx = 2;
  while (used.has(`${clean}_${idx}`)) idx++;
  const next = `${clean}_${idx}`;
  used.add(next);
  return next;
}

const OPTIONAL_ASYNC_INPUT_PINS = new Set([
  'PREn',
  'CLRn',
  '1PR',
  '2PR',
  '1CLR',
  '2CLR',
  'R01',
  'R02',
  'R91',
  'R92',
]);

export function packSelectionIntoSubCircuit(args: {
  selectedNodeIds: string[];
  allNodes: CircuitNode[];
  allWires: CircuitWire[];
  name: string;
}):
  | {
      ok: true;
      subNode: CircuitNode;
      nextNodes: CircuitNode[];
      nextWires: CircuitWire[];
    }
  | { ok: false; error: string } {
  const { selectedNodeIds, allNodes, allWires, name } = args;
  const selectedSet = new Set(selectedNodeIds);
  const selectedNodes = allNodes.filter((n) => selectedSet.has(n.id));

  if (selectedNodes.length < 2) {
    return {
      ok: false,
      error: 'Select at least 2 components on canvas to pack into a Sub-Circuit.',
    };
  }
  if (selectedNodes.length > MAX_SUBCIRCUIT_NODES) {
    return { ok: false, error: `A sub-circuit can contain at most ${MAX_SUBCIRCUIT_NODES} components.` };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of selectedNodes) {
    const dim = getNodeDimensions(n);
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + dim.width);
    maxY = Math.max(maxY, n.y + dim.height);
  }

  const internalNodes: CircuitNode[] = selectedNodes.map((n) => ({
    ...n,
    x: snapToGrid(n.x - minX),
    y: snapToGrid(n.y - minY),
    pins: n.pins.map((p) => ({ ...p })),
    dipValues: n.dipValues ? [...n.dipValues] : undefined,
    state: undefined,
    busState: undefined,
  }));

  const internalWires: CircuitWire[] = [];
  const incomingWires: CircuitWire[] = [];
  const outgoingWires: CircuitWire[] = [];
  const externalWires: CircuitWire[] = [];

  for (const w of allWires) {
    const fromIn = selectedSet.has(w.fromNodeId);
    const toIn = selectedSet.has(w.toNodeId);
    if (fromIn && toIn) {
      internalWires.push({ ...w, value: undefined, busValue: undefined });
    } else if (!fromIn && toIn) {
      incomingWires.push(w);
    } else if (fromIn && !toIn) {
      outgoingWires.push(w);
    } else {
      externalWires.push(w);
    }
  }
  if (internalWires.length > MAX_SUBCIRCUIT_WIRES) {
    return {
      ok: false,
      error: `A sub-circuit can contain at most ${MAX_SUBCIRCUIT_WIRES} internal wires.`,
    };
  }

  const subNodeId = makeSubEntityId('sub');
  const cleanName = name.trim().slice(0, 32) || 'SUB_IC';
  const usedPinIds = new Set<string>();
  const ports: SubCircuitPortMapping[] = [];
  const nextExternalWires: CircuitWire[] = [...externalWires];

  // 1A. Derive input ports from external -> internal crossing wires
  const incomingGroups = new Map<string, CircuitWire[]>();
  for (const w of incomingWires) {
    const key = `${w.fromNodeId}:${w.fromPinId}`;
    const list = incomingGroups.get(key) ?? [];
    list.push(w);
    incomingGroups.set(key, list);
  }

  for (const [, group] of incomingGroups) {
    const first = group[0];
    const extSrcNode = allNodes.find((n) => n.id === first.fromNodeId);
    const extSrcPin = extSrcNode?.pins.find((pin) => pin.id === first.fromPinId);
    const firstInnerTarget = selectedNodes.find((n) => n.id === first.toNodeId);
    const firstInnerPin = firstInnerTarget?.pins.find((pin) => pin.id === first.toPinId);
    const busWidth =
      extSrcNode && extSrcPin ? getPinBusWidth(extSrcNode.type, extSrcPin) : undefined;
    if (
      !extSrcPin ||
      !firstInnerPin ||
      busWidth !== (firstInnerTarget ? getPinBusWidth(firstInnerTarget.type, firstInnerPin) : undefined)
    ) {
      return {
        ok: false,
        error: 'Cannot pack a boundary wire with incompatible or missing pins.',
      };
    }
    if (group.length > 33) {
      return {
        ok: false,
        error: 'A sub-circuit input port cannot fan out to more than 33 internal pins.',
      };
    }
    for (const wire of group.slice(1)) {
      const target = selectedNodes.find((n) => n.id === wire.toNodeId);
      const targetPin = target?.pins.find((pin) => pin.id === wire.toPinId);
      if (!target || !targetPin || getPinBusWidth(target.type, targetPin) !== busWidth) {
        return {
          ok: false,
          error: 'Cannot pack a boundary wire with incompatible or missing pins.',
        };
      }
    }
    const labelBase =
      extSrcNode?.type === 'SWITCH'
        ? extSrcNode.label
        : firstInnerTarget
          ? `${firstInnerTarget.label}_${first.toPinId}`
          : first.toPinId;

    const pinId = uniquePortId(labelBase, usedPinIds);
    const extraTargets = group.slice(1).map((g) => ({
      nodeId: g.toNodeId,
      pinId: g.toPinId,
    }));

    ports.push({
      pinId,
      label: pinId,
      direction: 'input',
      busWidth,
      internalNodeId: first.toNodeId,
      internalPinId: first.toPinId,
      extraTargets: extraTargets.length > 0 ? extraTargets : undefined,
    });

    nextExternalWires.push({
      id: makeSubEntityId('wire'),
      fromNodeId: first.fromNodeId,
      fromPinId: first.fromPinId,
      toNodeId: subNodeId,
      toPinId: pinId,
      waypoints: [],
    });
  }

  // 1B. If no boundary incoming wires exist, expose unwired logic inputs or packed switches
  if (incomingWires.length === 0) {
    const wiredTargetPins = new Set(
      internalWires.map((w) => `${w.toNodeId}:${w.toPinId}`),
    );
    const packedSwitches = internalNodes.filter(
      (n) => n.type === 'SWITCH' || n.type === 'PUSH_BTN',
    );
    if (packedSwitches.length > 0) {
      for (const sw of packedSwitches) {
        const pinId = uniquePortId(sw.label, usedPinIds);
        ports.push({
          pinId,
          label: pinId,
          direction: 'input',
          internalNodeId: sw.id,
          internalPinId: 'OUT',
        });
      }
    } else {
      for (const inner of internalNodes) {
        if (inner.type === 'PROBE' || inner.type === 'LED_BAR4') continue;
        for (const p of inner.pins) {
          if (p.direction !== 'input') continue;
          if (wiredTargetPins.has(`${inner.id}:${p.id}`)) continue;
          if (OPTIONAL_ASYNC_INPUT_PINS.has(p.id)) continue;
          const pinId = uniquePortId(`${inner.label}_${p.id}`, usedPinIds);
          ports.push({
            pinId,
            label: pinId,
            direction: 'input',
            busWidth: getPinBusWidth(inner.type, p),
            internalNodeId: inner.id,
            internalPinId: p.id,
          });
        }
      }
    }
  }

  // 2A. Derive output ports from internal -> external crossing wires
  const outgoingGroups = new Map<string, CircuitWire[]>();
  for (const w of outgoingWires) {
    const key = `${w.fromNodeId}:${w.fromPinId}`;
    const list = outgoingGroups.get(key) ?? [];
    list.push(w);
    outgoingGroups.set(key, list);
  }

  for (const [, group] of outgoingGroups) {
    const first = group[0];
    const innerSrc = selectedNodes.find((n) => n.id === first.fromNodeId);
    const innerSrcPin = innerSrc?.pins.find((pin) => pin.id === first.fromPinId);
    const busWidth =
      innerSrc && innerSrcPin ? getPinBusWidth(innerSrc.type, innerSrcPin) : undefined;
    if (!innerSrc || !innerSrcPin) {
      return { ok: false, error: 'Cannot pack an output boundary wire with a missing pin.' };
    }
    for (const wire of group) {
      const target = allNodes.find((n) => n.id === wire.toNodeId);
      const targetPin = target?.pins.find((pin) => pin.id === wire.toPinId);
      if (!target || !targetPin || getPinBusWidth(target.type, targetPin) !== busWidth) {
        return {
          ok: false,
          error: 'Cannot pack an output boundary wire with incompatible pins.',
        };
      }
    }
    const extDst = allNodes.find((n) => n.id === first.toNodeId);
    const labelBase =
      group.length === 1 && extDst?.type === 'PROBE'
        ? extDst.label
        : innerSrc
          ? `${innerSrc.label}_${first.fromPinId}`
          : first.fromPinId;

    const pinId = uniquePortId(labelBase, usedPinIds);
    ports.push({
      pinId,
      label: pinId,
      direction: 'output',
      busWidth,
      internalNodeId: first.fromNodeId,
      internalPinId: first.fromPinId,
    });

    for (const w of group) {
      nextExternalWires.push({
        id: w.id,
        fromNodeId: subNodeId,
        fromPinId: pinId,
        toNodeId: w.toNodeId,
        toPinId: w.toPinId,
        waypoints: [],
      });
    }
  }

  // 2B. If no boundary outgoing wires exist, expose probes or unconsumed leaf outputs
  if (outgoingWires.length === 0) {
    const consumedOutputs = new Set(
      internalWires.map((w) => `${w.fromNodeId}:${w.fromPinId}`),
    );
    const packedProbes = internalNodes.filter((n) => n.type === 'PROBE');
    if (packedProbes.length > 0) {
      for (const pr of packedProbes) {
        const pinId = uniquePortId(pr.label, usedPinIds);
        ports.push({
          pinId,
          label: pinId,
          direction: 'output',
          internalNodeId: pr.id,
          internalPinId: 'IN',
        });
      }
    } else {
      for (const inner of internalNodes) {
        if (inner.type === 'SWITCH' || inner.type === 'PUSH_BTN' || inner.type === 'CLK') continue;
        for (const p of inner.pins) {
          if (p.direction !== 'output') continue;
          if (consumedOutputs.has(`${inner.id}:${p.id}`)) continue;
          const pinId = uniquePortId(`${inner.label}_${p.id}`, usedPinIds);
          ports.push({
            pinId,
            label: pinId,
            direction: 'output',
            busWidth: getPinBusWidth(inner.type, p),
            internalNodeId: inner.id,
            internalPinId: p.id,
          });
        }
      }
    }
  }

  if (ports.length === 0) {
    return {
      ok: false,
      error:
        'Could not infer external I/O ports from the selection. Leave signal inputs/outputs unwired or wired across the boundary.',
    };
  }
  if (ports.length > MAX_SUBCIRCUIT_PORTS) {
    return { ok: false, error: `A sub-circuit can expose at most ${MAX_SUBCIRCUIT_PORTS} ports.` };
  }

  const inputPorts = ports.filter((p) => p.direction === 'input');
  const outputPorts = ports.filter((p) => p.direction === 'output');

  const pins: PinDefinition[] = [
    ...inputPorts.map((p, idx) => ({
      id: p.pinId,
      label: p.label,
      direction: 'input' as const,
      busWidth: p.busWidth,
      offsetX: 0,
      offsetY: 40 + idx * 20,
    })),
    ...outputPorts.map((p, idx) => ({
      id: p.pinId,
      label: p.label,
      direction: 'output' as const,
      busWidth: p.busWidth,
      offsetX: 160,
      offsetY: 40 + idx * 20,
    })),
  ];

  // Preserve sequential internal states cleanly onto the outer sub-circuit shell
  const preservedInternalState: Record<string, number> = {};
  for (const n of selectedNodes) {
    if (!n.internalState) continue;
    for (const [k, v] of Object.entries(n.internalState)) {
      preservedInternalState[`sub:${n.id}:${k}`] = v;
    }
  }

  const subCircuitDef: SubCircuitDefinition = {
    name: cleanName,
    nodes: internalNodes,
    wires: internalWires,
    ports,
  };

  const centerX = snapToGrid(minX + (maxX - minX - 160) / 2);
  const centerY = snapToGrid(minY);

  const subNode: CircuitNode = {
    id: subNodeId,
    type: 'SUB_CIRCUIT',
    label: cleanName,
    x: centerX,
    y: centerY,
    rotation: 0,
    pins,
    internalState:
      Object.keys(preservedInternalState).length > 0
        ? preservedInternalState
        : undefined,
    subCircuit: subCircuitDef,
  };

  const remainingNodes = allNodes.filter((n) => !selectedSet.has(n.id));
  const nextNodes = [...remainingNodes, subNode];
  const nextWires = nextExternalWires.map((w) => recomputeWireWaypoints(w, nextNodes));

  return {
    ok: true,
    subNode,
    nextNodes,
    nextWires,
  };
}

/**
 * Unpacks a SUB_CIRCUIT block back into its underlying schematic nodes and wires.
 */
export function unpackSubCircuitNode(
  subNodeId: string,
  allNodes: CircuitNode[],
  allWires: CircuitWire[],
): { ok: true; nextNodes: CircuitNode[]; nextWires: CircuitWire[] } | { ok: false; error: string } {
  const target = allNodes.find((n) => n.id === subNodeId);
  if (!target?.subCircuit) {
    return { ok: false, error: 'Selected component is not a packed Sub-Circuit.' };
  }

  const sub = target.subCircuit;
  const existingIds = new Set(allNodes.filter((n) => n.id !== subNodeId).map((n) => n.id));
  const idMap = new Map<string, string>();

  const restoredNodes: CircuitNode[] = sub.nodes.map((inner) => {
    const newId = existingIds.has(inner.id) ? makeSubEntityId('node') : inner.id;
    idMap.set(inner.id, newId);
    existingIds.add(newId);

    const restoredInternal: Record<string, number> = { ...(inner.internalState ?? {}) };
    const prefix = `sub:${inner.id}:`;
    for (const [k, v] of Object.entries(target.internalState ?? {})) {
      if (k.startsWith(prefix)) {
        restoredInternal[k.slice(prefix.length)] = v;
      }
    }

    return {
      ...inner,
      id: newId,
      x: snapToGrid(target.x + inner.x),
      y: snapToGrid(target.y + inner.y),
      internalState:
        Object.keys(restoredInternal).length > 0 ? restoredInternal : undefined,
      state: undefined,
      busState: undefined,
    };
  });

  const restoredInternalWires: CircuitWire[] = sub.wires.map((w) => ({
    ...w,
    id: makeSubEntityId('wire'),
    fromNodeId: idMap.get(w.fromNodeId) ?? w.fromNodeId,
    toNodeId: idMap.get(w.toNodeId) ?? w.toNodeId,
    waypoints: [],
  }));

  const portMap = new Map(sub.ports.map((p) => [p.pinId, p]));
  const updatedExternalWires: CircuitWire[] = [];

  for (const w of allWires) {
    if (w.fromNodeId !== subNodeId && w.toNodeId !== subNodeId) {
      updatedExternalWires.push(w);
      continue;
    }

    if (w.toNodeId === subNodeId) {
      const port = portMap.get(w.toPinId);
      if (!port) continue;
      updatedExternalWires.push({
        ...w,
        toNodeId: idMap.get(port.internalNodeId) ?? port.internalNodeId,
        toPinId: port.internalPinId,
        waypoints: [],
      });
      for (const extra of port.extraTargets ?? []) {
        updatedExternalWires.push({
          id: makeSubEntityId('wire'),
          fromNodeId: w.fromNodeId,
          fromPinId: w.fromPinId,
          toNodeId: idMap.get(extra.nodeId) ?? extra.nodeId,
          toPinId: extra.pinId,
          waypoints: [],
        });
      }
    } else if (w.fromNodeId === subNodeId) {
      const port = portMap.get(w.fromPinId);
      if (!port) continue;
      updatedExternalWires.push({
        ...w,
        fromNodeId: idMap.get(port.internalNodeId) ?? port.internalNodeId,
        fromPinId: port.internalPinId,
        waypoints: [],
      });
    }
  }

  const nextNodes = [...allNodes.filter((n) => n.id !== subNodeId), ...restoredNodes];
  const nextWires = [...updatedExternalWires, ...restoredInternalWires].map((w) =>
    recomputeWireWaypoints(w, nextNodes),
  );

  return { ok: true, nextNodes, nextWires };
}
