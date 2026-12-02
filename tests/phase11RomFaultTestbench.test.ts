import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec } from '../src/data/components.ts';
import { runSimulationTick } from '../src/engine/simulator.ts';
import {
  MAX_TESTBENCH_CYCLES,
  parseTestbenchInput,
  runHeadlessTestbench,
} from '../src/engine/testbenchRunner.ts';
import { MAX_ROM_BYTES, parseSafeCircuitJson } from '../src/utils/security.ts';
import type { CircuitNode, CircuitWire } from '../src/types/circuit.ts';

describe('Phase 11 — Programmable ROM / LUT & Stuck-At Fault Injection', () => {
  it('evaluates custom ROM_LUT truth table accurately across address lines', () => {
    const romSpec = getComponentSpec('ROM_LUT');
    assert.ok(romSpec);

    const a0: CircuitNode = {
      id: 'sw0',
      type: 'SWITCH',
      label: 'A0-SW',
      x: 0,
      y: 0,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      switchValue: 1,
    };
    const a1: CircuitNode = {
      id: 'sw1',
      type: 'SWITCH',
      label: 'A1-SW',
      x: 0,
      y: 60,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      switchValue: 1,
    };
    const rom: CircuitNode = {
      id: 'rom1',
      type: 'ROM_LUT',
      label: 'ROM-1',
      x: 160,
      y: 0,
      rotation: 0,
      pins: romSpec.pins.map((p) => ({ ...p })),
      romConfig: {
        addressBits: 4,
        dataBits: 4,
        // Word at address 0b0011 (3) = 0xA (binary 1010 -> D3=1, D2=0, D1=1, D0=0)
        table: [0x0, 0x1, 0x5, 0xa],
      },
    };

    const wires: CircuitWire[] = [
      { id: 'w1', fromNodeId: 'sw0', fromPinId: 'OUT', toNodeId: 'rom1', toPinId: 'A0' },
      { id: 'w2', fromNodeId: 'sw1', fromPinId: 'OUT', toNodeId: 'rom1', toPinId: 'A1' },
    ];

    const res = runSimulationTick([a0, a1, rom], wires);
    assert.equal(res.nodeStates['rom1']['D0'], 0);
    assert.equal(res.nodeStates['rom1']['D1'], 1);
    assert.equal(res.nodeStates['rom1']['D2'], 0);
    assert.equal(res.nodeStates['rom1']['D3'], 1);
    assert.equal(res.nodeStates['rom1']['D4'], 'Z');
  });

  it('forces S-A-1 pin fault visibly when applyFaults=true and ignores it in LAB mode', () => {
    const swA: CircuitNode = {
      id: 'sw1',
      type: 'SWITCH',
      label: 'SW-A',
      x: 0,
      y: 0,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      switchValue: 0,
    };
    const swB: CircuitNode = {
      id: 'sw2',
      type: 'SWITCH',
      label: 'SW-B',
      x: 0,
      y: 60,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      switchValue: 0,
    };
    const andGate: CircuitNode = {
      id: 'and1',
      type: 'AND',
      label: 'AND-1',
      x: 140,
      y: 0,
      rotation: 0,
      pins: [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
      ],
      pinFaults: { Y: 'SA1' },
    };
    const probe: CircuitNode = {
      id: 'p1',
      type: 'PROBE',
      label: 'PROBE-1',
      x: 280,
      y: 0,
      rotation: 0,
      pins: [{ id: 'IN', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20 }],
    };

    const wires: CircuitWire[] = [
      { id: 'w1', fromNodeId: 'sw1', fromPinId: 'OUT', toNodeId: 'and1', toPinId: 'A' },
      { id: 'w2', fromNodeId: 'sw2', fromPinId: 'OUT', toNodeId: 'and1', toPinId: 'B' },
      { id: 'w3', fromNodeId: 'and1', fromPinId: 'Y', toNodeId: 'p1', toPinId: 'IN' },
    ];

    // LAB mode ignores RESEARCH faults
    const labRes = runSimulationTick([swA, swB, andGate, probe], wires, { applyFaults: false });
    assert.equal(labRes.nodeStates['and1']['Y'], 0);
    assert.equal(labRes.nodeStates['p1']['IN'], 0);

    // RESEARCH mode applies Stuck-At-1 on AND-1.Y -> Probe reads 1 cleanly
    const resFaulted = runSimulationTick([swA, swB, andGate, probe], wires, {
      applyFaults: true,
    });
    assert.equal(resFaulted.nodeStates['and1']['Y'], 1);
    assert.equal(resFaulted.nodeStates['p1']['IN'], 1);
  });

  it('rejects oversized >64 KB ROM tables during security Zod import validation', () => {
    const romSpec = getComponentSpec('ROM_LUT')!;
    const oversizedPayload = {
      id: 'ckt_oversized_rom',
      name: 'Oversized ROM',
      schemaVersion: 1,
      createdAt: '2026-12-02T00:00:00Z',
      updatedAt: '2026-12-02T00:00:00Z',
      nodes: [
        {
          id: 'r1',
          type: 'ROM_LUT',
          label: 'ROM-1',
          x: 0,
          y: 0,
          rotation: 0,
          pins: romSpec.pins,
          romConfig: {
            addressBits: 8,
            dataBits: 8,
            table: Array(MAX_ROM_BYTES + 1).fill(1),
          },
        },
      ],
      wires: [],
    };
    const rawJson = JSON.stringify(oversizedPayload);
    const checked = parseSafeCircuitJson(rawJson, rawJson.length);
    assert.equal(checked.ok, false);
  });
});

describe('Phase 11 — Deterministic Headless Testbench Runner', () => {
  it('parses CSV & JSON vectors and enforces 10,000-cycle cap', () => {
    const csv = parseTestbenchInput('SW-1, SW-2, ?PROBE-1\n0, 0, 0\n1, 1, 1');
    assert.equal(csv.error, undefined);
    assert.equal(csv.vectors.length, 2);
    assert.equal(csv.vectors[1].expected['PROBE-1'], 1);

    const overCap = Array.from({ length: MAX_TESTBENCH_CYCLES + 1 }, () => ({
      inputs: { A: 0 },
      expected: { Y: 0 },
    }));
    const rejected = parseTestbenchInput(JSON.stringify(overCap));
    assert.ok(rejected.error);
  });

  it('executes 1,000-vector testbench in < 200ms with accurate pass/fail & coverage report', () => {
    const swA: CircuitNode = {
      id: 'sw1',
      type: 'SWITCH',
      label: 'SW-A',
      x: 0,
      y: 0,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      switchValue: 0,
    };
    const swB: CircuitNode = {
      id: 'sw2',
      type: 'SWITCH',
      label: 'SW-B',
      x: 0,
      y: 60,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      switchValue: 0,
    };
    const xorGate: CircuitNode = {
      id: 'xor1',
      type: 'XOR',
      label: 'XOR-1',
      x: 140,
      y: 0,
      rotation: 0,
      pins: [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
      ],
    };
    const probe: CircuitNode = {
      id: 'p1',
      type: 'PROBE',
      label: 'PROBE-1',
      x: 280,
      y: 0,
      rotation: 0,
      pins: [{ id: 'IN', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20 }],
    };
    const wires: CircuitWire[] = [
      { id: 'w1', fromNodeId: 'sw1', fromPinId: 'OUT', toNodeId: 'xor1', toPinId: 'A' },
      { id: 'w2', fromNodeId: 'sw2', fromPinId: 'OUT', toNodeId: 'xor1', toPinId: 'B' },
      { id: 'w3', fromNodeId: 'xor1', fromPinId: 'Y', toNodeId: 'p1', toPinId: 'IN' },
    ];

    const vectors = Array.from({ length: 1000 }, (_, i) => {
      const a = ((i >> 0) & 1) as 0 | 1;
      const b = ((i >> 1) & 1) as 0 | 1;
      return {
        cycle: i + 1,
        inputs: { 'SW-A': a, 'SW-B': b },
        expected: { 'PROBE-1': (a ^ b) as 0 | 1 },
      };
    });

    const report = runHeadlessTestbench([swA, swB, xorGate, probe], wires, vectors, {
      timingMode: 'ideal',
      applyFaults: false,
    });

    assert.equal(report.totalVectors, 1000);
    assert.equal(report.passedVectors, 1000);
    assert.equal(report.failedVectors, 0);
    assert.equal(report.coveragePct, 100);
    assert.ok(report.durationMs < 200, `Expected <200ms, got ${report.durationMs}ms`);
  });
});
