import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getTimingSpec } from '../src/data/timingSpecs.ts';
import { buildBusContentionViolation, resolveNetDrivers } from '../src/engine/netResolver.ts';
import { runSimulationTick } from '../src/engine/simulator.ts';
import type { CircuitNode, CircuitWire } from '../src/types/circuit.ts';

function makeNode(
  id: string,
  type: string,
  label: string,
  pins: CircuitNode['pins'],
  extra: Partial<CircuitNode> = {},
): CircuitNode {
  return {
    id,
    type,
    label,
    x: 0,
    y: 0,
    rotation: 0,
    pins,
    ...extra,
  };
}

function makeWire(
  id: string,
  fromNodeId: string,
  fromPinId: string,
  toNodeId: string,
  toPinId: string,
): CircuitWire {
  return { id, fromNodeId, fromPinId, toNodeId, toPinId };
}

describe('Phase 10 — Datasheet Timing Specs & IEEE-1164 Net Resolver', () => {
  it('provides authentic SN74LS datasheet propagation & setup/hold timings', () => {
    const ls00 = getTimingSpec('74LS00');
    assert.equal(ls00.tPlhNs, 9);
    assert.equal(ls00.tPhlNs, 10);

    const ls74 = getTimingSpec('74LS74');
    assert.equal(ls74.tPlhNs, 14);
    assert.equal(ls74.tPhlNs, 20);
    assert.equal(ls74.tSuNs, 20);
    assert.equal(ls74.tHoldNs, 5);
  });

  it('resolves strong vs weak drivers and flags 1+0 bus contention ERC', () => {
    const contend = resolveNetDrivers([
      { nodeId: 'a', pinId: 'Y', value: 1, weak: false },
      { nodeId: 'b', pinId: 'Y', value: 0, weak: false },
    ]);
    assert.equal(contend.value, 'X');
    assert.equal(contend.hasContention, true);

    const violation = buildBusContentionViolation(
      0,
      contend,
      ['w1'],
      new Map([
        ['a', 'AND-1'],
        ['b', 'NOT-2'],
      ]),
    );
    assert.ok(violation);
    assert.equal(violation.kind, 'bus_contention');
    assert.match(violation.message, /1\+0 -> X/);

    const pullOverride = resolveNetDrivers([
      { nodeId: 'p', pinId: 'OUT', value: 0, weak: true },
      { nodeId: 'd', pinId: 'Y', value: 1, weak: false },
    ]);
    assert.equal(pullOverride.value, 1);
    assert.equal(pullOverride.hasContention, false);
  });
});

describe('Phase 10 — Delta-Time Physics, Setup/Hold Checker & Hazards', () => {
  it('detects direct clock/data setup violation (t_su) and forces Q=X in real timing mode', () => {
    const clk = makeNode(
      'clk1',
      'CLK',
      'CLK-1',
      [{ id: 'CLK', label: 'CLK', direction: 'output', offsetX: 80, offsetY: 20 }],
      { switchValue: 1, state: { CLK: 0 } },
    );
    const dff = makeNode('ff1', 'D_FF', 'D-FF-1', [
      { id: 'PREn', label: 'PRE', direction: 'input', offsetX: 40, offsetY: 0 },
      { id: 'D', label: 'D', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'CLK', label: 'CLK', direction: 'input', offsetX: 0, offsetY: 80 },
      { id: 'CLRn', label: 'CLR', direction: 'input', offsetX: 40, offsetY: 120 },
      { id: 'Q', label: 'Q', direction: 'output', offsetX: 80, offsetY: 40 },
      { id: 'Qn', label: 'Qn', direction: 'output', offsetX: 80, offsetY: 80 },
    ]);

    const wires = [
      makeWire('w1', 'clk1', 'CLK', 'ff1', 'CLK'),
      makeWire('w2', 'clk1', 'CLK', 'ff1', 'D'),
    ];

    const res = runSimulationTick([clk, dff], wires, { timingMode: 'real' });
    assert.equal(res.timingViolations.length, 1);
    assert.equal(res.timingViolations[0].kind, 'setup');
    assert.equal(res.timingViolations[0].marginNs, -20);
    assert.equal(res.nodeStates['ff1']['Q'], 'X');
  });

  it('detects hold violation (t_h) when data arrives 4ns after rising clock edge', () => {
    const clk = makeNode(
      'clk1',
      'CLK',
      'CLK-1',
      [{ id: 'CLK', label: 'CLK', direction: 'output', offsetX: 80, offsetY: 20 }],
      { switchValue: 1, state: { CLK: 0 } },
    );
    const buf = makeNode(
      'buf1',
      'BUFFER',
      'BUF-1',
      [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 20 },
      ],
      { state: { A: 0, Y: 0 } },
    );
    const dff = makeNode(
      'ff1',
      'D_FF',
      'D-FF-1',
      [
        { id: 'PREn', label: 'PRE', direction: 'input', offsetX: 40, offsetY: 0 },
        { id: 'D', label: 'D', direction: 'input', offsetX: 0, offsetY: 40 },
        { id: 'CLK', label: 'CLK', direction: 'input', offsetX: 0, offsetY: 80 },
        { id: 'CLRn', label: 'CLR', direction: 'input', offsetX: 40, offsetY: 120 },
        { id: 'Q', label: 'Q', direction: 'output', offsetX: 80, offsetY: 40 },
        { id: 'Qn', label: 'Qn', direction: 'output', offsetX: 80, offsetY: 80 },
      ],
      { state: { D: 0, CLK: 0, PREn: 'Z', CLRn: 'Z', Q: 0, Qn: 1 } },
    );

    const wires = [
      makeWire('w1', 'clk1', 'CLK', 'ff1', 'CLK'),
      makeWire('w2', 'clk1', 'CLK', 'buf1', 'A'),
      makeWire('w3', 'buf1', 'Y', 'ff1', 'D'),
    ];

    const res = runSimulationTick([clk, buf, dff], wires, { timingMode: 'real' });
    assert.equal(res.timingViolations.length, 1);
    assert.equal(res.timingViolations[0].kind, 'hold');
    assert.equal(res.timingViolations[0].actualDeltaNs, 4);
    assert.equal(res.timingViolations[0].marginNs, -1);
    assert.equal(res.nodeStates['ff1']['Q'], 'X');
  });

  it('keeps clean synchronous D_FF free of timing violations when D is stable', () => {
    const sw = makeNode(
      'sw1',
      'SWITCH',
      'SW-1',
      [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      { switchValue: 1, state: { OUT: 1 } },
    );
    const clk = makeNode(
      'clk1',
      'CLK',
      'CLK-1',
      [{ id: 'CLK', label: 'CLK', direction: 'output', offsetX: 80, offsetY: 20 }],
      { switchValue: 1, state: { CLK: 0 } },
    );
    const dff = makeNode(
      'ff1',
      'D_FF',
      'D-FF-1',
      [
        { id: 'PREn', label: 'PRE', direction: 'input', offsetX: 40, offsetY: 0 },
        { id: 'D', label: 'D', direction: 'input', offsetX: 0, offsetY: 40 },
        { id: 'CLK', label: 'CLK', direction: 'input', offsetX: 0, offsetY: 80 },
        { id: 'CLRn', label: 'CLR', direction: 'input', offsetX: 40, offsetY: 120 },
        { id: 'Q', label: 'Q', direction: 'output', offsetX: 80, offsetY: 40 },
        { id: 'Qn', label: 'Qn', direction: 'output', offsetX: 80, offsetY: 80 },
      ],
      { state: { D: 1, CLK: 0, PREn: 'Z', CLRn: 'Z', Q: 0, Qn: 1 } },
    );

    const wires = [
      makeWire('w1', 'sw1', 'OUT', 'ff1', 'D'),
      makeWire('w2', 'clk1', 'CLK', 'ff1', 'CLK'),
    ];

    const res = runSimulationTick([sw, clk, dff], wires, { timingMode: 'real' });
    assert.equal(res.timingViolations.length, 0);
    assert.equal(res.nodeStates['ff1']['Q'], 1);
  });

  it('detects static-1 logic hazard in A + NOT(A) under nanosecond timing physics', () => {
    const sw = makeNode(
      'sw1',
      'SWITCH',
      'SW-1',
      [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      { switchValue: 0, state: { OUT: 1 } },
    );
    const inv = makeNode(
      'not1',
      'NOT',
      'NOT-1',
      [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 60, offsetY: 20 },
      ],
      { state: { A: 1, Y: 0 } },
    );
    const orGate = makeNode(
      'or1',
      'OR',
      'OR-1',
      [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
      ],
      { state: { A: 1, B: 0, Y: 1 } },
    );

    const wires = [
      makeWire('w1', 'sw1', 'OUT', 'inv1', 'A'),
      makeWire('w2', 'sw1', 'OUT', 'or1', 'A'),
      makeWire('w3', 'inv1', 'Y', 'or1', 'B'),
    ];
    // Fix wire from/to id referencing not1 cleanly
    wires[0].toNodeId = 'not1';
    wires[2].fromNodeId = 'not1';

    const res = runSimulationTick([sw, inv, orGate], wires, { timingMode: 'real' });
    assert.equal(res.nodeStates['or1']['Y'], 1);
    assert.ok(res.hazardEvents.some((h) => h.nodeId === 'or1' && h.kind === 'static-1'));
    assert.equal(res.criticalPathNs, 23);
  });

  it('triggers ERC contention when two switches drive opposite levels onto one net', () => {
    const swHi = makeNode(
      'sw1',
      'SWITCH',
      'SW-HI',
      [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      { switchValue: 1 },
    );
    const swLo = makeNode(
      'sw2',
      'SWITCH',
      'SW-LO',
      [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
      { switchValue: 0 },
    );
    const probe = makeNode('p1', 'PROBE', 'PROBE-1', [
      { id: 'IN', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20 },
    ]);

    const wires = [
      makeWire('w1', 'sw1', 'OUT', 'p1', 'IN'),
      makeWire('w2', 'sw2', 'OUT', 'p1', 'IN'),
    ];

    const res = runSimulationTick([swHi, swLo, probe], wires);
    assert.equal(res.wireValues['w1'], 'X');
    assert.equal(res.wireValues['w2'], 'X');
    assert.equal(res.nodeStates['p1']['IN'], 'X');
    assert.equal(res.ercViolations.length, 1);
    assert.equal(res.ercViolations[0].kind, 'bus_contention');
  });
});
