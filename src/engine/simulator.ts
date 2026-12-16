import { getPinBusWidth, MAX_SUBCIRCUIT_DEPTH } from '../types/circuit.ts';
import type {
  AnalogNodeTelemetry,
  AnalogSolveSummary,
  Bus4,
  CircuitNode,
  CircuitWire,
  ErcViolation,
  HazardEvent,
  IntegrationMethod,
  LogicThresholdFamily,
  LogicValue,
  PinDefinition,
  SubCircuitPortMapping,
  TimingMode,
  TimingViolation,
} from '../types/circuit.ts';
import {
  createAnalogPersistentState,
  solveAnalogNetwork,
  type AnalogPersistentState,
} from './analogMna.ts';
import {
  classifyMixedSignalNets,
  convertAnalogVoltageToLogic,
  hasAnalogOrMixedSignalContent,
  HYBRID_PRIMITIVE_TYPES,
  isAnalogComponentType,
} from './mixedSignalBridge.ts';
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
import {
  buildFanoutAdjacency,
  EventDrivenScheduler,
  MAX_DELTA_STEPS_PER_TICK,
  type FanoutAdjacency,
} from './scheduler.ts';

export { MAX_SUBCIRCUIT_DEPTH };
export const MAX_PROPAGATION_DEPTH = MAX_DELTA_STEPS_PER_TICK;
export const MAX_TIMING_HORIZON_NS = 10_000;

const SEQUENTIAL_NODE_TYPES = new Set([
  'D_FF',
  'JK_FF',
  'T_FF',
  '74LS73N',
  '74LS74',
  '74LS90',
  '74LS93',
  '74LS161',
  '74LS193',
  '74LS194',
  'RAM_LUT',
  '4013',
  '4017',
]);

const BASE_NODE_TYPES = new Set([
  'VCC',
  'GND',
  'PULL_UP',
  'PULL_DOWN',
  'SWITCH',
  'PUSH_BTN',
  'CLK',
  'DIP_SW4',
  'PROBE',
  'LED_BAR4',
  'BUFFER',
  'NOT',
  'TRI_BUF',
  'AND',
  'AND3',
  'AND4',
  'NAND',
  'NAND3',
  'NAND4',
  'OR',
  'OR3',
  'OR4',
  'NOR',
  'NOR3',
  'NOR4',
  'XOR',
  'XOR3',
  'XNOR',
  'XNOR3',
]);

export interface CompiledNet {
  drivers: Array<{ nodeId: string; pinId: string; weak: boolean }>;
  consumers: Array<{ nodeId: string; pinId: string; isBusInput: boolean }>;
}

export interface CompiledNetlistTopology {
  nets: NetPinRef[][];
  compiledNets: CompiledNet[];
  pinToNetIndex: Map<string, number>;
  wireIdsByNet: Map<number, string[]>;
  fanout: FanoutAdjacency;
  pinDefMap: Map<string, PinDefinition>;
  wireNetIdx: number[];
  topologicalNodeIds: string[] | null;
}

const FAST_BATCH_NODE_TYPES = new Set([
  'CLK',
  'SWITCH',
  'PUSH_BTN',
  'NOT',
  'BUFFER',
  'TRI_BUF',
  'AND',
  'AND3',
  'AND4',
  'NAND',
  'NAND3',
  'NAND4',
  'OR',
  'OR3',
  'OR4',
  'NOR',
  'NOR3',
  'NOR4',
  'XOR',
  'XOR3',
  'XNOR',
  'XNOR3',
]);

function buildTopologicalNodeOrder(
  nodes: CircuitNode[],
  compiledNets: CompiledNet[],
): string[] | null {
  const dependents = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();
  for (const node of nodes) {
    dependents.set(node.id, new Set());
    indegree.set(node.id, 0);
  }

  for (const net of compiledNets) {
    const drivers = new Set(net.drivers.map((driver) => driver.nodeId));
    for (const consumer of net.consumers) {
      for (const driverId of drivers) {
        const next = dependents.get(driverId);
        if (!next || !indegree.has(consumer.nodeId) || next.has(consumer.nodeId)) continue;
        next.add(consumer.nodeId);
        indegree.set(consumer.nodeId, (indegree.get(consumer.nodeId) ?? 0) + 1);
      }
    }
  }

  const ready: string[] = [];
  for (const node of nodes) {
    if (indegree.get(node.id) === 0) ready.push(node.id);
  }

  const ordered: string[] = [];
  for (let cursor = 0; cursor < ready.length; cursor++) {
    const nodeId = ready[cursor];
    ordered.push(nodeId);
    for (const dependentId of dependents.get(nodeId) ?? []) {
      const nextIndegree = (indegree.get(dependentId) ?? 0) - 1;
      indegree.set(dependentId, nextIndegree);
      if (nextIndegree === 0) ready.push(dependentId);
    }
  }

  return ordered.length === nodes.length ? ordered : null;
}

export interface SimulationTickOptions {
  requirePower?: boolean;
  pinOverrides?: Record<string, Record<string, LogicValue>>;
  busPinOverrides?: Record<string, Record<string, Bus4>>;
  subDepth?: number;
  timingMode?: TimingMode;
  applyFaults?: boolean;
  compiledTopology?: CompiledNetlistTopology;
  seedNodeIds?: string[];
  skipWireValues?: boolean;
  analogPersistentState?: AnalogPersistentState;
  analogDtSec?: number;
  analogSubsteps?: number;
  integrationMethod?: IntegrationMethod;
  thresholdFamily?: LogicThresholdFamily;
  acSweep?: boolean;
  acFreqStartHz?: number;
  acFreqStopHz?: number;
  acPointsPerDecade?: number;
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
  busStates: Record<string, Record<string, Bus4>>;
  wireValues: Record<string, LogicValue>;
  wireBusValues: Record<string, Bus4>;
  oscillationDetected: boolean;
  oscillatingNodeIds: string[];
  oscillatingWireIds: string[];
  deltaCount: number;
  iterations: number;
  ercViolations: ErcViolation[];
  timingViolations: TimingViolation[];
  hazardEvents: HazardEvent[];
  criticalPathNs: number;
  analogResult?: AnalogSolveSummary;
  analogNodeTelemetry?: Record<string, AnalogNodeTelemetry>;
  analogWireVoltages?: Record<string, number>;
  analogWireCurrents?: Record<string, number>;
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

/**
 * Zero-allocation fast evaluator for standard 1-output primitive gates (NOT, BUFFER,
 * 2/3/4-input AND/NAND/OR/NOR/XOR/XNOR, TRI_BUF). Returns undefined for multi-pin/source nodes.
 */
function evalSinglePinBaseGateValue(
  node: CircuitNode,
  st: Record<string, LogicValue>,
): LogicValue | undefined {
  switch (node.type) {
    case 'NOT': {
      const a = st.A ?? 'Z';
      return a === 0 ? 1 : a === 1 ? 0 : 'X';
    }
    case 'BUFFER': {
      const a = st.A ?? 'Z';
      return a === 0 || a === 1 ? a : 'X';
    }
    case 'TRI_BUF': {
      const a = st.A ?? 'Z';
      const oe = st.OE ?? 'Z';
      if (oe === 0 || oe === 'Z') return 'Z';
      if (oe === 'X') return 'X';
      return a === 0 || a === 1 ? a : 'X';
    }
    case 'AND': {
      const a = st.A ?? 'Z';
      const b = st.B ?? 'Z';
      return a === 0 || b === 0 ? 0 : a === 'X' || a === 'Z' || b === 'X' || b === 'Z' ? 'X' : 1;
    }
    case 'NAND': {
      const a = st.A ?? 'Z';
      const b = st.B ?? 'Z';
      if (a === 0 || b === 0) return 1;
      if (a === 'X' || a === 'Z' || b === 'X' || b === 'Z') return 'X';
      return 0;
    }
    case 'OR': {
      const a = st.A ?? 'Z';
      const b = st.B ?? 'Z';
      return a === 1 || b === 1 ? 1 : a === 'X' || a === 'Z' || b === 'X' || b === 'Z' ? 'X' : 0;
    }
    case 'NOR': {
      const a = st.A ?? 'Z';
      const b = st.B ?? 'Z';
      if (a === 1 || b === 1) return 0;
      if (a === 'X' || a === 'Z' || b === 'X' || b === 'Z') return 'X';
      return 1;
    }
    case 'XOR': {
      const a = st.A ?? 'Z';
      const b = st.B ?? 'Z';
      return a === 'X' || a === 'Z' || b === 'X' || b === 'Z' ? 'X' : a !== b ? 1 : 0;
    }
    case 'XNOR': {
      const a = st.A ?? 'Z';
      const b = st.B ?? 'Z';
      return a === 'X' || a === 'Z' || b === 'X' || b === 'Z' ? 'X' : a === b ? 1 : 0;
    }
    default:
      return undefined;
  }
}

function getFastSingleOutputPinId(type: string): string | null {
  switch (type) {
    case 'NOT':
    case 'BUFFER':
    case 'TRI_BUF':
    case 'AND':
    case 'NAND':
    case 'OR':
    case 'NOR':
    case 'XOR':
    case 'XNOR':
      return 'Y';
    case 'CLK':
      return 'CLK';
    case 'SWITCH':
    case 'PUSH_BTN':
      return 'OUT';
    default:
      return null;
  }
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

/**
 * Pre-compiles static netlist topology (nets, fanout adjacency, O(1) pin lookup)
 * so high-frequency 1 kHz batched ticks never re-run graph BFS on unchanged wires.
 */
export function compileNetlistTopology(
  nodes: CircuitNode[],
  wires: CircuitWire[],
): CompiledNetlistTopology {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const pinDefMap = new Map<string, PinDefinition>();
  for (const node of nodes) {
    for (const pin of node.pins) {
      pinDefMap.set(pinKey(node.id, pin.id), pin);
    }
  }
  const { nets, pinToNetIndex, wireIdsByNet } = buildElectricalNets(wires);
  const fanout = buildFanoutAdjacency(nets, nodeMap, pinToNetIndex);
  const wireNetIdx = wires.map(
    (w) => pinToNetIndex.get(pinKey(w.fromNodeId, w.fromPinId)) ?? -1,
  );

  const compiledNets: CompiledNet[] = nets.map((net) => {
    const drivers: CompiledNet['drivers'] = [];
    const consumers: CompiledNet['consumers'] = [];
    for (const ref of net) {
      const node = nodeMap.get(ref.nodeId);
      const pin = pinDefMap.get(pinKey(ref.nodeId, ref.pinId));
      if (!node || !pin) continue;

      const weak = isWeakPull(node);
      if (
        !isAnalogComponentType(node.type) &&
        pin.direction !== 'input' &&
        !(pin.direction === 'power' && node.type !== 'VCC' && node.type !== 'GND' && !weak)
      ) {
        drivers.push({ nodeId: ref.nodeId, pinId: ref.pinId, weak });
      }

      const acceptsNetInput =
        pin.direction === 'input' ||
        pin.direction === 'bidirectional' ||
        (pin.direction === 'power' && node.type !== 'VCC' && node.type !== 'GND' && !weak);
      if (acceptsNetInput) {
        consumers.push({
          nodeId: ref.nodeId,
          pinId: ref.pinId,
          isBusInput: pin.direction === 'input' && getPinBusWidth(node.type, pin) === 4,
        });
      }
    }
    return { drivers, consumers };
  });
  const topologicalNodeIds = buildTopologicalNodeOrder(nodes, compiledNets);

  return {
    nets,
    compiledNets,
    pinToNetIndex,
    wireIdsByNet,
    fanout,
    pinDefMap,
    wireNetIdx,
    topologicalNodeIds,
  };
}

function resolveNetValueWithErc(
  net: NetPinRef[],
  nodeMap: Map<string, CircuitNode>,
  drivenOutputs: Record<string, Record<string, LogicValue>>,
  pinDefMap?: Map<string, PinDefinition>,
) {
  const drivers: DriverSample[] = [];

  for (const ref of net) {
    const node = nodeMap.get(ref.nodeId);
    if (!node || isAnalogComponentType(node.type)) continue;
    const pin = pinDefMap
      ? pinDefMap.get(pinKey(ref.nodeId, ref.pinId))
      : node.pins.find((p) => p.id === ref.pinId);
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
  a: Bus4 | undefined,
  b: Bus4 | undefined,
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

const FLOATING_BUS: Bus4 = ['Z', 'Z', 'Z', 'Z'];

function collectBusStates(
  nodes: CircuitNode[],
  drivenBus: Record<string, Record<string, Bus4>>,
  workingBus: Record<string, Record<string, Bus4>>,
): Record<string, Record<string, Bus4>> {
  const states: Record<string, Record<string, Bus4>> = {};
  for (const node of nodes) {
    states[node.id] = {
      ...workingBus[node.id],
      ...drivenBus[node.id],
    };
  }
  return states;
}

function getSubCircuitPortBusWidth(
  node: CircuitNode,
  port: SubCircuitPortMapping,
): 4 | undefined {
  if (port.busWidth === 4) return 4;
  const shellPin = node.pins.find((pin) => pin.id === port.pinId);
  if (shellPin && getPinBusWidth(node.type, shellPin) === 4) return 4;
  const innerNode = node.subCircuit?.nodes.find((inner) => inner.id === port.internalNodeId);
  const innerPin = innerNode?.pins.find((pin) => pin.id === port.internalPinId);
  return innerNode && innerPin ? getPinBusWidth(innerNode.type, innerPin) : undefined;
}

function buildSubCircuitInputKey(
  node: CircuitNode,
  workingStates: Record<string, Record<string, LogicValue>>,
  workingBus: Record<string, Record<string, Bus4>>,
): string {
  return (node.subCircuit?.ports ?? [])
    .filter((port) => port.direction === 'input')
    .map((port) => {
      const scalar = String(workingStates[node.id]?.[port.pinId] ?? 'Z');
      const bus =
        getSubCircuitPortBusWidth(node, port) === 4
          ? `[${(workingBus[node.id]?.[port.pinId] ?? FLOATING_BUS).join(',')}]`
          : '';
      return `${port.pinId}=${scalar}${bus}`;
    })
    .join('|');
}

function initializeWorkingGraph(
  nodes: CircuitNode[],
  pinOverrides?: Record<string, Record<string, LogicValue>>,
  busPinOverrides?: Record<string, Record<string, Bus4>>,
) {
  const workingStates: Record<string, Record<string, LogicValue>> = {};
  const drivenOutputs: Record<string, Record<string, LogicValue>> = {};
  const workingInternal: Record<string, Record<string, number>> = {};
  const preTickInternal: Record<string, Record<string, number>> = {};
  const drivenBus: Record<string, Record<string, Bus4>> = {};
  const workingBus: Record<string, Record<string, Bus4>> = {};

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
      } else if (isAnalogComponentType(node.type)) {
        initialIn[pin.id] = prev ?? 'Z';
        initialOut[pin.id] = 'Z';
      } else {
        let fallbackOut: LogicValue = 0;
        if (node.type === 'SWITCH' || node.type === 'PUSH_BTN') {
          fallbackOut = node.switchValue ?? 0;
        } else if (node.type === 'DIP_SW4') {
          const bitIdx = Number(pin.id.slice(1));
          fallbackOut = node.dipValues?.[bitIdx] ?? 0;
        }
        initialIn[pin.id] = prev ?? fallbackOut;
        initialOut[pin.id] = prev ?? fallbackOut;
      }
    }
    workingStates[node.id] = initialIn;
    drivenOutputs[node.id] = initialOut;
    workingInternal[node.id] = { ...(node.internalState ?? {}) };
    preTickInternal[node.id] = { ...(node.internalState ?? {}) };
    drivenBus[node.id] = {};
    workingBus[node.id] = {};
    for (const pin of node.pins) {
      if (getPinBusWidth(node.type, pin) !== 4) continue;
      const tuple = busPinOverrides?.[node.id]?.[pin.id] ?? node.busState?.[pin.id];
      if (!tuple) continue;
      if (pin.direction === 'output') {
        drivenBus[node.id][pin.id] = [...tuple];
      } else if (pin.direction === 'input') {
        workingBus[node.id][pin.id] = [...tuple];
      }
    }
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
  drivenBus: Record<string, Record<string, Bus4>>,
  workingBus: Record<string, Record<string, Bus4>>,
  oscillationDetected: boolean,
  iterations: number,
  timingViolations: TimingViolation[],
  hazardEvents: HazardEvent[],
  criticalPathNs: number,
  oscillatingNodeIds: string[] = [],
  oscillatingWireIds: string[] = [],
  deltaCount = iterations,
  pinDefMap?: Map<string, PinDefinition>,
  wireNetIdx?: number[],
): SimulationTickResult {
  const ercViolations: ErcViolation[] = [];
  const netValues: LogicValue[] = new Array(nets.length);
  for (let netIdx = 0; netIdx < nets.length; netIdx++) {
    const resolved = resolveNetValueWithErc(nets[netIdx], nodeMap, drivenOutputs, pinDefMap);
    netValues[netIdx] = resolved.value;
    if (resolved.hasContention) {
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
  const wireBusValues: Record<string, Bus4> = {};
  for (let i = 0; i < wires.length; i++) {
    const wire = wires[i];
    const netIdx = wireNetIdx
      ? wireNetIdx[i]
      : (pinToNetIndex.get(pinKey(wire.fromNodeId, wire.fromPinId)) ?? -1);
    if (netIdx >= 0) {
      wireValues[wire.id] = netValues[netIdx] ?? 'Z';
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
    busStates: collectBusStates(nodes, drivenBus, workingBus),
    wireValues,
    wireBusValues,
    oscillationDetected,
    oscillatingNodeIds,
    oscillatingWireIds,
    deltaCount,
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
  workingBus: Record<string, Record<string, Bus4>>,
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
  busOutputs: Array<{ pinId: string; tuple: Bus4 }>;
  timingViolations: TimingViolation[];
} {
  const sub = node.subCircuit!;
  if (subDepth >= MAX_SUBCIRCUIT_DEPTH) {
    return {
      changed: false,
      oscillationDetected: true,
      outputs: [],
      busOutputs: [],
      timingViolations: [],
    };
  }

  const innerOverrides: Record<string, Record<string, LogicValue>> = {};
  const innerBusOverrides: Record<string, Record<string, Bus4>> = {};
  for (const port of sub.ports) {
    if (port.direction !== 'input') continue;
    const extVal = workingStates[node.id]?.[port.pinId] ?? 'Z';
    const extBus =
      getSubCircuitPortBusWidth(node, port) === 4
        ? (workingBus[node.id]?.[port.pinId] ?? FLOATING_BUS)
        : undefined;
    if (!innerOverrides[port.internalNodeId]) {
      innerOverrides[port.internalNodeId] = {};
    }
    innerOverrides[port.internalNodeId][port.internalPinId] = extVal;
    if (extBus) {
      if (!innerBusOverrides[port.internalNodeId]) innerBusOverrides[port.internalNodeId] = {};
      innerBusOverrides[port.internalNodeId][port.internalPinId] = [...extBus];
    }
    for (const extra of port.extraTargets ?? []) {
      if (!innerOverrides[extra.nodeId]) innerOverrides[extra.nodeId] = {};
      innerOverrides[extra.nodeId][extra.pinId] = extVal;
      if (extBus) {
        if (!innerBusOverrides[extra.nodeId]) innerBusOverrides[extra.nodeId] = {};
        innerBusOverrides[extra.nodeId][extra.pinId] = [...extBus];
      }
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
    busPinOverrides: innerBusOverrides,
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
  const busOutputs: Array<{ pinId: string; tuple: Bus4 }> = [];
  let changed = false;
  for (const port of sub.ports) {
    if (port.direction !== 'output') continue;
    const val = innerSim.nodeStates[port.internalNodeId]?.[port.internalPinId] ?? 'Z';
    outputs.push({ pinId: port.pinId, val });
    if (getSubCircuitPortBusWidth(node, port) === 4) {
      const tuple = innerSim.busStates[port.internalNodeId]?.[port.internalPinId] ?? FLOATING_BUS;
      busOutputs.push({ pinId: port.pinId, tuple: [...tuple] });
    }
    if (drivenOutputs[node.id][port.pinId] !== val) {
      changed = true;
    }
  }

  return {
    changed,
    oscillationDetected: innerSim.oscillationDetected,
    outputs,
    busOutputs,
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
  busPinOverrides: Record<string, Record<string, Bus4>> | undefined,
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
  } = initializeWorkingGraph(nodes, pinOverrides, busPinOverrides);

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
          getPinBusWidth(node.type, pin) === 4 &&
          busPinOverrides?.[ref.nodeId]?.[ref.pinId] === undefined &&
          !busTuplesEqual(workingBus[ref.nodeId][ref.pinId], resolvedBus ?? FLOATING_BUS)
        ) {
          workingBus[ref.nodeId][ref.pinId] = [...(resolvedBus ?? FLOATING_BUS)];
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
          if (
            busPinOverrides?.[node.id]?.[pin.id] === undefined &&
            workingBus[node.id][pin.id]
          ) {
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
        workingBus,
        preTickInternal,
        drivenOutputs,
        workingInternal,
        requirePower,
        subDepth,
        'real',
      );
      let busChanged = false;
      for (const { pinId, tuple } of subRes.busOutputs) {
        if (!busTuplesEqual(drivenBus[node.id]?.[pinId], tuple)) {
          drivenBus[node.id][pinId] = tuple;
          busChanged = true;
        }
      }
      if (busChanged) syncNetsAt(0, false);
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
        const inputKey = buildSubCircuitInputKey(node, workingStates, workingBus);
        if (subLastInputKey.get(node.id) !== inputKey) {
          subLastInputKey.set(node.id, inputKey);
          const subRes = runSubCircuitEval(
            node,
            workingStates,
            workingBus,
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
          let busChanged = false;
          for (const { pinId, tuple } of subRes.busOutputs) {
            if (!busTuplesEqual(drivenBus[node.id]?.[pinId], tuple)) {
              drivenBus[node.id][pinId] = tuple;
              busChanged = true;
            }
          }
          if (busChanged) syncNetsAt(currentTimeNs, true);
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
    [],
    [],
    iterations,
  );
}

/**
 * Runs event-driven 4-state signal propagation (0 / 1 / Z / X) across basic gates,
 * 74xx DIP ICs, sequential edge-triggered flip-flops/counters, displays, and buses.
 * Defaults to zero-delay ('ideal') delta-cycle evaluation via EventDrivenScheduler;
 * 'real' enables datasheet ns timing physics.
 */
function runDigitalSimulationTick(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: SimulationTickOptions = {},
): SimulationTickResult {
  const requirePower = Boolean(options.requirePower);
  const applyFaults = Boolean(options.applyFaults);
  const pinOverrides = mergeFaultOverrides(nodes, options.pinOverrides, applyFaults);
  const busPinOverrides = options.busPinOverrides;
  const subDepth = options.subDepth ?? 0;
  const timingMode: TimingMode = options.timingMode ?? 'ideal';

  if (timingMode === 'real') {
    return runRealTimingTick(nodes, wires, requirePower, pinOverrides, busPinOverrides, subDepth);
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const labelMap = new Map(nodes.map((n) => [n.id, n.label]));
  const topology = options.compiledTopology ?? compileNetlistTopology(nodes, wires);
  const { nets, compiledNets, pinToNetIndex, wireIdsByNet, fanout, pinDefMap, wireNetIdx } =
    topology;
  const {
    workingStates,
    drivenOutputs,
    workingInternal,
    preTickInternal,
    drivenBus,
    workingBus,
  } = initializeWorkingGraph(nodes, pinOverrides, busPinOverrides);
  const subLastInputKey = new Map<string, string>();
  const seqNodes = nodes.filter((n) => SEQUENTIAL_NODE_TYPES.has(n.type));

  const syncNet = (netIdx: number, dirtyOut: Set<string>): boolean => {
    const cNet = compiledNets[netIdx];
    if (!cNet) return false;

    // Fast path for single strong driver (common case: zero allocations)
    let resolved: LogicValue = 'Z';
    if (cNet.drivers.length === 1 && !cNet.drivers[0].weak) {
      const d = cNet.drivers[0];
      resolved = drivenOutputs[d.nodeId]?.[d.pinId] ?? 'Z';
    } else if (cNet.drivers.length > 0) {
      let strong0 = false;
      let strong1 = false;
      let strongX = false;
      let weak0 = false;
      let weak1 = false;
      for (let i = 0; i < cNet.drivers.length; i++) {
        const d = cNet.drivers[i];
        const v = drivenOutputs[d.nodeId]?.[d.pinId] ?? 'Z';
        if (v === 'Z') continue;
        if (d.weak) {
          if (v === 0) weak0 = true;
          else if (v === 1) weak1 = true;
        } else if (v === 0) {
          strong0 = true;
        } else if (v === 1) {
          strong1 = true;
        } else {
          strongX = true;
        }
      }
      if (strongX || (strong0 && strong1)) resolved = 'X';
      else if (strong1) resolved = 1;
      else if (strong0) resolved = 0;
      else if (weak0 && weak1) resolved = 'X';
      else if (weak1) resolved = 1;
      else if (weak0) resolved = 0;
      else resolved = 'Z';
    }

    let resolvedBus: [LogicValue, LogicValue, LogicValue, LogicValue] | undefined;
    for (let i = 0; i < cNet.drivers.length; i++) {
      const d = cNet.drivers[i];
      const tuple = drivenBus[d.nodeId]?.[d.pinId];
      if (tuple) {
        resolvedBus = tuple;
        break;
      }
    }

    let anyChanged = false;
    for (let i = 0; i < cNet.consumers.length; i++) {
      const c = cNet.consumers[i];
      if (
        pinOverrides?.[c.nodeId]?.[c.pinId] === undefined &&
        workingStates[c.nodeId][c.pinId] !== resolved
      ) {
        workingStates[c.nodeId][c.pinId] = resolved;
        dirtyOut.add(c.nodeId);
        anyChanged = true;
      }

      if (
        c.isBusInput &&
        busPinOverrides?.[c.nodeId]?.[c.pinId] === undefined &&
        !busTuplesEqual(workingBus[c.nodeId][c.pinId], resolvedBus ?? FLOATING_BUS)
      ) {
        workingBus[c.nodeId][c.pinId] = [...(resolvedBus ?? FLOATING_BUS)];
        dirtyOut.add(c.nodeId);
        anyChanged = true;
      }
    }

    if (anyChanged) {
      const fanoutList = fanout.netToConsumerNodes.get(netIdx);
      if (fanoutList) {
        for (let i = 0; i < fanoutList.length; i++) {
          dirtyOut.add(fanoutList[i]);
        }
      }
    }
    return anyChanged;
  };

  const syncUnconnectedAndOverrides = (dirtyOut: Set<string>): void => {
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
            dirtyOut.add(node.id);
          }
          continue;
        }
        if (overrideVal !== undefined) {
          if (workingStates[node.id][pin.id] !== overrideVal) {
            workingStates[node.id][pin.id] = overrideVal;
            dirtyOut.add(node.id);
          }
          continue;
        }
        if (!pinToNetIndex.has(pinKey(node.id, pin.id))) {
          if (workingStates[node.id][pin.id] !== 'Z') {
            workingStates[node.id][pin.id] = 'Z';
            dirtyOut.add(node.id);
          }
          if (
            busPinOverrides?.[node.id]?.[pin.id] === undefined &&
            workingBus[node.id][pin.id]
          ) {
            delete workingBus[node.id][pin.id];
            dirtyOut.add(node.id);
          }
        }
      }
    }
  };

  const dirtyNodes = new Set<string>();
  if (options.seedNodeIds && options.seedNodeIds.length > 0) {
    for (const id of options.seedNodeIds) {
      dirtyNodes.add(id);
    }
  } else {
    for (let netIdx = 0; netIdx < nets.length; netIdx++) {
      syncNet(netIdx, dirtyNodes);
    }
    syncUnconnectedAndOverrides(dirtyNodes);
    for (const node of nodes) {
      dirtyNodes.add(node.id);
    }
  }

  const scheduler = new EventDrivenScheduler(MAX_DELTA_STEPS_PER_TICK);
  let iterations = 0;
  let oscillationDetected = false;
  let deltaWave = 0;

  const scheduleOutput = (nodeId: string, pinId: string, val: LogicValue): boolean => {
    const netId = pinToNetIndex.get(pinKey(nodeId, pinId)) ?? -1;
    return scheduler.push({
      simTimeNs: 0,
      deltaStep: deltaWave + 1,
      netId,
      nodeId,
      pinId,
      driverId: pinKey(nodeId, pinId),
      nextState: val,
    });
  };

  while (dirtyNodes.size > 0 || scheduler.size > 0) {
    if (scheduler.size > 0) {
      const sliceDelta = scheduler.peek()!.deltaStep;
      const touchedNets = new Set<number>();
      while (scheduler.peek()?.deltaStep === sliceDelta) {
        const evt = scheduler.pop()!;
        if (pinOverrides?.[evt.nodeId]?.[evt.pinId] !== undefined) continue;
        if (drivenOutputs[evt.nodeId]?.[evt.pinId] !== evt.nextState) {
          drivenOutputs[evt.nodeId][evt.pinId] = evt.nextState;
          workingStates[evt.nodeId][evt.pinId] = evt.nextState;
          if (evt.netId >= 0) touchedNets.add(evt.netId);
        }
      }
      for (const netIdx of touchedNets) {
        syncNet(netIdx, dirtyNodes);
      }
    }

    if (dirtyNodes.size > 0) {
      iterations += 1;
      const batch = Array.from(dirtyNodes);
      dirtyNodes.clear();

      for (const nodeId of batch) {
        const node = nodeMap.get(nodeId);
        if (!node) continue;

        if ((node.type === 'SUB_CIRCUIT' || node.subCircuit) && node.subCircuit) {
          const inputKey = buildSubCircuitInputKey(node, workingStates, workingBus);

          if (subLastInputKey.get(node.id) !== inputKey) {
            subLastInputKey.set(node.id, inputKey);
            const subRes = runSubCircuitEval(
              node,
              workingStates,
              workingBus,
              preTickInternal,
              drivenOutputs,
              workingInternal,
              requirePower,
              subDepth,
              'ideal',
            );
            if (subRes.oscillationDetected) oscillationDetected = true;
            for (const { pinId, tuple } of subRes.busOutputs) {
              if (!busTuplesEqual(drivenBus[node.id]?.[pinId], tuple)) {
                drivenBus[node.id][pinId] = tuple;
                const netIdx = pinToNetIndex.get(pinKey(node.id, pinId));
                if (netIdx !== undefined) syncNet(netIdx, dirtyNodes);
              }
            }
            for (const { pinId, val } of subRes.outputs) {
              if (drivenOutputs[node.id][pinId] !== val) {
                if (!scheduleOutput(node.id, pinId, val)) {
                  oscillationDetected = true;
                  break;
                }
              }
            }
          }
          if (oscillationDetected) break;
          continue;
        }

        const p3 = BASE_NODE_TYPES.has(node.type)
          ? null
          : evaluatePhase3Combinational(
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
                const netIdx = pinToNetIndex.get(pinKey(node.id, pId));
                if (netIdx !== undefined) syncNet(netIdx, dirtyNodes);
              }
            }
          }
          for (const [pId, val] of Object.entries(p3.outputs)) {
            if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
            const pin = pinDefMap.get(pinKey(node.id, pId));
            if (!pin) continue;
            if (pin.direction === 'input') {
              if (workingStates[node.id][pId] !== val) {
                workingStates[node.id][pId] = val;
              }
              continue;
            }
            if (drivenOutputs[node.id][pId] !== val) {
              if (!scheduleOutput(node.id, pId, val)) {
                oscillationDetected = true;
                break;
              }
            }
          }
        } else {
          const fastOutVal =
            node.type === 'CLK' || node.type === 'SWITCH' || node.type === 'PUSH_BTN'
              ? (node.switchValue ?? 0)
              : evalSinglePinBaseGateValue(node, workingStates[node.id]);
          const fastPinId = fastOutVal !== undefined ? getFastSingleOutputPinId(node.type) : null;
          if (fastPinId && fastOutVal !== undefined) {
            if (
              pinOverrides?.[node.id]?.[fastPinId] === undefined &&
              drivenOutputs[node.id][fastPinId] !== fastOutVal
            ) {
              if (!scheduleOutput(node.id, fastPinId, fastOutVal)) {
                oscillationDetected = true;
                break;
              }
            }
          } else {
            const nextOut = evaluateBaseOutputs(node, workingStates);
            for (const [pId, val] of Object.entries(nextOut)) {
              if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
              const pin = pinDefMap.get(pinKey(node.id, pId));
              if (!pin || pin.direction === 'input') continue;
              if (drivenOutputs[node.id][pId] !== val) {
                if (!scheduleOutput(node.id, pId, val)) {
                  oscillationDetected = true;
                  break;
                }
              }
            }
          }
        }

        if (oscillationDetected) break;
      }
    }

    if (oscillationDetected || scheduler.oscillationDetected) {
      oscillationDetected = true;
      break;
    }

    // When combinational delta waves settle, latch active sequential clock edges
    if (scheduler.size === 0 && dirtyNodes.size === 0 && seqNodes.length > 0) {
      const stagedEdges: Array<{ nodeId: string; updates: Record<string, number> }> = [];
      for (const node of seqNodes) {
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
            workingInternal[nodeId][k] = v;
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
                if (!scheduleOutput(nodeId, pId, val)) {
                  oscillationDetected = true;
                  break;
                }
              }
            }
          }
          if (oscillationDetected) break;
        }
        dirtyNodes.clear();
      }
    }

    if (oscillationDetected || scheduler.oscillationDetected) {
      oscillationDetected = true;
      break;
    }

    deltaWave += 1;
  }

  const oscLoop = scheduler.extractOscillationLoop(wireIdsByNet, nets);
  if (options.skipWireValues && !oscillationDetected && !oscLoop.detected) {
    return {
      nodeStates: workingStates,
      internalStates: workingInternal,
      busStates: collectBusStates(nodes, drivenBus, workingBus),
      wireValues: {},
      wireBusValues: {},
      oscillationDetected: false,
      oscillatingNodeIds: [],
      oscillatingWireIds: [],
      deltaCount: scheduler.deltaCount,
      iterations,
      ercViolations: [],
      timingViolations: [],
      hazardEvents: [],
      criticalPathNs: 0,
    };
  }

  for (let netIdx = 0; netIdx < nets.length; netIdx++) {
    syncNet(netIdx, dirtyNodes);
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
    oscillationDetected || oscLoop.detected,
    iterations,
    [],
    [],
    0,
    oscLoop.oscillatingNodeIds,
    oscLoop.oscillatingWireIds,
    scheduler.deltaCount,
    pinDefMap,
    wireNetIdx,
  );
}

function runMixedSignalSimulationTick(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: SimulationTickOptions,
): SimulationTickResult {
  const topology = options.compiledTopology ?? compileNetlistTopology(nodes, wires);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const classification = classifyMixedSignalNets(topology.nets, nodeMap);
  const thresholdFamily: LogicThresholdFamily = options.thresholdFamily ?? 'TTL_5V';
  const persistentState = options.analogPersistentState ?? createAnalogPersistentState();

  // Pass 1: Digital drivers + latches produce deterministic digital outputs (DAC inputs)
  const digitalPass1 = runDigitalSimulationTick(nodes, wires, options);

  // Pass 2: Continuous SPICE/MNA solve across analog & mixed-signal nets
  const analogSolve = solveAnalogNetwork(nodes, wires, {
    dtSec: options.analogDtSec ?? 0,
    substeps: options.analogSubsteps,
    integrationMethod: options.integrationMethod ?? 'gear2',
    thresholdFamily,
    digitalPinValues: digitalPass1.nodeStates,
    persistentState,
    acSweep: options.acSweep
      ? {
          startHz: options.acFreqStartHz ?? 10,
          stopHz: options.acFreqStopHz ?? 1e6,
          pointsPerDecade: options.acPointsPerDecade ?? 20,
        }
      : undefined,
  });

  // Pass 3: ADCBridge mapping (analog node voltage -> digital input pins on hybrid nets & probes)
  const mergedOverrides: Record<string, Record<string, LogicValue>> = {};
  if (options.pinOverrides) {
    for (const [nId, pins] of Object.entries(options.pinOverrides)) {
      mergedOverrides[nId] = { ...pins };
    }
  }

  let digitalGateInputsChanged = false;
  const probeAndHybridUpdates: Array<{ nodeId: string; pinId: string; value: LogicValue }> = [];

  for (const bridge of classification.adcBridges) {
    for (const target of bridge.digitalTargets) {
      const pk = `${target.nodeId}:${target.pinId}`;
      const vPin = analogSolve.summary.pinVoltages[pk];
      if (vPin === undefined || !Number.isFinite(vPin)) continue;
      const prev = digitalPass1.nodeStates[target.nodeId]?.[target.pinId];
      const nextLogic = convertAnalogVoltageToLogic(vPin, thresholdFamily, prev);
      mergedOverrides[target.nodeId] ??= {};
      if (mergedOverrides[target.nodeId][target.pinId] === undefined) {
        mergedOverrides[target.nodeId][target.pinId] = nextLogic;
        if (prev !== nextLogic) {
          digitalGateInputsChanged = true;
        }
      }
    }
  }

  // Update hybrid monitors/probes on analog or hybrid nets so PROBE/LED indicators respond continuously
  for (let netIdx = 0; netIdx < topology.nets.length; netIdx++) {
    const netDomain = classification.netDomains[netIdx];
    if (netDomain === 'digital') continue;
    for (const ref of topology.nets[netIdx]) {
      const node = nodeMap.get(ref.nodeId);
      if (!node || !HYBRID_PRIMITIVE_TYPES.has(node.type)) continue;
      if (node.type !== 'PROBE' && node.type !== 'LED_BAR4' && node.type !== 'RGB_LED') continue;
      const pk = `${ref.nodeId}:${ref.pinId}`;
      const vPin = analogSolve.summary.pinVoltages[pk];
      if (vPin === undefined || !Number.isFinite(vPin)) continue;
      const prev = digitalPass1.nodeStates[ref.nodeId]?.[ref.pinId];
      let nextLogic: LogicValue;
      if (node.type === 'PROBE' && node.analogParams?.loadMode === 'led') {
        const vf = typeof node.analogParams.vForward === 'number' ? node.analogParams.vForward : 2.0;
        nextLogic = vPin >= vf - 0.1 ? 1 : 0;
      } else {
        nextLogic = convertAnalogVoltageToLogic(vPin, thresholdFamily, prev);
      }
      probeAndHybridUpdates.push({ nodeId: ref.nodeId, pinId: ref.pinId, value: nextLogic });
    }
  }

  const finalDigital = digitalGateInputsChanged
    ? runDigitalSimulationTick(nodes, wires, {
        ...options,
        pinOverrides: mergedOverrides,
      })
    : digitalPass1;

  for (const upd of probeAndHybridUpdates) {
    finalDigital.nodeStates[upd.nodeId] ??= {};
    finalDigital.nodeStates[upd.nodeId][upd.pinId] = upd.value;
  }

  for (let i = 0; i < wires.length; i++) {
    const wire = wires[i];
    const netIdx = topology.wireNetIdx[i];
    if (netIdx >= 0 && classification.netDomains[netIdx] !== 'digital') {
      const vWire = analogSolve.wireVoltages[wire.id];
      if (vWire !== undefined && Number.isFinite(vWire) && finalDigital.wireValues[wire.id] === 'Z') {
        finalDigital.wireValues[wire.id] = convertAnalogVoltageToLogic(vWire, thresholdFamily);
      }
    }
  }

  const analogNodeTelemetry: Record<string, AnalogNodeTelemetry> = {};
  for (const node of nodes) {
    const pinVoltages: Record<string, number> = {};
    let hasPinV = false;
    for (const pin of node.pins) {
      const v = analogSolve.summary.pinVoltages[`${node.id}:${pin.id}`];
      if (v !== undefined && Number.isFinite(v)) {
        pinVoltages[pin.id] = v;
        hasPinV = true;
      }
    }
    const branchI = analogSolve.summary.branchCurrents[node.id];
    const branchCurrents: Record<string, number> = branchI !== undefined ? { main: branchI } : {};
    const powerWatts = analogSolve.nodePowerWatts[node.id];
    const operatingRegion = analogSolve.nodeOperatingRegion[node.id];
    const blown = analogSolve.nodeBlownFuses[node.id];
    if (
      hasPinV ||
      branchI !== undefined ||
      powerWatts !== undefined ||
      operatingRegion !== undefined ||
      blown !== undefined
    ) {
      analogNodeTelemetry[node.id] = {
        pinVoltages,
        branchCurrents,
        powerWatts,
        operatingRegion,
        blown,
      };
    }
  }

  const mergedErc = [...finalDigital.ercViolations];
  const seenErcIds = new Set(mergedErc.map((e) => e.id));
  for (const v of analogSolve.ercViolations) {
    if (!seenErcIds.has(v.id)) {
      seenErcIds.add(v.id);
      mergedErc.push(v);
    }
  }

  return {
    ...finalDigital,
    ercViolations: mergedErc,
    analogResult: analogSolve.summary,
    analogNodeTelemetry,
    analogWireVoltages: analogSolve.wireVoltages,
    analogWireCurrents: analogSolve.wireCurrents,
  };
}

/**
 * Unified Mixed-Signal Simulation Entrypoint:
 * - Zero overhead digital fast-path for pure-digital schematics.
 * - Coupled 4-state digital + SPICE MNA Newton-Raphson/Gear-2/Trapezoidal solver
 *   whenever analog or mixed-signal elements exist in the circuit.
 */
export function runSimulationTick(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: SimulationTickOptions = {},
): SimulationTickResult {
  if (!hasAnalogOrMixedSignalContent(nodes, wires)) {
    return runDigitalSimulationTick(nodes, wires, options);
  }
  return runMixedSignalSimulationTick(nodes, wires, options);
}

/**
 * Executes `halfCycles` sequential clock half-cycles in-place over one persistent
 * working graph & compiled netlist topology (eliminating per-tick object churn at 1 kHz).
 */
export function runBatchedSimulationTicks(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  halfCycles: number,
  options: {
    requirePower?: boolean;
    timingMode?: TimingMode;
    applyFaults?: boolean;
    compiledTopology?: CompiledNetlistTopology;
    analogPersistentState?: AnalogPersistentState;
    analogDtSec?: number;
    integrationMethod?: IntegrationMethod;
    thresholdFamily?: LogicThresholdFamily;
    acSweep?: boolean;
    onCycleSample?: (
      cycleIndex: number,
      nodeStates: Record<string, Record<string, LogicValue>>,
    ) => void;
  } = {},
): {
  nodes: CircuitNode[];
  result: SimulationTickResult;
} {
  const count = Math.max(1, halfCycles);
  const timingMode = options.timingMode ?? 'ideal';
  const requirePower = Boolean(options.requirePower);
  const applyFaults = Boolean(options.applyFaults);

  const workingNodes = nodes.map((n) => ({ ...n }));
  const clockNodes = workingNodes.filter((n) => n.type === 'CLK');
  const hasClock = clockNodes.length > 0;
  const compiledTopology =
    options.compiledTopology ?? compileNetlistTopology(workingNodes, wires);

  const canUseTopologicalBatchFast =
    !options.analogPersistentState &&
    !applyFaults &&
    timingMode === 'ideal' &&
    compiledTopology.topologicalNodeIds !== null &&
    workingNodes.every(
      (node) =>
        !node.subCircuit &&
        node.domain !== 'analog' &&
        node.analogParams?.loadMode !== 'led' &&
        FAST_BATCH_NODE_TYPES.has(node.type),
    ) &&
    wires.every((w) => w.domain !== 'analog' && w.domain !== 'hybrid');

  if (!canUseTopologicalBatchFast && hasAnalogOrMixedSignalContent(workingNodes, wires)) {
    const analogPersistentState = options.analogPersistentState ?? createAnalogPersistentState();
    const totalDt = options.analogDtSec ?? (hasClock ? count * 0.0005 : 1 / 60);
    if (!hasClock) {
      const res = runSimulationTick(workingNodes, wires, {
        requirePower,
        timingMode,
        applyFaults,
        compiledTopology,
        analogPersistentState,
        analogDtSec: totalDt,
        analogSubsteps: Math.max(8, Math.min(24, count)),
        integrationMethod: options.integrationMethod,
        thresholdFamily: options.thresholdFamily,
        acSweep: options.acSweep,
      });
      for (const n of workingNodes) {
        n.state = res.nodeStates[n.id] ?? n.state;
        n.internalState = res.internalStates[n.id] ?? n.internalState;
        n.busState = res.busStates[n.id] ?? n.busState;
        if (res.analogNodeTelemetry?.[n.id]) {
          n.analogState = res.analogNodeTelemetry[n.id];
        }
      }
      options.onCycleSample?.(0, res.nodeStates);
      return { nodes: workingNodes, result: res };
    }

    const perHalfCycleDt = totalDt / count;
    let lastRes: SimulationTickResult | null = null;
    for (let i = 0; i < count; i++) {
      for (const clk of clockNodes) {
        clk.switchValue = clk.switchValue === 1 ? 0 : 1;
      }
      const res = runSimulationTick(workingNodes, wires, {
        requirePower,
        timingMode,
        applyFaults,
        compiledTopology,
        analogPersistentState,
        analogDtSec: perHalfCycleDt,
        analogSubsteps: 2,
        integrationMethod: options.integrationMethod,
        thresholdFamily: options.thresholdFamily,
        acSweep: options.acSweep && i === count - 1,
      });
      for (const n of workingNodes) {
        n.state = res.nodeStates[n.id] ?? n.state;
        n.internalState = res.internalStates[n.id] ?? n.internalState;
        n.busState = res.busStates[n.id] ?? n.busState;
        if (res.analogNodeTelemetry?.[n.id]) {
          n.analogState = res.analogNodeTelemetry[n.id];
        }
      }
      lastRes = res;
      options.onCycleSample?.(i, res.nodeStates);
      if (res.oscillationDetected) break;
    }
    return { nodes: workingNodes, result: lastRes! };
  }

  if (timingMode === 'real') {
    let lastRes: SimulationTickResult | null = null;
    for (let i = 0; i < count; i++) {
      for (const clk of clockNodes) {
        clk.switchValue = clk.switchValue === 1 ? 0 : 1;
      }
      const res = runSimulationTick(workingNodes, wires, {
        requirePower,
        timingMode: 'real',
        applyFaults,
      });
      for (const n of workingNodes) {
        n.state = res.nodeStates[n.id] ?? n.state;
        n.internalState = res.internalStates[n.id] ?? n.internalState;
        n.busState = res.busStates[n.id] ?? n.busState;
      }
      lastRes = res;
      if (hasClock || i === count - 1) {
        options.onCycleSample?.(i, res.nodeStates);
      }
      if (res.oscillationDetected) break;
    }
    return {
      nodes: workingNodes,
      result: lastRes!,
    };
  }

  const canUseTopologicalBatch =
    canUseTopologicalBatchFast ||
    (!applyFaults &&
      compiledTopology.topologicalNodeIds !== null &&
      workingNodes.every((node) => !node.subCircuit && FAST_BATCH_NODE_TYPES.has(node.type)));
  if (!canUseTopologicalBatch) {
    let lastRes: SimulationTickResult | null = null;
    for (let i = 0; i < count; i++) {
      for (const clk of clockNodes) {
        clk.switchValue = clk.switchValue === 1 ? 0 : 1;
      }
      const res = runSimulationTick(workingNodes, wires, {
        requirePower,
        timingMode: 'ideal',
        applyFaults,
        compiledTopology,
      });
      for (const node of workingNodes) {
        node.state = res.nodeStates[node.id] ?? node.state;
        node.internalState = res.internalStates[node.id] ?? node.internalState;
        node.busState = res.busStates[node.id] ?? node.busState;
      }
      lastRes = res;
      if (hasClock || i === count - 1) {
        options.onCycleSample?.(i, res.nodeStates);
      }
      if (res.oscillationDetected) break;
    }
    return { nodes: workingNodes, result: lastRes! };
  }

  // Persistent ideal-mode working buffers reused across all sub-frame ticks
  const nodeMap = new Map(workingNodes.map((n) => [n.id, n]));
  const labelMap = new Map(workingNodes.map((n) => [n.id, n.label]));
  const pinOverrides = mergeFaultOverrides(workingNodes, undefined, applyFaults);
  const { nets, compiledNets, pinToNetIndex, wireIdsByNet, pinDefMap, wireNetIdx } =
    compiledTopology;
  const {
    workingStates,
    drivenOutputs,
    workingInternal,
    preTickInternal,
    drivenBus,
    workingBus,
  } = initializeWorkingGraph(workingNodes, pinOverrides);
  const seqNodes = workingNodes.filter((n) => SEQUENTIAL_NODE_TYPES.has(n.type));
  const subLastInputKey = new Map<string, string>();

  const syncNet = (netIdx: number, dirtyOut: Set<string>): boolean => {
    const cNet = compiledNets[netIdx];
    if (!cNet) return false;
    let resolved: LogicValue = 'Z';
    if (cNet.drivers.length === 1 && !cNet.drivers[0].weak) {
      const d = cNet.drivers[0];
      resolved = drivenOutputs[d.nodeId]?.[d.pinId] ?? 'Z';
    } else if (cNet.drivers.length > 0) {
      let strong0 = false;
      let strong1 = false;
      let strongX = false;
      let weak0 = false;
      let weak1 = false;
      for (let i = 0; i < cNet.drivers.length; i++) {
        const d = cNet.drivers[i];
        const v = drivenOutputs[d.nodeId]?.[d.pinId] ?? 'Z';
        if (v === 'Z') continue;
        if (d.weak) {
          if (v === 0) weak0 = true;
          else if (v === 1) weak1 = true;
        } else if (v === 0) strong0 = true;
        else if (v === 1) strong1 = true;
        else strongX = true;
      }
      if (strongX || (strong0 && strong1)) resolved = 'X';
      else if (strong1) resolved = 1;
      else if (strong0) resolved = 0;
      else if (weak0 && weak1) resolved = 'X';
      else if (weak1) resolved = 1;
      else if (weak0) resolved = 0;
    }

    let resolvedBus: [LogicValue, LogicValue, LogicValue, LogicValue] | undefined;
    for (let i = 0; i < cNet.drivers.length; i++) {
      const tuple = drivenBus[cNet.drivers[i].nodeId]?.[cNet.drivers[i].pinId];
      if (tuple) {
        resolvedBus = tuple;
        break;
      }
    }

    let anyChanged = false;
    for (let i = 0; i < cNet.consumers.length; i++) {
      const c = cNet.consumers[i];
      if (
        pinOverrides?.[c.nodeId]?.[c.pinId] === undefined &&
        workingStates[c.nodeId][c.pinId] !== resolved
      ) {
        workingStates[c.nodeId][c.pinId] = resolved;
        dirtyOut.add(c.nodeId);
        anyChanged = true;
      }
      if (
        c.isBusInput &&
        !busTuplesEqual(workingBus[c.nodeId][c.pinId], resolvedBus ?? FLOATING_BUS)
      ) {
        workingBus[c.nodeId][c.pinId] = [...(resolvedBus ?? FLOATING_BUS)];
        dirtyOut.add(c.nodeId);
        anyChanged = true;
      }
    }
    return anyChanged;
  };

  // Pre-seed initial steady-state nets once
  const dirtyNodes = new Set<string>();
  for (let netIdx = 0; netIdx < nets.length; netIdx++) {
    syncNet(netIdx, dirtyNodes);
  }
  for (const node of workingNodes) {
    for (const pin of node.pins) {
      if (pin.direction === 'input' && !pinToNetIndex.has(pinKey(node.id, pin.id))) {
        workingStates[node.id][pin.id] = pinOverrides?.[node.id]?.[pin.id] ?? 'Z';
      }
    }
  }

  let totalIterations = 0;
  const netsToSync = new Set<number>();
  let oscillationDetected = false;

  const applyOutput = (nodeId: string, pinId: string, val: LogicValue, knownNetId?: number): void => {
    if (drivenOutputs[nodeId]?.[pinId] !== val) {
      drivenOutputs[nodeId][pinId] = val;
      workingStates[nodeId][pinId] = val;
      const netId = knownNetId !== undefined ? knownNetId : (pinToNetIndex.get(pinKey(nodeId, pinId)) ?? -1);
      if (netId >= 0) netsToSync.add(netId);
    }
  };

  if (canUseTopologicalBatch) {
    const topologicalNodeIds = compiledTopology.topologicalNodeIds!;
    const fastTopologicalEntries: Array<{
      node: CircuitNode;
      outputPinId: string;
      netIdx: number;
      nodeState: Record<string, LogicValue>;
      nodeDriven: Record<string, LogicValue>;
    }> = [];
    for (let i = 0; i < topologicalNodeIds.length; i++) {
      const nodeId = topologicalNodeIds[i];
      const node = nodeMap.get(nodeId);
      if (!node) continue;
      const outputPinId = getFastSingleOutputPinId(node.type);
      if (!outputPinId) continue;
      const netIdx = pinToNetIndex.get(pinKey(nodeId, outputPinId)) ?? -1;
      fastTopologicalEntries.push({
        node,
        outputPinId,
        netIdx,
        nodeState: workingStates[nodeId],
        nodeDriven: drivenOutputs[nodeId],
      });
    }
    dirtyNodes.clear();

    for (let cycle = 0; cycle < count; cycle++) {
      for (let i = 0; i < clockNodes.length; i++) {
        const clk = clockNodes[i];
        clk.switchValue = clk.switchValue === 1 ? 0 : 1;
      }

      for (let eIdx = 0; eIdx < fastTopologicalEntries.length; eIdx++) {
        const entry = fastTopologicalEntries[eIdx];
        const { node, outputPinId, netIdx, nodeState, nodeDriven } = entry;
        const fastOutVal =
          node.type === 'CLK' || node.type === 'SWITCH' || node.type === 'PUSH_BTN'
            ? (node.switchValue ?? 0)
            : evalSinglePinBaseGateValue(node, nodeState);
        if (fastOutVal === undefined || nodeDriven[outputPinId] === fastOutVal) {
          continue;
        }

        nodeDriven[outputPinId] = fastOutVal;
        nodeState[outputPinId] = fastOutVal;
        if (netIdx >= 0) {
          const cNet = compiledNets[netIdx];
          if (cNet) {
            let resolved: LogicValue = fastOutVal;
            if (cNet.drivers.length > 1 || cNet.drivers[0]?.weak) {
              let strong0 = false;
              let strong1 = false;
              let strongX = false;
              let weak0 = false;
              let weak1 = false;
              for (let dIdx = 0; dIdx < cNet.drivers.length; dIdx++) {
                const d = cNet.drivers[dIdx];
                const v = drivenOutputs[d.nodeId]?.[d.pinId] ?? 'Z';
                if (v === 'Z') continue;
                if (d.weak) {
                  if (v === 0) weak0 = true;
                  else if (v === 1) weak1 = true;
                } else if (v === 0) strong0 = true;
                else if (v === 1) strong1 = true;
                else strongX = true;
              }
              if (strongX || (strong0 && strong1)) resolved = 'X';
              else if (strong1) resolved = 1;
              else if (strong0) resolved = 0;
              else if (weak0 && weak1) resolved = 'X';
              else if (weak1) resolved = 1;
              else if (weak0) resolved = 0;
              else resolved = 'Z';
            }
            for (let cIdx = 0; cIdx < cNet.consumers.length; cIdx++) {
              const c = cNet.consumers[cIdx];
              if (pinOverrides?.[c.nodeId]?.[c.pinId] === undefined) {
                workingStates[c.nodeId][c.pinId] = resolved;
              }
            }
          }
        }
      }

      totalIterations += 1;
      if (hasClock || cycle === count - 1) {
        options.onCycleSample?.(cycle, workingStates);
      }
    }
  } else for (let cycle = 0; cycle < count; cycle++) {
    for (const clk of clockNodes) {
      clk.switchValue = clk.switchValue === 1 ? 0 : 1;
    }

    dirtyNodes.clear();
    if (cycle === 0) {
      for (const node of workingNodes) dirtyNodes.add(node.id);
    } else if (hasClock) {
      for (const clk of clockNodes) dirtyNodes.add(clk.id);
    }

    let wave = 0;
    while (dirtyNodes.size > 0) {
      wave += 1;
      totalIterations += 1;
      if (wave > MAX_DELTA_STEPS_PER_TICK) {
        oscillationDetected = true;
        break;
      }

      const batch = Array.from(dirtyNodes);
      dirtyNodes.clear();
      netsToSync.clear();

      for (const dirtyId of batch) {
          const node = nodeMap.get(dirtyId);
          if (!node) continue;

          if ((node.type === 'SUB_CIRCUIT' || node.subCircuit) && node.subCircuit) {
            const subRes = runSubCircuitEval(
              node,
              workingStates,
              workingBus,
              preTickInternal,
              drivenOutputs,
              workingInternal,
              requirePower,
              0,
              'ideal',
            );
            if (subRes.oscillationDetected) oscillationDetected = true;
            for (const { pinId, tuple } of subRes.busOutputs) {
              if (!busTuplesEqual(drivenBus[node.id]?.[pinId], tuple)) {
                drivenBus[node.id][pinId] = tuple;
                const netIdx = pinToNetIndex.get(pinKey(node.id, pinId));
                if (netIdx !== undefined) syncNet(netIdx, dirtyNodes);
              }
            }
            for (const { pinId, val } of subRes.outputs) {
              if (drivenOutputs[node.id][pinId] !== val) {
                applyOutput(node.id, pinId, val);
              }
            }
            if (oscillationDetected) break;
            continue;
          }

          const p3 = BASE_NODE_TYPES.has(node.type)
            ? null
            : evaluatePhase3Combinational(
                node,
                workingStates[node.id],
                workingInternal[node.id],
                workingBus[node.id],
                requirePower,
              );

          if (p3) {
            if (p3.internalUpdates) {
              for (const [k, v] of Object.entries(p3.internalUpdates)) {
                workingInternal[node.id][k] = v;
              }
            }
            if (p3.busOut) {
              for (const [pId, tuple] of Object.entries(p3.busOut)) {
                if (!busTuplesEqual(drivenBus[node.id][pId], tuple)) {
                  drivenBus[node.id][pId] = tuple;
                  const netIdx = pinToNetIndex.get(pinKey(node.id, pId));
                  if (netIdx !== undefined) syncNet(netIdx, dirtyNodes);
                }
              }
            }
            for (const [pId, val] of Object.entries(p3.outputs)) {
              if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
              const pin = pinDefMap.get(pinKey(node.id, pId));
              if (!pin) continue;
              if (pin.direction === 'input') {
                workingStates[node.id][pId] = val;
                continue;
              }
              applyOutput(node.id, pId, val);
            }
          } else {
            const fastOutVal =
              node.type === 'CLK' || node.type === 'SWITCH' || node.type === 'PUSH_BTN'
                ? (node.switchValue ?? 0)
                : evalSinglePinBaseGateValue(node, workingStates[node.id]);
            const fastPinId =
              fastOutVal !== undefined ? getFastSingleOutputPinId(node.type) : null;
            if (fastPinId && fastOutVal !== undefined) {
              if (
                pinOverrides?.[node.id]?.[fastPinId] === undefined &&
                drivenOutputs[node.id][fastPinId] !== fastOutVal
              ) {
                applyOutput(
                  node.id,
                  fastPinId,
                  fastOutVal,
                  pinToNetIndex.get(pinKey(node.id, fastPinId)) ?? -1,
                );
              }
            } else {
              const nextOut = evaluateBaseOutputs(node, workingStates);
              for (const [pId, val] of Object.entries(nextOut)) {
                if (pinOverrides?.[node.id]?.[pId] !== undefined) continue;
                const pin = pinDefMap.get(pinKey(node.id, pId));
                if (!pin || pin.direction === 'input') continue;
                applyOutput(node.id, pId, val);
              }
            }
          }
          if (oscillationDetected) break;
        }
        for (const netIdx of netsToSync) {
          syncNet(netIdx, dirtyNodes);
        }
      }

      if (oscillationDetected) {
        break;
      }

      if (!oscillationDetected && dirtyNodes.size === 0 && seqNodes.length > 0) {
        const stagedEdges: Array<{ nodeId: string; updates: Record<string, number> }> = [];
        for (const node of seqNodes) {
          const edgeUpdates = computePhase3ClockEdge(
            node,
            workingStates[node.id],
            workingInternal[node.id],
            requirePower,
          );
          if (edgeUpdates) stagedEdges.push({ nodeId: node.id, updates: edgeUpdates });
        }
        if (stagedEdges.length > 0) {
          for (const { nodeId, updates } of stagedEdges) {
            const node = nodeMap.get(nodeId)!;
            for (const [k, v] of Object.entries(updates)) workingInternal[nodeId][k] = v;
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
                const pin = pinDefMap.get(pinKey(node.id, pId));
                if (!pin || pin.direction === 'input') continue;
                if (drivenOutputs[nodeId][pId] !== val) {
                  applyOutput(nodeId, pId, val);
                }
              }
            }
            if (oscillationDetected) break;
          }
        }
      }

      if (oscillationDetected) {
        break;
      }

    if (hasClock || cycle === count - 1 || oscillationDetected) {
      options.onCycleSample?.(cycle, workingStates);
    }
    if (oscillationDetected) break;
  }

  void subLastInputKey;
  for (let netIdx = 0; netIdx < nets.length; netIdx++) {
    syncNet(netIdx, dirtyNodes);
  }
  const oscLoop = {
    detected: oscillationDetected,
    deltaCount: totalIterations,
    oscillatingNodeIds: [],
    oscillatingWireIds: [],
  };
  const result = finalizeTickResult(
    workingNodes,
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
    oscillationDetected || oscLoop.detected,
    totalIterations,
    [],
    [],
    0,
    oscLoop.oscillatingNodeIds,
    oscLoop.oscillatingWireIds,
    totalIterations,
    pinDefMap,
    wireNetIdx,
  );

  for (const n of workingNodes) {
    n.state = result.nodeStates[n.id] ?? n.state;
    n.internalState = result.internalStates[n.id] ?? n.internalState;
    n.busState = result.busStates[n.id] ?? n.busState;
  }

  return { nodes: workingNodes, result };
}
