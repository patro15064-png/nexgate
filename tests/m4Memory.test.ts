import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec } from '../src/data/components.ts';
import { runSimulationTick } from '../src/engine/simulator.ts';
import type { CircuitNode, CircuitWire, LogicValue } from '../src/types/circuit.ts';
import {
  parseSafeCircuitJson,
  SavedCircuitSchema,
  validateCircuitGraphIntegrity,
} from '../src/utils/security.ts';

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

function makeMemoryCircuit(
  addressBits: 4 | 5 | 6 | 8,
  dataBits: 4 | 8,
  table: number[],
  initialState: Record<string, number> = {},
) {
  const spec = getComponentSpec('RAM_LUT');
  assert.ok(spec);
  const ram = makeNode('ram', 'RAM_LUT', spec.pins, {
    ramConfig: { addressBits, dataBits, table },
    state: { CLK: 0 },
    internalState: initialState,
  });
  return ram;
}

function simulateRam(
  node: CircuitNode,
  values: Record<string, LogicValue>,
): ReturnType<typeof runSimulationTick> {
  return runSimulationTick([node], [], { pinOverrides: { [node.id]: values } });
}

function carryRuntimeState(node: CircuitNode, result: ReturnType<typeof runSimulationTick>) {
  return {
    ...node,
    state: result.nodeStates[node.id],
    internalState: result.internalStates[node.id],
  };
}

describe('M4 — RAM / ROM blocks and memory editor contracts', () => {
  it('keeps ROM read-only and preserves existing address/data width behavior', () => {
    const romSpec = getComponentSpec('ROM_LUT');
    assert.ok(romSpec);
    const rom = makeNode('rom', 'ROM_LUT', romSpec.pins, {
      romConfig: {
        addressBits: 4,
        dataBits: 4,
        table: [0, 1, 5, 0xa],
      },
    });

    const result = runSimulationTick([rom], [], {
      pinOverrides: { rom: { A0: 1, A1: 1, A2: 0, A3: 0 } },
    });
    assert.deepEqual(
      [result.nodeStates.rom?.D3, result.nodeStates.rom?.D2, result.nodeStates.rom?.D1, result.nodeStates.rom?.D0],
      [1, 0, 1, 0],
    );
    assert.equal(result.internalStates.rom?.mem_3, undefined);
  });

  it('reads the configured RAM image asynchronously and exposes separate DI and DO pins', () => {
    const ram = makeMemoryCircuit(4, 4, [0, 1, 5, 0xa]);
    assert.equal(ram.pins.some((pin) => pin.id === 'DI0' && pin.direction === 'input'), true);
    assert.equal(ram.pins.some((pin) => pin.id === 'DO0' && pin.direction === 'output'), true);

    const result = simulateRam(ram, { A0: 1, A1: 1, A2: 0, A3: 0 });
    assert.deepEqual(
      [result.nodeStates.ram?.DO3, result.nodeStates.ram?.DO2, result.nodeStates.ram?.DO1, result.nodeStates.ram?.DO0],
      [1, 0, 1, 0],
    );
    assert.equal(result.internalStates.ram?.mem_3, undefined);
  });

  it('writes only on a rising clock edge while WE is high and preserves data across ticks', () => {
    const ram = makeMemoryCircuit(4, 4, [0]);
    const baseInputs = {
      A0: 1 as const,
      A1: 1 as const,
      A2: 0 as const,
      A3: 0 as const,
      WE: 1 as const,
      DI0: 1 as const,
      DI1: 0 as const,
      DI2: 1 as const,
      DI3: 1 as const,
    };

    const beforeEdge = simulateRam(ram, { ...baseInputs, CLK: 0 });
    assert.equal(beforeEdge.internalStates.ram?.mem_3, undefined);
    const afterEdge = simulateRam(carryRuntimeState(ram, beforeEdge), {
      ...baseInputs,
      CLK: 1,
    });
    assert.deepEqual(
      [
        afterEdge.nodeStates.ram?.DO3,
        afterEdge.nodeStates.ram?.DO2,
        afterEdge.nodeStates.ram?.DO1,
        afterEdge.nodeStates.ram?.DO0,
      ],
      [1, 1, 0, 1],
    );
    assert.equal(afterEdge.internalStates.ram?.mem_3, 0b0101_0001);

    const saved = {
      id: 'm4-memory',
      name: 'RAM persistence',
      schemaVersion: 1,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
      nodes: [carryRuntimeState(ram, afterEdge)],
      wires: [] as CircuitWire[],
    };
    const serialized = JSON.stringify(saved);
    const parsed = parseSafeCircuitJson(serialized, serialized.length);
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.deepEqual(validateCircuitGraphIntegrity(parsed.circuit), { ok: true });
  });

  it('does not write while WE is low or when the address is unknown; preserves X and Z data bits', () => {
    const ram = makeMemoryCircuit(4, 4, [0, 0, 0, 0xa]);
    const lowWrite = simulateRam(ram, {
      CLK: 0,
      WE: 0,
      A0: 1,
      A1: 1,
      A2: 0,
      A3: 0,
      DI0: 1,
      DI1: 1,
      DI2: 1,
      DI3: 1,
    });
    const stillUnwritten = simulateRam(carryRuntimeState(ram, lowWrite), {
      CLK: 1,
      WE: 0,
      A0: 1,
      A1: 1,
      A2: 0,
      A3: 0,
      DI0: 1,
      DI1: 1,
      DI2: 1,
      DI3: 1,
    });
    assert.equal(stillUnwritten.internalStates.ram?.mem_3, undefined);

    const unknownAddress = simulateRam(carryRuntimeState(ram, lowWrite), {
      CLK: 1,
      WE: 1,
      A0: 'X',
      A1: 0,
      A2: 0,
      A3: 0,
      DI0: 1,
      DI1: 1,
      DI2: 1,
      DI3: 1,
    });
    assert.equal(unknownAddress.internalStates.ram?.mem_0, undefined);
    assert.deepEqual(
      [unknownAddress.nodeStates.ram?.DO0, unknownAddress.nodeStates.ram?.DO1],
      ['X', 'X'],
    );

    const xData = simulateRam(ram, {
      CLK: 1,
      WE: 1,
      A0: 0,
      A1: 0,
      A2: 0,
      A3: 0,
      DI0: 'X',
      DI1: 'Z',
      DI2: 1,
      DI3: 0,
    });
    const afterXWrite = simulateRam(carryRuntimeState(ram, xData), {
      CLK: 0,
      WE: 1,
      A0: 0,
      A1: 0,
      A2: 0,
      A3: 0,
      DI0: 'X',
      DI1: 'Z',
      DI2: 1,
      DI3: 0,
    });
    assert.deepEqual(
      [
        afterXWrite.nodeStates.ram?.DO3,
        afterXWrite.nodeStates.ram?.DO2,
        afterXWrite.nodeStates.ram?.DO1,
        afterXWrite.nodeStates.ram?.DO0,
      ],
      [0, 1, 'Z', 'X'],
    );
  });

  it('rejects memory images that exceed their selected address or data width', () => {
    const romSpec = getComponentSpec('ROM_LUT');
    assert.ok(romSpec);
    const makeSaved = (addressBits: 4 | 8, dataBits: 4 | 8, table: number[]) => ({
      id: 'm4-schema',
      name: 'Memory schema',
      schemaVersion: 1,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'rom',
          type: 'ROM_LUT',
          label: 'ROM',
          x: 0,
          y: 0,
          rotation: 0,
          pins: romSpec.pins,
          romConfig: { addressBits, dataBits, table },
        },
      ],
      wires: [],
    });

    assert.equal(SavedCircuitSchema.safeParse(makeSaved(4, 4, [0xf])).success, true);
    assert.equal(SavedCircuitSchema.safeParse(makeSaved(4, 4, Array(17).fill(0))).success, false);
    assert.equal(SavedCircuitSchema.safeParse(makeSaved(4, 4, [0x10])).success, false);
    assert.equal(SavedCircuitSchema.safeParse(makeSaved(8, 8, Array(256).fill(0))).success, true);
  });
});
