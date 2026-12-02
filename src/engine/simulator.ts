import type {
  CircuitNode,
  CircuitWire,
  ErcViolation,
  HazardEvent,
  LogicValue,
  TimingMode,
  TimingViolation,
} from '../types/circuit.ts';
import { computeTransitionDelayNs, getTimingSpec } from '../data/timingSpecs.ts';
import {
  computePhase3ClockEdge,
  evaluatePhase3Combinational,
} from './icEvaluator.ts';
import {
  buildBusContentionViolation,
  resolveNetDrivers,
  type DriverSample,
} from './netResolver.ts';
import {
  checkHoldViolationOnDataChange,
  checkSetupViolationAtEdge,
} from './timingCheck.ts';
import { MAX_WORKER_DELTA_EVENTS, MinHeapEventQueue } from './simWorkerCore.ts';

export const MAX_PROPAGATION_DEPTH = 64;
export const MAX_SUBCIRCUIT_DEPTH = 8;
export const MAX_TIMING_HORIZON_NS = 10_000;

export interface SimulationTickOptions {
  requirePower?: boolean;
  pinOverrides?: Record<string, Record<string, LogicValue>>;
  subDepth?: number;
  timingMode?: TimingMode;
  applyFaults?: boolean;
}

function mergeFaultOverrides(
  nodes: CircuitNode[],
  baseOverrides: Record<string, Record<string, LogicValue>> | undefined,
  applyFaults: boolean,
): Record<string, Record<string, LogicValue>> | undefined {
  if (!applyFaults) return baseOverrides;
  let merged: Record<string, Record<string, LogicValue>> | undefined = baseOverrides
    ? { ...baseOverrides }
    : undefined;
  for (const node of nodes) {
    if (!node.pinFaults) continue;
    for (const [pinId, fault] of Object.entries(node.pinFaults)) {
      if (!merged) merged = {};
      if (!merged[node.id]) merged[node.id] = {};
      else if (merged[node.id] === baseOverrides?.[node.id]) {
        merged[node.id] = { ...merged[node.id] };
      }
      if (merged[node.id][pinId] === undefined) {
        merged[node.id][pinId] = fault === 'SA0' ? 0 : fault === 'SA1' ? 1 : 'Z';
      }
    }
  }
  return merged;
}

export interface SimulationTickResult {
  nodeStates: Record<string, Record<string, LogicValue>>;
  internalStates: Record<string, Record<string, number>>;
  busStates: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>>;
  wireValues: Record<string, LogicValue>;
  wireBusValues: Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>;
  oscillationDetected: boolean;
  iterations: number;
  ercViolations: ErcViolation[];
  timingViolations: TimingViolation[];
  hazardEvents: HazardEvent[];
  criticalPathNs: number;
}

interface NetPinRef {
  nodeId: string;
  pinId: string;
}

interface TimelineSample {
  t: number;
  val: LogicValue;
}

function pinKey(nodeId: string, pinId: string): string {
  return `${nodeId}:${pinId}`;
}

function isWeakPull(node: CircuitNode): boolean {
  return node.type === 'PULL_UP' || node.type === 'PULL_DOWN';
}

function isPrimarySource(node: CircuitNode): boolean {
  return (
    node.type === 'VCC' ||
    node.type === 'GND' ||
    node.type === 'PULL_UP' ||
    node.type === 'PULL_DOWN' ||
    node.type === 'SWITCH' ||
    node.type === 'PUSH_BTN' ||
    node.type === 'CLK' ||
    node.type === 'DIP_SW4'
  );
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
  wireIdsByNet: Map<number, string[]>;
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

  const wireIdsByNet = new Map<number, string[]>();
  for (const w of wires) {
    const idx = pinToNetIndex.get(pinKey(w.fromNodeId, w.fromPinId));
    if (idx === undefined) continue;
    if (!wireIdsByNet.has(idx)) wireIdsByNet.set(idx, []);
    wireIdsByNet.get(idx)!.push(w.id);
  }

  return { nets, pinToNetIndex, wireIdsByNet };
}

function resolveNetValueWithErc(
  net: NetPinRef[],
  nodeMap: Map<string, CircuitNode>,
  drivenOutputs: Record<string, Record<string, LogicValue>>,
) {
  const drivers: DriverSample[] = [];

  for (const ref of net) {
    const node = nodeMap.get(ref.nodeId);
    if (!node) continue;
    const pin = node.pins.find((p) => p.id === ref.pinId);
    if (!pin || pin.direction === 'input') continue;

    if (pin.direction === 'power' && node.type !== 'VCC' && node.type !== 'GND' && !isWeakPull(node)) {
      continue;
    }

    drivers.push({
      nodeId: ref.nodeId,
      pinId: ref.pinId,
      value: drivenOutputs[ref.nodeId]?.[ref.pinId] ?? 'Z',
      weak: isWeakPull(node),
    });
  }

  return resolveNetDrivers(drivers);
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

function initializeWorkingGraph(
  nodes: CircuitNode[],
  pinOverrides?: Record<string, Record<string, LogicValue>>,
) {
  const workingStates: Record<string, Record<string, LogicValue>> = {};
  const drivenOutputs: Record<string, Record<string, LogicValue>> = {};
  const workingInternal: Record<string, Record<string, number>> = {};
  const preTickInternal: Record<string, Record<string, number>> = {};
  const drivenBus: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>> = {};
  const workingBus: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>> = {};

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

  return {
    workingStates,
    drivenOutputs,
    workingInternal,
    preTickInternal,
    drivenBus,
    workingBus,
  };
}

function finalizeTickResult(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  nets: NetPinRef[][],
  pinToNetIndex: Map<string, number>,
  wireIdsByNet: Map<number, string[]>,
  nodeMap: Map<string, CircuitNode>,
  labelMap: Map<string, string>,
  workingStates: Record<string, Record<string, LogicValue>>,
  drivenOutputs: Record<string, Record<string, LogicValue>>,
  workingInternal: Record<string, Record<string, number>>,
  drivenBus: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>>,
  workingBus: Record<string, Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>>,
  oscillationDetected: boolean,
  iterations: number,
  timingViolations: TimingViolation[],
  hazardEvents: HazardEvent[],
  criticalPathNs: number,
): SimulationTickResult {
  const ercViolations: ErcViolation[] = [];
  for (let netIdx = 0; netIdx < nets.length; netIdx++) {
    const resolved = resolveNetValueWithErc(nets[netIdx], nodeMap, drivenOutputs);
    const violation = buildBusContentionViolation(
      netIdx,
      resolved,
      wireIdsByNet.get(netIdx) ?? [],
      labelMap,
    );
    if (violation) {
      ercViolations.push(violation);
    }
  }

  const finalStates: Record<string, Record<string, LogicValue>> = {};
  for (const node of nodes) {
    const merged: Record<string, LogicValue> = { ...workingStates[node.id] };
    for (const pin of node.pins) {
      if (pin.direction === 'output') {
        merged[pin.id] = drivenOutputs[node.id][pin.id] ?? 'Z';
      } else if (pin.direction === 'bidirectional') {
        const driven = drivenOutputs[node.id][pin.id];
        merged[pin.id] =
          driven !== undefined && driven !== 'Z'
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
      wireValues[wire.id] = resolveNetValueWithErc(
        nets[netIdx],
        nodeMap,
        drivenOutputs,
      ).value;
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
    ercViolations,
    timingViolations,
    hazardEvents,
    criticalPathNs,
  };
}

function runSubCircuitEval(
  node: CircuitNode,
  workingStates: Record<string, Record<string, LogicValue>>,
  preTickInternal: Record<string, Record<string, number>>,
  drivenOutputs: Record<string, Record<string, LogicValue>>,
  workingInternal: Record<string, Record<string, number>>,
  requirePower: boolean,
  subDepth: number,
  timingMode: TimingMode,
): {
  changed: boolean;
  oscillationDetected: boolean;
  outputs: Array<{ pinId: string; val: LogicValue }>;
  timingViolations: TimingViolation[];
} {
  const sub = node.subCircuit!;
  if (subDepth >= MAX_SUBCIRCUIT_DEPTH) {
    return {
      changed: false,
      oscillationDetected: true,
      outputs: [],
      timingViolations: [],
    };
  }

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
    timingMode,
  });

  const nextPackedInternal: Record<string, number> = {};
  for (const [innerId, st] of Object.entries(innerSim.internalStates)) {
    for (const [k, v] of Object.entries(st)) {
      nextPackedInternal[`sub:${innerId}:${k}`] = v;
    }
  }
  workingInternal[node.id] = nextPackedInternal;

  const outputs: Array<{ pinId: string; val: LogicValue }> = [];
  let changed = false;
  for (const port of sub.ports) {
    if (port.direction !== 'output') continue;
    const val = innerSim.nodeStates[port.internalNodeId]?.[port.internalPinId] ?? 'Z';
    outputs.push({ pinId: port.pinId, val });
    if (drivenOutputs[node.id][port.pinId] !== val) {
      changed = true;
    }
  }

  return {
    changed,
    oscillationDetected: innerSim.oscillationDetected,
    outputs,
    timingViolations: innerSim.timingViolations,
  };
}

/**
 * Real-nanosecond discrete-event delta simulation using MinHeapEventQueue ordered by (timeNs, seq).
 * Simulates datasheet t_PLH/t_PHL delays, static-0/static-1 hazards, and flip-flop t_su/t_h races.
 */
function runRealTimingTick(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  requirePower: boolean,
  pinOverrides: Record<string, Record<string, LogicValue>> | undefined,
  subDepth: number,
): SimulationTickResult {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const labelMap = new Map(nodes.map((n) => [n.id, n.label]));
  const { nets, pinToNetIndex, wireIdsByNet } = buildElectricalNets(wires);
  const {
    workingStates,
    drivenOutputs,
    workingInternal,
    preTickInternal,
    drivenBus,
    workingBus,
  } = initializeWorkingGraph(nodes, pinOverrides);

  const eventQueue = new MinHeapEventQueue(MAX_WORKER_DELTA_EVENTS);
  const scheduledVal = new Map<string, LogicValue>();
  const lastPinChangeNs: Record<string, number> = {};
  const activeClockEdges = new Map<string, number>(); // `${nodeId}:${clockPinId}` -> edgeNs
  const timingViolationMap = new Map<string, TimingViolation>();
  const violatedOutputKeys = new Set<string>();
  const pinTimeline = new Map<string, TimelineSample[]>();
  const subLastInputKey = new Map<string, string>();
  const primaryStimulusPins = new Set<string>();

  const recordTimeline = (key: string, t: number, val: LogicValue) => {
    let arr = pinTimeline.get(key);
    if (!arr) {
      arr = [];
      pinTimeline.set(key, arr);
    }
    const last = arr[arr.length - 1];
    if (!last || last.val !== val) {
      if (last && last.t === t) {
        last.val = val;
      } else {
        arr.push({ t, val });
      }
    }
  };

  const enqueueOutput = (timeNs: number, nodeId: string, pinId: string, val: LogicValue) => {
    const key = pinKey(nodeId, pinId);
    if (violatedOutputKeys.has(key)) return;
    const currentEffective = scheduledVal.get(key) ?? drivenOutputs[nodeId]?.[pinId];
    if (currentEffective === val) return;
    scheduledVal.set(key, val);
    eventQueue.push(timeNs, nodeId, pinId, val);
  };

  const markSetupHoldViolation = (
    node: CircuitNode,
    outputPinIds: string[],
    violation: TimingViolation,
    atTimeNs: number,
  ) => {
    timingViolationMap.set(violation.id, violation);
    for (const outPinId of outputPinIds) {
      const k = pinKey(node.id, outPinId);
      violatedOutputKeys.add(k);
      drivenOutputs[node.id][outPinId] = 'X';
      workingStates[node.id][outPinId] = 'X';
      scheduledVal.set(k, 'X');
      recordTimeline(k, atTimeNs, 'X');
    }
  };

  const syncNetsAt = (timeNs: number, recordChanges: boolean): boolean => {
    let changed = false;

    for (const net of nets) {
      const resolved = resolveNetValueWithErc(net, nodeMap, drivenOutputs).value;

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
        if (!node || !pin) continue;

        const acceptsNetInput =
          pin.direction === 'input' ||
          pin.direction === 'bidirectional' ||
          (pin.direction === 'power' &&
            node.type !== 'VCC' &&
            node.type !== 'GND' &&
            !isWeakPull(node));

        const key = pinKey(ref.nodeId, ref.pinId);
        if (
          acceptsNetInput &&
          pinOverrides?.[ref.nodeId]?.[ref.pinId] === undefined &&
          workingStates[ref.nodeId][ref.pinId] !== resolved
        ) {
          workingStates[ref.nodeId][ref.pinId] = resolved;
          changed = true;
          recordTimeline(key, timeNs, resolved);

          if (recordChanges) {
            lastPinChangeNs[key] = timeNs;
            const spec = getTimingSpec(node.type);
            if (spec.clockDataGroups) {
              for (const group of spec.clockDataGroups) {
                const edgeNs = activeClockEdges.get(pinKey(node.id, group.clockPinId));
                if (edgeNs === undefined) continue;
                const holdViolation = checkHoldViolationOnDataChange(
                  node,
                  group,
                  ref.pinId,
                  timeNs,
                  edgeNs,
                  workingStates[node.id],
                );
                if (holdViolation) {
                  markSetupHoldViolation(node, group.outputPinIds, holdViolation, timeNs);
                }
              }
            }
          }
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
            if (recordChanges) {
              lastPinChangeNs[pinKey(node.id, pin.id)] = timeNs;
            }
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

  // Seed initial timeline baseline for outputs
  for (const node of nodes) {
    for (const pin of node.pins) {
      if (pin.direction === 'output' || pin.direction === 'bidirectional') {
        const k = pinKey(node.id, pin.id);
        recordTimeline(k, 0, drivenOutputs[node.id][pin.id] ?? 'Z');
      }
    }
  }

  // Initial combinational steady-state pull + primary source stimulus detection
  syncNetsAt(0, false);

  for (const node of nodes) {
    if (!isPrimarySource(node)) continue;
    const nextOut = evaluateBaseOutputs(node, workingStates);
    for (const [pId, val] of Object.entries(nextOut)) {
      if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
      const prev = drivenOutputs[node.id][pId];
      if (prev !== val) {
        const key = pinKey(node.id, pId);
        // Active transition on CLOCK or already-settled switch toggles at t = 0ns
        if (node.type === 'CLK' || node.state?.[pId] !== undefined) {
          primaryStimulusPins.add(key);
        }
        enqueueOutput(0, node.id, pId, val);
      }
    }
  }

  // Seed initial uninitialized combinational gates cleanly
  for (const node of nodes) {
    if (isPrimarySource(node)) continue;
    if ((node.type === 'SUB_CIRCUIT' || node.subCircuit) && node.subCircuit) {
      const subRes = runSubCircuitEval(
        node,
        workingStates,
        preTickInternal,
        drivenOutputs,
        workingInternal,
        requirePower,
        subDepth,
        'real',
      );
      for (const { pinId, val } of subRes.outputs) {
        if (drivenOutputs[node.id][pinId] !== val) {
          enqueueOutput(0, node.id, pinId, val);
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
      for (const [pId, val] of Object.entries(p3.outputs)) {
        if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
        const pin = node.pins.find((p) => p.id === pId);
        if (!pin || pin.direction === 'input') continue;
        if (drivenOutputs[node.id][pId] !== val) {
          const delay = computeTransitionDelayNs(node.type, val);
          enqueueOutput(delay, node.id, pId, val);
        }
      }
    } else {
      const nextOut = evaluateBaseOutputs(node, workingStates);
      for (const [pId, val] of Object.entries(nextOut)) {
        if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
        const pin = node.pins.find((p) => p.id === pId);
        if (!pin || pin.direction === 'input') continue;
        if (drivenOutputs[node.id][pId] !== val) {
          const delay = computeTransitionDelayNs(node.type, val);
          enqueueOutput(delay, node.id, pId, val);
        }
      }
    }
  }

  let criticalPathNs = 0;
  let iterations = 0;
  let oscillationDetected = false;

  while (eventQueue.size > 0) {
    const currentTimeNs = eventQueue.peekTimeNs();
    if (currentTimeNs === undefined) break;

    if (currentTimeNs > MAX_TIMING_HORIZON_NS || eventQueue.overflowed) {
      oscillationDetected = true;
      break;
    }

    iterations += 1;
    if (iterations > MAX_WORKER_DELTA_EVENTS) {
      oscillationDetected = true;
      break;
    }

    // Pop all events occurring at the exact currentTimeNs timestamp slice
    let anyDrivenAtSlice = false;
    while (eventQueue.peekTimeNs() === currentTimeNs) {
      const evt = eventQueue.pop()!;
      const k = pinKey(evt.nodeId, evt.pinId);
      if (violatedOutputKeys.has(k)) continue;
      if (drivenOutputs[evt.nodeId]?.[evt.pinId] !== evt.value) {
        drivenOutputs[evt.nodeId][evt.pinId] = evt.value;
        workingStates[evt.nodeId][evt.pinId] = evt.value;
        recordTimeline(k, currentTimeNs, evt.value);
        if (currentTimeNs > 0 || primaryStimulusPins.has(k)) {
          lastPinChangeNs[k] = currentTimeNs;
        }
        criticalPathNs = Math.max(criticalPathNs, currentTimeNs);
        anyDrivenAtSlice = true;
      }
    }

    if (anyDrivenAtSlice) {
      syncNetsAt(currentTimeNs, true);
    }

    // Re-evaluate combinational targets after current slice settles onto wires
    for (const node of nodes) {
      if (isPrimarySource(node)) continue;

      if ((node.type === 'SUB_CIRCUIT' || node.subCircuit) && node.subCircuit) {
        const sub = node.subCircuit;
        const inputKey = sub.ports
          .filter((p) => p.direction === 'input')
          .map((p) => `${p.pinId}=${String(workingStates[node.id]?.[p.pinId] ?? 'Z')}`)
          .join('|');
        if (subLastInputKey.get(node.id) !== inputKey) {
          subLastInputKey.set(node.id, inputKey);
          const subRes = runSubCircuitEval(
            node,
            workingStates,
            preTickInternal,
            drivenOutputs,
            workingInternal,
            requirePower,
            subDepth,
            'real',
          );
          if (subRes.oscillationDetected) oscillationDetected = true;
          for (const tv of subRes.timingViolations) {
            timingViolationMap.set(tv.id, tv);
          }
          for (const { pinId, val } of subRes.outputs) {
            enqueueOutput(currentTimeNs, node.id, pinId, val);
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
              syncNetsAt(currentTimeNs, true);
            }
          }
        }
        for (const [pId, val] of Object.entries(p3.outputs)) {
          if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
          const pin = node.pins.find((p) => p.id === pId);
          if (!pin) continue;
          if (pin.direction === 'input') {
            if (workingStates[node.id][pId] !== val) {
              workingStates[node.id][pId] = val;
            }
            continue;
          }
          const delay = computeTransitionDelayNs(node.type, val);
          enqueueOutput(currentTimeNs + delay, node.id, pId, val);
        }
      } else {
        const nextOut = evaluateBaseOutputs(node, workingStates);
        for (const [pId, val] of Object.entries(nextOut)) {
          if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
          const pin = node.pins.find((p) => p.id === pId);
          if (!pin || pin.direction === 'input') continue;
          const delay = computeTransitionDelayNs(node.type, val);
          enqueueOutput(currentTimeNs + delay, node.id, pId, val);
        }
      }
    }

    // Evaluate active clock edges and Setup time (t_su) at currentTimeNs
    for (const node of nodes) {
      const edgeUpdates = computePhase3ClockEdge(
        node,
        workingStates[node.id],
        workingInternal[node.id],
        requirePower,
      );
      if (!edgeUpdates) continue;

      const spec = getTimingSpec(node.type);
      let hadSetupViolation = false;

      if (spec.clockDataGroups) {
        for (const group of spec.clockDataGroups) {
          const prevKey =
            group.clockPinId === '1CLK'
              ? 'prevClk1'
              : group.clockPinId === '2CLK'
                ? 'prevClk2'
                : group.clockPinId === 'UP'
                  ? 'prevUp'
                  : group.clockPinId === 'DN'
                    ? 'prevDn'
                    : group.clockPinId === 'CKA'
                      ? 'prevCka'
                      : group.clockPinId === 'CKB'
                        ? 'prevCkb'
                        : 'prevClk';

          const prevClkVal = workingInternal[node.id][prevKey] ?? (group.clockPinId === 'UP' || group.clockPinId === 'DN' ? 1 : 0);
          const curClkVal = workingStates[node.id]?.[group.clockPinId] === 1 ? 1 : 0;
          const isActiveEdge =
            group.edge === 'rising'
              ? prevClkVal === 0 && curClkVal === 1
              : prevClkVal === 1 && curClkVal === 0;

          if (!isActiveEdge) continue;

          activeClockEdges.set(pinKey(node.id, group.clockPinId), currentTimeNs);
          const suViolation = checkSetupViolationAtEdge(
            node,
            group,
            currentTimeNs,
            workingStates[node.id],
            lastPinChangeNs,
          );
          if (suViolation) {
            hadSetupViolation = true;
            markSetupHoldViolation(node, group.outputPinIds, suViolation, currentTimeNs);
          }
        }
      }

      for (const [k, v] of Object.entries(edgeUpdates)) {
        if (hadSetupViolation && !k.startsWith('prev')) continue;
        workingInternal[node.id][k] = v;
      }

      if (!hadSetupViolation) {
        const afterEdge = evaluatePhase3Combinational(
          node,
          workingStates[node.id],
          workingInternal[node.id],
          workingBus[node.id],
          requirePower,
        );
        if (afterEdge) {
          for (const [pId, val] of Object.entries(afterEdge.outputs)) {
            if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
            const pin = node.pins.find((p) => p.id === pId);
            if (!pin || pin.direction === 'input') continue;
            const delay = computeTransitionDelayNs(node.type, val);
            enqueueOutput(currentTimeNs + delay, node.id, pId, val);
          }
        }
      }
    }
  }

  syncNetsAt(criticalPathNs, false);

  // Detect Static-0 / Static-1 glitches inside pinTimeline
  const hazardEvents: HazardEvent[] = [];
  for (const [key, samples] of pinTimeline.entries()) {
    if (samples.length < 3) continue;
    const first = samples[0];
    const last = samples[samples.length - 1];
    if ((first.val === 0 || first.val === 1) && first.val === last.val) {
      for (let i = 1; i < samples.length - 1; i++) {
        const glitch = samples[i];
        const nextSample = samples[i + 1];
        if (
          glitch.val !== first.val &&
          (glitch.val === 0 || glitch.val === 1) &&
          nextSample.t > glitch.t
        ) {
          const [nodeId, pinId] = key.split(':');
          hazardEvents.push({
            nodeId,
            pinId,
            kind: first.val === 1 ? 'static-1' : 'static-0',
            startNs: glitch.t,
            endNs: nextSample.t,
          });
          break;
        }
      }
    }
  }

  return finalizeTickResult(
    nodes,
    wires,
    nets,
    pinToNetIndex,
    wireIdsByNet,
    nodeMap,
    labelMap,
    workingStates,
    drivenOutputs,
    workingInternal,
    drivenBus,
    workingBus,
    oscillationDetected || eventQueue.overflowed,
    iterations,
    Array.from(timingViolationMap.values()),
    hazardEvents,
    criticalPathNs,
  );
}

/**
 * Runs 4-state signal propagation (0 / 1 / Z / X) across basic gates, 74xx DIP ICs,
 * sequential edge-triggered flip-flops/counters, displays, and 4-bit buses.
 * Defaults to zero-delay ('ideal') LAB evaluation; 'real' enables datasheet ns timing physics.
 */
export function runSimulationTick(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: SimulationTickOptions = {},
): SimulationTickResult {
  const requirePower = Boolean(options.requirePower);
  const applyFaults = Boolean(options.applyFaults);
  const pinOverrides = mergeFaultOverrides(nodes, options.pinOverrides, applyFaults);
  const subDepth = options.subDepth ?? 0;
  const timingMode: TimingMode = options.timingMode ?? 'ideal';

  if (timingMode === 'real') {
    return runRealTimingTick(nodes, wires, requirePower, pinOverrides, subDepth);
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const labelMap = new Map(nodes.map((n) => [n.id, n.label]));
  const { nets, pinToNetIndex, wireIdsByNet } = buildElectricalNets(wires);
  const {
    workingStates,
    drivenOutputs,
    workingInternal,
    preTickInternal,
    drivenBus,
    workingBus,
  } = initializeWorkingGraph(nodes, pinOverrides);
  const subLastInputKey = new Map<string, string>();

  const syncAllNets = (): boolean => {
    let changed = false;

    for (const net of nets) {
      const resolved = resolveNetValueWithErc(net, nodeMap, drivenOutputs).value;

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

        if (
          acceptsNetInput &&
          pinOverrides?.[ref.nodeId]?.[ref.pinId] === undefined &&
          workingStates[ref.nodeId][ref.pinId] !== resolved
        ) {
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

    for (const node of nodes) {
      if ((node.type === 'SUB_CIRCUIT' || node.subCircuit) && node.subCircuit) {
        const sub = node.subCircuit;
        const inputKey = sub.ports
          .filter((p) => p.direction === 'input')
          .map((p) => `${p.pinId}=${String(workingStates[node.id]?.[p.pinId] ?? 'Z')}`)
          .join('|');

        if (subLastInputKey.get(node.id) !== inputKey) {
          subLastInputKey.set(node.id, inputKey);
          const subRes = runSubCircuitEval(
            node,
            workingStates,
            preTickInternal,
            drivenOutputs,
            workingInternal,
            requirePower,
            subDepth,
            'ideal',
          );
          if (subRes.oscillationDetected) oscillationDetected = true;
          for (const { pinId, val } of subRes.outputs) {
            if (drivenOutputs[node.id][pinId] !== val) {
              drivenOutputs[node.id][pinId] = val;
              workingStates[node.id][pinId] = val;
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
          if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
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
        const afterEdge = evaluatePhase3Combinational(
          node,
          workingStates[nodeId],
          workingInternal[nodeId],
          workingBus[nodeId],
          requirePower,
        );
        if (afterEdge) {
          for (const [pId, val] of Object.entries(afterEdge.outputs)) {
            if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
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

    if (!changed) break;
    if (iter === MAX_PROPAGATION_DEPTH) oscillationDetected = true;
  }

  syncAllNets();

  return finalizeTickResult(
    nodes,
    wires,
    nets,
    pinToNetIndex,
    wireIdsByNet,
    nodeMap,
    labelMap,
    workingStates,
    drivenOutputs,
    workingInternal,
    drivenBus,
    workingBus,
    oscillationDetected,
    iterations,
    [],
    [],
    0,
  );
}
