import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeByteToLogic,
  encodeLogicToByte,
  FlatPinBuffer,
  MAX_WORKER_DELTA_EVENTS,
  MinHeapEventQueue,
} from '../src/engine/simWorkerCore.ts';
import type { CircuitNode } from '../src/types/circuit.ts';

function makeDummyNodes(count: number): CircuitNode[] {
  const nodes: CircuitNode[] = [];
  for (let i = 0; i < count; i++) {
    nodes.push({
      id: `n_${i}`,
      type: 'AND',
      label: `AND-${i}`,
      x: (i % 40) * 120,
      y: Math.floor(i / 40) * 120,
      rotation: 0,
      pins: [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
      ],
      state: { A: 0, B: 1, Y: 0 },
    });
  }
  return nodes;
}

describe('Phase 8 Scaling Engine — FlatPinBuffer (Uint8Array)', () => {
  it('encodes and decodes all 4 IEEE-1164 logic states accurately', () => {
    for (const val of [0, 1, 'Z', 'X'] as const) {
      assert.equal(decodeByteToLogic(encodeLogicToByte(val)), val);
    }
  });

  it('allocates contiguous Uint8Array pin buffers for 1,200+ gate nodes', () => {
    const nodes = makeDummyNodes(1200);
    const flat = new FlatPinBuffer(nodes);

    assert.equal(flat.size, 3600);
    assert.ok(flat.buffer instanceof Uint8Array);
    assert.equal(flat.buffer.byteLength, 3600);
    assert.equal(flat.get('n_0', 'A'), 0);
    assert.equal(flat.get('n_0', 'B'), 1);

    assert.equal(flat.set('n_1199', 'Y', 'X'), true);
    assert.equal(flat.set('n_1199', 'Y', 'X'), false); // unchanged write returns false
    assert.equal(flat.get('n_1199', 'Y'), 'X');
    assert.equal(flat.get('missing', 'Y'), 'Z');
  });
});

describe('Phase 8 Scaling Engine — MinHeapEventQueue & 50k DoS Cap', () => {
  it('dequeues events strictly in timestamp + sequence order', () => {
    const queue = new MinHeapEventQueue();
    queue.push(25, 'u3', 'Y', 1);
    queue.push(9, 'u1', 'Y', 1);
    queue.push(15, 'u2', 'Y', 0);
    queue.push(9, 'u1b', 'Y', 'X');

    assert.equal(queue.size, 4);
    assert.equal(queue.peekTimeNs(), 9);

    const first = queue.pop();
    const second = queue.pop();
    const third = queue.pop();
    const fourth = queue.pop();

    assert.equal(first?.nodeId, 'u1');
    assert.equal(second?.nodeId, 'u1b');
    assert.equal(third?.nodeId, 'u2');
    assert.equal(fourth?.nodeId, 'u3');
    assert.equal(queue.pop(), undefined);
  });

  it('caps pending delta events at MAX_WORKER_DELTA_EVENTS (50,000) to prevent OOM', () => {
    const queue = new MinHeapEventQueue();
    assert.equal(MAX_WORKER_DELTA_EVENTS, 50_000);

    for (let i = 0; i < MAX_WORKER_DELTA_EVENTS; i++) {
      assert.equal(queue.push(i, 'u1', 'Y', (i % 2) as 0 | 1), true);
    }
    assert.equal(queue.overflowed, false);

    // 50,001st event must be rejected cleanly and trip overflowed flag
    assert.equal(queue.push(50_001, 'u1', 'Y', 1), false);
    assert.equal(queue.overflowed, true);
    assert.equal(queue.size, MAX_WORKER_DELTA_EVENTS);
  });
});
