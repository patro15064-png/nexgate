import type { CircuitNode, LogicValue } from '../types/circuit';

/**
 * PRD Part 2 Section 5 cap: prevent OOM DoS from oscillation loops or adversarial vectors.
 */
export const MAX_WORKER_DELTA_EVENTS = 50_000;

export const LOGIC_BYTE_ZERO = 0;
export const LOGIC_BYTE_ONE = 1;
export const LOGIC_BYTE_Z = 2;
export const LOGIC_BYTE_X = 3;

export function encodeLogicToByte(val: LogicValue | undefined): number {
  if (val === 0) return LOGIC_BYTE_ZERO;
  if (val === 1) return LOGIC_BYTE_ONE;
  if (val === 'X') return LOGIC_BYTE_X;
  return LOGIC_BYTE_Z;
}

export function decodeByteToLogic(byte: number | undefined): LogicValue {
  if (byte === LOGIC_BYTE_ZERO) return 0;
  if (byte === LOGIC_BYTE_ONE) return 1;
  if (byte === LOGIC_BYTE_X) return 'X';
  return 'Z';
}

/**
 * Packs 4-state pin logic values into a compact Uint32Array (2 bits per pin, 16 pins/word)
 * so decoupled rAF snapshots transfer state cleanly without per-pin JS object allocations.
 */
export function packPinStatesToUint32(
  nodes: CircuitNode[],
  nodeStates: Record<string, Record<string, LogicValue>>,
): Uint32Array {
  let totalPins = 0;
  for (const node of nodes) {
    totalPins += node.pins.length;
  }
  const wordCount = Math.max(1, Math.ceil(totalPins / 16));
  const packed = new Uint32Array(wordCount);
  let bitIndex = 0;
  for (const node of nodes) {
    const stateMap = nodeStates[node.id];
    for (const pin of node.pins) {
      const code = encodeLogicToByte(stateMap?.[pin.id]) & 0x3;
      const wordIdx = bitIndex >> 4;
      const shift = (bitIndex & 0xf) << 1;
      packed[wordIdx] |= code << shift;
      bitIndex += 1;
    }
  }
  return packed;
}

/**
 * Compact Uint8Array-backed flat pin state buffer for 1,000+ gate netlists.
 * Stores 4-state logic values (0, 1, Z, X) in a contiguous byte array without
 * per-pin object allocations inside tight simulation loops.
 */
export class FlatPinBuffer {
  readonly buffer: Uint8Array;
  private readonly pinIndexMap = new Map<string, number>();

  constructor(nodes: CircuitNode[]) {
    let totalPins = 0;
    for (const node of nodes) {
      for (const pin of node.pins) {
        this.pinIndexMap.set(`${node.id}:${pin.id}`, totalPins);
        totalPins += 1;
      }
    }

    this.buffer = new Uint8Array(Math.max(1, totalPins));
    this.buffer.fill(LOGIC_BYTE_Z);

    for (const node of nodes) {
      for (const pin of node.pins) {
        const idx = this.pinIndexMap.get(`${node.id}:${pin.id}`);
        if (idx === undefined) continue;
        this.buffer[idx] = encodeLogicToByte(node.state?.[pin.id]);
      }
    }
  }

  get size(): number {
    return this.pinIndexMap.size;
  }

  get(nodeId: string, pinId: string): LogicValue {
    const idx = this.pinIndexMap.get(`${nodeId}:${pinId}`);
    if (idx === undefined) return 'Z';
    return decodeByteToLogic(this.buffer[idx]);
  }

  set(nodeId: string, pinId: string, val: LogicValue): boolean {
    const idx = this.pinIndexMap.get(`${nodeId}:${pinId}`);
    if (idx === undefined) return false;
    const nextByte = encodeLogicToByte(val);
    if (this.buffer[idx] === nextByte) return false;
    this.buffer[idx] = nextByte;
    return true;
  }

  syncFromNodeStates(
    nodeStates: Record<string, Record<string, LogicValue>>,
  ): void {
    for (const [nodeId, pins] of Object.entries(nodeStates)) {
      for (const [pinId, val] of Object.entries(pins)) {
        this.set(nodeId, pinId, val);
      }
    }
  }
}

export interface DeltaEvent {
  timeNs: number;
  seq: number;
  nodeId: string;
  pinId: string;
  value: LogicValue;
}

/**
 * Min-heap event queue ordered by simulation timestamp (timeNs, seq)
 * with a hard 50,000 pending-event DoS cap per tick.
 */
export class MinHeapEventQueue {
  private readonly heap: DeltaEvent[] = [];
  private readonly maxEvents: number;
  private totalEnqueued = 0;
  private nextSeq = 0;
  public overflowed = false;

  constructor(maxEvents = MAX_WORKER_DELTA_EVENTS) {
    this.maxEvents = Math.max(1, maxEvents);
  }

  get size(): number {
    return this.heap.length;
  }

  get processedCount(): number {
    return this.totalEnqueued;
  }

  push(timeNs: number, nodeId: string, pinId: string, value: LogicValue): boolean {
    if (this.totalEnqueued >= this.maxEvents || this.heap.length >= this.maxEvents) {
      this.overflowed = true;
      return false;
    }

    const event: DeltaEvent = {
      timeNs,
      seq: this.nextSeq,
      nodeId,
      pinId,
      value,
    };
    this.nextSeq += 1;
    this.totalEnqueued += 1;

    this.heap.push(event);
    this.bubbleUp(this.heap.length - 1);
    return true;
  }

  pop(): DeltaEvent | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0 && last !== undefined) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  peekTimeNs(): number | undefined {
    return this.heap[0]?.timeNs;
  }

  clear(): void {
    this.heap.length = 0;
    this.totalEnqueued = 0;
    this.nextSeq = 0;
    this.overflowed = false;
  }

  private isHigherPriority(a: DeltaEvent, b: DeltaEvent): boolean {
    if (a.timeNs !== b.timeNs) return a.timeNs < b.timeNs;
    return a.seq < b.seq;
  }

  private bubbleUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parentIdx = (idx - 1) >> 1;
      const curr = this.heap[idx];
      const parent = this.heap[parentIdx];
      if (!curr || !parent || !this.isHigherPriority(curr, parent)) break;
      this.heap[idx] = parent;
      this.heap[parentIdx] = curr;
      idx = parentIdx;
    }
  }

  private sinkDown(index: number): void {
    let idx = index;
    const length = this.heap.length;
    while (true) {
      const leftIdx = idx * 2 + 1;
      const rightIdx = idx * 2 + 2;
      let smallestIdx = idx;

      const smallest = this.heap[smallestIdx];
      const left = leftIdx < length ? this.heap[leftIdx] : undefined;
      const right = rightIdx < length ? this.heap[rightIdx] : undefined;

      if (left && smallest && this.isHigherPriority(left, smallest)) {
        smallestIdx = leftIdx;
      }

      const best = this.heap[smallestIdx];
      if (right && best && this.isHigherPriority(right, best)) {
        smallestIdx = rightIdx;
      }

      if (smallestIdx === idx) break;
      const tmp = this.heap[idx];
      const swapTarget = this.heap[smallestIdx];
      if (!tmp || !swapTarget) break;
      this.heap[idx] = swapTarget;
      this.heap[smallestIdx] = tmp;
      idx = smallestIdx;
    }
  }
}
