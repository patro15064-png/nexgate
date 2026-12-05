import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gradeTestbenchReport, MAX_TESTBENCH_CYCLES } from '../src/engine/testbenchRunner.ts';
import type { CircuitNode, SavedCircuit, TestbenchRunReport } from '../src/types/circuit.ts';
import {
  buildAssignmentShareUrl,
  createAssignmentPayload,
  decodeAssignmentFromShareHash,
  encodeAssignmentToShareHash,
  MAX_ASSIGNMENT_VECTORS,
} from '../src/utils/assignmentShare.ts';

function makeCircuit(): SavedCircuit {
  const node: CircuitNode = {
    id: 'sw1',
    type: 'SWITCH',
    label: 'A',
    x: 0,
    y: 0,
    rotation: 0,
    pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
    switchValue: 0,
  };
  return {
    id: 'assignment-circuit',
    name: 'AND lab',
    schemaVersion: 1,
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    nodes: [node],
    wires: [],
  };
}

describe('M5 — test vectors, grading and assignment sharing', () => {
  it('calculates strict pass/fail grades from testbench reports', () => {
    const report: TestbenchRunReport = {
      totalVectors: 10,
      passedVectors: 8,
      failedVectors: 2,
      durationMs: 12,
      coveragePct: 60,
      toggledSignals: 3,
      totalSignals: 5,
      criticalPathNs: 0,
      mismatches: [],
    };
    assert.deepEqual(gradeTestbenchReport(report, 80), {
      scorePct: 80,
      passed: false,
      passingScorePct: 80,
      correctVectors: 8,
      totalVectors: 10,
      coveragePct: 60,
    });
    assert.equal(gradeTestbenchReport(report, 70).passed, false);
  });

  it('round-trips an assignment with circuit, vectors and passing threshold', () => {
    const circuit = makeCircuit();
    const vectors = [
      { cycle: 1, inputs: { A: 0 as const }, expected: { 'SW1.OUT': 0 as const } },
      { cycle: 2, inputs: { A: 1 as const }, expected: { 'SW1.OUT': 1 as const } },
    ];
    const created = createAssignmentPayload('Logic 101', circuit, vectors, 100);
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const encoded = encodeAssignmentToShareHash(created.payload);
    assert.equal(encoded.ok, true);
    if (!encoded.ok) return;
    assert.ok(encoded.hash.startsWith('#assignment='));
    const decoded = decodeAssignmentFromShareHash(encoded.hash);
    assert.equal(decoded.ok, true);
    if (!decoded.ok) return;
    assert.equal(decoded.payload.title, 'Logic 101');
    assert.equal(decoded.payload.passingScorePct, 100);
    assert.equal(decoded.payload.vectors.length, 2);
  });

  it('builds a same-origin assignment URL and rejects oversized vector suites', () => {
    const circuit = makeCircuit();
    const vectors = [
      { cycle: 1, inputs: { A: 0 as const }, expected: { 'SW1.OUT': 0 as const } },
    ];
    const created = createAssignmentPayload('M5 Assignment', circuit, vectors, 90);
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const url = buildAssignmentShareUrl(created.payload);
    assert.ok(url.startsWith('#assignment='));

    const tooMany = Array.from({ length: MAX_ASSIGNMENT_VECTORS + 1 }, (_, i) => ({
      cycle: i + 1,
      inputs: { A: 0 as const },
      expected: { 'SW1.OUT': 0 as const },
    }));
    assert.equal(createAssignmentPayload('Too large', circuit, tooMany, 100).ok, false);
  });

  it('keeps assignment vector cap aligned with the testbench cap', () => {
    assert.equal(MAX_ASSIGNMENT_VECTORS, MAX_TESTBENCH_CYCLES);
  });
});
