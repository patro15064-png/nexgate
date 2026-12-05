import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec } from '../src/data/components.ts';
import { runSimulationTick } from '../src/engine/simulator.ts';
import {
  MAX_SUBCIRCUIT_DEPTH,
  type CircuitNode,
  type CircuitWire,
  type LogicValue,
  type SubCircuitPortMapping,
} from '../src/types/circuit.ts';
import {
  SavedCircuitSchema,
  validateCircuitGraphIntegrity,
} from '../src/utils/security.ts';
import {
  packSelectionIntoSubCircuit,
  unpackSubCircuitNode,
} from '../src/utils/subCircuit.ts';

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

function getPins(type: string): CircuitNode['pins'] {
  const spec = getComponentSpec(type);
  assert.ok(spec, `Missing component spec for ${type}`);
  return spec.pins;
}

function makeSavedCircuit(nodes: CircuitNode[], wires: CircuitWire[]) {
  return {
    id: 'm3-test',
    name: 'M3 test',
    schemaVersion: 1,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    nodes,
    wires,
  };
}

function makeBufferFixture(value: LogicValue) {
  const source = makeNode(
    'source',
    'TEST_SOURCE',
    [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 80, offsetY: 20 }],
    { state: { OUT: value } },
  );
  const buffer1 = makeNode('buffer1', 'BUFFER', getPins('BUFFER'));
  const buffer2 = makeNode('buffer2', 'BUFFER', getPins('BUFFER'));
  const probe1 = makeNode('probe1', 'PROBE', getPins('PROBE'));
  const probe2 = makeNode('probe2', 'PROBE', getPins('PROBE'));
  const nodes = [source, buffer1, buffer2, probe1, probe2];
  const wires = [
    makeWire('in1', 'source', 'OUT', 'buffer1', 'A'),
    makeWire('in2', 'source', 'OUT', 'buffer2', 'A'),
    makeWire('out1', 'buffer1', 'Y', 'probe1', 'IN'),
    makeWire('out2', 'buffer2', 'Y', 'probe2', 'IN'),
  ];
  return { nodes, wires };
}

function makeBusFixture() {
  const values: [LogicValue, LogicValue, LogicValue, LogicValue] = [1, 0, 'Z', 'X'];
  const sources = values.map((value, index) =>
    makeNode(
      `source${index}`,
      'TEST_SOURCE',
      [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 80, offsetY: 20 }],
      { state: { OUT: value } },
    ),
  );
  const combiner = makeNode('combiner', 'BUS_COMBINE4', getPins('BUS_COMBINE4'));
  const splitter = makeNode('splitter', 'BUS_SPLIT4', getPins('BUS_SPLIT4'));
  const hex = makeNode('hex', 'HEX_DISP4', getPins('HEX_DISP4'));
  const wires = [
    ...sources.map((source, index) =>
      makeWire(`bit${index}`, source.id, 'OUT', combiner.id, `B${3 - index}`),
    ),
    makeWire('bus-split', combiner.id, 'BUS', splitter.id, 'BUS'),
    makeWire('bus-hex', combiner.id, 'BUS', hex.id, 'BUS'),
  ];
  return { values, nodes: [...sources, combiner, splitter, hex], wires };
}

function makeNestedShell(levels: number): CircuitNode {
  const shellPin = { id: 'P', label: 'P', direction: 'input' as const, offsetX: 0, offsetY: 20 };
  const inner =
    levels === 1
      ? makeNode('leaf-switch', 'SWITCH', getPins('SWITCH'))
      : makeNestedShell(levels - 1);
  const targetPinId = levels === 1 ? 'OUT' : 'P';
  const port: SubCircuitPortMapping = {
    pinId: 'P',
    label: 'P',
    direction: 'input',
    internalNodeId: inner.id,
    internalPinId: targetPinId,
  };
  return makeNode(`nested-${levels}`, 'SUB_CIRCUIT', [shellPin], {
    subCircuit: {
      name: `Nested ${levels}`,
      nodes: [inner],
      wires: [],
      ports: [port],
    },
  });
}

describe('M3 — hierarchical subcircuits', () => {
  it('round-trips boundary fanout and preserves 0/1/Z/X behavior', () => {
    for (const value of [0, 1, 'Z', 'X'] as const) {
      const { nodes, wires } = makeBufferFixture(value);
      const before = runSimulationTick(nodes, wires);
      const packed = packSelectionIntoSubCircuit({
        selectedNodeIds: ['buffer1', 'buffer2'],
        allNodes: nodes,
        allWires: wires,
        name: 'Fanout',
      });
      assert.equal(packed.ok, true);
      if (!packed.ok) continue;

      const inputPort = packed.subNode.subCircuit?.ports.find(
        (port) => port.direction === 'input',
      );
      assert.equal(inputPort?.extraTargets?.length, 1);
      const parsed = SavedCircuitSchema.safeParse(
        makeSavedCircuit(packed.nextNodes, packed.nextWires),
      );
      assert.equal(parsed.success, true);
      if (parsed.success) assert.deepEqual(validateCircuitGraphIntegrity(parsed.data), { ok: true });

      const packedResult = runSimulationTick(packed.nextNodes, packed.nextWires);
      assert.equal(packedResult.nodeStates.probe1?.IN, before.nodeStates.probe1?.IN);
      assert.equal(packedResult.nodeStates.probe2?.IN, before.nodeStates.probe2?.IN);

      const unpacked = unpackSubCircuitNode(
        packed.subNode.id,
        packed.nextNodes,
        packed.nextWires,
      );
      assert.equal(unpacked.ok, true);
      if (!unpacked.ok) continue;
      const unpackedResult = runSimulationTick(unpacked.nextNodes, unpacked.nextWires);
      assert.equal(unpackedResult.nodeStates.probe1?.IN, before.nodeStates.probe1?.IN);
      assert.equal(unpackedResult.nodeStates.probe2?.IN, before.nodeStates.probe2?.IN);
    }
  });

  it('propagates BUS4 input ports to all mapped internal targets', () => {
    const { values, nodes, wires } = makeBusFixture();
    const packed = packSelectionIntoSubCircuit({
      selectedNodeIds: ['splitter', 'hex'],
      allNodes: nodes,
      allWires: wires,
      name: 'Bus input',
    });
    assert.equal(packed.ok, true);
    if (!packed.ok) return;

    const busPort = packed.subNode.subCircuit?.ports.find(
      (port) => port.direction === 'input',
    );
    assert.equal(busPort?.busWidth, 4);
    assert.equal(busPort?.extraTargets?.length, 1);
    assert.equal(packed.subNode.pins.find((pin) => pin.id === busPort?.pinId)?.busWidth, 4);

    const result = runSimulationTick(packed.nextNodes, packed.nextWires);
    for (const port of packed.subNode.subCircuit?.ports ?? []) {
      if (port.direction !== 'output' || port.internalNodeId !== 'splitter') continue;
      const expectedIndex = 3 - Number(port.internalPinId.slice(1));
      assert.equal(result.nodeStates[packed.subNode.id]?.[port.pinId], values[expectedIndex]);
    }
  });

  it('propagates BUS4 output ports onto outer wires', () => {
    const { values, nodes, wires } = makeBusFixture();
    const packed = packSelectionIntoSubCircuit({
      selectedNodeIds: ['combiner', 'splitter'],
      allNodes: nodes,
      allWires: wires,
      name: 'Bus output',
    });
    assert.equal(packed.ok, true);
    if (!packed.ok) return;

    const busPort = packed.subNode.subCircuit?.ports.find(
      (port) => port.direction === 'output' && port.busWidth === 4,
    );
    assert.ok(busPort);
    const result = runSimulationTick(packed.nextNodes, packed.nextWires);
    assert.deepEqual(result.busStates[packed.subNode.id]?.[busPort.pinId], values);
    assert.deepEqual(result.wireBusValues['bus-hex'], values);
  });

  it('simulates nested custom ICs and validates their saved hierarchy', () => {
    const switchNode = makeNode('switch', 'SWITCH', getPins('SWITCH'));
    const buffer1 = makeNode('buffer1', 'BUFFER', getPins('BUFFER'));
    const buffer2 = makeNode('buffer2', 'BUFFER', getPins('BUFFER'));
    const probe = makeNode('probe', 'PROBE', getPins('PROBE'));
    const firstPack = packSelectionIntoSubCircuit({
      selectedNodeIds: ['switch', 'buffer1'],
      allNodes: [switchNode, buffer1, buffer2, probe],
      allWires: [
        makeWire('first-in', 'switch', 'OUT', 'buffer1', 'A'),
        makeWire('chain', 'buffer1', 'Y', 'buffer2', 'A'),
        makeWire('probe-wire', 'buffer2', 'Y', 'probe', 'IN'),
      ],
      name: 'Inner',
    });
    assert.equal(firstPack.ok, true);
    if (!firstPack.ok) return;

    const inputSource = makeNode(
      'input-source',
      'TEST_SOURCE',
      [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 80, offsetY: 20 }],
      { state: { OUT: 1 } },
    );
    const innerInput = firstPack.subNode.subCircuit?.ports.find(
      (port) => port.direction === 'input',
    );
    assert.ok(innerInput);
    const secondPack = packSelectionIntoSubCircuit({
      selectedNodeIds: [firstPack.subNode.id, 'buffer2'],
      allNodes: [...firstPack.nextNodes, inputSource],
      allWires: [
        ...firstPack.nextWires,
        makeWire('outer-input', inputSource.id, 'OUT', firstPack.subNode.id, innerInput.pinId),
      ],
      name: 'Outer',
    });
    assert.equal(secondPack.ok, true);
    if (!secondPack.ok) return;

    assert.ok(secondPack.subNode.subCircuit?.nodes.some((node) => node.subCircuit));
    const saved = SavedCircuitSchema.safeParse(
      makeSavedCircuit(secondPack.nextNodes, secondPack.nextWires),
    );
    assert.equal(saved.success, true);
    if (saved.success) assert.deepEqual(validateCircuitGraphIntegrity(saved.data), { ok: true });

    const result = runSimulationTick(secondPack.nextNodes, secondPack.nextWires);
    assert.equal(result.nodeStates.probe?.IN, 1);
  });

  it('preserves sequential state across ticks and unpacking', () => {
    const ff = makeNode('ff', 'D_FF', getPins('D_FF'), {
      internalState: { q: 1, qn: 0, prevClk: 0 },
      state: { CLK: 0 },
    });
    const buffer = makeNode('buffer', 'BUFFER', getPins('BUFFER'));
    const packed = packSelectionIntoSubCircuit({
      selectedNodeIds: ['ff', 'buffer'],
      allNodes: [ff, buffer],
      allWires: [],
      name: 'Stateful',
    });
    assert.equal(packed.ok, true);
    if (!packed.ok) return;

    const clockPort = packed.subNode.subCircuit?.ports.find(
      (port) => port.internalNodeId === 'ff' && port.internalPinId === 'CLK',
    );
    assert.ok(clockPort);
    const first = runSimulationTick(packed.nextNodes, [], {
      pinOverrides: { [packed.subNode.id]: { [clockPort.pinId]: 0 } },
    });
    const stateAfterFirst = first.internalStates[packed.subNode.id];
    assert.equal(stateAfterFirst['sub:ff:q'], 1);

    const nextNodes = packed.nextNodes.map((node) =>
      node.id === packed.subNode.id
        ? { ...node, internalState: stateAfterFirst }
        : node,
    );
    const second = runSimulationTick(nextNodes, [], {
      pinOverrides: { [packed.subNode.id]: { [clockPort.pinId]: 0 } },
    });
    assert.equal(second.internalStates[packed.subNode.id]['sub:ff:q'], 1);

    const unpacked = unpackSubCircuitNode(packed.subNode.id, nextNodes, []);
    assert.equal(unpacked.ok, true);
    if (unpacked.ok) {
      assert.equal(unpacked.nextNodes.find((node) => node.id === 'ff')?.internalState?.q, 1);
    }
  });

  it('rejects invalid mappings and hierarchies deeper than the simulator limit', () => {
    const validAtLimit = SavedCircuitSchema.safeParse(
      makeSavedCircuit([makeNestedShell(MAX_SUBCIRCUIT_DEPTH)], []),
    );
    const tooDeep = SavedCircuitSchema.safeParse(
      makeSavedCircuit([makeNestedShell(MAX_SUBCIRCUIT_DEPTH + 1)], []),
    );
    assert.equal(validAtLimit.success, true);
    assert.equal(tooDeep.success, false);
    if (validAtLimit.success) {
      assert.deepEqual(validateCircuitGraphIntegrity(validAtLimit.data), { ok: true });
    }

    const oversized = SavedCircuitSchema.safeParse(
      makeSavedCircuit(
        [
          makeNestedShell(1),
          ...Array.from({ length: 499 }, (_, index) =>
            makeNode(`filler-${index}`, 'PROBE', getPins('PROBE')),
          ),
        ],
        [],
      ),
    );
    assert.equal(oversized.success, true);
    if (oversized.success) {
      assert.equal(validateCircuitGraphIntegrity(oversized.data).ok, false);
    }

    const { nodes, wires } = makeBufferFixture(1);
    const packed = packSelectionIntoSubCircuit({
      selectedNodeIds: ['buffer1', 'buffer2'],
      allNodes: nodes,
      allWires: wires,
      name: 'Invalid mapping',
    });
    assert.equal(packed.ok, true);
    if (!packed.ok) return;
    const mutated = packed.nextNodes.map((node) =>
      node.id === packed.subNode.id
        ? {
            ...node,
            subCircuit: {
              ...node.subCircuit!,
              ports: node.subCircuit!.ports.map((port) =>
                port.direction === 'input'
                  ? { ...port, internalPinId: 'MISSING' }
                  : port,
              ),
            },
          }
        : node,
    );
    const parsed = SavedCircuitSchema.safeParse(makeSavedCircuit(mutated, packed.nextWires));
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(validateCircuitGraphIntegrity(parsed.data).ok, false);
    }
  });
});
