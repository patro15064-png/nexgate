import type { CircuitNode, CircuitWire, SavedCircuit } from '../types/circuit.ts';
import { getComponentSpec, snapToGrid } from './components.ts';
import { recomputeWireWaypoints } from '../utils/wireRouter.ts';

export interface LabPresetMeta {
  id: string;
  title: string;
  subtitle: string;
  tags: string[];
  build: () => SavedCircuit;
}

function makeNode(
  id: string,
  type: string,
  label: string,
  x: number,
  y: number,
  extra?: Partial<CircuitNode>,
): CircuitNode {
  const spec = getComponentSpec(type);
  if (!spec) {
    throw new Error(`Invalid preset component type: ${type}`);
  }
  return {
    id,
    type: spec.type,
    label,
    x: snapToGrid(x),
    y: snapToGrid(y),
    rotation: 0,
    pins: spec.pins.map((p) => ({ ...p })),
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
  return {
    id,
    fromNodeId,
    fromPinId,
    toNodeId,
    toPinId,
    waypoints: [],
  };
}

function finalizePreset(
  id: string,
  name: string,
  nodes: CircuitNode[],
  wires: CircuitWire[],
): SavedCircuit {
  const now = new Date().toISOString();
  return {
    id,
    name,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    nodes,
    wires: wires.map((w) => recomputeWireWaypoints(w, nodes)),
  };
}

export const LAB_PRESETS: ReadonlyArray<LabPresetMeta> = [
  {
    id: 'preset-full-adder',
    title: 'Full Adder (Combinational)',
    subtitle: '3-input A + B + Cin -> SUM & COUT using XOR, AND, OR gates',
    tags: ['GATES', 'ARITHMETIC', 'KEYS A/B/C'],
    build: () => {
      const nodes: CircuitNode[] = [
        makeNode('sw_a', 'SWITCH', 'A', 60, 60, { switchValue: 1, keyBind: 'A' }),
        makeNode('sw_b', 'SWITCH', 'B', 60, 140, { switchValue: 0, keyBind: 'B' }),
        makeNode('sw_c', 'SWITCH', 'Cin', 60, 260, { switchValue: 1, keyBind: 'C' }),
        makeNode('xor1', 'XOR', 'XOR1', 220, 60),
        makeNode('and1', 'AND', 'AND1', 220, 180),
        makeNode('xor2', 'XOR', 'XOR2', 400, 80),
        makeNode('and2', 'AND', 'AND2', 400, 200),
        makeNode('or1', 'OR', 'OR1', 560, 200),
        makeNode('p_sum', 'PROBE', 'SUM', 720, 100),
        makeNode('p_cout', 'PROBE', 'COUT', 720, 220),
      ];
      const wires: CircuitWire[] = [
        makeWire('w1', 'sw_a', 'OUT', 'xor1', 'A'),
        makeWire('w2', 'sw_b', 'OUT', 'xor1', 'B'),
        makeWire('w3', 'sw_a', 'OUT', 'and1', 'A'),
        makeWire('w4', 'sw_b', 'OUT', 'and1', 'B'),
        makeWire('w5', 'xor1', 'Y', 'xor2', 'A'),
        makeWire('w6', 'sw_c', 'OUT', 'xor2', 'B'),
        makeWire('w7', 'xor1', 'Y', 'and2', 'A'),
        makeWire('w8', 'sw_c', 'OUT', 'and2', 'B'),
        makeWire('w9', 'and2', 'Y', 'or1', 'A'),
        makeWire('w10', 'and1', 'Y', 'or1', 'B'),
        makeWire('w11', 'xor2', 'Y', 'p_sum', 'IN'),
        makeWire('w12', 'or1', 'Y', 'p_cout', 'IN'),
      ];
      return finalizePreset('preset-full-adder', 'Full Adder (Lab 1)', nodes, wires);
    },
  },
  {
    id: 'preset-4bit-adder',
    title: '4-Bit Ripple Adder (74LS83)',
    subtitle: 'Dual DIP-SW4 operands flow through a 4-bit bundle to LED bar, HEX display & C4',
    tags: ['74LS83', 'DIP-16', 'BUS_COMBINE4', 'BUS_SPLIT4'],
    build: () => {
      const nodes: CircuitNode[] = [
        makeNode('dip_a', 'DIP_SW4', 'OP_A', 60, 60, { dipValues: [1, 0, 1, 0] }), // 5
        makeNode('dip_b', 'DIP_SW4', 'OP_B', 60, 220, { dipValues: [1, 1, 0, 0] }), // 3
        makeNode('sw_c0', 'SWITCH', 'C0', 60, 380, { switchValue: 0, keyBind: 'C' }),
        makeNode('vcc', 'VCC', 'VCC', 220, 60),
        makeNode('gnd', 'GND', 'GND', 220, 380),
        makeNode('ic83', '74LS83', '74LS83', 240, 180),
        makeNode('comb', 'BUS_COMBINE4', 'SUM_BUS', 470, 120),
        makeNode('split', 'BUS_SPLIT4', 'SUM_SPLIT', 620, 120),
        makeNode('bar', 'LED_BAR4', 'SUM_LED', 820, 80),
        makeNode('hex', 'HEX_DISP4', 'SUM_HEX', 820, 240),
        makeNode('c4', 'PROBE', 'C4', 820, 400),
      ];
      const wires: CircuitWire[] = [
        makeWire('w1', 'vcc', 'VCC', 'ic83', 'VCC'),
        makeWire('w2', 'gnd', 'GND', 'ic83', 'GND'),
        makeWire('w3', 'dip_a', 'D0', 'ic83', 'A1'),
        makeWire('w4', 'dip_a', 'D1', 'ic83', 'A2'),
        makeWire('w5', 'dip_a', 'D2', 'ic83', 'A3'),
        makeWire('w6', 'dip_a', 'D3', 'ic83', 'A4'),
        makeWire('w7', 'dip_b', 'D0', 'ic83', 'B1'),
        makeWire('w8', 'dip_b', 'D1', 'ic83', 'B2'),
        makeWire('w9', 'dip_b', 'D2', 'ic83', 'B3'),
        makeWire('w10', 'dip_b', 'D3', 'ic83', 'B4'),
        makeWire('w11', 'sw_c0', 'OUT', 'ic83', 'C0'),
        makeWire('w12', 'ic83', 'S4', 'comb', 'B3'),
        makeWire('w13', 'ic83', 'S3', 'comb', 'B2'),
        makeWire('w14', 'ic83', 'S2', 'comb', 'B1'),
        makeWire('w15', 'ic83', 'S1', 'comb', 'B0'),
        makeWire('w16', 'comb', 'BUS', 'split', 'BUS'),
        makeWire('w17', 'comb', 'BUS', 'hex', 'BUS'),
        makeWire('w18', 'split', 'B0', 'bar', 'L0'),
        makeWire('w19', 'split', 'B1', 'bar', 'L1'),
        makeWire('w21', 'split', 'B2', 'bar', 'L2'),
        makeWire('w22', 'split', 'B3', 'bar', 'L3'),
        makeWire('w20', 'ic83', 'C4', 'c4', 'IN'),
      ];
      return finalizePreset('preset-4bit-adder', '4-Bit Adder 74LS83 (Lab 2)', nodes, wires);
    },
  },
  {
    id: 'preset-decade-7seg',
    title: 'BCD Counter + 7-Seg (74LS90 + 74LS48)',
    subtitle: 'Decade ripple counter driving Active-HIGH 7-Segment Display (0..9)',
    tags: ['74LS90', '74LS48', '7-SEG'],
    build: () => {
      const nodes: CircuitNode[] = [
        makeNode('clk', 'CLK', 'CLK', 40, 180, { switchValue: 0 }),
        makeNode('vcc', 'VCC', 'VCC', 220, 40),
        makeNode('gnd', 'GND', 'GND', 220, 360),
        makeNode('ic90', '74LS90', '74LS90', 180, 160),
        makeNode('ic48', '74LS48', '74LS48', 540, 160),
        makeNode('seg', 'SEVEN_SEG', 'DISP', 920, 140, { internalState: { polarity: 1 } }),
      ];
      const wires: CircuitWire[] = [
        makeWire('w1', 'clk', 'CLK', 'ic90', 'CKA'),
        makeWire('w2', 'ic90', 'QA', 'ic90', 'CKB'),
        makeWire('w3', 'vcc', 'VCC', 'ic90', 'VCC'),
        makeWire('w4', 'gnd', 'GND', 'ic90', 'GND'),
        makeWire('w5', 'gnd', 'GND', 'ic90', 'R01'),
        makeWire('w6', 'gnd', 'GND', 'ic90', 'R02'),
        makeWire('w7', 'gnd', 'GND', 'ic90', 'R91'),
        makeWire('w8', 'gnd', 'GND', 'ic90', 'R92'),
        makeWire('w9', 'vcc', 'VCC', 'ic48', 'VCC'),
        makeWire('w10', 'gnd', 'GND', 'ic48', 'GND'),
        makeWire('w11', 'vcc', 'VCC', 'ic48', 'LT'),
        makeWire('w12', 'vcc', 'VCC', 'ic48', 'BI'),
        makeWire('w13', 'vcc', 'VCC', 'ic48', 'RBI'),
        makeWire('w14', 'ic90', 'QA', 'ic48', 'A'),
        makeWire('w15', 'ic90', 'QB', 'ic48', 'B'),
        makeWire('w16', 'ic90', 'QC', 'ic48', 'C'),
        makeWire('w17', 'ic90', 'QD', 'ic48', 'D'),
        makeWire('w18', 'ic48', 'a', 'seg', 'a'),
        makeWire('w19', 'ic48', 'b', 'seg', 'b'),
        makeWire('w20', 'ic48', 'c', 'seg', 'c'),
        makeWire('w21', 'ic48', 'd', 'seg', 'd'),
        makeWire('w22', 'ic48', 'e', 'seg', 'e'),
        makeWire('w23', 'ic48', 'f', 'seg', 'f'),
        makeWire('w24', 'ic48', 'g', 'seg', 'g'),
      ];
      return finalizePreset('preset-decade-7seg', 'BCD Counter 74LS90+74LS48 (Lab 3)', nodes, wires);
    },
  },
  {
    id: 'preset-ripple-div4',
    title: 'Divide-by-4 Counter (74LS73N)',
    subtitle: 'Dual neg-edge JK flip-flop wired for /2 and /4 Logic Analyzer plots',
    tags: ['74LS73N', 'SEQUENTIAL', 'ANALYZER'],
    build: () => {
      const nodes: CircuitNode[] = [
        makeNode('clk', 'CLK', 'CLK', 60, 120, { switchValue: 0 }),
        makeNode('sw_clr', 'SWITCH', 'CLR_N', 60, 220, { switchValue: 1, keyBind: 'R' }),
        makeNode('vcc', 'VCC', 'VCC', 220, 40),
        makeNode('gnd', 'GND', 'GND', 220, 320),
        makeNode('ic73', '74LS73N', '74LS73N', 240, 140),
        makeNode('p_clk', 'PROBE', 'CLK_OUT', 600, 80),
        makeNode('p_q0', 'PROBE', 'Q0_DIV2', 600, 160),
        makeNode('p_q1', 'PROBE', 'Q1_DIV4', 600, 240),
      ];
      const wires: CircuitWire[] = [
        makeWire('w1', 'vcc', 'VCC', 'ic73', 'VCC'),
        makeWire('w2', 'gnd', 'GND', 'ic73', 'GND'),
        makeWire('w3', 'clk', 'CLK', 'ic73', '1CLK'),
        makeWire('w4', 'clk', 'CLK', 'p_clk', 'IN'),
        makeWire('w5', 'sw_clr', 'OUT', 'ic73', '1CLR'),
        makeWire('w6', 'sw_clr', 'OUT', 'ic73', '2CLR'),
        makeWire('w7', 'vcc', 'VCC', 'ic73', '1J'),
        makeWire('w8', 'vcc', 'VCC', 'ic73', '1K'),
        makeWire('w9', 'vcc', 'VCC', 'ic73', '2J'),
        makeWire('w10', 'vcc', 'VCC', 'ic73', '2K'),
        makeWire('w11', 'ic73', '1Q', 'ic73', '2CLK'),
        makeWire('w12', 'ic73', '1Q', 'p_q0', 'IN'),
        makeWire('w13', 'ic73', '2Q', 'p_q1', 'IN'),
      ];
      return finalizePreset('preset-ripple-div4', 'Divide-by-4 74LS73N (Lab 4)', nodes, wires);
    },
  },
  {
    id: 'preset-shift-194',
    title: '4-Bit Shift Register (74LS194)',
    subtitle: 'Bidirectional universal shift register walking bits across 4-LED Bar',
    tags: ['74LS194', 'SHIFT REG', 'HEX_DISP4'],
    build: () => {
      const nodes: CircuitNode[] = [
        makeNode('clk', 'CLK', 'CLK', 40, 100, { switchValue: 0 }),
        makeNode('sw_sr', 'SWITCH', 'SR_IN', 40, 180, { switchValue: 1, keyBind: 'D' }),
        makeNode('sw_clr', 'SWITCH', 'CLR_N', 40, 260, { switchValue: 1, keyBind: 'C' }),
        makeNode('vcc', 'VCC', 'VCC', 220, 40),
        makeNode('gnd', 'GND', 'GND', 220, 340),
        makeNode('ic194', '74LS194', '74LS194', 220, 140),
        makeNode('bar', 'LED_BAR4', 'BITS', 640, 80),
        makeNode('hex', 'HEX_DISP4', 'HEX', 640, 240),
      ];
      const wires: CircuitWire[] = [
        makeWire('w1', 'vcc', 'VCC', 'ic194', 'VCC'),
        makeWire('w2', 'gnd', 'GND', 'ic194', 'GND'),
        makeWire('w3', 'clk', 'CLK', 'ic194', 'CLK'),
        makeWire('w4', 'sw_clr', 'OUT', 'ic194', 'CLR'),
        makeWire('w5', 'sw_sr', 'OUT', 'ic194', 'SR'),
        makeWire('w6', 'vcc', 'VCC', 'ic194', 'S0'), // S1=0, S0=1 -> Shift Right
        makeWire('w7', 'gnd', 'GND', 'ic194', 'S1'),
        makeWire('w8', 'ic194', 'QA', 'bar', 'L0'),
        makeWire('w9', 'ic194', 'QB', 'bar', 'L1'),
        makeWire('w10', 'ic194', 'QC', 'bar', 'L2'),
        makeWire('w11', 'ic194', 'QD', 'bar', 'L3'),
        makeWire('w12', 'ic194', 'QD', 'hex', 'D0'),
        makeWire('w13', 'ic194', 'QC', 'hex', 'D1'),
        makeWire('w14', 'ic194', 'QB', 'hex', 'D2'),
        makeWire('w15', 'ic194', 'QA', 'hex', 'D3'),
      ];
      return finalizePreset('preset-shift-194', '4-Bit Shift Reg 74LS194 (Lab 5)', nodes, wires);
    },
  },
  {
    id: 'preset-comp-7485',
    title: '4-Bit Comparator (74LS85)',
    subtitle: 'Compare two 4-bit DIP switches with live A>B, A=B, A<B probes',
    tags: ['74LS85', 'COMPARATOR', 'DIP-16'],
    build: () => {
      const nodes: CircuitNode[] = [
        makeNode('dip_a', 'DIP_SW4', 'WORD_A', 60, 80, { dipValues: [1, 0, 1, 0] }), // 5
        makeNode('dip_b', 'DIP_SW4', 'WORD_B', 60, 240, { dipValues: [0, 1, 0, 0] }), // 2
        makeNode('vcc', 'VCC', 'VCC', 240, 40),
        makeNode('gnd', 'GND', 'GND', 240, 340),
        makeNode('ic85', '74LS85', '74LS85', 240, 160),
        makeNode('p_gt', 'PROBE', 'A_GT_B', 640, 120),
        makeNode('p_eq', 'PROBE', 'A_EQ_B', 640, 200),
        makeNode('p_lt', 'PROBE', 'A_LT_B', 640, 280),
      ];
      const wires: CircuitWire[] = [
        makeWire('w1', 'vcc', 'VCC', 'ic85', 'VCC'),
        makeWire('w2', 'gnd', 'GND', 'ic85', 'GND'),
        makeWire('w3', 'vcc', 'VCC', 'ic85', 'Ieq'),
        makeWire('w4', 'gnd', 'GND', 'ic85', 'Ilt'),
        makeWire('w5', 'gnd', 'GND', 'ic85', 'Igt'),
        makeWire('w6', 'dip_a', 'D0', 'ic85', 'A0'),
        makeWire('w7', 'dip_a', 'D1', 'ic85', 'A1'),
        makeWire('w8', 'dip_a', 'D2', 'ic85', 'A2'),
        makeWire('w9', 'dip_a', 'D3', 'ic85', 'A3'),
        makeWire('w10', 'dip_b', 'D0', 'ic85', 'B0'),
        makeWire('w11', 'dip_b', 'D1', 'ic85', 'B1'),
        makeWire('w12', 'dip_b', 'D2', 'ic85', 'B2'),
        makeWire('w13', 'dip_b', 'D3', 'ic85', 'B3'),
        makeWire('w14', 'ic85', 'Ogt', 'p_gt', 'IN'),
        makeWire('w15', 'ic85', 'Oeq', 'p_eq', 'IN'),
        makeWire('w16', 'ic85', 'Olt', 'p_lt', 'IN'),
      ];
      return finalizePreset('preset-comp-7485', '4-Bit Comparator 74LS85 (Lab 6)', nodes, wires);
    },
  },
];
