import type { LogicValue } from '../types/circuit.ts';

export interface AsyncOverridePin {
  pinId: string;
  activeLevel: 0 | 1;
}

export interface ClockDataConstraint {
  clockPinId: string;
  edge: 'rising' | 'falling';
  dataPinIds: string[];
  asyncOverridePins?: AsyncOverridePin[];
  outputPinIds: string[];
}

export interface GateTimingSpec {
  /** Typical low-to-high propagation delay in nanoseconds (t_PLH) */
  tPlhNs: number;
  /** Typical high-to-low propagation delay in nanoseconds (t_PHL) */
  tPhlNs: number;
  /** Setup time in nanoseconds before active clock edge (t_su) */
  tSuNs?: number;
  /** Hold time in nanoseconds after active clock edge (t_h) */
  tHoldNs?: number;
  /** Monitored clock/data constraint groups for sequential timing checks */
  clockDataGroups?: ClockDataConstraint[];
  /** Datasheet reference family */
  datasheet?: string;
}

const DEFAULT_COMBINATIONAL_SPEC: GateTimingSpec = {
  tPlhNs: 9,
  tPhlNs: 10,
  datasheet: 'Generic LS-TTL',
};

/**
 * Authentic TI SN74LSxx typical datasheet propagation delays (ns) and
 * flip-flop/counter setup-hold timing limits used in RESEARCH nanosecond physics mode.
 */
export const GATE_TIMING_SPECS: Record<string, GateTimingSpec> = {
  // Primary Sources & Passive Indicators
  VCC: { tPlhNs: 0, tPhlNs: 0 },
  GND: { tPlhNs: 0, tPhlNs: 0 },
  PULL_UP: { tPlhNs: 0, tPhlNs: 0 },
  PULL_DOWN: { tPlhNs: 0, tPhlNs: 0 },
  SWITCH: { tPlhNs: 0, tPhlNs: 0 },
  PUSH_BTN: { tPlhNs: 0, tPhlNs: 0 },
  CLK: { tPlhNs: 0, tPhlNs: 0 },
  DIP_SW4: { tPlhNs: 0, tPhlNs: 0 },
  PROBE: { tPlhNs: 0, tPhlNs: 0 },
  LED_BAR4: { tPlhNs: 0, tPhlNs: 0 },
  SEVEN_SEG: { tPlhNs: 0, tPhlNs: 0 },
  HEX_DISP4: { tPlhNs: 0, tPhlNs: 0 },
  BUS_COMBINE4: { tPlhNs: 0, tPhlNs: 0 },
  BUS_SPLIT4: { tPlhNs: 0, tPhlNs: 0 },
  SUB_CIRCUIT: { tPlhNs: 0, tPhlNs: 0 },
  ROM_LUT: { tPlhNs: 25, tPhlNs: 25, datasheet: 'Custom ROM/LUT' },
  RAM_LUT: { tPlhNs: 25, tPhlNs: 25, datasheet: 'Custom synchronous RAM' },
  '4001': { tPlhNs: 60, tPhlNs: 60, datasheet: 'CD4001 CMOS Quad NOR' },
  '4011': { tPlhNs: 60, tPhlNs: 60, datasheet: 'CD4011 CMOS Quad NAND' },
  '4069': { tPlhNs: 50, tPhlNs: 50, datasheet: 'CD4069 CMOS Hex Inverter' },
  '4071': { tPlhNs: 60, tPhlNs: 60, datasheet: 'CD4071 CMOS Quad OR' },
  '4081': { tPlhNs: 60, tPhlNs: 60, datasheet: 'CD4081 CMOS Quad AND' },
  '4013': { tPlhNs: 100, tPhlNs: 100, datasheet: 'CD4013 CMOS Dual D Flip-Flop' },
  '4017': { tPlhNs: 180, tPhlNs: 180, datasheet: 'CD4017 CMOS Decade Counter' },

  // Discrete Basic Gates & Buffers
  BUFFER: { tPlhNs: 4, tPhlNs: 4, datasheet: 'Fast CMOS Buffer' },
  TRI_BUF: { tPlhNs: 11, tPhlNs: 14, datasheet: 'SN74LS125A' },
  NOT: { tPlhNs: 9, tPhlNs: 10, datasheet: 'SN74LS04' },
  AND: { tPlhNs: 8, tPhlNs: 10, datasheet: 'SN74LS08' },
  AND3: { tPlhNs: 9, tPhlNs: 11, datasheet: 'SN74LS11' },
  AND4: { tPlhNs: 10, tPhlNs: 12, datasheet: 'SN74LS21' },
  NAND: { tPlhNs: 9, tPhlNs: 10, datasheet: 'SN74LS00' },
  NAND3: { tPlhNs: 9, tPhlNs: 10, datasheet: 'SN74LS10' },
  NAND4: { tPlhNs: 9, tPhlNs: 10, datasheet: 'SN74LS20' },
  OR: { tPlhNs: 14, tPhlNs: 14, datasheet: 'SN74LS32' },
  OR3: { tPlhNs: 15, tPhlNs: 15, datasheet: 'Discrete LS' },
  OR4: { tPlhNs: 16, tPhlNs: 16, datasheet: 'Discrete LS' },
  NOR: { tPlhNs: 10, tPhlNs: 10, datasheet: 'SN74LS02' },
  NOR3: { tPlhNs: 11, tPhlNs: 11, datasheet: 'SN74LS27' },
  NOR4: { tPlhNs: 12, tPhlNs: 12, datasheet: 'Discrete LS' },
  XOR: { tPlhNs: 12, tPhlNs: 10, datasheet: 'SN74LS86A' },
  XOR3: { tPlhNs: 16, tPhlNs: 14, datasheet: 'Cascaded LS86' },
  XNOR: { tPlhNs: 13, tPhlNs: 12, datasheet: 'SN74LS266' },
  XNOR3: { tPlhNs: 17, tPhlNs: 15, datasheet: 'Discrete LS' },
  MUX_4X1: { tPlhNs: 14, tPhlNs: 18, datasheet: 'SN74LS153' },
  DEMUX_1X4: { tPlhNs: 18, tPhlNs: 22, datasheet: 'SN74LS139' },
  DEMUX_1X8: { tPlhNs: 18, tPhlNs: 24, datasheet: 'SN74LS138' },

  // Discrete Latches & Flip-Flops
  SR_LATCH: { tPlhNs: 12, tPhlNs: 15, datasheet: 'Cross-Coupled LS' },
  D_FF: {
    tPlhNs: 14,
    tPhlNs: 20,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'SN74LS74A',
    clockDataGroups: [
      {
        clockPinId: 'CLK',
        edge: 'rising',
        dataPinIds: ['D'],
        asyncOverridePins: [
          { pinId: 'PREn', activeLevel: 0 },
          { pinId: 'CLRn', activeLevel: 0 },
        ],
        outputPinIds: ['Q', 'Qn'],
      },
    ],
  },
  JK_FF: {
    tPlhNs: 15,
    tPhlNs: 20,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'SN74LS73N',
    clockDataGroups: [
      {
        clockPinId: 'CLK',
        edge: 'falling',
        dataPinIds: ['J', 'K'],
        asyncOverridePins: [
          { pinId: 'PREn', activeLevel: 0 },
          { pinId: 'CLRn', activeLevel: 0 },
        ],
        outputPinIds: ['Q', 'Qn'],
      },
    ],
  },
  T_FF: {
    tPlhNs: 15,
    tPhlNs: 20,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'LS-TTL T-FF',
    clockDataGroups: [
      {
        clockPinId: 'CLK',
        edge: 'rising',
        dataPinIds: ['T'],
        asyncOverridePins: [{ pinId: 'CLRn', activeLevel: 0 }],
        outputPinIds: ['Q', 'Qn'],
      },
    ],
  },

  // 26 Datasheet-Verified 74xx Series DIP ICs
  '74LS00': { tPlhNs: 9, tPhlNs: 10, datasheet: 'TI SN74LS00' },
  '74LS02': { tPlhNs: 10, tPhlNs: 10, datasheet: 'TI SN74LS02' },
  '74LS04': { tPlhNs: 9, tPhlNs: 10, datasheet: 'TI SN74LS04' },
  '74LS08': { tPlhNs: 8, tPhlNs: 10, datasheet: 'TI SN74LS08' },
  '74LS10': { tPlhNs: 9, tPhlNs: 10, datasheet: 'TI SN74LS10' },
  '74LS20': { tPlhNs: 9, tPhlNs: 10, datasheet: 'TI SN74LS20' },
  '74LS32': { tPlhNs: 14, tPhlNs: 14, datasheet: 'TI SN74LS32' },
  '74LS47D': { tPlhNs: 35, tPhlNs: 45, datasheet: 'TI SN74LS47' },
  '74LS48': { tPlhNs: 35, tPhlNs: 45, datasheet: 'TI SN74LS48' },
  '74LS73N': {
    tPlhNs: 15,
    tPhlNs: 20,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'TI SN74LS73N',
    clockDataGroups: [
      {
        clockPinId: '1CLK',
        edge: 'falling',
        dataPinIds: ['1J', '1K'],
        asyncOverridePins: [{ pinId: '1CLR', activeLevel: 0 }],
        outputPinIds: ['1Q', '1Qn'],
      },
      {
        clockPinId: '2CLK',
        edge: 'falling',
        dataPinIds: ['2J', '2K'],
        asyncOverridePins: [{ pinId: '2CLR', activeLevel: 0 }],
        outputPinIds: ['2Q', '2Qn'],
      },
    ],
  },
  '74LS74': {
    tPlhNs: 14,
    tPhlNs: 20,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'TI SN74LS74A',
    clockDataGroups: [
      {
        clockPinId: '1CLK',
        edge: 'rising',
        dataPinIds: ['1D'],
        asyncOverridePins: [
          { pinId: '1PR', activeLevel: 0 },
          { pinId: '1CLR', activeLevel: 0 },
        ],
        outputPinIds: ['1Q', '1Qn'],
      },
      {
        clockPinId: '2CLK',
        edge: 'rising',
        dataPinIds: ['2D'],
        asyncOverridePins: [
          { pinId: '2PR', activeLevel: 0 },
          { pinId: '2CLR', activeLevel: 0 },
        ],
        outputPinIds: ['2Q', '2Qn'],
      },
    ],
  },
  '74LS83': { tPlhNs: 16, tPhlNs: 17, datasheet: 'TI SN74LS83A' },
  '74LS85': { tPlhNs: 23, tPhlNs: 24, datasheet: 'TI SN74LS85' },
  '74LS86': { tPlhNs: 12, tPhlNs: 10, datasheet: 'TI SN74LS86A' },
  '74LS90': { tPlhNs: 16, tPhlNs: 18, datasheet: 'TI SN74LS90' },
  '74LS93': { tPlhNs: 16, tPhlNs: 18, datasheet: 'TI SN74LS93' },
  '74LS138': { tPlhNs: 21, tPhlNs: 26, datasheet: 'TI SN74LS138' },
  '74LS139': { tPlhNs: 18, tPhlNs: 22, datasheet: 'TI SN74LS139A' },
  '74LS148': { tPlhNs: 14, tPhlNs: 17, datasheet: 'TI SN74LS148' },
  '74LS151': { tPlhNs: 20, tPhlNs: 23, datasheet: 'TI SN74LS151' },
  '74LS153': { tPlhNs: 14, tPhlNs: 18, datasheet: 'TI SN74LS153' },
  '74LS157': { tPlhNs: 9, tPhlNs: 14, datasheet: 'TI SN74LS157' },
  '74LS161': {
    tPlhNs: 20,
    tPhlNs: 23,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'TI SN74LS161A',
    clockDataGroups: [
      {
        clockPinId: 'CLK',
        edge: 'rising',
        dataPinIds: ['A', 'B', 'C', 'D', 'LOAD', 'ENP', 'ENT'],
        asyncOverridePins: [{ pinId: 'CLR', activeLevel: 0 }],
        outputPinIds: ['QA', 'QB', 'QC', 'QD', 'RCO'],
      },
    ],
  },
  '74LS193': {
    tPlhNs: 27,
    tPhlNs: 30,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'TI SN74LS193',
    clockDataGroups: [
      {
        clockPinId: 'UP',
        edge: 'rising',
        dataPinIds: ['LOAD', 'A', 'B', 'C', 'D'],
        asyncOverridePins: [{ pinId: 'CLR', activeLevel: 1 }],
        outputPinIds: ['QA', 'QB', 'QC', 'QD', 'CO', 'BO'],
      },
      {
        clockPinId: 'DN',
        edge: 'rising',
        dataPinIds: ['LOAD', 'A', 'B', 'C', 'D'],
        asyncOverridePins: [{ pinId: 'CLR', activeLevel: 1 }],
        outputPinIds: ['QA', 'QB', 'QC', 'QD', 'CO', 'BO'],
      },
    ],
  },
  '74LS194': {
    tPlhNs: 14,
    tPhlNs: 17,
    tSuNs: 20,
    tHoldNs: 5,
    datasheet: 'TI SN74LS194A',
    clockDataGroups: [
      {
        clockPinId: 'CLK',
        edge: 'rising',
        dataPinIds: ['S0', 'S1', 'A', 'B', 'C', 'D', 'SR', 'SL'],
        asyncOverridePins: [{ pinId: 'CLR', activeLevel: 0 }],
        outputPinIds: ['QA', 'QB', 'QC', 'QD'],
      },
    ],
  },
  '74LS245': { tPlhNs: 8, tPhlNs: 10, datasheet: 'TI SN74LS245' },
};

export function getTimingSpec(type: string): GateTimingSpec {
  return GATE_TIMING_SPECS[type] ?? DEFAULT_COMBINATIONAL_SPEC;
}

export function computeTransitionDelayNs(type: string, nextValue: LogicValue): number {
  const spec = getTimingSpec(type);
  if (nextValue === 1) return spec.tPlhNs;
  if (nextValue === 0) return spec.tPhlNs;
  return Math.round((spec.tPlhNs + spec.tPhlNs) / 2);
}

export function formatTimingSummary(type: string): string {
  const spec = getTimingSpec(type);
  if (spec.tPlhNs === 0 && spec.tPhlNs === 0) return '0ns';
  const base = `tPLH=${spec.tPlhNs}ns tPHL=${spec.tPhlNs}ns`;
  if (spec.tSuNs !== undefined) {
    return `${base} tSU=${spec.tSuNs}ns tH=${spec.tHoldNs ?? 0}ns`;
  }
  return base;
}
