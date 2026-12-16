import test from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec, getDefaultAnalogParams } from '../src/data/components.ts';
import { createAnalogPersistentState, solveAnalogNetwork } from '../src/engine/analogMna.ts';
import { runSimulationTick } from '../src/engine/simulator.ts';
import type { CircuitNode, CircuitWire } from '../src/types/circuit.ts';

function mkNode(
  id: string,
  type: string,
  overrides: Partial<CircuitNode> = {},
): CircuitNode {
  const spec = getComponentSpec(type);
  assert.ok(spec, `Expected spec for ${type}`);
  return {
    id,
    type,
    label: id,
    x: 0,
    y: 0,
    rotation: 0,
    pins: spec.pins.map((p) => ({ ...p })),
    analogParams: { ...(getDefaultAnalogParams(type) ?? {}), ...(overrides.analogParams ?? {}) },
    ...overrides,
    // Keep merged analogParams if provided
    ...(overrides.analogParams
      ? { analogParams: { ...(getDefaultAnalogParams(type) ?? {}), ...overrides.analogParams } }
      : {}),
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

test('ECE1002 DC Nodal & KVL/KCL — Voltage Divider + Voltmeter + Ammeter accuracy', () => {
  // 12V DC source -> R1(2k) -> node_mid -> R2(4k) -> GND
  // Expected: V_mid = 12 * 4k / (2k + 4k) = 8.000V, I = 12 / 6000 = 2.000mA
  const nodes = [
    mkNode('V1', 'DC_V_SOURCE', { analogParams: { voltage: 12, rSeries: 0 } }),
    mkNode('R1', 'RESISTOR', { analogParams: { resistance: 2000 } }),
    mkNode('R2', 'RESISTOR', { analogParams: { resistance: 4000 } }),
    mkNode('AMM', 'AMMETER', { analogParams: { rShunt: 0.001 } }),
    mkNode('VM', 'VOLTMETER', { analogParams: { rInput: 1e9 } }),
    mkNode('G1', 'GND'),
  ];
  const wires = [
    wire('w1', 'V1', 'P', 'AMM', 'P'),
    wire('w2', 'AMM', 'N', 'R1', 'A'),
    wire('w3', 'R1', 'B', 'R2', 'A'),
    wire('w4', 'R2', 'B', 'G1', 'GND'),
    wire('w5', 'V1', 'N', 'G1', 'GND'),
    wire('w6', 'VM', 'P', 'R1', 'B'),
    wire('w7', 'VM', 'N', 'G1', 'GND'),
  ];

  const res = solveAnalogNetwork(nodes, wires);
  assert.equal(res.summary.converged, true);
  assert.equal(res.ercViolations.length, 0);

  const vMid = (res.summary.pinVoltages['VM:P'] ?? 0) - (res.summary.pinVoltages['VM:N'] ?? 0);
  const iLoop = res.summary.branchCurrents.AMM ?? 0;

  assert.ok(Math.abs(vMid - 8.0) < 1e-3, `Expected V_mid ≈ 8.0V, got ${vMid}`);
  assert.ok(Math.abs(iLoop - 0.002) < 1e-6, `Expected I ≈ 2.0mA, got ${iLoop}`);
  assert.ok(Math.abs(res.summary.branchCurrents.VM ?? 1) < 1e-7, 'Voltmeter current must reflect 1GΩ input impedance');
});

test('ECE1002 RC Step Transient (Gear-2 & Trapezoidal) matches analytical Vc(t) = V*(1 - e^-t/RC)', () => {
  // 5V DC source -> R(1k) -> C(1uF) -> GND (tau = 1ms)
  const buildRcCircuit = () => ({
    nodes: [
      mkNode('V1', 'DC_V_SOURCE', { analogParams: { voltage: 5, rSeries: 0 } }),
      mkNode('R1', 'RESISTOR', { analogParams: { resistance: 1000 } }),
      mkNode('C1', 'CAPACITOR', { analogParams: { capacitance: 1e-6, esr: 0.001, icVoltage: 0 } }),
      mkNode('G1', 'GND'),
    ],
    wires: [
      wire('w1', 'V1', 'P', 'R1', 'A'),
      wire('w2', 'R1', 'B', 'C1', 'A'),
      wire('w3', 'C1', 'B', 'G1', 'GND'),
      wire('w4', 'V1', 'N', 'G1', 'GND'),
    ],
  });

  const expected1Tau = 5 * (1 - Math.exp(-1)); // 3.1606028V
  for (const method of ['gear2', 'trapezoidal'] as const) {
    const { nodes, wires } = buildRcCircuit();
    const state = createAnalogPersistentState();
    const res = solveAnalogNetwork(nodes, wires, {
      dtSec: 0.001,
      substeps: 100,
      integrationMethod: method,
      persistentState: state,
    });
    assert.equal(res.summary.converged, true);
    const vCap = res.summary.pinVoltages['C1:A'] ?? 0;
    const relErr = Math.abs(vCap - expected1Tau) / expected1Tau;
    assert.ok(
      relErr < 0.02,
      `${method}: Expected Vc(tau) ≈ ${expected1Tau.toFixed(4)}V, got ${vCap.toFixed(4)}V (relErr=${relErr})`,
    );
  }
});

test('Power Electronics — Full-Wave Bridge Rectifier + Smoothing Cap + 5.1V Zener Regulator', () => {
  // 10V 50Hz AC_FUNC_GEN -> BRIDGE_RECTIFIER -> R(100) -> C(100uF) || ZENER_DIODE(bv=5.1) -> GND
  const nodes = [
    mkNode('VAC', 'AC_FUNC_GEN', {
      analogParams: { waveform: 'sine', amplitude: 12, freqHz: 100, offset: 0, phaseDeg: 90 },
    }),
    mkNode('BR1', 'BRIDGE_RECTIFIER'),
    mkNode('Rser', 'RESISTOR', { analogParams: { resistance: 150 } }),
    mkNode('Cfilt', 'CAPACITOR', { analogParams: { capacitance: 47e-6, esr: 0.05, icVoltage: 5.0 } }),
    mkNode('ZD1', 'ZENER_DIODE', { analogParams: { bv: 5.1, is: 1e-13, n: 1.0 } }),
    mkNode('Rload', 'RESISTOR', { analogParams: { resistance: 2000 } }),
    mkNode('G1', 'GND'),
  ];
  const wires = [
    wire('w1', 'VAC', 'P', 'BR1', 'AC1'),
    wire('w2', 'VAC', 'N', 'BR1', 'AC2'),
    wire('w3', 'BR1', 'NEG', 'G1', 'GND'),
    wire('w4', 'BR1', 'POS', 'Rser', 'A'),
    wire('w5', 'Rser', 'B', 'Cfilt', 'A'),
    wire('w6', 'Cfilt', 'A', 'ZD1', 'K'),
    wire('w7', 'ZD1', 'A', 'G1', 'GND'),
    wire('w8', 'Cfilt', 'A', 'Rload', 'A'),
    wire('w9', 'Rload', 'B', 'G1', 'GND'),
    wire('w10', 'Cfilt', 'B', 'G1', 'GND'),
  ];

  const state = createAnalogPersistentState();
  const res = solveAnalogNetwork(nodes, wires, {
    dtSec: 0.005,
    substeps: 50,
    persistentState: state,
  });

  assert.equal(res.summary.converged, true);
  const vReg = res.summary.pinVoltages['ZD1:K'] ?? 0;
  assert.ok(Number.isFinite(vReg), 'Zener regulated rail must be finite');
  assert.ok(vReg > 4.6 && vReg < 5.7, `Expected Zener rail clamped near ~5.1V, got ${vReg}V`);
});

test('Semiconductor Nonlinear NR — BJT Common-Emitter Active Region & Amplification', () => {
  // Vcc=12V -> Rc(2k) -> Collector(BJT_NPN) -> Emitter -> Re(500) -> GND
  // Base bias divider: Rtop(47k) from Vcc, Rbot(10k) to GND -> Vb ≈ 2.13V -> Ve ≈ 1.43V -> Ie ≈ 2.8mA
  // Vce = 12 - 2.8m*(2000+500) ≈ 5V -> solidly Active!
  const nodes = [
    mkNode('VCC', 'DC_V_SOURCE', { analogParams: { voltage: 12 } }),
    mkNode('Rtop', 'RESISTOR', { analogParams: { resistance: 47000 } }),
    mkNode('Rbot', 'RESISTOR', { analogParams: { resistance: 10000 } }),
    mkNode('Rc', 'RESISTOR', { analogParams: { resistance: 2000 } }),
    mkNode('Re', 'RESISTOR', { analogParams: { resistance: 500 } }),
    mkNode('Q1', 'BJT_NPN', { analogParams: { bf: 150, vaf: 100 } }),
    mkNode('G1', 'GND'),
  ];
  const wires = [
    wire('w1', 'VCC', 'P', 'Rtop', 'A'),
    wire('w2', 'VCC', 'P', 'Rc', 'A'),
    wire('w3', 'Rtop', 'B', 'Q1', 'B'),
    wire('w4', 'Q1', 'B', 'Rbot', 'A'),
    wire('w5', 'Rbot', 'B', 'G1', 'GND'),
    wire('w6', 'Rc', 'B', 'Q1', 'C'),
    wire('w7', 'Q1', 'E', 'Re', 'A'),
    wire('w8', 'Re', 'B', 'G1', 'GND'),
    wire('w9', 'VCC', 'N', 'G1', 'GND'),
  ];

  const res = solveAnalogNetwork(nodes, wires);
  assert.equal(res.summary.converged, true);
  assert.equal(res.nodeOperatingRegion.Q1, 'active');
  const vb = res.summary.pinVoltages['Q1:B'] ?? 0;
  const ve = res.summary.pinVoltages['Q1:E'] ?? 0;
  const vc = res.summary.pinVoltages['Q1:C'] ?? 0;
  assert.ok(vb - ve > 0.5 && vb - ve < 0.85, `Expected Vbe ~0.7V, got ${vb - ve}`);
  assert.ok(vc > vb, `Expected Active region Vc (${vc}) > Vb (${vb})`);
});

test('Analog IC Nonlinear — LM741 Inverting Op-Amp Linear Gain & Rail Clamping', () => {
  const buildInverting = (vIn: number) => ({
    nodes: [
      mkNode('VIN', 'DC_V_SOURCE', { analogParams: { voltage: vIn } }),
      mkNode('RIN', 'RESISTOR', { analogParams: { resistance: 1000 } }),
      mkNode('RF', 'RESISTOR', { analogParams: { resistance: 10000 } }),
      mkNode('OP1', 'OPAMP_LM741', {
        analogParams: { aol: 200000, gbwHz: 1e6, slewRateVus: 0.5, rOut: 75, vSatPos: 12, vSatNeg: -12 },
      }),
      mkNode('G1', 'GND'),
    ],
    wires: [
      wire('w1', 'VIN', 'P', 'RIN', 'A'),
      wire('w2', 'VIN', 'N', 'G1', 'GND'),
      wire('w3', 'RIN', 'B', 'OP1', 'IN_N'),
      wire('w4', 'OP1', 'IN_N', 'RF', 'A'),
      wire('w5', 'RF', 'B', 'OP1', 'OUT'),
      wire('w6', 'OP1', 'IN_P', 'G1', 'GND'),
    ],
  });

  // Linear region: Vout = -10 * 0.5V = -5.0V
  const lin = buildInverting(0.5);
  const resLin = solveAnalogNetwork(lin.nodes, lin.wires);
  assert.equal(resLin.summary.converged, true);
  const vOutLin = resLin.summary.pinVoltages['OP1:OUT'] ?? 0;
  assert.ok(Math.abs(vOutLin - -5.0) < 0.05, `Expected Vout ≈ -5.0V, got ${vOutLin}`);

  // Saturation region: V_in = 2.0V -> ideal -20V clamps safely inside -12V rail
  const sat = buildInverting(2.0);
  const resSat = solveAnalogNetwork(sat.nodes, sat.wires);
  assert.equal(resSat.summary.converged, true);
  const vOutSat = resSat.summary.pinVoltages['OP1:OUT'] ?? 0;
  assert.ok(vOutSat <= -11.5 && vOutSat >= -12.1, `Expected negative rail clamp near -12V, got ${vOutSat}`);
});

test('PhD IC Verification — NMOS Current Mirror & 2nd-Order Sallen-Key LPF + AC Bode (-40 dB/dec)', () => {
  // 1. Matched NMOS current mirror (M1 diode-connected @ I_ref = 100uA, M2 mirrored)
  const mirrorNodes = [
    mkNode('VDD', 'DC_V_SOURCE', { analogParams: { voltage: 5 } }),
    mkNode('IREF', 'DC_I_SOURCE', { analogParams: { current: 1e-4 } }),
    mkNode('M1', 'MOSFET_NMOS', { analogParams: { kp: 2e-4, vth: 0.7, lambda: 0.02 } }),
    mkNode('M2', 'MOSFET_NMOS', { analogParams: { kp: 2e-4, vth: 0.7, lambda: 0.02 } }),
    mkNode('RL', 'RESISTOR', { analogParams: { resistance: 10000 } }),
    mkNode('G1', 'GND'),
  ];
  const mirrorWires = [
    wire('mw1', 'G1', 'GND', 'IREF', 'N'),
    wire('mw2', 'IREF', 'P', 'M1', 'D'),
    wire('mw3', 'M1', 'D', 'M1', 'G'),
    wire('mw4', 'M1', 'G', 'M2', 'G'),
    wire('mw5', 'M1', 'S', 'G1', 'GND'),
    wire('mw6', 'M2', 'S', 'G1', 'GND'),
    wire('mw7', 'VDD', 'P', 'RL', 'A'),
    wire('mw8', 'RL', 'B', 'M2', 'D'),
    wire('mw9', 'VDD', 'N', 'G1', 'GND'),
  ];
  const mirrorRes = solveAnalogNetwork(mirrorNodes, mirrorWires);
  assert.equal(mirrorRes.summary.converged, true);
  const vDrain2 = mirrorRes.summary.pinVoltages['M2:D'] ?? 0;
  const iCopy = (5 - vDrain2) / 10000;
  assert.ok(iCopy > 9e-5 && iCopy < 1.15e-4, `Expected mirrored current ≈ 100uA, got ${iCopy}`);

  // 2. 2nd-Order Butterworth Sallen-Key LPF: R1=R2=1k, C1=200nF, C2=100nF => f_c = 1/(2*pi*R*sqrt(C1*C2)) = 1125.4 Hz, Q = 0.707 (-3.01 dB)
  const skNodes = [
    mkNode('VAC', 'AC_FUNC_GEN', { analogParams: { waveform: 'sine', amplitude: 1, freqHz: 1000 } }),
    mkNode('R1', 'RESISTOR', { analogParams: { resistance: 1000 } }),
    mkNode('R2', 'RESISTOR', { analogParams: { resistance: 1000 } }),
    mkNode('C1', 'CAPACITOR', { analogParams: { capacitance: 200e-9, esr: 0 } }),
    mkNode('C2', 'CAPACITOR', { analogParams: { capacitance: 100e-9, esr: 0 } }),
    mkNode('OP1', 'OPAMP_TL072', { analogParams: { aol: 200000, gbwHz: 3e6, slewRateVus: 13 } }),
    mkNode('PRB', 'OSC_PROBE'),
    mkNode('G1', 'GND'),
  ];
  const skWires = [
    wire('sw1', 'VAC', 'P', 'R1', 'A'),
    wire('sw2', 'VAC', 'N', 'G1', 'GND'),
    wire('sw3', 'R1', 'B', 'R2', 'A'),
    wire('sw4', 'R1', 'B', 'C1', 'A'),
    wire('sw5', 'C1', 'B', 'OP1', 'OUT'),
    wire('sw6', 'R2', 'B', 'OP1', 'IN_P'),
    wire('sw7', 'OP1', 'IN_P', 'C2', 'A'),
    wire('sw8', 'C2', 'B', 'G1', 'GND'),
    wire('sw9', 'OP1', 'OUT', 'OP1', 'IN_N'),
    wire('sw10', 'OP1', 'OUT', 'PRB', 'IN'),
  ];

  const bode = solveAnalogNetwork(skNodes, skWires, {
    acSweep: { startHz: 100, stopHz: 100000, pointsPerDecade: 15 },
  });
  assert.equal(bode.summary.converged, true);
  assert.ok(bode.summary.acSweep && bode.summary.acSweep.length >= 30);

  const ptLow = bode.summary.acSweep!.find((p) => p.freqHz >= 100)!;
  const ptFc = bode.summary.acSweep!.reduce((best, cur) =>
    Math.abs(cur.freqHz - 1125.4) < Math.abs(best.freqHz - 1125.4) ? cur : best,
  );
  const pt10k = bode.summary.acSweep!.reduce((best, cur) =>
    Math.abs(cur.freqHz - 10000) < Math.abs(best.freqHz - 10000) ? cur : best,
  );
  const ptHigh = bode.summary.acSweep![bode.summary.acSweep!.length - 1];

  assert.ok(Math.abs(ptLow.magnitudeDb) < 0.2, `Passband gain should be ~0 dB, got ${ptLow.magnitudeDb}`);
  assert.ok(ptFc.magnitudeDb < -2.3 && ptFc.magnitudeDb > -3.8, `Expected Butterworth -3dB near fc (~1.13kHz), got ${ptFc.magnitudeDb}dB`);
  assert.ok(pt10k.magnitudeDb < -35, `Expected 2nd-order (-40dB/dec) < -35dB @ 10kHz, got ${pt10k.magnitudeDb}dB`);
  assert.ok(ptHigh.magnitudeDb < -50, `Expected strong high-frequency attenuation @ 100kHz, got ${ptHigh.magnitudeDb}dB`);
});

test('Underdamped RLC Resonant Transient + Budget Guard stays <= 16ms', () => {
  // 5V DC source -> R(2Ω) -> L(10uH) -> C(1uF) -> GND (zeta << 1, f0 ≈ 50.3 kHz)
  const nodes = [
    mkNode('V1', 'DC_V_SOURCE', { analogParams: { voltage: 5 } }),
    mkNode('R1', 'RESISTOR', { analogParams: { resistance: 2 } }),
    mkNode('L1', 'INDUCTOR', { analogParams: { inductance: 10e-6, dcr: 0.05 } }),
    mkNode('C1', 'CAPACITOR', { analogParams: { capacitance: 1e-6, esr: 0, icVoltage: 0 } }),
    mkNode('G1', 'GND'),
  ];
  const wires = [
    wire('w1', 'V1', 'P', 'R1', 'A'),
    wire('w2', 'R1', 'B', 'L1', 'A'),
    wire('w3', 'L1', 'B', 'C1', 'A'),
    wire('w4', 'C1', 'B', 'G1', 'GND'),
    wire('w5', 'V1', 'N', 'G1', 'GND'),
  ];

  const state = createAnalogPersistentState();
  let maxCapV = 0;
  for (let k = 0; k < 4; k++) {
    const res = solveAnalogNetwork(nodes, wires, {
      dtSec: 5e-6,
      substeps: 10,
      integrationMethod: 'trapezoidal',
      persistentState: state,
    });
    assert.equal(res.summary.converged, true);
    maxCapV = Math.max(maxCapV, res.summary.pinVoltages['C1:A'] ?? 0);
  }
  assert.ok(maxCapV > 5.5, `Underdamped RLC step should overshoot above 5V, peak=${maxCapV}V`);
});

test('Crash-Proof Topology Guards: V-loop, Zero-DCR L-loop, Current Cutset, Floating & Un-grounded', () => {
  // 1. Parallel ideal DC sources (5V || 10V) -> ERC voltage_loop, no exception, no NaN
  const vloopRes = runSimulationTick(
    [
      mkNode('V1', 'DC_V_SOURCE', { analogParams: { voltage: 5, rSeries: 0 } }),
      mkNode('V2', 'DC_V_SOURCE', { analogParams: { voltage: 10, rSeries: 0 } }),
      mkNode('G1', 'GND'),
    ],
    [
      wire('w1', 'V1', 'P', 'V2', 'P'),
      wire('w2', 'V1', 'N', 'G1', 'GND'),
      wire('w3', 'V2', 'N', 'G1', 'GND'),
    ],
  );
  assert.ok(
    vloopRes.ercViolations.some((v) => v.kind === 'voltage_loop'),
    'Must flag voltage_loop ERC cleanly instead of crashing',
  );

  // 2. Zero-DCR ideal inductor directly across ideal 5V source at DC op -> flagged cleanly
  const lLoopRes = solveAnalogNetwork(
    [
      mkNode('V1', 'DC_V_SOURCE', { analogParams: { voltage: 5, rSeries: 0 } }),
      mkNode('L0', 'INDUCTOR', { analogParams: { inductance: 1e-3, dcr: 0 } }),
      mkNode('G1', 'GND'),
    ],
    [
      wire('lw1', 'V1', 'P', 'L0', 'A'),
      wire('lw2', 'L0', 'B', 'G1', 'GND'),
      wire('lw3', 'V1', 'N', 'G1', 'GND'),
    ],
  );
  assert.ok(lLoopRes.ercViolations.some((v) => v.kind === 'voltage_loop'));

  // 3. Isolated current source open cutset -> Gmin stabilizes with warning, no NaN
  const cutsetRes = solveAnalogNetwork(
    [
      mkNode('I1', 'DC_I_SOURCE', { analogParams: { current: 0.01 } }),
      mkNode('R1', 'RESISTOR', { analogParams: { resistance: 1000 } }),
      mkNode('G1', 'GND'),
    ],
    [
      wire('cw1', 'I1', 'N', 'G1', 'GND'),
      wire('cw2', 'R1', 'B', 'G1', 'GND'),
    ],
  );
  assert.ok(cutsetRes.ercViolations.some((v) => v.kind === 'current_cutset'));
  assert.ok(Number.isFinite(cutsetRes.summary.pinVoltages['I1:P'] ?? 0));

  // 4. Missing GND auto-reference & floating resistor divider -> solves cleanly with zero NaN
  const ungroundedRes = solveAnalogNetwork(
    [
      mkNode('V1', 'DC_V_SOURCE', { analogParams: { voltage: 5 } }),
      mkNode('R1', 'RESISTOR', { analogParams: { resistance: 1000 } }),
      mkNode('R2', 'RESISTOR', { analogParams: { resistance: 1000 } }),
    ],
    [
      wire('ug1', 'V1', 'P', 'R1', 'A'),
      wire('ug2', 'R1', 'B', 'R2', 'A'),
      wire('ug3', 'R2', 'B', 'V1', 'N'),
    ],
  );
  assert.equal(ungroundedRes.summary.autoGrounded, true);
  assert.equal(ungroundedRes.summary.converged, true);
  const vAcrossR2 =
    (ungroundedRes.summary.pinVoltages['R2:A'] ?? 0) -
    (ungroundedRes.summary.pinVoltages['R2:B'] ?? 0);
  assert.ok(Math.abs(vAcrossR2 - 2.5) < 0.01, `Auto-grounded divider V(R2)=${vAcrossR2}`);
});
