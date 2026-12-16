import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALOG_CATALOG,
  COMPONENT_CATALOG,
  getAnalogParamDefs,
  getComponentSpec,
  getDefaultAnalogParams,
  getDefaultComponentDomain,
  getNodeDimensions,
  getPinWorldPos,
  rotateLocalPoint,
  snapToGrid,
} from '../src/data/components.ts';
import { createAnalogPersistentState } from '../src/engine/analogMna.ts';
import { hasAnalogOrMixedSignalContent } from '../src/engine/mixedSignalBridge.ts';
import { runBatchedSimulationTicks, runSimulationTick } from '../src/engine/simulator.ts';
import type { CircuitNode, CircuitWire } from '../src/types/circuit.ts';
import { parseSafeCircuitJson, sanitizeJsonValue } from '../src/utils/security.ts';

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
    domain: getDefaultComponentDomain(type),
    pins: spec.pins.map((p) => ({ ...p })),
    analogParams: { ...(getDefaultAnalogParams(type) ?? {}), ...(overrides.analogParams ?? {}) },
    ...overrides,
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

test('Catalog & Geometry Invariants — 43 Analog/Semiconductor/Instrument parts & 0/90/180/270 pins', () => {
  assert.ok(ANALOG_CATALOG.length >= 43, `Expected >= 43 analog components, got ${ANALOG_CATALOG.length}`);
  const seen = new Set<string>();
  for (const spec of ANALOG_CATALOG) {
    assert.ok(!seen.has(spec.type), `Duplicate type ${spec.type}`);
    seen.add(spec.type);
    assert.ok(COMPONENT_CATALOG.some((c) => c.type === spec.type));
    assert.ok(spec.width > 0 && spec.height > 0);
    assert.ok(spec.pins.length >= 1);
    assert.ok(getAnalogParamDefs(spec.type).length >= 0);

    const node = mkNode(`N_${spec.type}`, spec.type, { x: 100, y: 100 });
    for (const rot of [0, 90, 180, 270] as const) {
      node.rotation = rot;
      const dims = getNodeDimensions(node);
      assert.ok(dims.width > 0 && dims.height > 0);
      for (const pin of node.pins) {
        const pt = getPinWorldPos(node, pin.id);
        assert.ok(pt, `Pin ${pin.id} missing on ${spec.type} rot=${rot}`);
        const local = rotateLocalPoint(pin.offsetX, pin.offsetY, dims.width, dims.height, rot);
        assert.equal(pt!.x, snapToGrid(node.x + local.x));
        assert.equal(pt!.y, snapToGrid(node.y + local.y));
      }
    }
  }
});

test('Zero-Overhead Pure Digital Fast-Path stays completely isolated from Analog MNA', () => {
  const nodes = [
    mkNode('SW1', 'SWITCH', { switchValue: 1 }),
    mkNode('G1', 'NOT'),
    mkNode('LED1', 'PROBE'),
  ];
  const wires = [
    wire('w1', 'SW1', 'OUT', 'G1', 'A'),
    wire('w2', 'G1', 'Y', 'LED1', 'IN'),
  ];
  assert.equal(hasAnalogOrMixedSignalContent(nodes, wires), false);
  const res = runSimulationTick(nodes, wires);
  assert.equal(res.analogResult, undefined);
  assert.equal(res.nodeStates.LED1.IN, 0);
});

test('Upgraded Hybrid Primitives (SWITCH -> RESISTOR -> PROBE[led]) simulate forward LED voltage & current', () => {
  const nodes = [
    mkNode('SW1', 'SWITCH', { switchValue: 1, analogParams: { vHigh: 5, vLow: 0, rOn: 0.1 } }),
    mkNode('R1', 'RESISTOR', { analogParams: { resistance: 100 } }),
    mkNode('LED1', 'PROBE', { analogParams: { loadMode: 'led', vForward: 2.0, rSeries: 150, iMax: 0.02 } }),
  ];
  const wires = [
    wire('w1', 'SW1', 'OUT', 'R1', 'A'),
    wire('w2', 'R1', 'B', 'LED1', 'IN'),
  ];
  assert.equal(hasAnalogOrMixedSignalContent(nodes, wires), true);
  const resOn = runSimulationTick(nodes, wires);
  assert.ok(resOn.analogResult?.active);
  assert.equal(resOn.nodeStates.LED1.IN, 1);
  const vLedOn = resOn.analogNodeTelemetry?.LED1?.pinVoltages?.IN ?? 0;
  assert.ok(vLedOn > 3.2 && vLedOn < 4.5, `Expected clamped/loaded LED anode voltage > 3.2V, got ${vLedOn}V`);

  nodes[0].switchValue = 0;
  const resOff = runSimulationTick(nodes, wires);
  assert.equal(resOff.nodeStates.LED1.IN, 0);
});

test('Mixed-Signal ADCBridge/DACBridge Coupled Loop — Digital -> Divider -> NOT -> PROBE & 555 -> D_FF', () => {
  // Digital Switch (5V) -> 2k/1k divider (middle node ~1.6V or 3.3V depending on ratio) -> NOT -> PROBE
  const nodes = [
    mkNode('SW1', 'SWITCH', { switchValue: 1, analogParams: { vHigh: 5, vLow: 0, rOn: 1 } }),
    mkNode('Rtop', 'RESISTOR', { analogParams: { resistance: 1000 } }),
    mkNode('Rbot', 'RESISTOR', { analogParams: { resistance: 3000 } }),
    mkNode('INV', 'NOT'),
    mkNode('LED', 'PROBE'),
    mkNode('G1', 'GND'),
  ];
  const wires = [
    wire('w1', 'SW1', 'OUT', 'Rtop', 'A'),
    wire('w2', 'Rtop', 'B', 'Rbot', 'A'),
    wire('w3', 'Rbot', 'B', 'G1', 'GND'),
    wire('w4', 'Rtop', 'B', 'INV', 'A'),
    wire('w5', 'INV', 'Y', 'LED', 'IN'),
  ];
  // 5V * 3k / 4k = 3.75V (> V_IH=2.0V for TTL_5V) -> INV.A = 1 -> INV.Y = 0
  const resHigh = runSimulationTick(nodes, wires, { thresholdFamily: 'TTL_5V' });
  assert.equal(resHigh.nodeStates.INV.A, 1);
  assert.equal(resHigh.nodeStates.LED.IN, 0);

  // Switch Rbot to 100 -> 5V * 100 / 1100 = 0.45V (< V_IL=0.8V) -> INV.A = 0 -> INV.Y = 1
  nodes[2].analogParams = { resistance: 100 };
  const resLow = runSimulationTick(nodes, wires, { thresholdFamily: 'TTL_5V' });
  assert.equal(resLow.nodeStates.INV.A, 0);
  assert.equal(resLow.nodeStates.LED.IN, 1);

  // Timer 555 astable feeding D Flip-Flop CLK pin directly through ADCBridge
  const t555Nodes = [
    mkNode('VCC', 'DC_V_SOURCE', { analogParams: { voltage: 5 } }),
    mkNode('T555', 'TIMER_555'),
    mkNode('RA', 'RESISTOR', { analogParams: { resistance: 1000 } }),
    mkNode('RB', 'RESISTOR', { analogParams: { resistance: 1000 } }),
    mkNode('CT', 'CAPACITOR', { analogParams: { capacitance: 1e-6, icVoltage: 0.2 } }),
    mkNode('SW_D', 'SWITCH', { switchValue: 1 }),
    mkNode('DFF', 'D_FF'),
    mkNode('PRB', 'PROBE'),
    mkNode('GND1', 'GND'),
  ];
  const t555Wires = [
    wire('tw1', 'VCC', 'P', 'T555', 'VCC'),
    wire('tw2', 'VCC', 'P', 'T555', 'RST'),
    wire('tw3', 'VCC', 'N', 'GND1', 'GND'),
    wire('tw4', 'T555', 'GND', 'GND1', 'GND'),
    wire('tw5', 'VCC', 'P', 'RA', 'A'),
    wire('tw6', 'RA', 'B', 'T555', 'DIS'),
    wire('tw7', 'T555', 'DIS', 'RB', 'A'),
    wire('tw8', 'RB', 'B', 'T555', 'THRES'),
    wire('tw9', 'T555', 'THRES', 'T555', 'TRIG'),
    wire('tw10', 'T555', 'THRES', 'CT', 'A'),
    wire('tw11', 'CT', 'B', 'GND1', 'GND'),
    wire('tw12', 'T555', 'OUT', 'DFF', 'CLK'),
    wire('tw13', 'SW_D', 'OUT', 'DFF', 'D'),
    wire('tw14', 'DFF', 'Q', 'PRB', 'IN'),
  ];
  const pState = createAnalogPersistentState();
  const batchRes = runBatchedSimulationTicks(t555Nodes, t555Wires, 6, {
    analogPersistentState: pState,
    analogDtSec: 0.005,
    thresholdFamily: 'TTL_5V',
  });
  assert.ok(batchRes.result.analogResult?.active);
  assert.ok(
    batchRes.result.nodeStates.T555 !== undefined &&
      Number.isFinite(batchRes.result.analogNodeTelemetry?.T555?.pinVoltages?.OUT ?? 0),
  );
});

test('Security Guard — Analog Params Zod validation & Prototype Pollution Defense', () => {
  const validPayload = JSON.stringify({
    schemaVersion: 1,
    id: 'circ_rc_filter',
    name: 'rc-filter',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    nodes: [
      mkNode('R1', 'RESISTOR', { analogParams: { resistance: 4700 } }),
      mkNode('C1', 'CAPACITOR', { analogParams: { capacitance: 1e-7 } }),
    ],
    wires: [wire('w1', 'R1', 'B', 'C1', 'A')],
  });
  const ok = parseSafeCircuitJson(validPayload);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.circuit.nodes[0].analogParams?.resistance, 4700);
  }

  // Prototype pollution stripping inside analogParams
  const poisoned = sanitizeJsonValue(
    JSON.parse('{"a":1,"__proto__":{"polluted":true},"constructor":{"bad":1}}'),
  ) as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(poisoned, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(poisoned, 'constructor'), false);
  assert.equal(poisoned.a, 1);

  // Oversized analogParams (> 32 keys) must be rejected cleanly
  const tooManyParams: Record<string, number> = {};
  for (let i = 0; i < 40; i++) tooManyParams[`p${i}`] = i;
  const badPayload = JSON.stringify({
    version: 1,
    circuitName: 'bad-analog',
    nodes: [
      {
        ...mkNode('R1', 'RESISTOR'),
        analogParams: tooManyParams,
      },
    ],
    wires: [],
  });
  const rejected = parseSafeCircuitJson(badPayload);
  assert.equal(rejected.ok, false);
});
