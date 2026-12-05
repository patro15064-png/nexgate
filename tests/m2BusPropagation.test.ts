import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec } from '../src/data/components.ts';
import {
  runBatchedSimulationTicks,
  runSimulationTick,
  type SimulationTickResult,
} from '../src/engine/simulator.ts';
import { SavedCircuitSchema } from '../src/utils/security.ts';
import type { CircuitNode, CircuitWire, LogicValue } from '../src/types/circuit.ts';

function makeNode(
  id: string,
  type: string,
  pins: CircuitNode['pins'],
  extra: Partial<CircuitNode> = {},
): CircuitNode {
  return {
    id,
    type,
    label: id,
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

function makeBusCircuit() {
  const values: [LogicValue, LogicValue, LogicValue, LogicValue] = [1, 0, 'Z', 'X'];
  const sources = values.map((value, index) =>
    makeNode(`source${index}`, 'TEST_SOURCE', [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 80, offsetY: 20 }], {
      state: { OUT: value },
    }),
  );
  const combinerSpec = getComponentSpec('BUS_COMBINE4');
  const splitterSpec = getComponentSpec('BUS_SPLIT4');
  const hexSpec = getComponentSpec('HEX_DISP4');
  assert.ok(combinerSpec && splitterSpec && hexSpec);

  const combiner = makeNode('combiner', 'BUS_COMBINE4', combinerSpec.pins);
  const splitter = makeNode('splitter', 'BUS_SPLIT4', splitterSpec.pins);
  const hex = makeNode('hex', 'HEX_DISP4', hexSpec.pins);
  const probe = makeNode('probe', 'PROBE', [
    { id: 'IN', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20 },
  ]);
  const wires: CircuitWire[] = [
    ...sources.map((source, index) =>
      makeWire(`bit${index}`, source.id, 'OUT', combiner.id, `B${3 - index}`),
    ),
    makeWire('bus-split', combiner.id, 'BUS', splitter.id, 'BUS'),
    makeWire('bus-hex', combiner.id, 'BUS', hex.id, 'BUS'),
    makeWire('bus-scalar', combiner.id, 'BUS', probe.id, 'IN'),
  ];

  return { values, nodes: [...sources, combiner, splitter, hex, probe], wires };
}

const simulationPaths: Array<[string, (nodes: CircuitNode[], wires: CircuitWire[]) => SimulationTickResult]> = [
  ['event-driven', (nodes, wires) => runSimulationTick(nodes, wires)],
  ['batched', (nodes, wires) => runBatchedSimulationTicks(nodes, wires, 1).result],
];

describe('M2 — 4-bit bus propagation', () => {
  for (const [pathName, simulate] of simulationPaths) {
    it(`preserves bit order and 0/1/Z/X through combine, wire, split, and HEX on the ${pathName} path`, () => {
      const { values, nodes, wires } = makeBusCircuit();
      const result = simulate(nodes, wires);

      assert.deepEqual(result.busStates.combiner?.BUS, values);
      assert.deepEqual(result.busStates.splitter?.BUS, values);
      assert.deepEqual(result.wireBusValues['bus-split'], values);
      assert.deepEqual(result.wireBusValues['bus-hex'], values);
      assert.deepEqual(
        [
          result.nodeStates.splitter?.B3,
          result.nodeStates.splitter?.B2,
          result.nodeStates.splitter?.B1,
          result.nodeStates.splitter?.B0,
        ],
        values,
      );
      assert.deepEqual(
        [
          result.nodeStates.hex?.D3,
          result.nodeStates.hex?.D2,
          result.nodeStates.hex?.D1,
          result.nodeStates.hex?.D0,
        ],
        values,
      );
      assert.equal(result.busStates.probe?.IN, undefined);
      assert.equal(result.nodeStates.probe?.IN, 'X');
    });
  }

  it('continues simulating saved BUS4 pins that predate explicit width metadata', () => {
    const { values, nodes, wires } = makeBusCircuit();
    for (const node of nodes) {
      if (!['BUS_COMBINE4', 'BUS_SPLIT4', 'HEX_DISP4'].includes(node.type)) continue;
      node.pins = node.pins.map((pin) => {
        const legacyPin = { ...pin };
        delete legacyPin.busWidth;
        return legacyPin;
      });
    }

    const result = runSimulationTick(nodes, wires);

    assert.deepEqual(result.busStates.combiner?.BUS, values);
    assert.deepEqual(result.busStates.splitter?.BUS, values);
    assert.deepEqual(result.nodeStates.hex?.D3, 1);
    assert.deepEqual(result.nodeStates.hex?.D0, 'X');
  });

  it('clears a disconnected bus input instead of reusing its saved tuple', () => {
    const splitterSpec = getComponentSpec('BUS_SPLIT4');
    assert.ok(splitterSpec);
    const splitter = makeNode('splitter', 'BUS_SPLIT4', splitterSpec.pins, {
      busState: { BUS: [1, 0, 1, 0] },
    });

    const result = runSimulationTick([splitter], []);

    assert.equal(result.busStates.splitter?.BUS, undefined);
    assert.deepEqual(
      [
        result.nodeStates.splitter?.B3,
        result.nodeStates.splitter?.B2,
        result.nodeStates.splitter?.B1,
        result.nodeStates.splitter?.B0,
      ],
      ['Z', 'Z', 'Z', 'Z'],
    );
  });

  it('accepts 4-bit pin metadata and rejects unsupported widths on imported circuits', () => {
    const makeCircuit = (busWidth: number) => ({
      id: 'bus-schema',
      name: 'Bus schema',
      schemaVersion: 1,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'combiner',
          type: 'BUS_COMBINE4',
          label: 'SUM_BUS',
          x: 0,
          y: 0,
          rotation: 0,
          pins: [
            {
              id: 'BUS',
              label: 'BUS4',
              direction: 'output',
              busWidth,
              offsetX: 80,
              offsetY: 60,
            },
          ],
        },
      ],
      wires: [],
    });

    assert.equal(SavedCircuitSchema.safeParse(makeCircuit(4)).success, true);
    assert.equal(SavedCircuitSchema.safeParse(makeCircuit(8)).success, false);
  });
});
