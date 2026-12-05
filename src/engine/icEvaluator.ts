import type { CircuitNode, LogicValue } from '../types/circuit.ts';
import { getComponentSpec } from '../data/components.ts';

const BCD_7SEG_PATTERNS: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
  [1, 1, 1, 1, 1, 1, 0], // 0
  [0, 1, 1, 0, 0, 0, 0], // 1
  [1, 1, 0, 1, 1, 0, 1], // 2
  [1, 1, 1, 1, 0, 0, 1], // 3
  [0, 1, 1, 0, 0, 1, 1], // 4
  [1, 0, 1, 1, 0, 1, 1], // 5
  [1, 0, 1, 1, 1, 1, 1], // 6
  [1, 1, 1, 0, 0, 0, 0], // 7
  [1, 1, 1, 1, 1, 1, 1], // 8
  [1, 1, 1, 1, 0, 1, 1], // 9
  [0, 0, 0, 1, 1, 0, 1], // 10
  [0, 0, 1, 1, 0, 0, 1], // 11
  [0, 1, 0, 0, 0, 1, 1], // 12
  [1, 0, 0, 1, 0, 1, 1], // 13
  [0, 0, 0, 1, 1, 1, 1], // 14
  [0, 0, 0, 0, 0, 0, 0], // 15
];

function readBit(
  states: Record<string, LogicValue>,
  pinId: string,
  floatingDefault: 0 | 1 = 0,
): 0 | 1 {
  const v = states[pinId];
  if (v === 1) return 1;
  if (v === 0) return 0;
  return floatingDefault;
}

function readLogic(states: Record<string, LogicValue>, pinId: string): LogicValue {
  return states[pinId] ?? 'Z';
}

const ENC_ZERO = 0;
const ENC_ONE = 1;
const ENC_Z = 2;
const ENC_X = 3;

export function encodeInternalLogic(val: LogicValue): number {
  if (val === 0) return ENC_ZERO;
  if (val === 1) return ENC_ONE;
  if (val === 'Z') return ENC_Z;
  return ENC_X;
}

export function decodeInternalLogic(raw: number | undefined, fallback: LogicValue = 0): LogicValue {
  if (raw === undefined) return fallback;
  if (raw === ENC_ZERO) return 0;
  if (raw === ENC_ONE) return 1;
  if (raw === ENC_Z) return 'Z';
  if (raw === ENC_X) return 'X';
  return fallback;
}

export type ClockEdgeKind = 'rising' | 'falling' | 'none' | 'invalid_x';

/**
 * Strict IEEE-1164 4-state clock edge classifier:
 * - Only 0 -> 1 is 'rising'
 * - Only 1 -> 0 is 'falling'
 * - Any changing transition involving 'X' or 'Z' (e.g. X->1, Z->1, 0->X, 1->Z) is 'invalid_x'
 */
export function classifyClockEdge(prevVal: LogicValue, currVal: LogicValue): ClockEdgeKind {
  if (prevVal === currVal) return 'none';
  if (prevVal === 0 && currVal === 1) return 'rising';
  if (prevVal === 1 && currVal === 0) return 'falling';
  return 'invalid_x';
}

function readAsyncPin(
  states: Record<string, LogicValue>,
  pinId: string,
  floatingDefault: 0 | 1,
): 0 | 1 | 'X' {
  const v = states[pinId];
  if (v === 0) return 0;
  if (v === 1) return 1;
  if (v === 'X') return 'X';
  return floatingDefault;
}

function readDataPin(
  states: Record<string, LogicValue>,
  pinId: string,
  floatingDefault: 0 | 1 = 0,
): 0 | 1 | 'X' {
  const v = states[pinId];
  if (v === 0) return 0;
  if (v === 1) return 1;
  if (v === 'X') return 'X';
  return floatingDefault;
}

function encodeMemoryLogic(value: LogicValue): number {
  if (value === 0) return 0;
  if (value === 1) return 1;
  if (value === 'Z') return 2;
  return 3;
}

function decodeMemoryLogic(value: number): LogicValue {
  if (value === 0) return 0;
  if (value === 1) return 1;
  if (value === 2) return 'Z';
  return 'X';
}

function encodeMemoryWord(states: Record<string, LogicValue>, dataBits: number): number {
  let encoded = 0;
  for (let bit = 0; bit < dataBits; bit++) {
    encoded |= encodeMemoryLogic(readLogic(states, `DI${bit}`)) << (bit * 2);
  }
  return encoded;
}

function decodeMemoryWord(word: number, dataBits: number): LogicValue[] {
  return Array.from({ length: dataBits }, (_, bit) =>
    decodeMemoryLogic((word >> (bit * 2)) & 3),
  );
}

function readKnownAddress(
  states: Record<string, LogicValue>,
  addressBits: number,
): number | null {
  let address = 0;
  for (let bit = 0; bit < addressBits; bit++) {
    const value = readLogic(states, `A${bit}`);
    if (value !== 0 && value !== 1) return null;
    if (value === 1) address |= 1 << bit;
  }
  return address;
}

function complementStored(v: LogicValue): LogicValue {
  if (v === 0) return 1;
  if (v === 1) return 0;
  return 'X';
}

function evalAnd2(a: LogicValue, b: LogicValue): LogicValue {
  if (a === 0 || b === 0) return 0;
  if (a === 'X' || a === 'Z' || b === 'X' || b === 'Z') return 'X';
  return 1;
}

function evalOr2(a: LogicValue, b: LogicValue): LogicValue {
  if (a === 1 || b === 1) return 1;
  if (a === 'X' || a === 'Z' || b === 'X' || b === 'Z') return 'X';
  return 0;
}

function evalXor2(a: LogicValue, b: LogicValue): LogicValue {
  if (a === 'X' || a === 'Z' || b === 'X' || b === 'Z') return 'X';
  return a !== b ? 1 : 0;
}

function invert(v: LogicValue): LogicValue {
  if (v === 0) return 1;
  if (v === 1) return 0;
  return 'X';
}

export function isIcNodePowered(
  node: CircuitNode,
  states: Record<string, LogicValue>,
  requirePower: boolean,
): boolean {
  if (!requirePower) return true;
  const spec = getComponentSpec(node.type);
  if (!spec?.packageType) return true;
  return states.VCC === 1 && states.GND === 0;
}

function allOutputsZ(node: CircuitNode): Record<string, LogicValue> {
  const out: Record<string, LogicValue> = {};
  for (const pin of node.pins) {
    if (pin.direction === 'output' || pin.direction === 'bidirectional') {
      out[pin.id] = 'Z';
    }
  }
  return out;
}

/**
 * Evaluates combinational Phase 3 ICs, plexers, displays, bus nodes, and asynchronous latch/FF states.
 * Returns null if `node.type` is handled by base gates in simulator.ts.
 */
export function evaluatePhase3Combinational(
  node: CircuitNode,
  states: Record<string, LogicValue>,
  internal: Record<string, number>,
  busIn: Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>,
  requirePower: boolean,
): {
  outputs: Record<string, LogicValue>;
  internalUpdates?: Record<string, number>;
  busOut?: Record<string, [LogicValue, LogicValue, LogicValue, LogicValue]>;
} | null {
  if (!isIcNodePowered(node, states, requirePower)) {
    return { outputs: allOutputsZ(node) };
  }

  switch (node.type) {
    case '74LS00':
      return {
        outputs: {
          '1Y': invert(evalAnd2(readLogic(states, '1A'), readLogic(states, '1B'))),
          '2Y': invert(evalAnd2(readLogic(states, '2A'), readLogic(states, '2B'))),
          '3Y': invert(evalAnd2(readLogic(states, '3A'), readLogic(states, '3B'))),
          '4Y': invert(evalAnd2(readLogic(states, '4A'), readLogic(states, '4B'))),
        },
      };

    case '74LS02':
      return {
        outputs: {
          '1Y': invert(evalOr2(readLogic(states, '1A'), readLogic(states, '1B'))),
          '2Y': invert(evalOr2(readLogic(states, '2A'), readLogic(states, '2B'))),
          '3Y': invert(evalOr2(readLogic(states, '3A'), readLogic(states, '3B'))),
          '4Y': invert(evalOr2(readLogic(states, '4A'), readLogic(states, '4B'))),
        },
      };

    case '74LS04':
      return {
        outputs: {
          '1Y': invert(readLogic(states, '1A')),
          '2Y': invert(readLogic(states, '2A')),
          '3Y': invert(readLogic(states, '3A')),
          '4Y': invert(readLogic(states, '4A')),
          '5Y': invert(readLogic(states, '5A')),
          '6Y': invert(readLogic(states, '6A')),
        },
      };

    case '74LS08':
      return {
        outputs: {
          '1Y': evalAnd2(readLogic(states, '1A'), readLogic(states, '1B')),
          '2Y': evalAnd2(readLogic(states, '2A'), readLogic(states, '2B')),
          '3Y': evalAnd2(readLogic(states, '3A'), readLogic(states, '3B')),
          '4Y': evalAnd2(readLogic(states, '4A'), readLogic(states, '4B')),
        },
      };

    case '74LS10':
      return {
        outputs: {
          '1Y': invert(
            evalAnd2(evalAnd2(readLogic(states, '1A'), readLogic(states, '1B')), readLogic(states, '1C')),
          ),
          '2Y': invert(
            evalAnd2(evalAnd2(readLogic(states, '2A'), readLogic(states, '2B')), readLogic(states, '2C')),
          ),
          '3Y': invert(
            evalAnd2(evalAnd2(readLogic(states, '3A'), readLogic(states, '3B')), readLogic(states, '3C')),
          ),
        },
      };

    case '74LS20':
      return {
        outputs: {
          '1Y': invert(
            evalAnd2(
              evalAnd2(readLogic(states, '1A'), readLogic(states, '1B')),
              evalAnd2(readLogic(states, '1C'), readLogic(states, '1D')),
            ),
          ),
          '2Y': invert(
            evalAnd2(
              evalAnd2(readLogic(states, '2A'), readLogic(states, '2B')),
              evalAnd2(readLogic(states, '2C'), readLogic(states, '2D')),
            ),
          ),
        },
      };

    case '74LS32':
      return {
        outputs: {
          '1Y': evalOr2(readLogic(states, '1A'), readLogic(states, '1B')),
          '2Y': evalOr2(readLogic(states, '2A'), readLogic(states, '2B')),
          '3Y': evalOr2(readLogic(states, '3A'), readLogic(states, '3B')),
          '4Y': evalOr2(readLogic(states, '4A'), readLogic(states, '4B')),
        },
      };

    case '74LS86':
      return {
        outputs: {
          '1Y': evalXor2(readLogic(states, '1A'), readLogic(states, '1B')),
          '2Y': evalXor2(readLogic(states, '2A'), readLogic(states, '2B')),
          '3Y': evalXor2(readLogic(states, '3A'), readLogic(states, '3B')),
          '4Y': evalXor2(readLogic(states, '4A'), readLogic(states, '4B')),
        },
      };

    case '74LS47D':
    case '74LS48': {
      const activeLow = node.type === '74LS47D';
      const lt = readBit(states, 'LT', 1);
      const bi = readBit(states, 'BI', 1);
      const rbi = readBit(states, 'RBI', 1);
      const a = readBit(states, 'A', 0);
      const b = readBit(states, 'B', 0);
      const c = readBit(states, 'C', 0);
      const d = readBit(states, 'D', 0);
      const bcd = (d << 3) | (c << 2) | (b << 1) | a;

      let pattern: readonly [number, number, number, number, number, number, number];
      if (bi === 0) {
        pattern = [0, 0, 0, 0, 0, 0, 0];
      } else if (lt === 0) {
        pattern = [1, 1, 1, 1, 1, 1, 1];
      } else if (rbi === 0 && bcd === 0) {
        pattern = [0, 0, 0, 0, 0, 0, 0];
      } else {
        pattern = BCD_7SEG_PATTERNS[bcd] ?? [0, 0, 0, 0, 0, 0, 0];
      }

      const mapSeg = (on: number): LogicValue =>
        activeLow ? (on === 1 ? 0 : 1) : (on === 1 ? 1 : 0);

      return {
        outputs: {
          a: mapSeg(pattern[0]),
          b: mapSeg(pattern[1]),
          c: mapSeg(pattern[2]),
          d: mapSeg(pattern[3]),
          e: mapSeg(pattern[4]),
          f: mapSeg(pattern[5]),
          g: mapSeg(pattern[6]),
        },
      };
    }

    case '74LS83': {
      const a =
        (readBit(states, 'A4') << 3) |
        (readBit(states, 'A3') << 2) |
        (readBit(states, 'A2') << 1) |
        readBit(states, 'A1');
      const b =
        (readBit(states, 'B4') << 3) |
        (readBit(states, 'B3') << 2) |
        (readBit(states, 'B2') << 1) |
        readBit(states, 'B1');
      const c0 = readBit(states, 'C0', 0);
      const sum = a + b + c0;

      return {
        outputs: {
          S1: (sum & 1) as 0 | 1,
          S2: ((sum >> 1) & 1) as 0 | 1,
          S3: ((sum >> 2) & 1) as 0 | 1,
          S4: ((sum >> 3) & 1) as 0 | 1,
          C4: ((sum >> 4) & 1) as 0 | 1,
        },
      };
    }

    case '74LS85': {
      const a =
        (readBit(states, 'A3') << 3) |
        (readBit(states, 'A2') << 2) |
        (readBit(states, 'A1') << 1) |
        readBit(states, 'A0');
      const b =
        (readBit(states, 'B3') << 3) |
        (readBit(states, 'B2') << 2) |
        (readBit(states, 'B1') << 1) |
        readBit(states, 'B0');

      if (a > b) return { outputs: { Ogt: 1, Oeq: 0, Olt: 0 } };
      if (a < b) return { outputs: { Ogt: 0, Oeq: 0, Olt: 1 } };

      const igt = readBit(states, 'Igt', 0);
      const ieq = readBit(states, 'Ieq', 1);
      const ilt = readBit(states, 'Ilt', 0);

      if (ieq === 1) return { outputs: { Ogt: 0, Oeq: 1, Olt: 0 } };
      if (igt === 1 && ilt === 0) return { outputs: { Ogt: 1, Oeq: 0, Olt: 0 } };
      if (ilt === 1 && igt === 0) return { outputs: { Ogt: 0, Oeq: 0, Olt: 1 } };
      if (igt === 1 && ilt === 1) return { outputs: { Ogt: 0, Oeq: 0, Olt: 0 } };
      return { outputs: { Ogt: 1, Oeq: 0, Olt: 1 } };
    }

    case '74LS138': {
      const g1 = readBit(states, 'G1', 1);
      const g2a = readBit(states, 'G2A', 0);
      const g2b = readBit(states, 'G2B', 0);
      const enabled = g1 === 1 && g2a === 0 && g2b === 0;
      const addr =
        (readBit(states, 'C') << 2) |
        (readBit(states, 'B') << 1) |
        readBit(states, 'A');

      const outputs: Record<string, LogicValue> = {};
      for (let i = 0; i < 8; i++) {
        outputs[`Y${i}`] = enabled && i === addr ? 0 : 1;
      }
      return { outputs };
    }

    case '74LS139': {
      const g1 = readBit(states, '1G', 0);
      const a1 = (readBit(states, '1B') << 1) | readBit(states, '1A');
      const g2 = readBit(states, '2G', 0);
      const a2 = (readBit(states, '2B') << 1) | readBit(states, '2A');

      const outputs: Record<string, LogicValue> = {};
      for (let i = 0; i < 4; i++) {
        outputs[`1Y${i}`] = g1 === 0 && i === a1 ? 0 : 1;
        outputs[`2Y${i}`] = g2 === 0 && i === a2 ? 0 : 1;
      }
      return { outputs };
    }

    case '74LS148': {
      const ei = readBit(states, 'EI', 0);
      if (ei === 1) {
        return {
          outputs: { A2: 1, A1: 1, A0: 1, GS: 1, EO: 1 },
        };
      }

      let activeIdx = -1;
      for (let i = 7; i >= 0; i--) {
        if (readBit(states, `I${i}`, 1) === 0) {
          activeIdx = i;
          break;
        }
      }

      if (activeIdx === -1) {
        return {
          outputs: { A2: 1, A1: 1, A0: 1, GS: 1, EO: 0 },
        };
      }

      return {
        outputs: {
          A2: (((activeIdx >> 2) & 1) ^ 1) as 0 | 1,
          A1: (((activeIdx >> 1) & 1) ^ 1) as 0 | 1,
          A0: ((activeIdx & 1) ^ 1) as 0 | 1,
          GS: 0,
          EO: 1,
        },
      };
    }

    case '74LS151': {
      const g = readBit(states, 'G', 0);
      if (g === 1) {
        return { outputs: { Y: 0, W: 1 } };
      }
      const sel =
        (readBit(states, 'C') << 2) |
        (readBit(states, 'B') << 1) |
        readBit(states, 'A');
      const y = readBit(states, `D${sel}`, 0);
      return { outputs: { Y: y, W: y === 1 ? 0 : 1 } };
    }

    case '74LS153': {
      const sel = (readBit(states, 'B') << 1) | readBit(states, 'A');
      const g1 = readBit(states, '1G', 0);
      const g2 = readBit(states, '2G', 0);
      return {
        outputs: {
          '1Y': g1 === 0 ? readBit(states, `1C${sel}`, 0) : 0,
          '2Y': g2 === 0 ? readBit(states, `2C${sel}`, 0) : 0,
        },
      };
    }

    case '74LS157': {
      const g = readBit(states, 'G', 0);
      const sel = readBit(states, 'SEL', 0);
      if (g === 1) {
        return { outputs: { '1Y': 0, '2Y': 0, '3Y': 0, '4Y': 0 } };
      }
      const suffix = sel === 1 ? 'B' : 'A';
      return {
        outputs: {
          '1Y': readBit(states, `1${suffix}`, 0),
          '2Y': readBit(states, `2${suffix}`, 0),
          '3Y': readBit(states, `3${suffix}`, 0),
          '4Y': readBit(states, `4${suffix}`, 0),
        },
      };
    }

    case '74LS245': {
      const oe = readBit(states, 'OE', 0);
      const dir = readBit(states, 'DIR', 1); // 1 = A->B, 0 = B->A
      const outputs: Record<string, LogicValue> = {};

      for (let i = 1; i <= 8; i++) {
        if (oe === 1) {
          outputs[`A${i}`] = 'Z';
          outputs[`B${i}`] = 'Z';
        } else if (dir === 1) {
          outputs[`A${i}`] = 'Z';
          outputs[`B${i}`] = readLogic(states, `A${i}`);
        } else {
          outputs[`B${i}`] = 'Z';
          outputs[`A${i}`] = readLogic(states, `B${i}`);
        }
      }
      return { outputs };
    }

    case 'MUX_4X1': {
      const sel = (readBit(states, 'S1') << 1) | readBit(states, 'S0');
      return { outputs: { Y: readLogic(states, `I${sel}`) } };
    }

    case 'DEMUX_1X4': {
      const sig = readLogic(states, 'IN');
      const sel = (readBit(states, 'S1') << 1) | readBit(states, 'S0');
      const outputs: Record<string, LogicValue> = {};
      for (let i = 0; i < 4; i++) {
        outputs[`Y${i}`] = i === sel ? sig : 0;
      }
      return { outputs };
    }

    case 'DEMUX_1X8': {
      const sig = readLogic(states, 'IN');
      const sel =
        (readBit(states, 'S2') << 2) |
        (readBit(states, 'S1') << 1) |
        readBit(states, 'S0');
      const outputs: Record<string, LogicValue> = {};
      for (let i = 0; i < 8; i++) {
        outputs[`Y${i}`] = i === sel ? sig : 0;
      }
      return { outputs };
    }

    case '4001': {
      const outputs: Record<string, LogicValue> = {};
      for (let i = 1; i <= 4; i++) {
        const a = readLogic(states, `A${i}`);
        const b = readLogic(states, `B${i}`);
        outputs[`Y${i}`] = a === 1 || b === 1 ? 0 : a === 'X' || b === 'X' || a === 'Z' || b === 'Z' ? 'X' : 1;
      }
      return { outputs };
    }

    case '4011': {
      const outputs: Record<string, LogicValue> = {};
      for (let i = 1; i <= 4; i++) {
        const a = readLogic(states, `A${i}`);
        const b = readLogic(states, `B${i}`);
        outputs[`Y${i}`] = a === 0 || b === 0 ? 1 : a === 'X' || b === 'X' || a === 'Z' || b === 'Z' ? 'X' : 0;
      }
      return { outputs };
    }

    case '4069': {
      const outputs: Record<string, LogicValue> = {};
      for (let i = 1; i <= 6; i++) {
        const a = readLogic(states, `A${i}`);
        outputs[`Y${i}`] = a === 0 ? 1 : a === 1 ? 0 : 'X';
      }
      return { outputs };
    }

    case '4071': {
      const outputs: Record<string, LogicValue> = {};
      for (let i = 1; i <= 4; i++) {
        const a = readLogic(states, `A${i}`);
        const b = readLogic(states, `B${i}`);
        outputs[`Y${i}`] = a === 1 || b === 1 ? 1 : a === 'X' || b === 'X' || a === 'Z' || b === 'Z' ? 'X' : 0;
      }
      return { outputs };
    }

    case '4081': {
      const outputs: Record<string, LogicValue> = {};
      for (let i = 1; i <= 4; i++) {
        const a = readLogic(states, `A${i}`);
        const b = readLogic(states, `B${i}`);
        outputs[`Y${i}`] = a === 0 || b === 0 ? 0 : a === 'X' || b === 'X' || a === 'Z' || b === 'Z' ? 'X' : 1;
      }
      return { outputs };
    }

    case '4013': {
      const outputs: Record<string, LogicValue> = {};
      for (let i = 1; i <= 2; i++) {
        outputs[`Q${i}`] = decodeInternalLogic(internal[`q${i}`], 0);
      }
      return { outputs };
    }

    case '4017': {
      const outputs: Record<string, LogicValue> = {};
      const count = internal.count4017 ?? 0;
      for (let i = 0; i < 10; i++) outputs[`Q${i}`] = i === count ? 1 : 0;
      return { outputs };
    }

    case 'SEVEN_SEG':
      return {
        outputs: {
          a: readLogic(states, 'a'),
          b: readLogic(states, 'b'),
          c: readLogic(states, 'c'),
          d: readLogic(states, 'd'),
          e: readLogic(states, 'e'),
          f: readLogic(states, 'f'),
          g: readLogic(states, 'g'),
        },
      };

    case 'RGB_LED':
      return {
        outputs: {
          R: readLogic(states, 'R'),
          G: readLogic(states, 'G'),
          B: readLogic(states, 'B'),
        },
      };

    case 'HEX_DISP4': {
      const bus = busIn.BUS;
      if (bus) {
        return {
          outputs: {
            D3: bus[0],
            D2: bus[1],
            D1: bus[2],
            D0: bus[3],
            BUS: readLogic(states, 'BUS'),
          },
        };
      }
      return {
        outputs: {
          D3: readLogic(states, 'D3'),
          D2: readLogic(states, 'D2'),
          D1: readLogic(states, 'D1'),
          D0: readLogic(states, 'D0'),
          BUS: readLogic(states, 'BUS'),
        },
      };
    }

    case 'BUS_COMBINE4': {
      const tuple: [LogicValue, LogicValue, LogicValue, LogicValue] = [
        readLogic(states, 'B3'),
        readLogic(states, 'B2'),
        readLogic(states, 'B1'),
        readLogic(states, 'B0'),
      ];
      const summary: LogicValue = tuple.some((v) => v === 'X')
        ? 'X'
        : tuple.some((v) => v === 1)
          ? 1
          : tuple.every((v) => v === 'Z')
            ? 'Z'
            : 0;
      return {
        outputs: { BUS: summary },
        busOut: { BUS: tuple },
      };
    }

    case 'BUS_SPLIT4': {
      const bus = busIn.BUS ?? ['Z', 'Z', 'Z', 'Z'];
      return {
        outputs: {
          B3: bus[0],
          B2: bus[1],
          B1: bus[2],
          B0: bus[3],
        },
      };
    }

    // Sequential devices: handle async preset/clear + expose current latched outputs
    case 'SR_LATCH': {
      const sRaw = readDataPin(states, 'S', 0);
      const rRaw = readDataPin(states, 'R', 0);
      if (sRaw === 'X' || rRaw === 'X') {
        return {
          outputs: { Q: 'X', Qn: 'X' },
          internalUpdates: { q: ENC_X, qn: ENC_X },
        };
      }
      let q = decodeInternalLogic(internal.q, 0);
      let qn = decodeInternalLogic(internal.qn, complementStored(q));

      if (sRaw === 1 && rRaw === 0) {
        q = 1;
        qn = 0;
      } else if (sRaw === 0 && rRaw === 1) {
        q = 0;
        qn = 1;
      } else if (sRaw === 1 && rRaw === 1) {
        q = 0;
        qn = 0;
      }

      return {
        outputs: { Q: q, Qn: qn },
        internalUpdates: { q: encodeInternalLogic(q), qn: encodeInternalLogic(qn) },
      };
    }

    case 'D_FF': {
      const pre = readAsyncPin(states, 'PREn', 1);
      const clr = readAsyncPin(states, 'CLRn', 1);
      let q = decodeInternalLogic(internal.q, 0);
      let qn = decodeInternalLogic(internal.qn, complementStored(q));

      if (pre === 0 && clr === 0) {
        q = 1;
        qn = 1;
      } else if (pre === 0) {
        q = 1;
        qn = 0;
      } else if (clr === 0) {
        q = 0;
        qn = 1;
      } else if (pre === 'X' || clr === 'X') {
        q = 'X';
        qn = 'X';
      } else {
        qn = complementStored(q);
      }

      return {
        outputs: { Q: q, Qn: qn },
        internalUpdates: { q: encodeInternalLogic(q), qn: encodeInternalLogic(qn) },
      };
    }

    case 'JK_FF': {
      const pre = readAsyncPin(states, 'PREn', 1);
      const clr = readAsyncPin(states, 'CLRn', 1);
      let q = decodeInternalLogic(internal.q, 0);
      let qn = decodeInternalLogic(internal.qn, complementStored(q));

      if (pre === 0 && clr === 0) {
        q = 1;
        qn = 1;
      } else if (pre === 0) {
        q = 1;
        qn = 0;
      } else if (clr === 0) {
        q = 0;
        qn = 1;
      } else if (pre === 'X' || clr === 'X') {
        q = 'X';
        qn = 'X';
      } else {
        qn = complementStored(q);
      }

      return {
        outputs: { Q: q, Qn: qn },
        internalUpdates: { q: encodeInternalLogic(q), qn: encodeInternalLogic(qn) },
      };
    }

    case 'T_FF': {
      const clr = readAsyncPin(states, 'CLRn', 1);
      let q = decodeInternalLogic(internal.q, 0);
      if (clr === 0) q = 0;
      else if (clr === 'X') q = 'X';
      const qn = complementStored(q);
      return {
        outputs: { Q: q, Qn: qn },
        internalUpdates: { q: encodeInternalLogic(q) },
      };
    }

    case '74LS73N': {
      const clr1 = readAsyncPin(states, '1CLR', 1);
      const clr2 = readAsyncPin(states, '2CLR', 1);
      const q1: LogicValue =
        clr1 === 0 ? 0 : clr1 === 'X' ? 'X' : decodeInternalLogic(internal.q1, 0);
      const q2: LogicValue =
        clr2 === 0 ? 0 : clr2 === 'X' ? 'X' : decodeInternalLogic(internal.q2, 0);
      return {
        outputs: {
          '1Q': q1,
          '1Qn': complementStored(q1),
          '2Q': q2,
          '2Qn': complementStored(q2),
        },
        internalUpdates: { q1: encodeInternalLogic(q1), q2: encodeInternalLogic(q2) },
      };
    }

    case '74LS74': {
      const resolveAsync = (
        pre: 0 | 1 | 'X',
        clr: 0 | 1 | 'X',
        storedQ: LogicValue,
      ): [LogicValue, LogicValue] => {
        if (pre === 0 && clr === 0) return [1, 1];
        if (pre === 0) return [1, 0];
        if (clr === 0) return [0, 1];
        if (pre === 'X' || clr === 'X') return ['X', 'X'];
        return [storedQ, complementStored(storedQ)];
      };

      const [q1, qn1] = resolveAsync(
        readAsyncPin(states, '1PR', 1),
        readAsyncPin(states, '1CLR', 1),
        decodeInternalLogic(internal.q1, 0),
      );
      const [q2, qn2] = resolveAsync(
        readAsyncPin(states, '2PR', 1),
        readAsyncPin(states, '2CLR', 1),
        decodeInternalLogic(internal.q2, 0),
      );

      return {
        outputs: {
          '1Q': q1,
          '1Qn': qn1,
          '2Q': q2,
          '2Qn': qn2,
        },
        internalUpdates: {
          q1: encodeInternalLogic(q1),
          qn1: encodeInternalLogic(qn1),
          q2: encodeInternalLogic(q2),
          qn2: encodeInternalLogic(qn2),
        },
      };
    }

    case '74LS90': {
      const r0 = readBit(states, 'R01', 0) === 1 && readBit(states, 'R02', 0) === 1;
      const r9 = readBit(states, 'R91', 0) === 1 && readBit(states, 'R92', 0) === 1;
      let qa = internal.qa ?? 0;
      let qbcd = internal.qbcd ?? 0;

      if (r9) {
        qa = 1;
        qbcd = 4; // QD=1, QC=0, QB=0 -> 1001 = 9
      } else if (r0) {
        qa = 0;
        qbcd = 0;
      }

      return {
        outputs: {
          QA: qa as 0 | 1,
          QB: (qbcd & 1) as 0 | 1,
          QC: ((qbcd >> 1) & 1) as 0 | 1,
          QD: ((qbcd >> 2) & 1) as 0 | 1,
        },
        internalUpdates: { qa, qbcd },
      };
    }

    case '74LS93': {
      const r0 = readBit(states, 'R01', 0) === 1 && readBit(states, 'R02', 0) === 1;
      let qa = internal.qa ?? 0;
      let q3 = internal.q3 ?? 0;

      if (r0) {
        qa = 0;
        q3 = 0;
      }

      return {
        outputs: {
          QA: qa as 0 | 1,
          QB: (q3 & 1) as 0 | 1,
          QC: ((q3 >> 1) & 1) as 0 | 1,
          QD: ((q3 >> 2) & 1) as 0 | 1,
        },
        internalUpdates: { qa, q3 },
      };
    }

    case '74LS161': {
      const clr = readBit(states, 'CLR', 1);
      const ent = readBit(states, 'ENT', 1);
      const count = clr === 0 ? 0 : (internal.count ?? 0) & 0xf;
      return {
        outputs: {
          QA: (count & 1) as 0 | 1,
          QB: ((count >> 1) & 1) as 0 | 1,
          QC: ((count >> 2) & 1) as 0 | 1,
          QD: ((count >> 3) & 1) as 0 | 1,
          RCO: count === 15 && ent === 1 ? 1 : 0,
        },
        internalUpdates: { count },
      };
    }

    case '74LS193': {
      const clr = readBit(states, 'CLR', 0);
      const load = readBit(states, 'LOAD', 1);
      const up = readBit(states, 'UP', 1);
      const dn = readBit(states, 'DN', 1);
      let count = (internal.count ?? 0) & 0xf;

      if (clr === 1) {
        count = 0;
      } else if (load === 0) {
        count =
          (readBit(states, 'D') << 3) |
          (readBit(states, 'C') << 2) |
          (readBit(states, 'B') << 1) |
          readBit(states, 'A');
      }

      return {
        outputs: {
          QA: (count & 1) as 0 | 1,
          QB: ((count >> 1) & 1) as 0 | 1,
          QC: ((count >> 2) & 1) as 0 | 1,
          QD: ((count >> 3) & 1) as 0 | 1,
          CO: count === 15 && up === 0 ? 0 : 1,
          BO: count === 0 && dn === 0 ? 0 : 1,
        },
        internalUpdates: { count },
      };
    }

    case '74LS194': {
      const clr = readBit(states, 'CLR', 1);
      const reg = clr === 0 ? 0 : (internal.reg ?? 0) & 0xf;
      return {
        outputs: {
          QA: ((reg >> 3) & 1) as 0 | 1,
          QB: ((reg >> 2) & 1) as 0 | 1,
          QC: ((reg >> 1) & 1) as 0 | 1,
          QD: (reg & 1) as 0 | 1,
        },
        internalUpdates: { reg },
      };
    }

    case 'ROM_LUT': {
      const cfg = node.romConfig ?? {
        addressBits: 4,
        dataBits: 4,
        table: [],
      };
      const addrBits = cfg.addressBits;
      const dataBits = cfg.dataBits;
      const maxDepth = Math.min(65536, 1 << addrBits);

      let addr = 0;
      let hasUnknown = false;
      for (let i = 0; i < addrBits; i++) {
        const val = readLogic(states, `A${i}`);
        if (val === 'X') {
          hasUnknown = true;
          break;
        }
        if (val === 1) {
          addr |= 1 << i;
        }
      }

      const outputs: Record<string, LogicValue> = {};
      if (hasUnknown) {
        for (let b = 0; b < 8; b++) {
          outputs[`D${b}`] = b < dataBits ? 'X' : 'Z';
        }
        return { outputs };
      }

      const word = addr < maxDepth ? (cfg.table[addr] ?? 0) & 0xff : 0;
      for (let b = 0; b < 8; b++) {
        outputs[`D${b}`] = b < dataBits ? (((word >> b) & 1) as 0 | 1) : 'Z';
      }
      return { outputs };
    }

    case 'RAM_LUT': {
      const cfg = node.ramConfig ?? {
        addressBits: 4 as const,
        dataBits: 4 as const,
        table: [],
      };
      const address = readKnownAddress(states, cfg.addressBits);
      const outputs: Record<string, LogicValue> = {};
      if (address === null) {
        for (let bit = 0; bit < cfg.dataBits; bit++) outputs[`DO${bit}`] = 'X';
      } else {
        const stored = internal[`mem_${address}`];
        const word =
          stored === undefined
            ? Array.from(
                { length: cfg.dataBits },
                (_, bit) => (((cfg.table[address] ?? 0) >> bit) & 1) as 0 | 1,
              )
            : decodeMemoryWord(stored, cfg.dataBits);
        for (let bit = 0; bit < cfg.dataBits; bit++) {
          outputs[`DO${bit}`] = word[bit] ?? 'X';
        }
      }
      for (let bit = cfg.dataBits; bit < 8; bit++) outputs[`DO${bit}`] = 'Z';
      return { outputs };
    }

    default:
      return null;
  }
}

/**
 * Computes next latched state on clock edges BEFORE mutating any outputs
 * (master-slave delta-cycle semantics prevent shift-register shoot-through).
 */
export function computePhase3ClockEdge(
  node: CircuitNode,
  states: Record<string, LogicValue>,
  internal: Record<string, number>,
  requirePower: boolean,
): Record<string, number> | null {
  if (!isIcNodePowered(node, states, requirePower)) {
    return null;
  }

  switch (node.type) {
    case 'D_FF': {
      const currClk = readLogic(states, 'CLK');
      const prevClk = decodeInternalLogic(
        internal.prevClk,
        node.state?.CLK ?? 0,
      );
      const pre = readAsyncPin(states, 'PREn', 1);
      const clr = readAsyncPin(states, 'CLRn', 1);
      const edge = classifyClockEdge(prevClk, currClk);
      const encCurrClk = encodeInternalLogic(currClk);

      if (pre === 0 || clr === 0) {
        return prevClk !== currClk ? { prevClk: encCurrClk } : null;
      }
      if (pre === 'X' || clr === 'X') {
        return { q: ENC_X, qn: ENC_X, prevClk: encCurrClk };
      }
      if (edge === 'rising') {
        const d = readDataPin(states, 'D', 0);
        if (d === 'X') {
          return { q: ENC_X, qn: ENC_X, prevClk: encCurrClk };
        }
        return { q: d, qn: d === 1 ? 0 : 1, prevClk: encCurrClk };
      }
      if (edge === 'invalid_x') {
        return { q: ENC_X, qn: ENC_X, prevClk: encCurrClk };
      }
      if (prevClk !== currClk) return { prevClk: encCurrClk };
      return null;
    }

    case 'JK_FF': {
      const currClk = readLogic(states, 'CLK');
      const prevClk = decodeInternalLogic(
        internal.prevClk,
        node.state?.CLK ?? 0,
      );
      const pre = readAsyncPin(states, 'PREn', 1);
      const clr = readAsyncPin(states, 'CLRn', 1);
      const edge = classifyClockEdge(prevClk, currClk);
      const encCurrClk = encodeInternalLogic(currClk);

      if (pre === 0 || clr === 0) {
        return prevClk !== currClk ? { prevClk: encCurrClk } : null;
      }
      if (pre === 'X' || clr === 'X') {
        return { q: ENC_X, qn: ENC_X, prevClk: encCurrClk };
      }
      if (edge === 'falling') {
        const j = readDataPin(states, 'J', 0);
        const k = readDataPin(states, 'K', 0);
        const curQ = decodeInternalLogic(internal.q, 0);
        let nextQ: LogicValue = curQ;
        if (j === 'X' || k === 'X') {
          if (j === 0 && k === 'X' && curQ === 0) nextQ = 0;
          else if (j === 'X' && k === 0 && curQ === 1) nextQ = 1;
          else nextQ = 'X';
        } else if (j === 0 && k === 1) {
          nextQ = 0;
        } else if (j === 1 && k === 0) {
          nextQ = 1;
        } else if (j === 1 && k === 1) {
          nextQ = complementStored(curQ);
        }
        return {
          q: encodeInternalLogic(nextQ),
          qn: encodeInternalLogic(complementStored(nextQ)),
          prevClk: encCurrClk,
        };
      }
      if (edge === 'invalid_x') {
        return { q: ENC_X, qn: ENC_X, prevClk: encCurrClk };
      }
      if (prevClk !== currClk) return { prevClk: encCurrClk };
      return null;
    }

    case 'T_FF': {
      const currClk = readLogic(states, 'CLK');
      const prevClk = decodeInternalLogic(
        internal.prevClk,
        node.state?.CLK ?? 0,
      );
      const clr = readAsyncPin(states, 'CLRn', 1);
      const edge = classifyClockEdge(prevClk, currClk);
      const encCurrClk = encodeInternalLogic(currClk);

      if (clr === 0) {
        return prevClk !== currClk ? { prevClk: encCurrClk } : null;
      }
      if (clr === 'X') {
        return { q: ENC_X, prevClk: encCurrClk };
      }
      if (edge === 'rising') {
        const t = readDataPin(states, 'T', 0);
        const curQ = decodeInternalLogic(internal.q, 0);
        const nextQ: LogicValue =
          t === 'X' ? 'X' : t === 1 ? complementStored(curQ) : curQ;
        return { q: encodeInternalLogic(nextQ), prevClk: encCurrClk };
      }
      if (edge === 'invalid_x') {
        return { q: ENC_X, prevClk: encCurrClk };
      }
      if (prevClk !== currClk) return { prevClk: encCurrClk };
      return null;
    }

    case '74LS73N': {
      const updates: Record<string, number> = {};
      let changed = false;

      // FF1 (negative-edge triggered, active-LOW 1CLR)
      const clk1 = readLogic(states, '1CLK');
      const prevClk1 = decodeInternalLogic(
        internal.prevClk1,
        node.state?.['1CLK'] ?? 0,
      );
      const clr1 = readAsyncPin(states, '1CLR', 1);
      const edge1 = classifyClockEdge(prevClk1, clk1);
      if (clr1 === 'X') {
        updates.q1 = ENC_X;
        changed = true;
      } else if (clr1 === 1) {
        if (edge1 === 'falling') {
          const j = readDataPin(states, '1J', 0);
          const k = readDataPin(states, '1K', 0);
          const curQ = decodeInternalLogic(internal.q1, 0);
          let nextQ: LogicValue = curQ;
          if (j === 'X' || k === 'X') {
            if (j === 0 && k === 'X' && curQ === 0) nextQ = 0;
            else if (j === 'X' && k === 0 && curQ === 1) nextQ = 1;
            else nextQ = 'X';
          } else if (j === 0 && k === 1) nextQ = 0;
          else if (j === 1 && k === 0) nextQ = 1;
          else if (j === 1 && k === 1) nextQ = complementStored(curQ);
          updates.q1 = encodeInternalLogic(nextQ);
          changed = true;
        } else if (edge1 === 'invalid_x') {
          updates.q1 = ENC_X;
          changed = true;
        }
      }
      if (prevClk1 !== clk1) {
        updates.prevClk1 = encodeInternalLogic(clk1);
        changed = true;
      }

      // FF2 (negative-edge triggered, active-LOW 2CLR)
      const clk2 = readLogic(states, '2CLK');
      const prevClk2 = decodeInternalLogic(
        internal.prevClk2,
        node.state?.['2CLK'] ?? 0,
      );
      const clr2 = readAsyncPin(states, '2CLR', 1);
      const edge2 = classifyClockEdge(prevClk2, clk2);
      if (clr2 === 'X') {
        updates.q2 = ENC_X;
        changed = true;
      } else if (clr2 === 1) {
        if (edge2 === 'falling') {
          const j = readDataPin(states, '2J', 0);
          const k = readDataPin(states, '2K', 0);
          const curQ = decodeInternalLogic(internal.q2, 0);
          let nextQ: LogicValue = curQ;
          if (j === 'X' || k === 'X') {
            if (j === 0 && k === 'X' && curQ === 0) nextQ = 0;
            else if (j === 'X' && k === 0 && curQ === 1) nextQ = 1;
            else nextQ = 'X';
          } else if (j === 0 && k === 1) nextQ = 0;
          else if (j === 1 && k === 0) nextQ = 1;
          else if (j === 1 && k === 1) nextQ = complementStored(curQ);
          updates.q2 = encodeInternalLogic(nextQ);
          changed = true;
        } else if (edge2 === 'invalid_x') {
          updates.q2 = ENC_X;
          changed = true;
        }
      }
      if (prevClk2 !== clk2) {
        updates.prevClk2 = encodeInternalLogic(clk2);
        changed = true;
      }

      return changed ? updates : null;
    }

    case '74LS74': {
      const updates: Record<string, number> = {};
      let changed = false;

      // FF1 (positive-edge triggered)
      const clk1 = readLogic(states, '1CLK');
      const prevClk1 = decodeInternalLogic(
        internal.prevClk1,
        node.state?.['1CLK'] ?? 0,
      );
      const pre1 = readAsyncPin(states, '1PR', 1);
      const clr1 = readAsyncPin(states, '1CLR', 1);
      const edge1 = classifyClockEdge(prevClk1, clk1);
      if (pre1 === 1 && clr1 === 1) {
        if (edge1 === 'rising') {
          const d = readDataPin(states, '1D', 0);
          if (d === 'X') {
            updates.q1 = ENC_X;
            updates.qn1 = ENC_X;
          } else {
            updates.q1 = d;
            updates.qn1 = d === 1 ? 0 : 1;
          }
          changed = true;
        } else if (edge1 === 'invalid_x') {
          updates.q1 = ENC_X;
          updates.qn1 = ENC_X;
          changed = true;
        }
      } else if (pre1 === 'X' || clr1 === 'X') {
        if (pre1 !== 0 && clr1 !== 0) {
          updates.q1 = ENC_X;
          updates.qn1 = ENC_X;
          changed = true;
        }
      }
      if (prevClk1 !== clk1) {
        updates.prevClk1 = encodeInternalLogic(clk1);
        changed = true;
      }

      // FF2 (positive-edge triggered)
      const clk2 = readLogic(states, '2CLK');
      const prevClk2 = decodeInternalLogic(
        internal.prevClk2,
        node.state?.['2CLK'] ?? 0,
      );
      const pre2 = readAsyncPin(states, '2PR', 1);
      const clr2 = readAsyncPin(states, '2CLR', 1);
      const edge2 = classifyClockEdge(prevClk2, clk2);
      if (pre2 === 1 && clr2 === 1) {
        if (edge2 === 'rising') {
          const d = readDataPin(states, '2D', 0);
          if (d === 'X') {
            updates.q2 = ENC_X;
            updates.qn2 = ENC_X;
          } else {
            updates.q2 = d;
            updates.qn2 = d === 1 ? 0 : 1;
          }
          changed = true;
        } else if (edge2 === 'invalid_x') {
          updates.q2 = ENC_X;
          updates.qn2 = ENC_X;
          changed = true;
        }
      } else if (pre2 === 'X' || clr2 === 'X') {
        if (pre2 !== 0 && clr2 !== 0) {
          updates.q2 = ENC_X;
          updates.qn2 = ENC_X;
          changed = true;
        }
      }
      if (prevClk2 !== clk2) {
        updates.prevClk2 = encodeInternalLogic(clk2);
        changed = true;
      }

      return changed ? updates : null;
    }

    case '74LS90': {
      const r0 = readBit(states, 'R01', 0) === 1 && readBit(states, 'R02', 0) === 1;
      const r9 = readBit(states, 'R91', 0) === 1 && readBit(states, 'R92', 0) === 1;
      const cka = readLogic(states, 'CKA');
      const ckb = readLogic(states, 'CKB');
      const prevCka = decodeInternalLogic(internal.prevCka, node.state?.CKA ?? 0);
      const prevCkb = decodeInternalLogic(internal.prevCkb, node.state?.CKB ?? 0);

      const updates: Record<string, number> = {};
      let changed = false;

      if (!r0 && !r9) {
        if (classifyClockEdge(prevCka, cka) === 'falling') {
          updates.qa = (internal.qa ?? 0) === 1 ? 0 : 1;
          changed = true;
        }
        if (classifyClockEdge(prevCkb, ckb) === 'falling') {
          const cur = internal.qbcd ?? 0;
          updates.qbcd = cur >= 4 ? 0 : cur + 1;
          changed = true;
        }
      }
      if (prevCka !== cka) {
        updates.prevCka = encodeInternalLogic(cka);
        changed = true;
      }
      if (prevCkb !== ckb) {
        updates.prevCkb = encodeInternalLogic(ckb);
        changed = true;
      }
      return changed ? updates : null;
    }

    case '74LS93': {
      const r0 = readBit(states, 'R01', 0) === 1 && readBit(states, 'R02', 0) === 1;
      const cka = readLogic(states, 'CKA');
      const ckb = readLogic(states, 'CKB');
      const prevCka = decodeInternalLogic(internal.prevCka, node.state?.CKA ?? 0);
      const prevCkb = decodeInternalLogic(internal.prevCkb, node.state?.CKB ?? 0);

      const updates: Record<string, number> = {};
      let changed = false;

      if (!r0) {
        if (classifyClockEdge(prevCka, cka) === 'falling') {
          updates.qa = (internal.qa ?? 0) === 1 ? 0 : 1;
          changed = true;
        }
        if (classifyClockEdge(prevCkb, ckb) === 'falling') {
          updates.q3 = ((internal.q3 ?? 0) + 1) & 0x7;
          changed = true;
        }
      }
      if (prevCka !== cka) {
        updates.prevCka = encodeInternalLogic(cka);
        changed = true;
      }
      if (prevCkb !== ckb) {
        updates.prevCkb = encodeInternalLogic(ckb);
        changed = true;
      }
      return changed ? updates : null;
    }

    case '74LS161': {
      const clr = readAsyncPin(states, 'CLR', 1);
      const clk = readLogic(states, 'CLK');
      const prevClk = decodeInternalLogic(internal.prevClk, node.state?.CLK ?? 0);
      const encClk = encodeInternalLogic(clk);
      if (clr === 1 && classifyClockEdge(prevClk, clk) === 'rising') {
        const load = readBit(states, 'LOAD', 1);
        const enp = readBit(states, 'ENP', 1);
        const ent = readBit(states, 'ENT', 1);
        let nextCount = internal.count ?? 0;
        if (load === 0) {
          nextCount =
            (readBit(states, 'D') << 3) |
            (readBit(states, 'C') << 2) |
            (readBit(states, 'B') << 1) |
            readBit(states, 'A');
        } else if (enp === 1 && ent === 1) {
          nextCount = (nextCount + 1) & 0xf;
        }
        return { count: nextCount, prevClk: encClk };
      }
      if (prevClk !== clk) return { prevClk: encClk };
      return null;
    }

    case '74LS193': {
      const clr = readBit(states, 'CLR', 0);
      const load = readBit(states, 'LOAD', 1);
      const up = readLogic(states, 'UP');
      const dn = readLogic(states, 'DN');
      const prevUp = decodeInternalLogic(internal.prevUp, node.state?.UP ?? 1);
      const prevDn = decodeInternalLogic(internal.prevDn, node.state?.DN ?? 1);

      const updates: Record<string, number> = {};
      let changed = false;

      if (clr === 0 && load === 1) {
        let count = internal.count ?? 0;
        if (classifyClockEdge(prevUp, up) === 'rising' && dn === 1) {
          count = (count + 1) & 0xf;
          updates.count = count;
          changed = true;
        } else if (classifyClockEdge(prevDn, dn) === 'rising' && up === 1) {
          count = (count - 1 + 16) & 0xf;
          updates.count = count;
          changed = true;
        }
      }
      if (prevUp !== up) {
        updates.prevUp = encodeInternalLogic(up);
        changed = true;
      }
      if (prevDn !== dn) {
        updates.prevDn = encodeInternalLogic(dn);
        changed = true;
      }
      return changed ? updates : null;
    }

    case '74LS194': {
      const clr = readAsyncPin(states, 'CLR', 1);
      const clk = readLogic(states, 'CLK');
      const prevClk = decodeInternalLogic(internal.prevClk, node.state?.CLK ?? 0);
      const encClk = encodeInternalLogic(clk);
      if (clr === 1 && classifyClockEdge(prevClk, clk) === 'rising') {
        const s1 = readBit(states, 'S1', 0);
        const s0 = readBit(states, 'S0', 0);
        let reg = internal.reg ?? 0;
        // Bit 3 = QA, Bit 2 = QB, Bit 1 = QC, Bit 0 = QD
        if (s1 === 1 && s0 === 1) {
          reg =
            (readBit(states, 'A') << 3) |
            (readBit(states, 'B') << 2) |
            (readBit(states, 'C') << 1) |
            readBit(states, 'D');
        } else if (s1 === 0 && s0 === 1) {
          // Shift right: SR -> QA -> QB -> QC -> QD
          const sr = readBit(states, 'SR', 0);
          reg = ((sr << 3) | (reg >> 1)) & 0xf;
        } else if (s1 === 1 && s0 === 0) {
          // Shift left: SL -> QD -> QC -> QB -> QA
          const sl = readBit(states, 'SL', 0);
          reg = ((reg << 1) | sl) & 0xf;
        }
        return { reg, prevClk: encClk };
      }
      if (prevClk !== clk) return { prevClk: encClk };
      return null;
    }

    case '4013': {
      const updates: Record<string, number> = {};
      for (let i = 1; i <= 2; i++) {
        const clr = readAsyncPin(states, `CLR${i}`, 1);
        if (clr === 0) {
          updates[`q${i}`] = encodeInternalLogic(0);
        } else if (clr === 'X') {
          updates[`q${i}`] = encodeInternalLogic('X');
        } else {
          const clk = readLogic(states, `CLK${i}`);
          const prevClk = decodeInternalLogic(internal[`prevClk${i}`], node.state?.[`CLK${i}`] ?? 0);
          if (classifyClockEdge(prevClk, clk) === 'rising') {
            const d = readLogic(states, `D${i}`);
            updates[`q${i}`] = encodeInternalLogic(d);
          }
          if (prevClk !== clk) updates[`prevClk${i}`] = encodeInternalLogic(clk);
        }
      }
      return Object.keys(updates).length > 0 ? updates : null;
    }

    case '4017': {
      const clk = readLogic(states, 'CLK');
      const prevClk = decodeInternalLogic(internal.prevClk, node.state?.CLK ?? 0);
      const rst = readLogic(states, 'RST');
      const en = readLogic(states, 'EN');
      const updates: Record<string, number> = {};
      if (rst === 1) {
        updates.count4017 = 0;
      } else if (rst !== 'X' && en !== 0 && classifyClockEdge(prevClk, clk) === 'rising') {
        updates.count4017 = ((internal.count4017 ?? 0) + 1) % 10;
      }
      if (prevClk !== clk) updates.prevClk = encodeInternalLogic(clk);
      return Object.keys(updates).length > 0 ? updates : null;
    }

    case 'RAM_LUT': {
      const clk = readLogic(states, 'CLK');
      const prevClk = decodeInternalLogic(internal.prevClk, node.state?.CLK ?? 0);
      const edge = classifyClockEdge(prevClk, clk);
      const updates: Record<string, number> = {};
      if (edge === 'rising' && readBit(states, 'WE') === 1) {
        const cfg = node.ramConfig ?? {
          addressBits: 4 as const,
          dataBits: 4 as const,
          table: [],
        };
        const address = readKnownAddress(states, cfg.addressBits);
        if (address !== null) {
          updates[`mem_${address}`] = encodeMemoryWord(states, cfg.dataBits);
        }
      }
      if (prevClk !== clk) updates.prevClk = encodeInternalLogic(clk);
      return Object.keys(updates).length > 0 ? updates : null;
    }

    default:
      return null;
  }
}
