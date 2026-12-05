import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec } from '../src/data/components.ts';
import { runSimulationTick } from '../src/engine/simulator.ts';
import {
  generateFsmVerilog,
  generateFsmVhdl,
  parseFsmDefinitionJson,
} from '../src/engine/fsmSynthesizer.ts';
import { captureDeltaStepTrace } from '../src/engine/deltaDebugger.ts';
import type { CircuitNode, LogicValue } from '../src/types/circuit.ts';

describe('M7 — peripherals, FSM synthesis and delta debugging', () => {
  it('adds a three-channel RGB LED peripheral to the component catalog', () => {
    const spec = getComponentSpec('RGB_LED');
    assert.ok(spec);
    assert.deepEqual(spec.pins.map((pin) => pin.id), ['R', 'G', 'B']);
  });

  it('evaluates RGB LED channel states in the 4-state engine', () => {
    const spec = getComponentSpec('RGB_LED');
    assert.ok(spec);
    const led: CircuitNode = {
      id: 'rgb1',
      type: 'RGB_LED',
      label: 'RGB-1',
      x: 0,
      y: 0,
      rotation: 0,
      pins: spec.pins.map((pin) => ({ ...pin })),
    };
    const result = runSimulationTick([led], [], {
      pinOverrides: { rgb1: { R: 1, G: 0, B: 'X' } },
    });
    assert.equal(result.nodeStates.rgb1.R, 1);
    assert.equal(result.nodeStates.rgb1.G, 0);
    assert.equal(result.nodeStates.rgb1.B, 'X');
  });

  it('strictly parses FSM JSON and rejects unknown states', () => {
    const parsed = parseFsmDefinitionJson(JSON.stringify({
      name: 'traffic',
      initialState: 'IDLE',
      states: ['IDLE', 'RUN'],
      transitions: [{ from: 'IDLE', to: 'RUN', input: 'start', output: 'active' }],
    }));
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(generateFsmVerilog(parsed.definition).includes('module traffic'), true);
    assert.equal(generateFsmVhdl(parsed.definition).includes('entity traffic is'), true);

    const bad = parseFsmDefinitionJson(JSON.stringify({
      name: 'bad',
      initialState: 'A',
      states: ['A'],
      transitions: [{ from: 'A', to: 'MISSING', input: '*' }],
    }));
    assert.equal(bad.ok, false);
  });

  it('captures bounded delta-step snapshots and changed node IDs', () => {
    const previous: Record<string, Record<string, LogicValue>> = {
      n1: { Y: 0 },
      n2: { Y: 1 },
    };
    const current: Record<string, Record<string, LogicValue>> = {
      n1: { Y: 1 },
      n2: { Y: 1 },
    };
    const trace = captureDeltaStepTrace({
      step: 3,
      deltaCount: 12,
      nodeStates: current,
      previousStates: previous,
      oscillationDetected: false,
    });
    assert.deepEqual(trace.changedNodeIds, ['n1']);
    assert.equal(trace.step, 3);
    assert.equal(trace.deltaCount, 12);
  });
});
