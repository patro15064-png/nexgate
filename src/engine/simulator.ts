import type { CircuitNode, CircuitWire, LogicValue } from '../types/circuit';
import {
  computePhase3ClockEdge,
  evaluatePhase3Combinational,
} from './icEvaluator';

export const MAX_PROPAGATION_DEPTH = 64;
export const MAX_SUBCIRCUIT_DEPTH = 8;

export interface SimulationTickOptions {
  requirePower?: boolean;
  pinOverrides?: Record<string, Record<string, LogicValue>>;
  subDepth?: number;
}

export interface SimulationTickResult {
  nodeStates: Record<string, Record<string, LogicValue>>;
  internalStates: Record<string, Record<string, number>>;
  busStates: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>>;
  wireValues: Record<string, LogicValue>;
  wireBusValues: Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>;
  oscillationDetected: boolean;
  iterations: number;
}

interface NetPinRef {
  nodeId: string;
  pinId: string;
}

function pinKey(nodeId: string, pinId: string): string {
  return `${nodeId}:${pinId}`;
}

function isWeakPull(node: CircuitNode): boolean {
  return node.type === 'PULL_UP' || node.type === 'PULL_DOWN';
}

function evaluateAnd(inputs: LogicValue[]): LogicValue {
  if (inputs.some((v) => v === 0)) return 0;
  if (inputs.some((v) => v === 'X' || v === 'Z')) return 'X';
  return 1;
}

function evaluateOr(inputs: LogicValue[]): LogicValue {
  if (inputs.some((v) => v === 1)) return 1;
  if (inputs.some((v) => v === 'X' || v === 'Z')) return 'X';
  return 0;
}

function invertValue(v: LogicValue): LogicValue {
  if (v === 0) return 1;
  if (v === 1) return 0;
  return 'X';
}

function evaluateXor(inputs: LogicValue[]): LogicValue {
  if (inputs.some((v) => v === 'X' || v === 'Z')) return 'X';
  let ones = 0;
  for (const v of inputs) {
    if (v === 1) ones += 1;
  }
  return ones % 2 === 1 ? 1 : 0;
}

function buildElectricalNets(wires: CircuitWire[]): {
  nets: NetPinRef[][];
  pinToNetIndex: Map<string, number>;
} {
  const adjacency = new Map<string, NetPinRef[]>();
  const allKeys = new Set<string>();

  const link = (a: NetPinRef, b: NetPinRef) => {
    const ka = pinKey(a.nodeId, a.pinId);
    const kb = pinKey(b.nodeId, b.pinId);
    allKeys.add(ka);
    allKeys.add(kb);
    if (!adjacency.has(ka)) adjacency.set(ka, []);
    if (!adjacency.has(kb)) adjacency.set(kb, []);
    adjacency.get(ka)!.push(b);
    adjacency.get(kb)!.push(a);
  };

  for (const w of wires) {
    link(
      { nodeId: w.fromNodeId, pinId: w.fromPinId },
      { nodeId: w.toNodeId, pinId: w.toPinId },
    );
  }

  const visited = new Set<string>();
  const nets: NetPinRef[][] = [];
  const pinToNetIndex = new Map<string, number>();

  for (const startKey of allKeys) {
    if (visited.has(startKey)) continue;
    const [startNodeId, startPinId] = startKey.split(':');
    const queue: NetPinRef[] = [{ nodeId: startNodeId, pinId: startPinId }];
    const net: NetPinRef[] = [];
    visited.add(startKey);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const currKey = pinKey(curr.nodeId, curr.pinId);
      pinToNetIndex.set(currKey, nets.length);
      net.push(curr);

      for (const next of adjacency.get(currKey) ?? []) {
        const nextKey = pinKey(next.nodeId, next.pinId);
        if (!visited.has(nextKey)) {
          visited.add(nextKey);
          queue.push(next);
        }
      }
    }

    nets.push(net);
  }

  return { nets, pinToNetIndex };
}

function resolveNetValue(
  net: NetPinRef[],
  nodeMap: Map<string, CircuitNode>,
  drivenOutputs: Record<string, Record<string, LogicValue>>,
): LogicValue {
  let strong0 = false;
  let strong1 = false;
  let strongX = false;
  let weak0 = false;
  let weak1 = false;

  for (const ref of net) {
    const node = nodeMap.get(ref.nodeId);
    if (!node) continue;
    const pin = node.pins.find((p) => p.id === ref.pinId);
    if (!pin || pin.direction === 'input') continue;

    // Power supply pins (VCC/GND on ICs) are inputs unless the component is VCC/GND source
    if (pin.direction === 'power' && node.type !== 'VCC' && node.type !== 'GND' && !isWeakPull(node)) {
      continue;
    }

    const val = drivenOutputs[ref.nodeId]?.[ref.pinId] ?? 'Z';
    if (val === 'Z') continue;

    if (isWeakPull(node)) {
      if (val === 0) weak0 = true;
      else if (val === 1) weak1 = true;
      continue;
    }

    if (val === 0) strong0 = true;
    else if (val === 1) strong1 = true;
    else if (val === 'X') strongX = true;
  }

  if (strongX || (strong0 && strong1)) return 'X';
  if (strong1) return 1;
  if (strong0) return 0;

  if (weak0 && weak1) return 'X';
  if (weak1) return 1;
  if (weak0) return 0;

  return 'Z';
}

function readNodeInputs(
  node: CircuitNode,
  workingStates: Record<string, Record<string, LogicValue>>,
): LogicValue[] {
  return node.pins
    .filter((p) => p.direction === 'input')
    .map((p) => workingStates[node.id]?.[p.id] ?? 'Z');
}

function evaluateBaseOutputs(
  node: CircuitNode,
  workingStates: Record<string, Record<string, LogicValue>>,
): Record<string, LogicValue> {
  switch (node.type) {
    case 'VCC':
      return { VCC: 1 };
    case 'GND':
      return { GND: 0 };
    case 'PULL_UP':
      return { OUT: 1 };
    case 'PULL_DOWN':
      return { OUT: 0 };
    case 'SWITCH':
    case 'PUSH_BTN':
      return { OUT: node.switchValue ?? 0 };
    case 'CLK':
      return { CLK: node.switchValue ?? 0 };
    case 'DIP_SW4': {
      const bits = node.dipValues ?? [0, 0, 0, 0];
      return {
        D0: bits[0],
        D1: bits[1],
        D2: bits[2],
        D3: bits[3],
      };
    }
    case 'PROBE':
      return { IN: workingStates[node.id]?.IN ?? 'Z' };
    case 'LED_BAR4':
      return {
        L0: workingStates[node.id]?.L0 ?? 'Z',
        L1: workingStates[node.id]?.L1 ?? 'Z',
        L2: workingStates[node.id]?.L2 ?? 'Z',
        L3: workingStates[node.id]?.L3 ?? 'Z',
      };
    case 'BUFFER': {
      const a = workingStates[node.id]?.A ?? 'Z';
      return { Y: a === 0 || a === 1 ? a : 'X' };
    }
    case 'NOT': {
      const a = workingStates[node.id]?.A ?? 'Z';
      return { Y: invertValue(a) };
    }
    case 'TRI_BUF': {
      const a = workingStates[node.id]?.A ?? 'Z';
      const oe = workingStates[node.id]?.OE ?? 'Z';
      if (oe === 0 || oe === 'Z') return { Y: 'Z' };
      if (oe === 'X') return { Y: 'X' };
      return { Y: a === 0 || a === 1 ? a : 'X' };
    }
    case 'AND':
    case 'AND3':
    case 'AND4':
      return { Y: evaluateAnd(readNodeInputs(node, workingStates)) };
    case 'NAND':
    case 'NAND3':
    case 'NAND4':
      return { Y: invertValue(evaluateAnd(readNodeInputs(node, workingStates))) };
    case 'OR':
    case 'OR3':
    case 'OR4':
      return { Y: evaluateOr(readNodeInputs(node, workingStates)) };
    case 'NOR':
    case 'NOR3':
    case 'NOR4':
      return { Y: invertValue(evaluateOr(readNodeInputs(node, workingStates))) };
    case 'XOR':
    case 'XOR3':
      return { Y: evaluateXor(readNodeInputs(node, workingStates)) };
    case 'XNOR':
    case 'XNOR3':
      return { Y: invertValue(evaluateXor(readNodeInputs(node, workingStates))) };
    default:
      return {};
  }
}

function busTuplesEqual(
  a: [LogicValue, LogicValue, LogicValue, LogicValue] | undefined,
  b: [LogicValue, LogicValue, LogicValue, LogicValue] | undefined,
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/**
 * Runs 4-state signal propagation (0 / 1 / Z / X) across basic gates, 74xx DIP ICs,
 * sequential edge-triggered flip-flops/counters, displays, and 4-bit buses,
 * enforcing a 64-iteration cycle guard.
 */
export function runSimulationTick(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: SimulationTickOptions = {},
): SimulationTickResult {
  const requirePower = Boolean(options.requirePower);
  const pinOverrides = options.pinOverrides;
  const subDepth = options.subDepth ?? 0;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const { nets, pinToNetIndex } = buildElectricalNets(wires);

  const workingStates: Record<string, Record<string, LogicValue>> = {};
  const drivenOutputs: Record<string, Record<string, LogicValue>> = {};
  const workingInternal: Record<string, Record<string, number>> = {};
  const preTickInternal: Record<string, Record<string, number>> = {};
  const drivenBus: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>> = {};
  const workingBus: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>> = {};
  const subLastInputKey = new Map<string, string>();

  for (const node of nodes) {
    const initialIn: Record<string, LogicValue> = {};
    const initialOut: Record<string, LogicValue> = {};
    for (const pin of node.pins) {
      const overridden = pinOverrides?.[node.id]?.[pin.id];
      const prev = overridden !== undefined ? overridden : node.state?.[pin.id];
      if (pin.direction === 'input' || pin.direction === 'power') {
        initialIn[pin.id] = prev ?? 'Z';
        if (node.type === 'VCC' || node.type === 'GND' || isWeakPull(node)) {
          initialOut[pin.id] = prev ?? (node.type === 'VCC' || node.type === 'PULL_UP' ? 1 : 0);
        }
      } else if (pin.direction === 'bidirectional') {
        initialIn[pin.id] = prev ?? 'Z';
        initialOut[pin.id] = 'Z';
      } else {
        initialIn[pin.id] = prev ?? 0;
        initialOut[pin.id] = prev ?? 0;
      }
    }
    workingStates[node.id] = initialIn;
    drivenOutputs[node.id] = initialOut;
    workingInternal[node.id] = { ...(node.internalState ?? {}) };
    preTickInternal[node.id] = { ...(node.internalState ?? {}) };
    drivenBus[node.id] = { ...(node.busState ?? {}) };
    workingBus[node.id] = { ...(node.busState ?? {}) };
  }

  const syncAllNets = (): boolean => {
    let changed = false;

    for (const net of nets) {
      const resolved = resolveNetValue(net, nodeMap, drivenOutputs);

      // Resolve any 4-bit bus tuple driven on this net
      let resolvedBus: [LogicValue, LogicValue, LogicValue, LogicValue] | undefined;
      for (const ref of net) {
        const tuple = drivenBus[ref.nodeId]?.[ref.pinId];
        if (tuple) {
          resolvedBus = tuple;
          break;
        }
      }

      for (const ref of net) {
        const node = nodeMap.get(ref.nodeId);
        const pin = node?.pins.find((p) => p.id === ref.pinId);
        if (!pin) continue;

        const acceptsNetInput =
          pin.direction === 'input' ||
          pin.direction === 'bidirectional' ||
          (pin.direction === 'power' &&
            node !== undefined &&
            node.type !== 'VCC' &&
            node.type !== 'GND' &&
            !isWeakPull(node));

        if (acceptsNetInput && workingStates[ref.nodeId][ref.pinId] !== resolved) {
          workingStates[ref.nodeId][ref.pinId] = resolved;
          changed = true;
        }

        if (
          pin.direction === 'input' &&
          resolvedBus &&
          !busTuplesEqual(workingBus[ref.nodeId][ref.pinId], resolvedBus)
        ) {
          workingBus[ref.nodeId][ref.pinId] = [...resolvedBus];
          changed = true;
        }
      }
    }

    // Any unconnected input/power pins read as 'Z' (unless pinned by Sub-Circuit overrides)
    for (const node of nodes) {
      for (const pin of node.pins) {
        const isInputLike =
          pin.direction === 'input' ||
          (pin.direction === 'power' &&
            node.type !== 'VCC' &&
            node.type !== 'GND' &&
            !isWeakPull(node));

        const overrideVal = pinOverrides?.[node.id]?.[pin.id];
        if (!isInputLike) {
          if (overrideVal !== undefined && drivenOutputs[node.id][pin.id] !== overrideVal) {
            drivenOutputs[node.id][pin.id] = overrideVal;
            workingStates[node.id][pin.id] = overrideVal;
            changed = true;
          }
          continue;
        }
        if (overrideVal !== undefined) {
          if (workingStates[node.id][pin.id] !== overrideVal) {
            workingStates[node.id][pin.id] = overrideVal;
            changed = true;
          }
          continue;
        }
        if (!pinToNetIndex.has(pinKey(node.id, pin.id))) {
          if (workingStates[node.id][pin.id] !== 'Z') {
            workingStates[node.id][pin.id] = 'Z';
            changed = true;
          }
          if (workingBus[node.id][pin.id]) {
            delete workingBus[node.id][pin.id];
            changed = true;
          }
        }
      }
    }

    return changed;
  };

  let iterations = 0;
  let oscillationDetected = false;

  for (let iter = 1; iter <= MAX_PROPAGATION_DEPTH; iter++) {
    iterations = iter;
    let changed = syncAllNets();

    // 1. Combinational & asynchronous settle sweep (Gauss-Seidel)
    for (const node of nodes) {
      if ((node.type === 'SUB_CIRCUIT' || node.subCircuit) && node.subCircuit) {
        if (subDepth >= MAX_SUBCIRCUIT_DEPTH) {
          oscillationDetected = true;
          continue;
        }

        const sub = node.subCircuit;
        const inputKey = sub.ports
          .filter((p) => p.direction === 'input')
          .map((p) => `${p.pinId}=${String(workingStates[node.id]?.[p.pinId] ?? 'Z')}`)
          .join('|');

        if (subLastInputKey.get(node.id) !== inputKey) {
          subLastInputKey.set(node.id, inputKey);
          const innerOverrides: Record<string, Record<string, LogicValue>> = {};
          for (const port of sub.ports) {
            if (port.direction !== 'input') continue;
            const extVal = workingStates[node.id]?.[port.pinId] ?? 'Z';
            if (!innerOverrides[port.internalNodeId]) {
              innerOverrides[port.internalNodeId] = {};
            }
            innerOverrides[port.internalNodeId][port.internalPinId] = extVal;
            for (const extra of port.extraTargets ?? []) {
              if (!innerOverrides[extra.nodeId]) innerOverrides[extra.nodeId] = {};
              innerOverrides[extra.nodeId][extra.pinId] = extVal;
            }
          }

          const preMap = preTickInternal[node.id] ?? {};
          const innerNodes: CircuitNode[] = sub.nodes.map((inner) => {
            const restored: Record<string, number> = { ...(inner.internalState ?? {}) };
            const prefix = `sub:${inner.id}:`;
            for (const [k, v] of Object.entries(preMap)) {
              if (k.startsWith(prefix)) {
                restored[k.slice(prefix.length)] = v;
              }
            }
            return {
              ...inner,
              internalState: restored,
            };
          });

          const innerSim = runSimulationTick(innerNodes, sub.wires, {
            requirePower,
            pinOverrides: innerOverrides,
            subDepth: subDepth + 1,
          });

          if (innerSim.oscillationDetected) {
            oscillationDetected = true;
          }

          const nextPackedInternal: Record<string, number> = {};
          for (const [innerId, st] of Object.entries(innerSim.internalStates)) {
            for (const [k, v] of Object.entries(st)) {
              nextPackedInternal[`sub:${innerId}:${k}`] = v;
            }
          }
          workingInternal[node.id] = nextPackedInternal;

          for (const port of sub.ports) {
            if (port.direction !== 'output') continue;
            const val = innerSim.nodeStates[port.internalNodeId]?.[port.internalPinId] ?? 'Z';
            if (drivenOutputs[node.id][port.pinId] !== val) {
              drivenOutputs[node.id][port.pinId] = val;
              workingStates[node.id][port.pinId] = val;
              changed = true;
              syncAllNets();
            }
          }
        }
        continue;
      }

      const p3 = evaluatePhase3Combinational(
        node,
        workingStates[node.id],
        workingInternal[node.id],
        workingBus[node.id],
        requirePower,
      );

      if (p3) {
        if (p3.internalUpdates) {
          for (const [k, v] of Object.entries(p3.internalUpdates)) {
            if (workingInternal[node.id][k] !== v) {
              workingInternal[node.id][k] = v;
            }
          }
        }
        if (p3.busOut) {
          for (const [pId, tuple] of Object.entries(p3.busOut)) {
            if (!busTuplesEqual(drivenBus[node.id][pId], tuple)) {
              drivenBus[node.id][pId] = tuple;
              changed = true;
            }
          }
        }
        for (const [pId, val] of Object.entries(p3.outputs)) {
          const pin = node.pins.find((p) => p.id === pId);
          if (!pin) continue;
          if (pin.direction === 'input') {
            if (workingStates[node.id][pId] !== val) {
              workingStates[node.id][pId] = val;
            }
            continue;
          }
          if (drivenOutputs[node.id][pId] !== val) {
            drivenOutputs[node.id][pId] = val;
            workingStates[node.id][pId] = val;
            changed = true;
            syncAllNets();
          }
        }
      } else {
        const nextOut = evaluateBaseOutputs(node, workingStates);
        for (const [pId, val] of Object.entries(nextOut)) {
          if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
          const pin = node.pins.find((p) => p.id === pId);
          if (!pin || pin.direction === 'input') continue;
          if (drivenOutputs[node.id][pId] !== val) {
            drivenOutputs[node.id][pId] = val;
            workingStates[node.id][pId] = val;
            changed = true;
            syncAllNets();
          }
        }
      }
    }

    // 2. Synchronous edge-triggered pass (sample settled inputs first, then commit)
    const stagedEdges: Array<{ nodeId: string; updates: Record<string, number> }> = [];
    for (const node of nodes) {
      const edgeUpdates = computePhase3ClockEdge(
        node,
        workingStates[node.id],
        workingInternal[node.id],
        requirePower,
      );
      if (edgeUpdates) {
        stagedEdges.push({ nodeId: node.id, updates: edgeUpdates });
      }
    }

    if (stagedEdges.length > 0) {
      for (const { nodeId, updates } of stagedEdges) {
        const node = nodeMap.get(nodeId)!;
        for (const [k, v] of Object.entries(updates)) {
          if (workingInternal[nodeId][k] !== v) {
            workingInternal[nodeId][k] = v;
            changed = true;
          }
        }
        // Immediately reflect latched Q outputs into drivenOutputs for next delta cycle
        const afterEdge = evaluatePhase3Combinational(
          node,
          workingStates[nodeId],
          workingInternal[nodeId],
          workingBus[nodeId],
          requirePower,
        );
        if (afterEdge) {
          for (const [pId, val] of Object.entries(afterEdge.outputs)) {
            const pin = node.pins.find((p) => p.id === pId);
            if (!pin || pin.direction === 'input') continue;
            if (drivenOutputs[nodeId][pId] !== val) {
              drivenOutputs[nodeId][pId] = val;
              workingStates[nodeId][pId] = val;
              changed = true;
            }
          }
        }
      }
      syncAllNets();
    }

    if (!changed) {
      break;
    }

    if (iter === MAX_PROPAGATION_DEPTH) {
      oscillationDetected = true;
    }
  }

  syncAllNets();

  // Merge output values cleanly into nodeStates for visual display
  const finalStates: Record<string, Record<string, LogicValue>> = {};
  for (const node of nodes) {
    const merged: Record<string, LogicValue> = { ...workingStates[node.id] };
    for (const pin of node.pins) {
      if (pin.direction === 'output') {
        merged[pin.id] = drivenOutputs[node.id][pin.id] ?? 'Z';
      } else if (pin.direction === 'bidirectional') {
        const driven = drivenOutputs[node.id][pin.id];
        merged[pin.id] = driven !== undefined && driven !== 'Z'
          ? driven
          : workingStates[node.id][pin.id] ?? 'Z';
      }
    }
    finalStates[node.id] = merged;
  }

  const wireValues: Record<string, LogicValue> = {};
  const wireBusValues: Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]> = {};
  for (const wire of wires) {
    const netIdx = pinToNetIndex.get(pinKey(wire.fromNodeId, wire.fromPinId));
    if (netIdx !== undefined) {
      wireValues[wire.id] = resolveNetValue(nets[netIdx], nodeMap, drivenOutputs);
      for (const ref of nets[netIdx]) {
        const tuple = drivenBus[ref.nodeId]?.[ref.pinId];
        if (tuple) {
          wireBusValues[wire.id] = [...tuple];
          break;
        }
      }
    } else {
      wireValues[wire.id] = 'Z';
    }
  }

  return {
    nodeStates: finalStates,
    internalStates: workingInternal,
    busStates: workingBus,
    wireValues,
    wireBusValues,
    oscillationDetected,
    iterations,
  };
}
