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
  const spec = getComponentSpec(node.type);
  if (!spec?.packageType || !requirePower) return true;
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
          busOut: { BUS: bus },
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
      const s = readBit(states, 'S', 0);
      const r = readBit(states, 'R', 0);
      let q = internal.q ?? 0;
      let qn = q === 1 ? 0 : 1;

      if (s === 1 && r === 0) {
        q = 1;
        qn = 0;
      } else if (s === 0 && r === 1) {
        q = 0;
        qn = 1;
      } else if (s === 1 && r === 1) {
        q = 0;
        qn = 0;
      }

      return {
        outputs: { Q: q as 0 | 1, Qn: qn as 0 | 1 },
        internalUpdates: { q, qn },
      };
    }

    case 'D_FF': {
      const pre = readBit(states, 'PREn', 1);
      const clr = readBit(states, 'CLRn', 1);
      let q = internal.q ?? 0;
      let qn = internal.qn ?? (q === 1 ? 0 : 1);

      if (pre === 0 && clr === 0) {
        q = 1;
        qn = 1;
      } else if (pre === 0) {
        q = 1;
        qn = 0;
      } else if (clr === 0) {
        q = 0;
        qn = 1;
      } else {
        qn = q === 1 ? 0 : 1;
      }

      return {
        outputs: { Q: q as 0 | 1, Qn: qn as 0 | 1 },
        internalUpdates: { q, qn },
      };
    }

    case 'JK_FF': {
      const pre = readBit(states, 'PREn', 1);
      const clr = readBit(states, 'CLRn', 1);
      let q = internal.q ?? 0;
      let qn = internal.qn ?? (q === 1 ? 0 : 1);

      if (pre === 0 && clr === 0) {
        q = 1;
        qn = 1;
      } else if (pre === 0) {
        q = 1;
        qn = 0;
      } else if (clr === 0) {
        q = 0;
        qn = 1;
      } else {
        qn = q === 1 ? 0 : 1;
      }

      return {
        outputs: { Q: q as 0 | 1, Qn: qn as 0 | 1 },
        internalUpdates: { q, qn },
      };
    }

    case 'T_FF': {
      const clr = readBit(states, 'CLRn', 1);
      let q = internal.q ?? 0;
      if (clr === 0) q = 0;
      return {
        outputs: { Q: q as 0 | 1, Qn: (q === 1 ? 0 : 1) as 0 | 1 },
        internalUpdates: { q },
      };
    }

    case '74LS73N': {
      const clr1 = readBit(states, '1CLR', 1);
      const clr2 = readBit(states, '2CLR', 1);
      const q1 = clr1 === 0 ? 0 : (internal.q1 ?? 0);
      const q2 = clr2 === 0 ? 0 : (internal.q2 ?? 0);
      return {
        outputs: {
          '1Q': q1 as 0 | 1,
          '1Qn': (q1 === 1 ? 0 : 1) as 0 | 1,
          '2Q': q2 as 0 | 1,
          '2Qn': (q2 === 1 ? 0 : 1) as 0 | 1,
        },
        internalUpdates: { q1, q2 },
      };
    }

    case '74LS74': {
      const resolveAsync = (pre: 0 | 1, clr: 0 | 1, storedQ: number): [number, number] => {
        if (pre === 0 && clr === 0) return [1, 1];
        if (pre === 0) return [1, 0];
        if (clr === 0) return [0, 1];
        return [storedQ, storedQ === 1 ? 0 : 1];
      };

      const [q1, qn1] = resolveAsync(
        readBit(states, '1PR', 1),
        readBit(states, '1CLR', 1),
        internal.q1 ?? 0,
      );
      const [q2, qn2] = resolveAsync(
        readBit(states, '2PR', 1),
        readBit(states, '2CLR', 1),
        internal.q2 ?? 0,
      );

      return {
        outputs: {
          '1Q': q1 as 0 | 1,
          '1Qn': qn1 as 0 | 1,
          '2Q': q2 as 0 | 1,
          '2Qn': qn2 as 0 | 1,
        },
        internalUpdates: { q1, qn1, q2, qn2 },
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
      const clk = readBit(states, 'CLK', 0);
      const prevClk = internal.prevClk ?? 0;
      const pre = readBit(states, 'PREn', 1);
      const clr = readBit(states, 'CLRn', 1);
      if (pre === 1 && clr === 1 && prevClk === 0 && clk === 1) {
        const d = readBit(states, 'D', 0);
        return { q: d, qn: d === 1 ? 0 : 1, prevClk: clk };
      }
      if (prevClk !== clk) return { prevClk: clk };
      return null;
    }

    case 'JK_FF': {
      const clk = readBit(states, 'CLK', 0);
      const prevClk = internal.prevClk ?? 0;
      const pre = readBit(states, 'PREn', 1);
      const clr = readBit(states, 'CLRn', 1);
      if (pre === 1 && clr === 1 && prevClk === 1 && clk === 0) {
        const j = readBit(states, 'J', 0);
        const k = readBit(states, 'K', 0);
        const curQ = internal.q ?? 0;
        let nextQ = curQ;
        if (j === 0 && k === 1) nextQ = 0;
        else if (j === 1 && k === 0) nextQ = 1;
        else if (j === 1 && k === 1) nextQ = curQ === 1 ? 0 : 1;
        return { q: nextQ, qn: nextQ === 1 ? 0 : 1, prevClk: clk };
      }
      if (prevClk !== clk) return { prevClk: clk };
      return null;
    }

    case 'T_FF': {
      const clk = readBit(states, 'CLK', 0);
      const prevClk = internal.prevClk ?? 0;
      const clr = readBit(states, 'CLRn', 1);
      if (clr === 1 && prevClk === 0 && clk === 1) {
        const t = readBit(states, 'T', 0);
        const curQ = internal.q ?? 0;
        const nextQ = t === 1 ? (curQ === 1 ? 0 : 1) : curQ;
        return { q: nextQ, prevClk: clk };
      }
      if (prevClk !== clk) return { prevClk: clk };
      return null;
    }

    case '74LS73N': {
      const updates: Record<string, number> = {};
      let changed = false;

      // FF1 (negative-edge triggered, active-LOW 1CLR)
      const clk1 = readBit(states, '1CLK', 0);
      const prevClk1 = internal.prevClk1 ?? 0;
      const clr1 = readBit(states, '1CLR', 1);
      if (clr1 === 1 && prevClk1 === 1 && clk1 === 0) {
        const j = readBit(states, '1J', 0);
        const k = readBit(states, '1K', 0);
        const curQ = internal.q1 ?? 0;
        let nextQ = curQ;
        if (j === 0 && k === 1) nextQ = 0;
        else if (j === 1 && k === 0) nextQ = 1;
        else if (j === 1 && k === 1) nextQ = curQ === 1 ? 0 : 1;
        updates.q1 = nextQ;
        changed = true;
      }
      if (prevClk1 !== clk1) {
        updates.prevClk1 = clk1;
        changed = true;
      }

      // FF2 (negative-edge triggered, active-LOW 2CLR)
      const clk2 = readBit(states, '2CLK', 0);
      const prevClk2 = internal.prevClk2 ?? 0;
      const clr2 = readBit(states, '2CLR', 1);
      if (clr2 === 1 && prevClk2 === 1 && clk2 === 0) {
        const j = readBit(states, '2J', 0);
        const k = readBit(states, '2K', 0);
        const curQ = internal.q2 ?? 0;
        let nextQ = curQ;
        if (j === 0 && k === 1) nextQ = 0;
        else if (j === 1 && k === 0) nextQ = 1;
        else if (j === 1 && k === 1) nextQ = curQ === 1 ? 0 : 1;
        updates.q2 = nextQ;
        changed = true;
      }
      if (prevClk2 !== clk2) {
        updates.prevClk2 = clk2;
        changed = true;
      }

      return changed ? updates : null;
    }

    case '74LS74': {
      const updates: Record<string, number> = {};
      let changed = false;

      // FF1 (positive-edge triggered)
      const clk1 = readBit(states, '1CLK', 0);
      const prevClk1 = internal.prevClk1 ?? 0;
      if (
        readBit(states, '1PR', 1) === 1 &&
        readBit(states, '1CLR', 1) === 1 &&
        prevClk1 === 0 &&
        clk1 === 1
      ) {
        const d = readBit(states, '1D', 0);
        updates.q1 = d;
        updates.qn1 = d === 1 ? 0 : 1;
        changed = true;
      }
      if (prevClk1 !== clk1) {
        updates.prevClk1 = clk1;
        changed = true;
      }

      // FF2 (positive-edge triggered)
      const clk2 = readBit(states, '2CLK', 0);
      const prevClk2 = internal.prevClk2 ?? 0;
      if (
        readBit(states, '2PR', 1) === 1 &&
        readBit(states, '2CLR', 1) === 1 &&
        prevClk2 === 0 &&
        clk2 === 1
      ) {
        const d = readBit(states, '2D', 0);
        updates.q2 = d;
        updates.qn2 = d === 1 ? 0 : 1;
        changed = true;
      }
      if (prevClk2 !== clk2) {
        updates.prevClk2 = clk2;
        changed = true;
      }

      return changed ? updates : null;
    }

    case '74LS90': {
      const r0 = readBit(states, 'R01', 0) === 1 && readBit(states, 'R02', 0) === 1;
      const r9 = readBit(states, 'R91', 0) === 1 && readBit(states, 'R92', 0) === 1;
      const cka = readBit(states, 'CKA', 0);
      const ckb = readBit(states, 'CKB', 0);
      const prevCka = internal.prevCka ?? 0;
      const prevCkb = internal.prevCkb ?? 0;

      const updates: Record<string, number> = {};
      let changed = false;

      if (!r0 && !r9) {
        if (prevCka === 1 && cka === 0) {
          updates.qa = (internal.qa ?? 0) === 1 ? 0 : 1;
          changed = true;
        }
        if (prevCkb === 1 && ckb === 0) {
          const cur = internal.qbcd ?? 0;
          updates.qbcd = cur >= 4 ? 0 : cur + 1;
          changed = true;
        }
      }
      if (prevCka !== cka) {
        updates.prevCka = cka;
        changed = true;
      }
      if (prevCkb !== ckb) {
        updates.prevCkb = ckb;
        changed = true;
      }
      return changed ? updates : null;
    }

    case '74LS93': {
      const r0 = readBit(states, 'R01', 0) === 1 && readBit(states, 'R02', 0) === 1;
      const cka = readBit(states, 'CKA', 0);
      const ckb = readBit(states, 'CKB', 0);
      const prevCka = internal.prevCka ?? 0;
      const prevCkb = internal.prevCkb ?? 0;

      const updates: Record<string, number> = {};
      let changed = false;

      if (!r0) {
        if (prevCka === 1 && cka === 0) {
          updates.qa = (internal.qa ?? 0) === 1 ? 0 : 1;
          changed = true;
        }
        if (prevCkb === 1 && ckb === 0) {
          updates.q3 = ((internal.q3 ?? 0) + 1) & 0x7;
          changed = true;
        }
      }
      if (prevCka !== cka) {
        updates.prevCka = cka;
        changed = true;
      }
      if (prevCkb !== ckb) {
        updates.prevCkb = ckb;
        changed = true;
      }
      return changed ? updates : null;
    }

    case '74LS161': {
      const clr = readBit(states, 'CLR', 1);
      const clk = readBit(states, 'CLK', 0);
      const prevClk = internal.prevClk ?? 0;
      if (clr === 1 && prevClk === 0 && clk === 1) {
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
        return { count: nextCount, prevClk: clk };
      }
      if (prevClk !== clk) return { prevClk: clk };
      return null;
    }

    case '74LS193': {
      const clr = readBit(states, 'CLR', 0);
      const load = readBit(states, 'LOAD', 1);
      const up = readBit(states, 'UP', 1);
      const dn = readBit(states, 'DN', 1);
      const prevUp = internal.prevUp ?? 1;
      const prevDn = internal.prevDn ?? 1;

      const updates: Record<string, number> = {};
      let changed = false;

      if (clr === 0 && load === 1) {
        let count = internal.count ?? 0;
        if (prevUp === 0 && up === 1 && dn === 1) {
          count = (count + 1) & 0xf;
          updates.count = count;
          changed = true;
        } else if (prevDn === 0 && dn === 1 && up === 1) {
          count = (count - 1 + 16) & 0xf;
          updates.count = count;
          changed = true;
        }
      }
      if (prevUp !== up) {
        updates.prevUp = up;
        changed = true;
      }
      if (prevDn !== dn) {
        updates.prevDn = dn;
        changed = true;
      }
      return changed ? updates : null;
    }

    case '74LS194': {
      const clr = readBit(states, 'CLR', 1);
      const clk = readBit(states, 'CLK', 0);
      const prevClk = internal.prevClk ?? 0;
      if (clr === 1 && prevClk === 0 && clk === 1) {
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
        return { reg, prevClk: clk };
      }
      if (prevClk !== clk) return { prevClk: clk };
      return null;
    }

    default:
      return null;
  }
}
