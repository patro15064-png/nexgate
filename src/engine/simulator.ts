import type { CircuitNode, CircuitWire, LogicValue } from '../types/circuit';

export const MAX_PROPAGATION_DEPTH = 64;

export interface SimulationTickResult {
  nodeStates: Record<string, Record<string, LogicValue>>;
  wireValues: Record<string, LogicValue>;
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

/**
 * Computes connected electrical nets over wires via BFS.
 */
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

/**
 * Resolves the logic value of an electrical net considering strong drivers,
 * weak pull-up/pull-down resistors, high-impedance ('Z'), and bus contention ('X').
 */
function resolveNetValue(
  net: NetPinRef[],
  nodeMap: Map<string, CircuitNode>,
  workingStates: Record<string, Record<string, LogicValue>>,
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

    const val = workingStates[ref.nodeId]?.[ref.pinId] ?? 'Z';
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

function evaluateNodeOutputs(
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

/**
 * Runs 4-state signal propagation (0 / 1 / Z / X) across all nodes and wires
 * with a strict 64-iteration cycle guard to prevent tab hangs on unstable loops.
 */
export function runSimulationTick(
  nodes: CircuitNode[],
  wires: CircuitWire[],
): SimulationTickResult {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const { nets, pinToNetIndex } = buildElectricalNets(wires);

  const workingStates: Record<string, Record<string, LogicValue>> = {};
  for (const node of nodes) {
    const initial: Record<string, LogicValue> = {};
    for (const pin of node.pins) {
      initial[pin.id] = node.state?.[pin.id] ?? (pin.direction === 'input' ? 'Z' : 0);
    }
    workingStates[node.id] = initial;
  }

  const syncAllNets = (): boolean => {
    let changed = false;
    for (const net of nets) {
      const resolved = resolveNetValue(net, nodeMap, workingStates);
      for (const ref of net) {
        const node = nodeMap.get(ref.nodeId);
        const pin = node?.pins.find((p) => p.id === ref.pinId);
        if (!pin || pin.direction !== 'input') continue;
        if (workingStates[ref.nodeId][ref.pinId] !== resolved) {
          workingStates[ref.nodeId][ref.pinId] = resolved;
          changed = true;
        }
      }
    }

    // Any unconnected input pins stay 'Z'
    for (const node of nodes) {
      for (const pin of node.pins) {
        if (pin.direction !== 'input') continue;
        if (!pinToNetIndex.has(pinKey(node.id, pin.id))) {
          if (workingStates[node.id][pin.id] !== 'Z') {
            workingStates[node.id][pin.id] = 'Z';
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
      const nextOut = evaluateNodeOutputs(node, workingStates);
      for (const [pId, val] of Object.entries(nextOut)) {
        const pin = node.pins.find((p) => p.id === pId);
        if (!pin || pin.direction === 'input') continue;
        if (workingStates[node.id][pId] !== val) {
          workingStates[node.id][pId] = val;
          changed = true;
          // Propagate immediately to connected nets (Gauss-Seidel) so SR latches settle cleanly
          syncAllNets();
        }
      }
    }

    if (!changed) {
      break;
    }

    if (iter === MAX_PROPAGATION_DEPTH) {
      oscillationDetected = true;
    }
  }

  // Final pass to guarantee probe/input pin states & wire values match settled outputs
  syncAllNets();

  const wireValues: Record<string, LogicValue> = {};
  for (const wire of wires) {
    const netIdx = pinToNetIndex.get(pinKey(wire.fromNodeId, wire.fromPinId));
    wireValues[wire.id] =
      netIdx !== undefined
        ? resolveNetValue(nets[netIdx], nodeMap, workingStates)
        : 'Z';
  }

  return {
    nodeStates: workingStates,
    wireValues,
    oscillationDetected,
    iterations,
  };
}
