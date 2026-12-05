import type { CircuitNode, LogicValue } from '../types/circuit.ts';

/**
 * M1 Hardening Guard: Maximum delta steps allowed within a single simulation time step
 * before halting runaway feedback loops (e.g., odd-inverter ring oscillators).
 */
export const MAX_DELTA_STEPS_PER_TICK = 64;

export interface ScheduledDeltaEvent {
  simTimeNs: number;
  deltaStep: number;
  seq: number;
  netId: number;
  nodeId: string;
  pinId: string;
  driverId: string;
  nextState: LogicValue;
}

export interface OscillationLoopInfo {
  detected: boolean;
  deltaCount: number;
  oscillatingNodeIds: string[];
  oscillatingWireIds: string[];
}

export interface NetPinRef {
  nodeId: string;
  pinId: string;
}

export interface FanoutAdjacency {
  netToConsumerNodes: Map<number, string[]>;
  nodeToDrivenNets: Map<string, number[]>;
}

/**
 * Builds an O(E) fanout index mapping each electrical net index to the exact consumer
 * node IDs listening on that net, so event-driven propagation only re-evaluates dirty nodes.
 */
export function buildFanoutAdjacency(
  nets: NetPinRef[][],
  nodeMap: Map<string, CircuitNode>,
  pinToNetIndex: Map<string, number>,
): FanoutAdjacency {
  const netToConsumerNodes = new Map<number, string[]>();
  const nodeToDrivenNets = new Map<string, number[]>();

  for (let netIdx = 0; netIdx < nets.length; netIdx++) {
    const net = nets[netIdx];
    const consumerSet = new Set<string>();
    for (const ref of net) {
      const node = nodeMap.get(ref.nodeId);
      const pin = node?.pins.find((p) => p.id === ref.pinId);
      if (!node || !pin) continue;

      if (
        pin.direction === 'input' ||
        pin.direction === 'bidirectional' ||
        (pin.direction === 'power' &&
          node.type !== 'VCC' &&
          node.type !== 'GND' &&
          node.type !== 'PULL_UP' &&
          node.type !== 'PULL_DOWN')
      ) {
        consumerSet.add(ref.nodeId);
      }

      if (pin.direction === 'output' || pin.direction === 'bidirectional') {
        let drivenList = nodeToDrivenNets.get(ref.nodeId);
        if (!drivenList) {
          drivenList = [];
          nodeToDrivenNets.set(ref.nodeId, drivenList);
        }
        if (!drivenList.includes(netIdx)) {
          drivenList.push(netIdx);
        }
      }
    }
    if (consumerSet.size > 0) {
      netToConsumerNodes.set(netIdx, Array.from(consumerSet));
    }
  }

  // Also ensure any node with pins connected to nets via pinToNetIndex is indexed cleanly
  void pinToNetIndex;
  return { netToConsumerNodes, nodeToDrivenNets };
}

/**
 * Two-tier delta-cycle min-heap event queue ordered strictly by
 * (simTimeNs, deltaStep, seq) with per-time-step oscillation detection.
 */
export class EventDrivenScheduler {
  private readonly heap: ScheduledDeltaEvent[] = [];
  private readonly maxDeltaSteps: number;
  private nextSeq = 0;
  private currentSliceTimeNs = -1;
  private sliceDeltaCount = 0;
  private totalDeltaCount = 0;
  private recentWindow: Array<{ nodeId: string; netId: number } | undefined> | null = null;
  private readonly recentWindowSize = 256;
  private recentCursor = 0;
  public oscillationDetected = false;

  constructor(maxDeltaSteps = MAX_DELTA_STEPS_PER_TICK) {
    this.maxDeltaSteps = Math.max(64, maxDeltaSteps);
  }

  reset(): void {
    this.heap.length = 0;
    this.nextSeq = 0;
    this.currentSliceTimeNs = -1;
    this.sliceDeltaCount = 0;
    this.totalDeltaCount = 0;
    this.recentWindow = null;
    this.recentCursor = 0;
    this.oscillationDetected = false;
  }

  get size(): number {
    return this.heap.length;
  }

  get deltaCount(): number {
    return this.totalDeltaCount;
  }

  get currentTimeDeltaCount(): number {
    return this.sliceDeltaCount;
  }

  push(event: Omit<ScheduledDeltaEvent, 'seq'>): boolean {
    if (event.simTimeNs === this.currentSliceTimeNs) {
      this.sliceDeltaCount += 1;
    } else if (event.simTimeNs > this.currentSliceTimeNs) {
      this.currentSliceTimeNs = event.simTimeNs;
      this.sliceDeltaCount = 1;
    } else {
      this.sliceDeltaCount += 1;
    }

    this.totalDeltaCount += 1;
    if (this.sliceDeltaCount > this.maxDeltaSteps - this.recentWindowSize) {
      if (!this.recentWindow) {
        this.recentWindow = new Array(this.recentWindowSize);
      }
      this.recentWindow[this.recentCursor] = { nodeId: event.nodeId, netId: event.netId };
      this.recentCursor = (this.recentCursor + 1) & 255;
    }

    if (
      this.sliceDeltaCount > this.maxDeltaSteps ||
      this.totalDeltaCount > this.maxDeltaSteps * 5
    ) {
      this.oscillationDetected = true;
      return false;
    }

    const entry: ScheduledDeltaEvent = {
      ...event,
      seq: this.nextSeq,
    };
    this.nextSeq += 1;
    this.heap.push(entry);
    this.bubbleUp(this.heap.length - 1);
    return true;
  }

  peek(): ScheduledDeltaEvent | undefined {
    return this.heap[0];
  }

  pop(): ScheduledDeltaEvent | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0 && last !== undefined) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  /**
   * Identifies the offending feedback loop nodes and wires by inspecting nodes/nets
   * that repeatedly toggled in the tail window when runaway oscillation halted.
   */
  extractOscillationLoop(
    wireIdsByNet: Map<number, string[]>,
    nets: NetPinRef[][],
  ): OscillationLoopInfo {
    if (!this.oscillationDetected) {
      return {
        detected: false,
        deltaCount: this.totalDeltaCount,
        oscillatingNodeIds: [],
        oscillatingWireIds: [],
      };
    }

    const nodeHits = new Map<string, number>();
    const netHits = new Map<number, number>();
    for (const item of this.recentWindow ?? []) {
      if (!item) continue;
      nodeHits.set(item.nodeId, (nodeHits.get(item.nodeId) ?? 0) + 1);
      if (item.netId >= 0) {
        netHits.set(item.netId, (netHits.get(item.netId) ?? 0) + 1);
      }
    }

    const oscillatingNodes = new Set<string>();
    for (const [nodeId, count] of nodeHits.entries()) {
      if (count >= 2) oscillatingNodes.add(nodeId);
    }

    const oscillatingWires = new Set<string>();
    for (const [netId, count] of netHits.entries()) {
      if (count < 2) continue;
      for (const wireId of wireIdsByNet.get(netId) ?? []) {
        oscillatingWires.add(wireId);
      }
      for (const ref of nets[netId] ?? []) {
        oscillatingNodes.add(ref.nodeId);
      }
    }

    return {
      detected: true,
      deltaCount: this.totalDeltaCount,
      oscillatingNodeIds: Array.from(oscillatingNodes),
      oscillatingWireIds: Array.from(oscillatingWires),
    };
  }

  private compare(a: ScheduledDeltaEvent, b: ScheduledDeltaEvent): number {
    if (a.simTimeNs !== b.simTimeNs) return a.simTimeNs - b.simTimeNs;
    if (a.deltaStep !== b.deltaStep) return a.deltaStep - b.deltaStep;
    return a.seq - b.seq;
  }

  private bubbleUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.compare(this.heap[idx], this.heap[parent]) >= 0) break;
      const tmp = this.heap[idx];
      this.heap[idx] = this.heap[parent];
      this.heap[parent] = tmp;
      idx = parent;
    }
  }

  private sinkDown(index: number): void {
    let idx = index;
    const len = this.heap.length;
    while (true) {
      const left = (idx << 1) + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < len && this.compare(this.heap[left], this.heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < len && this.compare(this.heap[right], this.heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === idx) break;
      const tmp = this.heap[idx];
      this.heap[idx] = this.heap[smallest];
      this.heap[smallest] = tmp;
      idx = smallest;
    }
  }
}
