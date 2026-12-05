import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec } from '../src/data/components.ts';
import { PHASE3_CATALOG } from '../src/data/icCatalog.ts';
import { runBatchedClockHalfCycles } from '../src/engine/simRunner.ts';
import {
  runBatchedSimulationTicks,
  runSimulationTick,
} from '../src/engine/simulator.ts';
import { MAX_DELTA_STEPS_PER_TICK } from '../src/engine/scheduler.ts';
import type { CircuitNode, CircuitWire, LogicValue } from '../src/types/circuit.ts';
import { parseViewMode, VIEW_MODES, ViewModeSchema } from '../src/utils/viewModePrefs.ts';

function spawnNode(
  id: string,
  type: string,
  label = id,
  extra: Partial<CircuitNode> = {},
): CircuitNode {
  const spec = getComponentSpec(type);
  assert.ok(spec, `Expected component spec for ${type}`);
  return {
    id,
    type,
    label,
    x: 0,
    y: 0,
    rotation: 0,
    pins: spec.pins.map((p) => ({ ...p })),
    ...extra,
  };
}

function wire(
  id: string,
  fromNodeId: string,
  fromPinId: string,
  toNodeId: string,
  toPinId: string,
): CircuitWire {
  return { id, fromNodeId, fromPinId, toNodeId, toPinId };
}

function evalSingleIc(
  type: string,
  inputs: Record<string, LogicValue>,
  internalState?: Record<string, number>,
  prevState?: Record<string, LogicValue>,
) {
  const ic = spawnNode('ic1', type, type, {
    internalState,
    state: prevState,
  });
  const nodes: CircuitNode[] = [ic];
  const wires: CircuitWire[] = [];
  let idx = 0;

  for (const [pinId, val] of Object.entries(inputs)) {
    const swId = `drv_${idx}`;
    const sw = spawnNode(swId, 'SWITCH', swId, {
      switchValue: val === 1 ? 1 : 0,
    });
    if (val === 'X' || val === 'Z') {
      // Use direct pinOverrides via options for X/Z testing if needed, or dual-driver contention
      if (val === 'X') {
        const swHi = spawnNode(`${swId}_hi`, 'SWITCH', `${swId}_hi`, { switchValue: 1 });
        const swLo = spawnNode(`${swId}_lo`, 'SWITCH', `${swId}_lo`, { switchValue: 0 });
        nodes.push(swHi, swLo);
        wires.push(wire(`w_${idx}a`, swHi.id, 'OUT', ic.id, pinId));
        wires.push(wire(`w_${idx}b`, swLo.id, 'OUT', ic.id, pinId));
      }
    } else {
      nodes.push(sw);
      wires.push(wire(`w_${idx}`, swId, 'OUT', ic.id, pinId));
    }
    idx += 1;
  }

  return runSimulationTick(nodes, wires, { requirePower: false });
}

describe('M1 Gate 1.1 — 500+ Active Gates at 1 kHz (< 16.6ms Frame Budget)', () => {
  it('simulates 520 active gates at 1 kHz (33 half-cycles/frame) inside 16.6ms frame budget', () => {
    const clk = spawnNode('clk1', 'CLK', 'CLK-1', { switchValue: 0 });
    const nodes: CircuitNode[] = [clk];
    const wires: CircuitWire[] = [];

    // Build 520 active gates across 13 parallel 40-gate inverter/buffer chains
    for (let chain = 0; chain < 13; chain++) {
      let prevId = 'clk1';
      let prevPin = 'CLK';
      for (let stage = 0; stage < 40; stage++) {
        const id = `g_${chain}_${stage}`;
        const type = stage % 2 === 0 ? 'NOT' : 'BUFFER';
        nodes.push(spawnNode(id, type, id));
        wires.push(wire(`w_${id}`, prevId, prevPin, id, 'A'));
        prevId = id;
        prevPin = 'Y';
      }
    }

    assert.ok(nodes.length >= 521);

    // Warm up JIT once
    runBatchedClockHalfCycles(
      {
        nodes,
        wires,
        clockHz: 1000,
        requirePower: false,
        timingMode: 'ideal',
        applyFaults: false,
      },
      2,
      0,
      0.5,
    );

    const t0 = performance.now();
    // 1 kHz = 2,000 half-cycles/sec = ~33 half-cycles per 16.6ms 60 FPS frame
    const snapshot = runBatchedClockHalfCycles(
      {
        nodes,
        wires,
        clockHz: 1000,
        requirePower: false,
        timingMode: 'ideal',
        applyFaults: false,
      },
      33,
      0,
      0.5,
    );
    const elapsedMs = performance.now() - t0;

    assert.equal(snapshot.result.oscillationDetected, false);
    assert.ok(snapshot.packedPinStates instanceof Uint32Array);
    assert.ok(snapshot.packedPinStates.length > 0);
    assert.equal(snapshot.subFrameSamples.length, 33);
    assert.equal(snapshot.result.nodeStates['g_0_39']?.Y, 1);
    assert.ok(
      elapsedMs < 16.6,
      `Expected 520-gate 1 kHz frame batch inside 16.6ms frame budget, took ${elapsedMs.toFixed(2)}ms`,
    );
  });
});

describe('M1 Gate 1.2 — Odd-Inverter Ring Oscillator Protection & Loop Highlight', () => {
  it('halts a 3-inverter ring within the 64-step cap and identifies the exact loop', () => {
    const n1 = spawnNode('inv1', 'NOT', 'NOT-1');
    const n2 = spawnNode('inv2', 'NOT', 'NOT-2');
    const n3 = spawnNode('inv3', 'NOT', 'NOT-3');
    // Unrelated clean path that must NOT be flagged as oscillating
    const sw = spawnNode('sw_clean', 'SWITCH', 'SW-CLEAN', { switchValue: 1 });
    const probe = spawnNode('p_clean', 'PROBE', 'P-CLEAN');

    const wires: CircuitWire[] = [
      wire('w_osc1', 'inv1', 'Y', 'inv2', 'A'),
      wire('w_osc2', 'inv2', 'Y', 'inv3', 'A'),
      wire('w_osc3', 'inv3', 'Y', 'inv1', 'A'),
      wire('w_clean', 'sw_clean', 'OUT', 'p_clean', 'IN'),
    ];

    const nodes = [n1, n2, n3, sw, probe];
    const res = runSimulationTick(nodes, wires);
    assert.equal(res.oscillationDetected, true);
    assert.ok(res.deltaCount <= MAX_DELTA_STEPS_PER_TICK + 1);
    assert.ok(res.oscillatingNodeIds.includes('inv1'));
    assert.ok(res.oscillatingNodeIds.includes('inv2'));
    assert.ok(res.oscillatingNodeIds.includes('inv3'));
    assert.equal(res.oscillatingNodeIds.includes('sw_clean'), false);
    assert.ok(res.oscillatingWireIds.includes('w_osc1'));
    assert.ok(res.oscillatingWireIds.includes('w_osc2'));
    assert.ok(res.oscillatingWireIds.includes('w_osc3'));
    assert.equal(res.oscillatingWireIds.includes('w_clean'), false);

    const batchedRes = runBatchedSimulationTicks(nodes, wires, 1).result;
    assert.equal(batchedRes.oscillationDetected, true);
    assert.ok(batchedRes.oscillatingNodeIds.includes('inv1'));
    assert.ok(batchedRes.oscillatingNodeIds.includes('inv2'));
    assert.ok(batchedRes.oscillatingNodeIds.includes('inv3'));
    assert.ok(batchedRes.oscillatingWireIds.includes('w_osc1'));
    assert.ok(batchedRes.oscillatingWireIds.includes('w_osc2'));
    assert.ok(batchedRes.oscillatingWireIds.includes('w_osc3'));
    assert.equal(batchedRes.oscillatingWireIds.includes('w_clean'), false);
  });
});

describe('M1 Gate 1.3 — Cross-Coupled NAND SR Latch, Strict Edge Hardening & 4-State Integrity', () => {
  it('simulates cross-coupled NAND active-low SR latch deterministically', () => {
    const sBar = spawnNode('sb', 'SWITCH', 'S_BAR', { switchValue: 0 });
    const rBar = spawnNode('rb', 'SWITCH', 'R_BAR', { switchValue: 1 });
    const gTop = spawnNode('nand_top', 'NAND', 'NAND-Q');
    const gBot = spawnNode('nand_bot', 'NAND', 'NAND-Qn');

    const wires: CircuitWire[] = [
      wire('w1', 'sb', 'OUT', 'nand_top', 'A'),
      wire('w2', 'nand_bot', 'Y', 'nand_top', 'B'),
      wire('w3', 'rb', 'OUT', 'nand_bot', 'A'),
      wire('w4', 'nand_top', 'Y', 'nand_bot', 'B'),
    ];

    // S_bar=0, R_bar=1 -> SET (Q=1, Qn=0)
    let res = runSimulationTick([sBar, rBar, gTop, gBot], wires);
    assert.equal(res.oscillationDetected, false);
    assert.equal(res.nodeStates['nand_top']['Y'], 1);
    assert.equal(res.nodeStates['nand_bot']['Y'], 0);

    // S_bar=1, R_bar=1 -> HOLD (Q=1, Qn=0)
    sBar.switchValue = 1;
    gTop.state = res.nodeStates['nand_top'];
    gBot.state = res.nodeStates['nand_bot'];
    res = runSimulationTick([sBar, rBar, gTop, gBot], wires);
    assert.equal(res.nodeStates['nand_top']['Y'], 1);
    assert.equal(res.nodeStates['nand_bot']['Y'], 0);

    // S_bar=1, R_bar=0 -> RESET (Q=0, Qn=1)
    rBar.switchValue = 0;
    gTop.state = res.nodeStates['nand_top'];
    gBot.state = res.nodeStates['nand_bot'];
    res = runSimulationTick([sBar, rBar, gTop, gBot], wires);
    assert.equal(res.nodeStates['nand_top']['Y'], 0);
    assert.equal(res.nodeStates['nand_bot']['Y'], 1);

    // S_bar=1, R_bar=1 -> HOLD (Q=0, Qn=1)
    rBar.switchValue = 1;
    gTop.state = res.nodeStates['nand_top'];
    gBot.state = res.nodeStates['nand_bot'];
    res = runSimulationTick([sBar, rBar, gTop, gBot], wires);
    assert.equal(res.nodeStates['nand_top']['Y'], 0);
    assert.equal(res.nodeStates['nand_bot']['Y'], 1);
  });

  it('enforces strict 0->1 / 1->0 edge detection and forces X on X/Z clock transitions unless async PRE/CLR overrides', () => {
    // 1) D_FF valid rising edge 0 -> 1 latches D=1
    const dValid = evalSingleIc(
      'D_FF',
      { D: 1, CLK: 1 },
      { prevClk: 0, q: 0, qn: 1 },
      { CLK: 0 },
    );
    assert.equal(dValid.nodeStates['ic1']['Q'], 1);
    assert.equal(dValid.nodeStates['ic1']['Qn'], 0);

    // 2) D_FF invalid X -> 1 clock transition forces deterministic X
    const dFromX = evalSingleIc(
      'D_FF',
      { D: 1, CLK: 1 },
      { prevClk: 3, q: 0, qn: 1 }, // 3 = 'X'
      { CLK: 'X' },
    );
    assert.equal(dFromX.nodeStates['ic1']['Q'], 'X');
    assert.equal(dFromX.nodeStates['ic1']['Qn'], 'X');

    // 3) D_FF invalid Z -> 1 clock transition forces deterministic X
    const dFromZ = evalSingleIc(
      'D_FF',
      { D: 1, CLK: 1 },
      { prevClk: 2, q: 0, qn: 1 }, // 2 = 'Z'
      { CLK: 'Z' },
    );
    assert.equal(dFromZ.nodeStates['ic1']['Q'], 'X');

    // 4) Async PREn=0 overrides X clock transition -> Q=1, Qn=0
    const dAsyncPre = evalSingleIc(
      'D_FF',
      { PREn: 0, D: 0, CLK: 1 },
      { prevClk: 3, q: 0, qn: 1 },
      { CLK: 'X' },
    );
    assert.equal(dAsyncPre.nodeStates['ic1']['Q'], 1);
    assert.equal(dAsyncPre.nodeStates['ic1']['Qn'], 0);

    // 5) JK_FF valid falling edge 1 -> 0 toggles Q=0 -> 1 when J=1, K=1
    const jkValid = evalSingleIc(
      'JK_FF',
      { J: 1, K: 1, CLK: 0 },
      { prevClk: 1, q: 0, qn: 1 },
      { CLK: 1 },
    );
    assert.equal(jkValid.nodeStates['ic1']['Q'], 1);
    assert.equal(jkValid.nodeStates['ic1']['Qn'], 0);

    // 6) JK_FF invalid 1 -> X clock transition forces deterministic X
    const jkToX = evalSingleIc(
      'JK_FF',
      { J: 0, K: 0, CLK: 'X' },
      { prevClk: 1, q: 1, qn: 0 },
      { CLK: 1 },
    );
    assert.equal(jkToX.nodeStates['ic1']['Q'], 'X');
    assert.equal(jkToX.nodeStates['ic1']['Qn'], 'X');
  });

  it('enforces 4-state net resolution & deterministic X propagation on primitive gates', () => {
    const swHi = spawnNode('hi', 'SWITCH', 'HI', { switchValue: 1 });
    const swLo = spawnNode('lo', 'SWITCH', 'LO', { switchValue: 0 });
    const swMask = spawnNode('mask', 'SWITCH', 'MASK', { switchValue: 0 });
    const andGate = spawnNode('and1', 'AND', 'AND-1');
    const orGate = spawnNode('or1', 'OR', 'OR-1');
    const wires: CircuitWire[] = [
      // Drive AND.A with contention (1+0 -> X) and AND.B with independent 0 -> masked 0!
      wire('w1', 'hi', 'OUT', 'and1', 'A'),
      wire('w2', 'lo', 'OUT', 'and1', 'A'),
      wire('w3', 'mask', 'OUT', 'and1', 'B'),
      // Drive OR.A with contention (X) and OR.B with independent 0 -> unmasked X!
      wire('w4', 'hi', 'OUT', 'or1', 'A'),
      wire('w5', 'lo', 'OUT', 'or1', 'A'),
      wire('w6', 'mask', 'OUT', 'or1', 'B'),
    ];
    const res = runSimulationTick([swHi, swLo, swMask, andGate, orGate], wires);
    assert.equal(res.nodeStates['and1']['Y'], 0);
    assert.equal(res.nodeStates['or1']['Y'], 'X');
  });
});

describe('M1 Gate 1.4 — 100% of Existing 26 74xx ICs Regression Truth-Table Suite', () => {
  const ttlSpecs = PHASE3_CATALOG.filter((c) => c.category === 'ttl-74xx');

  it('verifies catalog contains all 26 74xx TTL ICs', () => {
    assert.equal(ttlSpecs.filter((spec) => spec.type.startsWith('74LS')).length, 26);
    assert.equal(ttlSpecs.filter((spec) => /^40(?:01|11|13|17|69|71|81)$/.test(spec.type)).length, 7);
  });

  it('passes combinational 74xx gates & MSI arithmetic/plexers/decoders', () => {
    assert.equal(evalSingleIc('74LS00', { '1A': 1, '1B': 1 }).nodeStates['ic1']['1Y'], 0);
    assert.equal(evalSingleIc('74LS00', { '1A': 1, '1B': 0 }).nodeStates['ic1']['1Y'], 1);

    assert.equal(evalSingleIc('74LS02', { '1A': 0, '1B': 0 }).nodeStates['ic1']['1Y'], 1);
    assert.equal(evalSingleIc('74LS02', { '1A': 1, '1B': 0 }).nodeStates['ic1']['1Y'], 0);

    assert.equal(evalSingleIc('74LS04', { '1A': 1, '2A': 0 }).nodeStates['ic1']['1Y'], 0);
    assert.equal(evalSingleIc('74LS04', { '1A': 1, '2A': 0 }).nodeStates['ic1']['2Y'], 1);

    assert.equal(evalSingleIc('74LS08', { '1A': 1, '1B': 1 }).nodeStates['ic1']['1Y'], 1);
    assert.equal(evalSingleIc('74LS08', { '1A': 1, '1B': 0 }).nodeStates['ic1']['1Y'], 0);

    assert.equal(evalSingleIc('74LS10', { '1A': 1, '1B': 1, '1C': 1 }).nodeStates['ic1']['1Y'], 0);
    assert.equal(evalSingleIc('74LS10', { '1A': 1, '1B': 0, '1C': 1 }).nodeStates['ic1']['1Y'], 1);

    assert.equal(evalSingleIc('74LS20', { '1A': 1, '1B': 1, '1C': 1, '1D': 1 }).nodeStates['ic1']['1Y'], 0);
    assert.equal(evalSingleIc('74LS20', { '1A': 1, '1B': 1, '1C': 0, '1D': 1 }).nodeStates['ic1']['1Y'], 1);

    assert.equal(evalSingleIc('74LS32', { '1A': 0, '1B': 1 }).nodeStates['ic1']['1Y'], 1);
    assert.equal(evalSingleIc('74LS32', { '1A': 0, '1B': 0 }).nodeStates['ic1']['1Y'], 0);

    assert.equal(evalSingleIc('74LS86', { '1A': 1, '1B': 0 }).nodeStates['ic1']['1Y'], 1);
    assert.equal(evalSingleIc('74LS86', { '1A': 1, '1B': 1 }).nodeStates['ic1']['1Y'], 0);

    // 74LS47D (active-LOW) & 74LS48 (active-HIGH) BCD 1 -> segments b,c ON
    const ls47 = evalSingleIc('74LS47D', { A: 1, B: 0, C: 0, D: 0, LT: 1, BI: 1, RBI: 1 });
    assert.equal(ls47.nodeStates['ic1']['a'], 1);
    assert.equal(ls47.nodeStates['ic1']['b'], 0);
    assert.equal(ls47.nodeStates['ic1']['c'], 0);

    const ls48 = evalSingleIc('74LS48', { A: 1, B: 0, C: 0, D: 0, LT: 1, BI: 1, RBI: 1 });
    assert.equal(ls48.nodeStates['ic1']['a'], 0);
    assert.equal(ls48.nodeStates['ic1']['b'], 1);
    assert.equal(ls48.nodeStates['ic1']['c'], 1);

    // 74LS83 4-bit adder: 9 + 7 + 1 = 17 (S1=1, S2=0, S3=0, S4=0, C4=1)
    const ls83 = evalSingleIc('74LS83', {
      A4: 1, A3: 0, A2: 0, A1: 1,
      B4: 0, B3: 1, B2: 1, B1: 1,
      C0: 1,
    });
    assert.equal(ls83.nodeStates['ic1']['S1'], 1);
    assert.equal(ls83.nodeStates['ic1']['S2'], 0);
    assert.equal(ls83.nodeStates['ic1']['C4'], 1);

    // 74LS85 4-bit comparator: A=10 > B=5
    const ls85 = evalSingleIc('74LS85', {
      A3: 1, A2: 0, A1: 1, A0: 0,
      B3: 0, B2: 1, B1: 0, B0: 1,
    });
    assert.equal(ls85.nodeStates['ic1']['Ogt'], 1);
    assert.equal(ls85.nodeStates['ic1']['Oeq'], 0);
    assert.equal(ls85.nodeStates['ic1']['Olt'], 0);

    // 74LS138 3-to-8 decoder: addr=5 -> Y5=0, others 1
    const ls138 = evalSingleIc('74LS138', { G1: 1, G2A: 0, G2B: 0, C: 1, B: 0, A: 1 });
    assert.equal(ls138.nodeStates['ic1']['Y5'], 0);
    assert.equal(ls138.nodeStates['ic1']['Y0'], 1);

    // 74LS139 dual 2-to-4 decoder: 1G=0, 1B=1, 1A=0 -> 1Y2=0
    const ls139 = evalSingleIc('74LS139', { '1G': 0, '1B': 1, '1A': 0 });
    assert.equal(ls139.nodeStates['ic1']['1Y2'], 0);
    assert.equal(ls139.nodeStates['ic1']['1Y0'], 1);

    // 74LS148 priority encoder: I5=0 active -> inverted binary 5 = 010 (A2=0, A1=1, A0=0), GS=0
    const ls148 = evalSingleIc('74LS148', { EI: 0, I5: 0 });
    assert.equal(ls148.nodeStates['ic1']['A2'], 0);
    assert.equal(ls148.nodeStates['ic1']['A1'], 1);
    assert.equal(ls148.nodeStates['ic1']['A0'], 0);
    assert.equal(ls148.nodeStates['ic1']['GS'], 0);

    // 74LS151 8-to-1 MUX: sel=3, D3=1 -> Y=1, W=0
    const ls151 = evalSingleIc('74LS151', { G: 0, C: 0, B: 1, A: 1, D3: 1 });
    assert.equal(ls151.nodeStates['ic1']['Y'], 1);
    assert.equal(ls151.nodeStates['ic1']['W'], 0);

    // 74LS153 dual 4-to-1 MUX: sel=2 -> 1Y=1C2
    const ls153 = evalSingleIc('74LS153', { '1G': 0, B: 1, A: 0, '1C2': 1 });
    assert.equal(ls153.nodeStates['ic1']['1Y'], 1);

    // 74LS157 quad 2-to-1 MUX: SEL=1 -> 1Y=1B
    const ls157 = evalSingleIc('74LS157', { G: 0, SEL: 1, '1A': 0, '1B': 1 });
    assert.equal(ls157.nodeStates['ic1']['1Y'], 1);

    // 74LS245 octal bus transceiver: OE=0, DIR=1 -> B1=A1
    const ls245 = evalSingleIc('74LS245', { OE: 0, DIR: 1, A1: 1, A2: 0 });
    assert.equal(ls245.nodeStates['ic1']['B1'], 1);
    assert.equal(ls245.nodeStates['ic1']['B2'], 0);
  });

  it('passes sequential 74xx flip-flops, counters, and shift register tests', () => {
    // 74LS73N dual JK-FF (falling edge)
    const ls73 = evalSingleIc(
      '74LS73N',
      { '1CLR': 1, '1J': 1, '1K': 0, '1CLK': 0 },
      { prevClk1: 1, q1: 0 },
      { '1CLK': 1 },
    );
    assert.equal(ls73.nodeStates['ic1']['1Q'], 1);
    assert.equal(ls73.nodeStates['ic1']['1Qn'], 0);

    // 74LS74 dual D-FF (rising edge)
    const ls74 = evalSingleIc(
      '74LS74',
      { '1PR': 1, '1CLR': 1, '1D': 1, '1CLK': 1 },
      { prevClk1: 0, q1: 0, qn1: 1 },
      { '1CLK': 0 },
    );
    assert.equal(ls74.nodeStates['ic1']['1Q'], 1);
    assert.equal(ls74.nodeStates['ic1']['1Qn'], 0);

    // 74LS90 decade counter (falling CKA toggles QA)
    const ls90 = evalSingleIc(
      '74LS90',
      { R01: 0, R02: 0, R91: 0, R92: 0, CKA: 0 },
      { prevCka: 1, qa: 0 },
      { CKA: 1 },
    );
    assert.equal(ls90.nodeStates['ic1']['QA'], 1);

    // 74LS93 4-bit ripple counter (falling CKA toggles QA)
    const ls93 = evalSingleIc(
      '74LS93',
      { R01: 0, R02: 0, CKA: 0 },
      { prevCka: 1, qa: 0 },
      { CKA: 1 },
    );
    assert.equal(ls93.nodeStates['ic1']['QA'], 1);

    // 74LS161 4-bit synchronous counter (rising CLK increments count 0 -> 1)
    const ls161 = evalSingleIc(
      '74LS161',
      { CLR: 1, LOAD: 1, ENP: 1, ENT: 1, CLK: 1 },
      { prevClk: 0, count: 0 },
      { CLK: 0 },
    );
    assert.equal(ls161.nodeStates['ic1']['QA'], 1);
    assert.equal(ls161.nodeStates['ic1']['QB'], 0);

    // 74LS193 up/down counter (rising UP increments 0 -> 1)
    const ls193 = evalSingleIc(
      '74LS193',
      { CLR: 0, LOAD: 1, DN: 1, UP: 1 },
      { prevUp: 0, prevDn: 1, count: 0 },
      { UP: 0 },
    );
    assert.equal(ls193.nodeStates['ic1']['QA'], 1);

    // 74LS194 4-bit bidirectional shift register (S1=0, S0=1 shift right SR=1 -> QA=1)
    const ls194 = evalSingleIc(
      '74LS194',
      { CLR: 1, S1: 0, S0: 1, SR: 1, CLK: 1 },
      { prevClk: 0, reg: 0 },
      { CLK: 0 },
    );
    assert.equal(ls194.nodeStates['ic1']['QA'], 1);
    assert.equal(ls194.nodeStates['ic1']['QB'], 0);
  });
});

describe('M1 Cockpit View Modes (Alt+1..5) Zod Validation', () => {
  it('validates all 5 ViewModeIds and fails safe to design on tampered input', () => {
    assert.equal(VIEW_MODES.length, 5);
    for (const m of VIEW_MODES) {
      assert.equal(ViewModeSchema.parse(m.id), m.id);
      assert.equal(parseViewMode(m.id), m.id);
    }
    assert.equal(parseViewMode(null), 'design');
    assert.equal(parseViewMode('__proto__'), 'design');
    assert.equal(parseViewMode('invalid_mode'), 'design');
  });
});
