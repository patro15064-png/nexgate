import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateStructuralVerilog,
  generateStructuralVhdl,
  sanitizeVhdlIdentifier,
  VHDL_IDENT_REGEX,
} from '../src/utils/academicExport.ts';
import type { CircuitNode, CircuitWire } from '../src/types/circuit.ts';

describe('M6 — structural Verilog and VHDL FPGA exports', () => {
  it('sanitizes VHDL identifiers and reserved words', () => {
    assert.equal(sanitizeVhdlIdentifier('entity'), 'entity_n');
    assert.equal(sanitizeVhdlIdentifier('123 bad-name'), 'nexgate_sig');
    assert.ok(VHDL_IDENT_REGEX.test(sanitizeVhdlIdentifier('A$Signal')));
  });

  it('generates valid structural VHDL for combinational switch/not/probe nets', () => {
    const sw: CircuitNode = {
      id: 'sw1',
      type: 'SWITCH',
      label: 'A_in',
      x: 0,
      y: 0,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
    };
    const inv: CircuitNode = {
      id: 'not1',
      type: 'NOT',
      label: 'NOT_1',
      x: 120,
      y: 0,
      rotation: 0,
      pins: [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 60, offsetY: 20 },
      ],
    };
    const probe: CircuitNode = {
      id: 'probe1',
      type: 'PROBE',
      label: 'Y_out',
      x: 240,
      y: 0,
      rotation: 0,
      pins: [{ id: 'IN', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20 }],
    };
    const wires: CircuitWire[] = [
      { id: 'w1', fromNodeId: 'sw1', fromPinId: 'OUT', toNodeId: 'not1', toPinId: 'A' },
      { id: 'w2', fromNodeId: 'not1', fromPinId: 'Y', toNodeId: 'probe1', toPinId: 'IN' },
    ];
    const vhdl = generateStructuralVhdl([sw, inv, probe], wires, 'fpga_top');
    assert.ok(vhdl.includes('library ieee;'));
    assert.ok(vhdl.includes('use ieee.std_logic_1164.all;'));
    assert.ok(vhdl.includes('entity fpga_top is'));
    assert.ok(vhdl.includes(' port ('));
    assert.ok(vhdl.includes(' in std_logic'));
    assert.ok(vhdl.includes(' out std_logic'));
    assert.ok(vhdl.includes(' not '));
    assert.ok(vhdl.includes('end architecture rtl;'));
  });

  it('generates Verilog and VHDL sequential/RAM bridge sections', () => {
    const clk: CircuitNode = {
      id: 'clk1',
      type: 'CLK',
      label: 'CLK',
      x: 0,
      y: 0,
      rotation: 0,
      pins: [{ id: 'CLK', label: 'CLK', direction: 'output', offsetX: 60, offsetY: 20 }],
    };
    const ram: CircuitNode = {
      id: 'ram1',
      type: 'RAM_LUT',
      label: 'RAM_1',
      x: 120,
      y: 0,
      rotation: 0,
      pins: [],
      ramConfig: { addressBits: 4, dataBits: 4, table: Array(16).fill(0) },
    };
    const wires: CircuitWire[] = [];
    const verilog = generateStructuralVerilog([clk, ram], wires, 'fpga_ram');
    const vhdl = generateStructuralVhdl([clk, ram], wires, 'fpga_ram');
    assert.ok(verilog.includes('module fpga_ram'));
    assert.ok(verilog.toLowerCase().includes('ram') || verilog.toLowerCase().includes('mem'));
    assert.ok(vhdl.includes('entity fpga_ram is'));
    assert.ok(vhdl.includes('ram_1_ram_type'));
    assert.ok(vhdl.includes('rising_edge'));
  });
});
