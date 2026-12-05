import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getComponentSpec } from '../src/data/components.ts';
import { runSimulationTick } from '../src/engine/simulator.ts';
import { parseLogisimCircXml } from '../src/utils/logisimImport.ts';
import { NexGateCollaboration, sanitizeRoomId } from '../src/utils/collaboration.ts';
import type { CircuitNode } from '../src/types/circuit.ts';

describe('M8 — Logisim interoperability, 4000 series and multiplayer', () => {
  it('adds representative CMOS 4000-series components to the catalog', () => {
    for (const type of ['4001', '4011', '4069', '4071', '4081', '4013', '4017']) {
      assert.ok(getComponentSpec(type), `missing catalog component ${type}`);
    }
  });

  it('evaluates CMOS 4001 NOR and 4069 inverter truth behavior', () => {
    const norSpec = getComponentSpec('4001');
    const invSpec = getComponentSpec('4069');
    assert.ok(norSpec);
    assert.ok(invSpec);
    const nor: CircuitNode = {
      id: 'u4001',
      type: '4001',
      label: '4001',
      x: 0,
      y: 0,
      rotation: 0,
      pins: norSpec.pins.map((pin) => ({ ...pin })),
    };
    const inv: CircuitNode = {
      id: 'u4069',
      type: '4069',
      label: '4069',
      x: 100,
      y: 0,
      rotation: 0,
      pins: invSpec.pins.map((pin) => ({ ...pin })),
    };
    const result = runSimulationTick([nor, inv], [], {
      pinOverrides: {
        u4001: { A1: 0, B1: 1 },
        u4069: { A1: 1 },
      },
    });
    assert.equal(result.nodeStates.u4001.Y1, 0);
    assert.equal(result.nodeStates.u4069.Y1, 0);
  });

  it('imports supported Logisim .circ components with strict XML bounds', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<project>
  <circuit name="main">
    <comp name="AND Gate" loc="(100,100)" label="AND1"/>
    <comp name="NOT Gate" loc="(220,100)" label="INV1"/>
    <wire from="(100,100)" to="(220,100)"/>
  </circuit>
</project>`;
    const parsed = parseLogisimCircXml(xml, 'Logisim Test');
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.circuit.name, 'main');
    assert.equal(parsed.circuit.nodes.length, 2);
    assert.ok(parsed.circuit.nodes.every((node) => ['AND', 'NOT'].includes(node.type)));

    const hostile = `<project><script>alert(1)</script><circuit name="bad"/></project>`;
    assert.equal(parseLogisimCircXml(hostile).ok, false);
  });

  it('sanitizes multiplayer room IDs and exposes Zod-guarded collaboration snapshots', () => {
    assert.equal(sanitizeRoomId('  team / alpha  '), 'team-alpha');
    const client = new NexGateCollaboration('team-alpha', 'Tester');
    assert.ok(client.peerId.startsWith('peer_'));
    assert.equal(client.roomId, 'team-alpha');
  });
});
