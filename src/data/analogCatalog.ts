import type { AnalogParamValue, SignalDomain } from '../types/circuit.ts';
import type { ComponentSpec } from './icCatalog.ts';

export interface AnalogParamDef {
  key: string;
  label: string;
  unit?: string;
  kind: 'number' | 'select' | 'slider' | 'boolean' | 'text';
  min?: number;
  max?: number;
  step?: number;
  options?: ReadonlyArray<{ value: string; label: string }>;
}

const HYBRID_SWITCH_PARAMS: Record<string, AnalogParamValue> = {
  vHigh: 5,
  vLow: 0,
  rOn: 0.1,
  rOff: 1e7,
};

const HYBRID_CLK_PARAMS: Record<string, AnalogParamValue> = {
  vHigh: 5,
  vLow: 0,
  dutyPct: 50,
  riseFallNs: 5,
};

const HYBRID_LED_PARAMS: Record<string, AnalogParamValue> = {
  vForward: 2.0,
  iMax: 0.02,
  rSeries: 150,
};

export const ANALOG_DEFAULT_PARAMS: Record<string, Record<string, AnalogParamValue>> = {
  // Upgraded dual-mode primitives
  SWITCH: { ...HYBRID_SWITCH_PARAMS },
  PUSH_BTN: { ...HYBRID_SWITCH_PARAMS },
  CLK: { ...HYBRID_CLK_PARAMS },
  PROBE: { ...HYBRID_LED_PARAMS },
  LED_BAR4: { ...HYBRID_LED_PARAMS },
  RGB_LED: { ...HYBRID_LED_PARAMS },
  VCC: { railVoltage: 5 },
  GND: {},
  PULL_UP: { rPull: 10000, railVoltage: 5 },
  PULL_DOWN: { rPull: 10000 },

  // Sources & Reference
  DC_V_SOURCE: { voltage: 5, rSeries: 0 },
  DC_I_SOURCE: { current: 0.01 },
  AC_FUNC_GEN: {
    waveform: 'sine',
    amplitude: 5,
    freqHz: 1000,
    offset: 0,
    phaseDeg: 0,
    dutyPct: 50,
    riseNs: 50,
    fallNs: 50,
    pwlPoints: '0:0, 0.0005:5, 0.001:0',
  },
  VDD_RAIL: { railVoltage: 12 },
  VEE_RAIL: { railVoltage: -12 },
  VCVS: { gain: 2 },
  VCCS: { gm: 0.01 },
  CCVS: { rm: 1000 },
  CCCS: { gain: 2 },

  // Passives, Magnetics & Electromechanical
  RESISTOR: { resistance: 1000, tolerancePct: 5, tempcoPpm: 100 },
  POTENTIOMETER: { resistance: 10000, wiper: 0.5 },
  CAPACITOR: { capacitance: 1e-6, esr: 0.01, icVoltage: 0 },
  INDUCTOR: { inductance: 1e-3, dcr: 0.05, icCurrent: 0 },
  TRANSFORMER: { turnsRatio: 2, coupling: 0.99, lPrimary: 0.01, rPrimary: 0.5, rSecondary: 0.5 },
  TX_LINE: { z0: 50, delayNs: 20, rLoss: 10, cTotal: 1e-10 },
  SPST_SW: { closed: 0, rOn: 0.05, rOff: 1e7 },
  SPDT_SW: { thrown: 0, rOn: 0.05, rOff: 1e7 },
  RELAY: { vPullIn: 3.5, rCoil: 200, rOn: 0.05, rOff: 1e7 },
  FUSE: { iRated: 0.5, rCold: 0.05, blown: 0 },

  // Semiconductors & Linear ICs
  DIODE: { is: 1e-14, n: 1.0, bv: 100, cjo: 2e-12, tt: 1e-9 },
  ZENER_DIODE: { is: 1e-14, n: 1.05, bv: 5.1, ibv: 0.005, cjo: 5e-12 },
  SCHOTTKY_DIODE: { is: 2e-7, n: 1.05, bv: 40, cjo: 1e-11 },
  VARACTOR_DIODE: { is: 1e-14, n: 1.0, bv: 30, cjo: 3e-11, vj: 0.7, m: 0.5 },
  BRIDGE_RECTIFIER: { is: 1e-14, n: 1.2, bv: 100, cjo: 5e-12 },
  BJT_NPN: { is: 1e-14, bf: 100, br: 1, vaf: 100, nf: 1.0, cje: 5e-12, cjc: 2e-12 },
  BJT_PNP: { is: 1e-14, bf: 100, br: 1, vaf: 100, nf: 1.0, cje: 5e-12, cjc: 2e-12 },
  MOSFET_NMOS: { vth: 1.5, kp: 2e-3, w: 10, l: 1, lambda: 0.02, cgs: 2e-12, cgd: 5e-13 },
  MOSFET_PMOS: { vth: -1.5, kp: 1e-3, w: 10, l: 1, lambda: 0.02, cgs: 2e-12, cgd: 5e-13 },
  MOSFET_DEP: { vth: -2.0, kp: 2e-3, w: 10, l: 1, lambda: 0.02, cgs: 2e-12, cgd: 5e-13 },
  JFET_N: { vp: -2.5, idss: 0.01, lambda: 0.01, cgs: 2e-12, cgd: 1e-12 },
  JFET_P: { vp: 2.5, idss: 0.01, lambda: 0.01, cgs: 2e-12, cgd: 1e-12 },
  OPAMP_IDEAL: { aol: 1e6, gbwHz: 1e8, slewRateVus: 1000, vSatPos: 15, vSatNeg: -15, rIn: 1e12, rOut: 1 },
  OPAMP_LM741: { aol: 2e5, gbwHz: 1e6, slewRateVus: 0.5, vSatPos: 13.5, vSatNeg: -13.5, rIn: 2e6, rOut: 75 },
  OPAMP_TL072: { aol: 2e5, gbwHz: 3e6, slewRateVus: 13, vSatPos: 13.5, vSatNeg: -13.5, rIn: 1e12, rOut: 50 },
  COMP_LM339: { aol: 2e5, hysteresisMv: 2, vHigh: 5, vLow: 0, openCollector: 0 },
  TIMER_555: { vccDefault: 5, rDischarge: 15, rOut: 50 },
  REG_78XX: { vReg: 5, vDropout: 2, iLimit: 1.5, rOut: 0.05 },
  REG_79XX: { vReg: -5, vDropout: 2, iLimit: 1.5, rOut: 0.05 },

  // Virtual Instruments
  VOLTMETER: { rInput: 1e7 },
  AMMETER: { rShunt: 0.001 },
  WATTMETER: { rShunt: 0.001 },
  DIFF_PROBE: { rInput: 1e7 },
  OSC_PROBE: { channelGain: 1 },
};

export const ANALOG_PARAM_DEFS: Record<string, AnalogParamDef[]> = {
  SWITCH: [
    { key: 'vHigh', label: 'V_HIGH', unit: 'V', kind: 'number', min: -50, max: 50, step: 0.1 },
    { key: 'vLow', label: 'V_LOW', unit: 'V', kind: 'number', min: -50, max: 50, step: 0.1 },
    { key: 'rOn', label: 'R_ON', unit: 'Ω', kind: 'number', min: 1e-4, max: 1e6, step: 0.1 },
    { key: 'rOff', label: 'R_OFF', unit: 'Ω', kind: 'number', min: 100, max: 1e11, step: 1000 },
  ],
  PUSH_BTN: [
    { key: 'vHigh', label: 'V_HIGH', unit: 'V', kind: 'number', min: -50, max: 50, step: 0.1 },
    { key: 'vLow', label: 'V_LOW', unit: 'V', kind: 'number', min: -50, max: 50, step: 0.1 },
    { key: 'rOn', label: 'R_ON', unit: 'Ω', kind: 'number', min: 1e-4, max: 1e6, step: 0.1 },
    { key: 'rOff', label: 'R_OFF', unit: 'Ω', kind: 'number', min: 100, max: 1e11, step: 1000 },
  ],
  CLK: [
    { key: 'vHigh', label: 'V_HIGH', unit: 'V', kind: 'number', min: 0.5, max: 24, step: 0.1 },
    { key: 'vLow', label: 'V_LOW', unit: 'V', kind: 'number', min: -24, max: 12, step: 0.1 },
    { key: 'dutyPct', label: 'DUTY', unit: '%', kind: 'number', min: 5, max: 95, step: 1 },
    { key: 'riseFallNs', label: 'EDGE t_r/f', unit: 'ns', kind: 'number', min: 0.1, max: 10000, step: 1 },
  ],
  PROBE: [
    {
      key: 'loadMode',
      label: 'MODE',
      kind: 'select',
      options: [
        { value: 'hi_z', label: 'HI-Z PROBE (10MΩ)' },
        { value: 'led', label: 'LED DIODE LOAD' },
      ],
    },
    { key: 'vForward', label: 'V_f', unit: 'V', kind: 'number', min: 0.3, max: 5, step: 0.1 },
    { key: 'iMax', label: 'I_MAX', unit: 'A', kind: 'number', min: 0.001, max: 1, step: 0.001 },
    { key: 'rSeries', label: 'R_SER', unit: 'Ω', kind: 'number', min: 1, max: 100000, step: 10 },
  ],
  LED_BAR4: [
    { key: 'vForward', label: 'V_f', unit: 'V', kind: 'number', min: 0.3, max: 5, step: 0.1 },
    { key: 'iMax', label: 'I_MAX', unit: 'A', kind: 'number', min: 0.001, max: 1, step: 0.001 },
    { key: 'rSeries', label: 'R_SER', unit: 'Ω', kind: 'number', min: 1, max: 100000, step: 10 },
  ],
  RGB_LED: [
    { key: 'vForward', label: 'V_f', unit: 'V', kind: 'number', min: 0.3, max: 5, step: 0.1 },
    { key: 'iMax', label: 'I_MAX', unit: 'A', kind: 'number', min: 0.001, max: 1, step: 0.001 },
    { key: 'rSeries', label: 'R_SER', unit: 'Ω', kind: 'number', min: 1, max: 100000, step: 10 },
  ],
  VCC: [{ key: 'railVoltage', label: 'V_RAIL', unit: 'V', kind: 'number', min: 0.5, max: 50, step: 0.1 }],
  PULL_UP: [
    { key: 'rPull', label: 'R_PULL', unit: 'Ω', kind: 'number', min: 10, max: 1e7, step: 100 },
    { key: 'railVoltage', label: 'V_RAIL', unit: 'V', kind: 'number', min: 0.5, max: 50, step: 0.1 },
  ],
  PULL_DOWN: [{ key: 'rPull', label: 'R_PULL', unit: 'Ω', kind: 'number', min: 10, max: 1e7, step: 100 }],

  DC_V_SOURCE: [
    { key: 'voltage', label: 'V_DC', unit: 'V', kind: 'number', min: -1000, max: 1000, step: 0.5 },
    { key: 'rSeries', label: 'R_SER', unit: 'Ω', kind: 'number', min: 0, max: 1e6, step: 0.1 },
  ],
  DC_I_SOURCE: [
    { key: 'current', label: 'I_DC', unit: 'A', kind: 'number', min: -100, max: 100, step: 0.001 },
  ],
  AC_FUNC_GEN: [
    {
      key: 'waveform',
      label: 'WAVE',
      kind: 'select',
      options: [
        { value: 'sine', label: 'SINE' },
        { value: 'square', label: 'SQUARE' },
        { value: 'triangle', label: 'TRIANGLE' },
        { value: 'pulse', label: 'PULSE' },
        { value: 'chirp', label: 'CHIRP' },
        { value: 'pwl', label: 'PWL' },
      ],
    },
    { key: 'amplitude', label: 'V_AMP', unit: 'V', kind: 'number', min: 0, max: 1000, step: 0.1 },
    { key: 'freqHz', label: 'FREQ', unit: 'Hz', kind: 'number', min: 0.01, max: 1e8, step: 10 },
    { key: 'offset', label: 'V_OFF', unit: 'V', kind: 'number', min: -100, max: 100, step: 0.1 },
    { key: 'phaseDeg', label: 'PHASE', unit: '°', kind: 'number', min: -360, max: 360, step: 5 },
    { key: 'dutyPct', label: 'DUTY', unit: '%', kind: 'number', min: 1, max: 99, step: 1 },
    { key: 'pwlPoints', label: 'PWL (t:v,...)', kind: 'text' },
  ],
  VDD_RAIL: [{ key: 'railVoltage', label: 'VDD', unit: 'V', kind: 'number', min: 0, max: 100, step: 0.5 }],
  VEE_RAIL: [{ key: 'railVoltage', label: 'VEE', unit: 'V', kind: 'number', min: -100, max: 0, step: 0.5 }],
  VCVS: [{ key: 'gain', label: 'GAIN E', unit: 'V/V', kind: 'number', min: -1e6, max: 1e6, step: 0.5 }],
  VCCS: [{ key: 'gm', label: 'G_m', unit: 'A/V', kind: 'number', min: -1e3, max: 1e3, step: 0.001 }],
  CCVS: [{ key: 'rm', label: 'R_m', unit: 'V/A', kind: 'number', min: -1e6, max: 1e6, step: 10 }],
  CCCS: [{ key: 'gain', label: 'GAIN F', unit: 'A/A', kind: 'number', min: -1e6, max: 1e6, step: 0.5 }],

  RESISTOR: [
    { key: 'resistance', label: 'R', unit: 'Ω', kind: 'number', min: 1e-3, max: 1e11, step: 10 },
    { key: 'tolerancePct', label: 'TOL', unit: '%', kind: 'number', min: 0.01, max: 20, step: 0.5 },
    { key: 'tempcoPpm', label: 'TEMPCO', unit: 'ppm', kind: 'number', min: -5000, max: 5000, step: 10 },
  ],
  POTENTIOMETER: [
    { key: 'resistance', label: 'R_TOTAL', unit: 'Ω', kind: 'number', min: 1, max: 1e9, step: 100 },
    { key: 'wiper', label: 'WIPER', kind: 'slider', min: 0, max: 1, step: 0.01 },
  ],
  CAPACITOR: [
    { key: 'capacitance', label: 'C', unit: 'F', kind: 'number', min: 1e-15, max: 10, step: 1e-7 },
    { key: 'esr', label: 'ESR', unit: 'Ω', kind: 'number', min: 0, max: 1e4, step: 0.01 },
    { key: 'icVoltage', label: 'V_IC', unit: 'V', kind: 'number', min: -1000, max: 1000, step: 0.1 },
  ],
  INDUCTOR: [
    { key: 'inductance', label: 'L', unit: 'H', kind: 'number', min: 1e-12, max: 1000, step: 1e-4 },
    { key: 'dcr', label: 'DCR', unit: 'Ω', kind: 'number', min: 0, max: 1e4, step: 0.01 },
    { key: 'icCurrent', label: 'I_IC', unit: 'A', kind: 'number', min: -100, max: 100, step: 0.001 },
  ],
  TRANSFORMER: [
    { key: 'turnsRatio', label: 'Ns/Np', kind: 'number', min: 0.01, max: 100, step: 0.1 },
    { key: 'coupling', label: 'K', kind: 'number', min: 0.01, max: 0.9999, step: 0.01 },
    { key: 'lPrimary', label: 'L_PRI', unit: 'H', kind: 'number', min: 1e-6, max: 100, step: 0.001 },
    { key: 'rPrimary', label: 'R_PRI', unit: 'Ω', kind: 'number', min: 0.01, max: 1000, step: 0.1 },
    { key: 'rSecondary', label: 'R_SEC', unit: 'Ω', kind: 'number', min: 0.01, max: 1000, step: 0.1 },
  ],
  TX_LINE: [
    { key: 'z0', label: 'Z0', unit: 'Ω', kind: 'number', min: 1, max: 1000, step: 5 },
    { key: 'delayNs', label: 'TD', unit: 'ns', kind: 'number', min: 1, max: 1e6, step: 1 },
    { key: 'rLoss', label: 'R_LOSS', unit: 'Ω', kind: 'number', min: 0.1, max: 10000, step: 1 },
  ],
  SPST_SW: [
    { key: 'closed', label: 'CLOSED', kind: 'boolean' },
    { key: 'rOn', label: 'R_ON', unit: 'Ω', kind: 'number', min: 1e-4, max: 1e5, step: 0.01 },
    { key: 'rOff', label: 'R_OFF', unit: 'Ω', kind: 'number', min: 100, max: 1e11, step: 1000 },
  ],
  SPDT_SW: [
    { key: 'thrown', label: 'THROWN TO NO', kind: 'boolean' },
    { key: 'rOn', label: 'R_ON', unit: 'Ω', kind: 'number', min: 1e-4, max: 1e5, step: 0.01 },
    { key: 'rOff', label: 'R_OFF', unit: 'Ω', kind: 'number', min: 100, max: 1e11, step: 1000 },
  ],
  RELAY: [
    { key: 'vPullIn', label: 'V_PULL', unit: 'V', kind: 'number', min: 0.5, max: 48, step: 0.5 },
    { key: 'rCoil', label: 'R_COIL', unit: 'Ω', kind: 'number', min: 1, max: 1e5, step: 10 },
  ],
  FUSE: [
    { key: 'iRated', label: 'I_RATED', unit: 'A', kind: 'number', min: 0.001, max: 100, step: 0.05 },
    { key: 'rCold', label: 'R_COLD', unit: 'Ω', kind: 'number', min: 1e-4, max: 100, step: 0.01 },
    { key: 'blown', label: 'BLOWN', kind: 'boolean' },
  ],

  DIODE: [
    { key: 'is', label: 'Is', unit: 'A', kind: 'number', min: 1e-18, max: 1e-3, step: 1e-14 },
    { key: 'n', label: 'N', kind: 'number', min: 0.5, max: 5, step: 0.05 },
    { key: 'bv', label: 'BV', unit: 'V', kind: 'number', min: 1, max: 2000, step: 1 },
    { key: 'cjo', label: 'Cjo', unit: 'F', kind: 'number', min: 0, max: 1e-6, step: 1e-12 },
  ],
  ZENER_DIODE: [
    { key: 'bv', label: 'Vz (BV)', unit: 'V', kind: 'number', min: 1.2, max: 200, step: 0.1 },
    { key: 'is', label: 'Is', unit: 'A', kind: 'number', min: 1e-18, max: 1e-3, step: 1e-14 },
    { key: 'n', label: 'N', kind: 'number', min: 0.5, max: 5, step: 0.05 },
    { key: 'cjo', label: 'Cjo', unit: 'F', kind: 'number', min: 0, max: 1e-6, step: 1e-12 },
  ],
  SCHOTTKY_DIODE: [
    { key: 'is', label: 'Is', unit: 'A', kind: 'number', min: 1e-15, max: 1e-2, step: 1e-7 },
    { key: 'n', label: 'N', kind: 'number', min: 0.5, max: 3, step: 0.05 },
    { key: 'bv', label: 'BV', unit: 'V', kind: 'number', min: 1, max: 200, step: 1 },
    { key: 'cjo', label: 'Cjo', unit: 'F', kind: 'number', min: 0, max: 1e-6, step: 1e-12 },
  ],
  VARACTOR_DIODE: [
    { key: 'cjo', label: 'Cjo', unit: 'F', kind: 'number', min: 1e-13, max: 1e-6, step: 1e-12 },
    { key: 'vj', label: 'Vj', unit: 'V', kind: 'number', min: 0.3, max: 2, step: 0.05 },
    { key: 'm', label: 'M', kind: 'number', min: 0.2, max: 0.9, step: 0.05 },
    { key: 'bv', label: 'BV', unit: 'V', kind: 'number', min: 5, max: 100, step: 1 },
  ],
  BRIDGE_RECTIFIER: [
    { key: 'is', label: 'Is', unit: 'A', kind: 'number', min: 1e-18, max: 1e-3, step: 1e-14 },
    { key: 'n', label: 'N', kind: 'number', min: 0.5, max: 4, step: 0.05 },
    { key: 'bv', label: 'BV', unit: 'V', kind: 'number', min: 5, max: 1000, step: 5 },
    { key: 'cjo', label: 'Cjo', unit: 'F', kind: 'number', min: 0, max: 1e-6, step: 1e-12 },
  ],
  BJT_NPN: [
    { key: 'bf', label: 'Bf (Beta)', kind: 'number', min: 5, max: 1000, step: 5 },
    { key: 'vaf', label: 'Vaf (Early)', unit: 'V', kind: 'number', min: 5, max: 1000, step: 5 },
    { key: 'is', label: 'Is', unit: 'A', kind: 'number', min: 1e-18, max: 1e-6, step: 1e-14 },
    { key: 'cje', label: 'Cje', unit: 'F', kind: 'number', min: 0, max: 1e-7, step: 1e-12 },
    { key: 'cjc', label: 'Cjc', unit: 'F', kind: 'number', min: 0, max: 1e-7, step: 1e-12 },
  ],
  BJT_PNP: [
    { key: 'bf', label: 'Bf (Beta)', kind: 'number', min: 5, max: 1000, step: 5 },
    { key: 'vaf', label: 'Vaf (Early)', unit: 'V', kind: 'number', min: 5, max: 1000, step: 5 },
    { key: 'is', label: 'Is', unit: 'A', kind: 'number', min: 1e-18, max: 1e-6, step: 1e-14 },
    { key: 'cje', label: 'Cje', unit: 'F', kind: 'number', min: 0, max: 1e-7, step: 1e-12 },
    { key: 'cjc', label: 'Cjc', unit: 'F', kind: 'number', min: 0, max: 1e-7, step: 1e-12 },
  ],
  MOSFET_NMOS: [
    { key: 'vth', label: 'Vth', unit: 'V', kind: 'number', min: -5, max: 10, step: 0.1 },
    { key: 'kp', label: 'Kp', unit: 'A/V²', kind: 'number', min: 1e-6, max: 10, step: 1e-4 },
    { key: 'w', label: 'W', unit: 'µm', kind: 'number', min: 0.1, max: 1e4, step: 1 },
    { key: 'l', label: 'L', unit: 'µm', kind: 'number', min: 0.05, max: 1e3, step: 0.1 },
    { key: 'lambda', label: 'λ', unit: '1/V', kind: 'number', min: 0, max: 0.5, step: 0.005 },
  ],
  MOSFET_PMOS: [
    { key: 'vth', label: 'Vth', unit: 'V', kind: 'number', min: -10, max: 5, step: 0.1 },
    { key: 'kp', label: 'Kp', unit: 'A/V²', kind: 'number', min: 1e-6, max: 10, step: 1e-4 },
    { key: 'w', label: 'W', unit: 'µm', kind: 'number', min: 0.1, max: 1e4, step: 1 },
    { key: 'l', label: 'L', unit: 'µm', kind: 'number', min: 0.05, max: 1e3, step: 0.1 },
    { key: 'lambda', label: 'λ', unit: '1/V', kind: 'number', min: 0, max: 0.5, step: 0.005 },
  ],
  MOSFET_DEP: [
    { key: 'vth', label: 'Vth', unit: 'V', kind: 'number', min: -10, max: 5, step: 0.1 },
    { key: 'kp', label: 'Kp', unit: 'A/V²', kind: 'number', min: 1e-6, max: 10, step: 1e-4 },
    { key: 'w', label: 'W', unit: 'µm', kind: 'number', min: 0.1, max: 1e4, step: 1 },
    { key: 'l', label: 'L', unit: 'µm', kind: 'number', min: 0.05, max: 1e3, step: 0.1 },
    { key: 'lambda', label: 'λ', unit: '1/V', kind: 'number', min: 0, max: 0.5, step: 0.005 },
  ],
  JFET_N: [
    { key: 'vp', label: 'Vp (Pinch)', unit: 'V', kind: 'number', min: -15, max: -0.2, step: 0.1 },
    { key: 'idss', label: 'Idss', unit: 'A', kind: 'number', min: 1e-4, max: 1, step: 0.001 },
    { key: 'lambda', label: 'λ', unit: '1/V', kind: 'number', min: 0, max: 0.5, step: 0.005 },
  ],
  JFET_P: [
    { key: 'vp', label: 'Vp (Pinch)', unit: 'V', kind: 'number', min: 0.2, max: 15, step: 0.1 },
    { key: 'idss', label: 'Idss', unit: 'A', kind: 'number', min: 1e-4, max: 1, step: 0.001 },
    { key: 'lambda', label: 'λ', unit: '1/V', kind: 'number', min: 0, max: 0.5, step: 0.005 },
  ],
  OPAMP_IDEAL: [
    { key: 'aol', label: 'A_ol', unit: 'V/V', kind: 'number', min: 100, max: 1e9, step: 1000 },
    { key: 'gbwHz', label: 'GBW', unit: 'Hz', kind: 'number', min: 1e3, max: 1e10, step: 1e5 },
    { key: 'slewRateVus', label: 'SLEW', unit: 'V/µs', kind: 'number', min: 0.01, max: 10000, step: 1 },
    { key: 'vSatPos', label: 'V_SAT+', unit: 'V', kind: 'number', min: 1, max: 100, step: 0.5 },
    { key: 'vSatNeg', label: 'V_SAT-', unit: 'V', kind: 'number', min: -100, max: -1, step: 0.5 },
  ],
  OPAMP_LM741: [
    { key: 'aol', label: 'A_ol', unit: 'V/V', kind: 'number', min: 100, max: 1e8, step: 1000 },
    { key: 'gbwHz', label: 'GBW', unit: 'Hz', kind: 'number', min: 1e3, max: 1e8, step: 1e5 },
    { key: 'slewRateVus', label: 'SLEW', unit: 'V/µs', kind: 'number', min: 0.01, max: 1000, step: 0.1 },
    { key: 'vSatPos', label: 'V_SAT+', unit: 'V', kind: 'number', min: 1, max: 50, step: 0.5 },
    { key: 'vSatNeg', label: 'V_SAT-', unit: 'V', kind: 'number', min: -50, max: -1, step: 0.5 },
  ],
  OPAMP_TL072: [
    { key: 'aol', label: 'A_ol', unit: 'V/V', kind: 'number', min: 100, max: 1e8, step: 1000 },
    { key: 'gbwHz', label: 'GBW', unit: 'Hz', kind: 'number', min: 1e3, max: 1e8, step: 1e5 },
    { key: 'slewRateVus', label: 'SLEW', unit: 'V/µs', kind: 'number', min: 0.01, max: 1000, step: 0.5 },
    { key: 'vSatPos', label: 'V_SAT+', unit: 'V', kind: 'number', min: 1, max: 50, step: 0.5 },
    { key: 'vSatNeg', label: 'V_SAT-', unit: 'V', kind: 'number', min: -50, max: -1, step: 0.5 },
  ],
  COMP_LM339: [
    { key: 'hysteresisMv', label: 'HYST', unit: 'mV', kind: 'number', min: 0, max: 500, step: 1 },
    { key: 'vHigh', label: 'V_HIGH', unit: 'V', kind: 'number', min: 0.5, max: 36, step: 0.5 },
    { key: 'vLow', label: 'V_LOW', unit: 'V', kind: 'number', min: -36, max: 12, step: 0.5 },
  ],
  TIMER_555: [
    { key: 'vccDefault', label: 'VCC_DEF', unit: 'V', kind: 'number', min: 4.5, max: 16, step: 0.5 },
    { key: 'rDischarge', label: 'R_DIS', unit: 'Ω', kind: 'number', min: 1, max: 1000, step: 1 },
  ],
  REG_78XX: [
    { key: 'vReg', label: 'V_REG', unit: 'V', kind: 'number', min: 1.25, max: 24, step: 0.5 },
    { key: 'vDropout', label: 'V_DO', unit: 'V', kind: 'number', min: 0.1, max: 5, step: 0.1 },
    { key: 'iLimit', label: 'I_LIM', unit: 'A', kind: 'number', min: 0.05, max: 10, step: 0.1 },
  ],
  REG_79XX: [
    { key: 'vReg', label: 'V_REG', unit: 'V', kind: 'number', min: -24, max: -1.25, step: 0.5 },
    { key: 'vDropout', label: 'V_DO', unit: 'V', kind: 'number', min: 0.1, max: 5, step: 0.1 },
    { key: 'iLimit', label: 'I_LIM', unit: 'A', kind: 'number', min: 0.05, max: 10, step: 0.1 },
  ],

  VOLTMETER: [{ key: 'rInput', label: 'R_IN', unit: 'Ω', kind: 'number', min: 1e4, max: 1e12, step: 1e5 }],
  AMMETER: [{ key: 'rShunt', label: 'R_SHUNT', unit: 'Ω', kind: 'number', min: 1e-5, max: 10, step: 0.001 }],
  WATTMETER: [{ key: 'rShunt', label: 'R_SHUNT', unit: 'Ω', kind: 'number', min: 1e-5, max: 10, step: 0.001 }],
  DIFF_PROBE: [{ key: 'rInput', label: 'R_IN', unit: 'Ω', kind: 'number', min: 1e4, max: 1e12, step: 1e5 }],
  OSC_PROBE: [{ key: 'channelGain', label: 'GAIN', unit: 'x', kind: 'number', min: 0.01, max: 1000, step: 0.5 }],
};

export function getDefaultAnalogParams(type: string): Record<string, AnalogParamValue> | undefined {
  const defaults = ANALOG_DEFAULT_PARAMS[type];
  return defaults ? { ...defaults } : undefined;
}

export function getAnalogParamDefs(type: string): AnalogParamDef[] {
  return ANALOG_PARAM_DEFS[type] ?? [];
}

export function isAnalogCategory(category: string): boolean {
  return (
    category === 'analog-sources' ||
    category === 'analog-passive' ||
    category === 'analog-semi' ||
    category === 'analog-meters'
  );
}

export function getDefaultComponentDomain(type: string): SignalDomain {
  if (
    type === 'SWITCH' ||
    type === 'PUSH_BTN' ||
    type === 'CLK' ||
    type === 'PROBE' ||
    type === 'LED_BAR4' ||
    type === 'RGB_LED' ||
    type === 'VCC' ||
    type === 'GND' ||
    type === 'PULL_UP' ||
    type === 'PULL_DOWN' ||
    type === 'COMP_LM339' ||
    type === 'TIMER_555'
  ) {
    return 'hybrid';
  }
  if (ANALOG_CATALOG.some((spec) => spec.type === type)) {
    return 'analog';
  }
  return 'digital';
}

export const ANALOG_CATALOG: ComponentSpec[] = [
  // ========================================================================
  // ANALOG SOURCES & POWER RAILS
  // ========================================================================
  {
    type: 'DC_V_SOURCE',
    name: 'DC Voltage Source',
    shortLabel: 'VDC',
    category: 'analog-sources',
    description: 'Independent DC voltage source (V_dc, optional series resistance)',
    width: 80,
    height: 80,
    pins: [
      { id: 'P', label: '+', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 0 },
      { id: 'N', label: '-', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
    ],
  },
  {
    type: 'DC_I_SOURCE',
    name: 'DC Current Source',
    shortLabel: 'IDC',
    category: 'analog-sources',
    description: 'Independent DC current source (pushes I_dc out of + terminal)',
    width: 80,
    height: 80,
    pins: [
      { id: 'P', label: '+', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 0 },
      { id: 'N', label: '-', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
    ],
  },
  {
    type: 'AC_FUNC_GEN',
    name: 'AC Function Generator',
    shortLabel: 'V_AC',
    category: 'analog-sources',
    description: 'Sine, Square, Triangle, Pulse, Chirp, and PWL waveform source',
    width: 80,
    height: 80,
    pins: [
      { id: 'P', label: '+', direction: 'output', domain: 'analog', offsetX: 40, offsetY: 0 },
      { id: 'N', label: '-', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
    ],
  },
  {
    type: 'VDD_RAIL',
    name: 'VDD Positive Supply',
    shortLabel: 'VDD',
    category: 'analog-sources',
    description: 'Configurable positive analog supply rail referenced to GND',
    width: 80,
    height: 40,
    pins: [
      { id: 'VDD', label: '+V', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 40 },
    ],
  },
  {
    type: 'VEE_RAIL',
    name: 'VEE Negative Supply',
    shortLabel: 'VEE',
    category: 'analog-sources',
    description: 'Configurable negative analog supply rail referenced to GND',
    width: 80,
    height: 40,
    pins: [
      { id: 'VEE', label: '-V', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 0 },
    ],
  },
  {
    type: 'VCVS',
    name: 'VCVS (E-Source)',
    shortLabel: 'VCVS',
    category: 'analog-sources',
    description: 'Voltage-Controlled Voltage Source (V_out = Gain * (V_cp - V_cn))',
    width: 100,
    height: 80,
    pins: [
      { id: 'CP', label: 'C+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'CN', label: 'C-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'P', label: 'O+', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'N', label: 'O-', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },
  {
    type: 'VCCS',
    name: 'VCCS (G-Source)',
    shortLabel: 'VCCS',
    category: 'analog-sources',
    description: 'Voltage-Controlled Current Source (I_out = Gm * (V_cp - V_cn))',
    width: 100,
    height: 80,
    pins: [
      { id: 'CP', label: 'C+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'CN', label: 'C-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'P', label: 'O+', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'N', label: 'O-', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },
  {
    type: 'CCVS',
    name: 'CCVS (H-Source)',
    shortLabel: 'CCVS',
    category: 'analog-sources',
    description: 'Current-Controlled Voltage Source (V_out = Rm * I_sense)',
    width: 100,
    height: 80,
    pins: [
      { id: 'CP', label: 'S+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'CN', label: 'S-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'P', label: 'O+', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'N', label: 'O-', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },
  {
    type: 'CCCS',
    name: 'CCCS (F-Source)',
    shortLabel: 'CCCS',
    category: 'analog-sources',
    description: 'Current-Controlled Current Source (I_out = Gain * I_sense)',
    width: 100,
    height: 80,
    pins: [
      { id: 'CP', label: 'S+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'CN', label: 'S-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'P', label: 'O+', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'N', label: 'O-', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },

  // ========================================================================
  // PASSIVE, MAGNETIC & ELECTROMECHANICAL
  // ========================================================================
  {
    type: 'RESISTOR',
    name: 'Resistor',
    shortLabel: 'RES',
    category: 'analog-passive',
    description: 'Linear bilateral resistor with tolerance and temperature coefficient',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: '1', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'B', label: '2', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'POTENTIOMETER',
    name: 'Potentiometer',
    shortLabel: 'POT',
    category: 'analog-passive',
    description: '3-terminal variable divider with interactive wiper slider in Properties',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'W', label: 'W', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'CAPACITOR',
    name: 'Capacitor',
    shortLabel: 'CAP',
    category: 'analog-passive',
    description: 'Linear capacitor with ESR and initial voltage condition',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: '+', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'B', label: '-', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'INDUCTOR',
    name: 'Inductor',
    shortLabel: 'IND',
    category: 'analog-passive',
    description: 'Magnetic inductor with winding DCR and initial current condition',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: '1', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'B', label: '2', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'TRANSFORMER',
    name: 'Transformer / Coupled L',
    shortLabel: 'XFMR',
    category: 'analog-passive',
    description: 'Mutual-coupled step-up/step-down magnetic transformer',
    width: 100,
    height: 80,
    pins: [
      { id: 'P1', label: 'P1', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'P2', label: 'P2', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'S1', label: 'S1', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'S2', label: 'S2', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },
  {
    type: 'TX_LINE',
    name: 'Transmission Line (RC)',
    shortLabel: 'TLINE',
    category: 'analog-passive',
    description: 'Lossy distributed RC/characteristic impedance transmission line',
    width: 100,
    height: 80,
    pins: [
      { id: 'IN', label: 'IN', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'GND1', label: 'G1', direction: 'power', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'OUT', label: 'OUT', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'GND2', label: 'G2', direction: 'power', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },
  {
    type: 'SPST_SW',
    name: 'SPST Analog Switch',
    shortLabel: 'SPST',
    category: 'analog-passive',
    description: 'Interactive single-pole single-throw switch (finite R_on / R_off)',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: '1', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'B', label: '2', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'SPDT_SW',
    name: 'SPDT Analog Switch',
    shortLabel: 'SPDT',
    category: 'analog-passive',
    description: 'Interactive single-pole double-throw changeover switch',
    width: 80,
    height: 80,
    pins: [
      { id: 'COM', label: 'COM', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'NO', label: 'NO', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'NC', label: 'NC', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'RELAY',
    name: 'Electromechanical Relay',
    shortLabel: 'RELAY',
    category: 'analog-passive',
    description: 'Coil-actuated SPDT contact relay with pull-in voltage threshold',
    width: 100,
    height: 80,
    pins: [
      { id: 'COIL_P', label: 'L+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'COIL_N', label: 'L-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'NO', label: 'NO', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'COM', label: 'COM', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 40 },
      { id: 'NC', label: 'NC', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },
  {
    type: 'FUSE',
    name: 'Overcurrent Fuse',
    shortLabel: 'FUSE',
    category: 'analog-passive',
    description: 'Self-protecting fuse opening cleanly when current exceeds I_rated',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: '1', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'B', label: '2', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },

  // ========================================================================
  // SEMICONDUCTORS & LINEAR ICS (ECE1002 THROUGH GRADUATE IC)
  // ========================================================================
  {
    type: 'DIODE',
    name: 'P-N Junction Diode',
    shortLabel: 'DIODE',
    category: 'analog-semi',
    description: 'Shockley diode with breakdown BV and junction capacitance Cjo',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: 'A', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'K', label: 'K', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'ZENER_DIODE',
    name: 'Zener Diode',
    shortLabel: 'ZENER',
    category: 'analog-semi',
    description: 'Reverse-breakdown voltage reference diode (configurable Vz / BV)',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: 'A', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'K', label: 'K', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'SCHOTTKY_DIODE',
    name: 'Schottky Barrier Diode',
    shortLabel: 'SCHOT',
    category: 'analog-semi',
    description: 'Low forward-drop fast-switching Schottky diode',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: 'A', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'K', label: 'K', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'VARACTOR_DIODE',
    name: 'Varactor Tuning Diode',
    shortLabel: 'VARAC',
    category: 'analog-semi',
    description: 'Voltage-variable depletion capacitance diode C_j(V_r)',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: 'A', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'K', label: 'K', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'BRIDGE_RECTIFIER',
    name: 'Full-Wave Bridge Rectifier',
    shortLabel: 'BRIDGE',
    category: 'analog-semi',
    description: '4-diode full-wave bridge rectifier (AC1/AC2 -> POS/NEG)',
    width: 100,
    height: 100,
    pins: [
      { id: 'AC1', label: '~1', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'AC2', label: '~2', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 80 },
      { id: 'POS', label: '+', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'NEG', label: '-', direction: 'power', domain: 'analog', offsetX: 100, offsetY: 80 },
    ],
  },
  {
    type: 'BJT_NPN',
    name: 'NPN Bipolar Transistor',
    shortLabel: 'NPN',
    category: 'analog-semi',
    description: 'Ebers-Moll NPN BJT with Early voltage Vaf and Cje/Cjc',
    width: 80,
    height: 80,
    pins: [
      { id: 'B', label: 'B', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'E', label: 'E', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'BJT_PNP',
    name: 'PNP Bipolar Transistor',
    shortLabel: 'PNP',
    category: 'analog-semi',
    description: 'Ebers-Moll PNP BJT with Early voltage Vaf and Cje/Cjc',
    width: 80,
    height: 80,
    pins: [
      { id: 'B', label: 'B', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'E', label: 'E', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'C', label: 'C', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'MOSFET_NMOS',
    name: 'N-Channel MOSFET (Enh)',
    shortLabel: 'NMOS',
    category: 'analog-semi',
    description: 'Shichman-Hodges Level-1/2 Enhancement NMOS with lambda',
    width: 80,
    height: 80,
    pins: [
      { id: 'G', label: 'G', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'D', label: 'D', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'S', label: 'S', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'MOSFET_PMOS',
    name: 'P-Channel MOSFET (Enh)',
    shortLabel: 'PMOS',
    category: 'analog-semi',
    description: 'Shichman-Hodges Level-1/2 Enhancement PMOS with lambda',
    width: 80,
    height: 80,
    pins: [
      { id: 'G', label: 'G', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'S', label: 'S', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'D', label: 'D', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'MOSFET_DEP',
    name: 'N-MOSFET (Depletion)',
    shortLabel: 'DMOS',
    category: 'analog-semi',
    description: 'Depletion-mode N-channel MOSFET (normally-ON at Vgs = 0)',
    width: 80,
    height: 80,
    pins: [
      { id: 'G', label: 'G', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'D', label: 'D', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'S', label: 'S', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'JFET_N',
    name: 'N-Channel JFET',
    shortLabel: 'NJFET',
    category: 'analog-semi',
    description: 'N-channel junction FET (Idss, Vp pinch-off, gate junction clamp)',
    width: 80,
    height: 80,
    pins: [
      { id: 'G', label: 'G', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'D', label: 'D', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'S', label: 'S', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'JFET_P',
    name: 'P-Channel JFET',
    shortLabel: 'PJFET',
    category: 'analog-semi',
    description: 'P-channel junction FET (Idss, Vp pinch-off, gate junction clamp)',
    width: 80,
    height: 80,
    pins: [
      { id: 'G', label: 'G', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'S', label: 'S', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
      { id: 'D', label: 'D', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'OPAMP_IDEAL',
    name: 'Ideal Op-Amp',
    shortLabel: 'OPAMP',
    category: 'analog-semi',
    description: 'High-gain rail-limited operational amplifier (optional VP/VN rails)',
    width: 100,
    height: 80,
    pins: [
      { id: 'IN_P', label: '+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'IN_N', label: '-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'VP', label: 'V+', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 0 },
      { id: 'VN', label: 'V-', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 40 },
    ],
  },
  {
    type: 'OPAMP_LM741',
    name: 'LM741 Op-Amp',
    shortLabel: 'LM741',
    category: 'analog-semi',
    description: 'Bipolar Op-Amp (A_ol=200k, GBW=1MHz, SR=0.5V/us, R_out=75Ω)',
    width: 100,
    height: 80,
    pins: [
      { id: 'IN_P', label: '+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'IN_N', label: '-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'VP', label: 'V+', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 0 },
      { id: 'VN', label: 'V-', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 40 },
    ],
  },
  {
    type: 'OPAMP_TL072',
    name: 'TL072 JFET Op-Amp',
    shortLabel: 'TL072',
    category: 'analog-semi',
    description: 'Low-noise JFET Op-Amp (A_ol=200k, GBW=3MHz, SR=13V/us, R_in=1TΩ)',
    width: 100,
    height: 80,
    pins: [
      { id: 'IN_P', label: '+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'IN_N', label: '-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'VP', label: 'V+', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 0 },
      { id: 'VN', label: 'V-', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 40 },
    ],
  },
  {
    type: 'COMP_LM339',
    name: 'LM339 Comparator',
    shortLabel: 'LM339',
    category: 'analog-semi',
    description: 'Mixed-signal analog comparator with hysteresis and rail output',
    width: 100,
    height: 80,
    pins: [
      { id: 'IN_P', label: '+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'IN_N', label: '-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'VP', label: 'V+', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 0 },
      { id: 'VN', label: 'V-', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'hybrid', offsetX: 100, offsetY: 40 },
    ],
  },
  {
    type: 'TIMER_555',
    name: 'NE555 Timer IC',
    shortLabel: '555',
    category: 'analog-semi',
    description: 'Mixed-signal 555 Timer (5kΩ divider, comparators, SR latch, discharge)',
    width: 120,
    height: 120,
    pins: [
      { id: 'RST', label: 'RST', direction: 'input', domain: 'hybrid', offsetX: 0, offsetY: 20 },
      { id: 'THRES', label: 'THR', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 40 },
      { id: 'TRIG', label: 'TRG', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 80 },
      { id: 'CTRL', label: 'CTL', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 100 },
      { id: 'VCC', label: 'VCC', direction: 'power', domain: 'analog', offsetX: 60, offsetY: 0 },
      { id: 'GND', label: 'GND', direction: 'power', domain: 'analog', offsetX: 60, offsetY: 120 },
      { id: 'DIS', label: 'DIS', direction: 'bidirectional', domain: 'analog', offsetX: 120, offsetY: 40 },
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'hybrid', offsetX: 120, offsetY: 80 },
    ],
  },
  {
    type: 'REG_78XX',
    name: '78xx Positive Regulator',
    shortLabel: '7805',
    category: 'analog-semi',
    description: 'Positive linear voltage regulator (dropout & current limiting)',
    width: 100,
    height: 80,
    pins: [
      { id: 'IN', label: 'IN', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'GND', label: 'GND', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 20 },
    ],
  },
  {
    type: 'REG_79XX',
    name: '79xx Negative Regulator',
    shortLabel: '7905',
    category: 'analog-semi',
    description: 'Negative linear voltage regulator (dropout & current limiting)',
    width: 100,
    height: 80,
    pins: [
      { id: 'IN', label: 'IN', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'GND', label: 'GND', direction: 'power', domain: 'analog', offsetX: 40, offsetY: 80 },
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'analog', offsetX: 100, offsetY: 20 },
    ],
  },

  // ========================================================================
  // VIRTUAL INSTRUMENTS & DIAGNOSTIC PROBES
  // ========================================================================
  {
    type: 'VOLTMETER',
    name: 'DC/AC Voltmeter',
    shortLabel: 'VOLT',
    category: 'analog-meters',
    description: 'High-impedance inline voltmeter reading V(P) - V(N)',
    width: 80,
    height: 80,
    pins: [
      { id: 'P', label: '+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'N', label: '-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
    ],
  },
  {
    type: 'AMMETER',
    name: 'DC/AC Ammeter',
    shortLabel: 'AMP',
    category: 'analog-meters',
    description: 'Low-burden series current meter measuring branch current',
    width: 80,
    height: 40,
    pins: [
      { id: 'P', label: '+', direction: 'bidirectional', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'N', label: '-', direction: 'bidirectional', domain: 'analog', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'WATTMETER',
    name: 'Wattmeter',
    shortLabel: 'WATT',
    category: 'analog-meters',
    description: '4-terminal power meter measuring V * I in Watts / mW',
    width: 100,
    height: 80,
    pins: [
      { id: 'V_P', label: 'V+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'V_N', label: 'V-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
      { id: 'I_IN', label: 'I+', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 20 },
      { id: 'I_OUT', label: 'I-', direction: 'bidirectional', domain: 'analog', offsetX: 100, offsetY: 60 },
    ],
  },
  {
    type: 'DIFF_PROBE',
    name: 'Differential Probe',
    shortLabel: 'DIFF',
    category: 'analog-meters',
    description: 'Differential oscilloscope & Bode probe measuring V(+) - V(-)',
    width: 80,
    height: 80,
    pins: [
      { id: 'P', label: '+', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 20 },
      { id: 'N', label: '-', direction: 'input', domain: 'analog', offsetX: 0, offsetY: 60 },
    ],
  },
  {
    type: 'OSC_PROBE',
    name: 'Analog Oscilloscope Probe',
    shortLabel: 'SCOPE',
    category: 'analog-meters',
    description: 'Streams continuous voltage & AC Bode traces to bottom waveform dock',
    width: 80,
    height: 40,
    pins: [
      { id: 'IN', label: 'IN', direction: 'input', domain: 'hybrid', offsetX: 0, offsetY: 20 },
    ],
  },
];
