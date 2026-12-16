import { isAnalogCategory } from '../data/components.ts';
import type {
  CircuitNode,
  CircuitWire,
  LogicThresholdFamily,
  LogicValue,
  SignalDomain,
} from '../types/circuit.ts';

export interface LogicThresholdSpec {
  family: LogicThresholdFamily;
  vIl: number;
  vIh: number;
  vOl: number;
  vOh: number;
  rOut: number;
  rOff: number;
  hysteresis: boolean;
}

export const LOGIC_THRESHOLD_SPECS: Record<LogicThresholdFamily, LogicThresholdSpec> = {
  TTL_5V: {
    family: 'TTL_5V',
    vIl: 0.8,
    vIh: 2.0,
    vOl: 0.2,
    vOh: 4.8,
    rOut: 50,
    rOff: 1e7,
    hysteresis: false,
  },
  CMOS_3V3: {
    family: 'CMOS_3V3',
    vIl: 1.0,
    vIh: 2.3,
    vOl: 0.1,
    vOh: 3.2,
    rOut: 50,
    rOff: 1e7,
    hysteresis: false,
  },
  SCHMITT_5V: {
    family: 'SCHMITT_5V',
    vIl: 1.6,
    vIh: 3.2,
    vOl: 0.1,
    vOh: 4.9,
    rOut: 50,
    rOff: 1e7,
    hysteresis: true,
  },
};

export function getLogicThresholdSpec(family: LogicThresholdFamily = 'TTL_5V'): LogicThresholdSpec {
  return LOGIC_THRESHOLD_SPECS[family] ?? LOGIC_THRESHOLD_SPECS.TTL_5V;
}

/**
 * ADCBridge: Converts a continuous analog node voltage V(n) to a deterministic
 * 4-state digital LogicValue (0 | 1 | 'X') with optional Schmitt-trigger hysteresis.
 */
export function convertAnalogVoltageToLogic(
  voltage: number,
  family: LogicThresholdFamily = 'TTL_5V',
  prevLogic?: LogicValue,
): LogicValue {
  if (!Number.isFinite(voltage)) return 'X';
  const spec = getLogicThresholdSpec(family);
  if (voltage >= spec.vIh) return 1;
  if (voltage <= spec.vIl) return 0;
  if (spec.hysteresis && (prevLogic === 0 || prevLogic === 1)) {
    return prevLogic;
  }
  return 'X';
}

/**
 * DACBridge: Converts a 4-state digital driver (0 | 1 | 'Z' | 'X') into a
 * Norton/Thevenin analog driver (V_eq, R_out) without requiring user bridge blocks.
 */
export function convertLogicToAnalogDriver(
  value: LogicValue,
  family: LogicThresholdFamily = 'TTL_5V',
): { vEq: number; rOut: number; highZ: boolean } {
  const spec = getLogicThresholdSpec(family);
  if (value === 1) {
    return { vEq: spec.vOh, rOut: spec.rOut, highZ: false };
  }
  if (value === 0) {
    return { vEq: spec.vOl, rOut: spec.rOut, highZ: false };
  }
  if (value === 'Z') {
    return { vEq: 0.5 * (spec.vOh + spec.vOl), rOut: spec.rOff, highZ: true };
  }
  // 'X' indeterminate / contention midpoint with moderate impedance
  return { vEq: 0.5 * (spec.vOh + spec.vOl), rOut: 1000, highZ: false };
}

export const ANALOG_ONLY_TYPES = new Set([
  'DC_V_SOURCE',
  'DC_I_SOURCE',
  'AC_FUNC_GEN',
  'VDD_RAIL',
  'VEE_RAIL',
  'VCVS',
  'VCCS',
  'CCVS',
  'CCCS',
  'RESISTOR',
  'POTENTIOMETER',
  'CAPACITOR',
  'INDUCTOR',
  'TRANSFORMER',
  'TX_LINE',
  'SPST_SW',
  'SPDT_SW',
  'RELAY',
  'FUSE',
  'DIODE',
  'ZENER_DIODE',
  'SCHOTTKY_DIODE',
  'VARACTOR_DIODE',
  'BRIDGE_RECTIFIER',
  'BJT_NPN',
  'BJT_PNP',
  'MOSFET_NMOS',
  'MOSFET_PMOS',
  'MOSFET_DEP',
  'JFET_N',
  'JFET_P',
  'OPAMP_IDEAL',
  'OPAMP_LM741',
  'OPAMP_TL072',
  'COMP_LM339',
  'TIMER_555',
  'REG_78XX',
  'REG_79XX',
  'VOLTMETER',
  'AMMETER',
  'WATTMETER',
  'DIFF_PROBE',
  'OSC_PROBE',
]);

export const HYBRID_PRIMITIVE_TYPES = new Set([
  'SWITCH',
  'PUSH_BTN',
  'CLK',
  'PROBE',
  'LED_BAR4',
  'RGB_LED',
  'VCC',
  'GND',
  'PULL_UP',
  'PULL_DOWN',
]);

export function isAnalogComponentType(type: string): boolean {
  return ANALOG_ONLY_TYPES.has(type);
}

/**
 * Fast O(N) guard so digital-only schematics take the zero-overhead digital fast path.
 * Returns true if any analog/mixed-signal component or explicit analog configuration exists.
 */
export function hasAnalogOrMixedSignalContent(
  nodes: CircuitNode[],
  wires: CircuitWire[],
): boolean {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.domain === 'analog') return true;
    if (ANALOG_ONLY_TYPES.has(node.type)) return true;
    if (node.analogParams) {
      if (node.type === 'PROBE' && node.analogParams.loadMode === 'led') return true;
      if (!HYBRID_PRIMITIVE_TYPES.has(node.type)) {
        for (const k in node.analogParams) {
          if (Object.prototype.hasOwnProperty.call(node.analogParams, k)) return true;
        }
      }
    }
    if (node.subCircuit && hasAnalogOrMixedSignalContent(node.subCircuit.nodes, node.subCircuit.wires)) {
      return true;
    }
  }
  for (let i = 0; i < wires.length; i++) {
    const d = wires[i].domain;
    if (d === 'analog' || d === 'hybrid') return true;
  }
  void isAnalogCategory;
  return false;
}

export interface NetDomainClassification {
  netDomains: SignalDomain[];
  adcBridges: Array<{
    netIdx: number;
    analogDriverPins: Array<{ nodeId: string; pinId: string }>;
    digitalTargets: Array<{ nodeId: string; pinId: string }>;
  }>;
  dacBridges: Array<{
    netIdx: number;
    digitalDrivers: Array<{ nodeId: string; pinId: string }>;
    analogLoads: Array<{ nodeId: string; pinId: string }>;
  }>;
}

/**
 * Classifies every connected electrical net into 'digital' | 'analog' | 'hybrid'
 * and detects automatic ADCBridge / DACBridge interface boundaries.
 */
export function classifyMixedSignalNets(
  nets: Array<Array<{ nodeId: string; pinId: string }>>,
  nodeMap: Map<string, CircuitNode>,
): NetDomainClassification {
  const netDomains: SignalDomain[] = [];
  const adcBridges: NetDomainClassification['adcBridges'] = [];
  const dacBridges: NetDomainClassification['dacBridges'] = [];

  for (let netIdx = 0; netIdx < nets.length; netIdx++) {
    const net = nets[netIdx];
    let hasAnalogDevice = false;
    let hasPureDigitalDevice = false;

    const analogDrivers: Array<{ nodeId: string; pinId: string }> = [];
    const digitalTargets: Array<{ nodeId: string; pinId: string }> = [];
    const digitalDrivers: Array<{ nodeId: string; pinId: string }> = [];
    const analogLoads: Array<{ nodeId: string; pinId: string }> = [];

    for (const ref of net) {
      const node = nodeMap.get(ref.nodeId);
      if (!node) continue;
      const pin = node.pins.find((p) => p.id === ref.pinId);
      if (!pin) continue;

      const isAnalogNode = isAnalogComponentType(node.type) || node.domain === 'analog';
      const isHybridNode = HYBRID_PRIMITIVE_TYPES.has(node.type);

      if (isAnalogNode) {
        hasAnalogDevice = true;
        analogLoads.push(ref);
        if (
          pin.direction === 'output' ||
          pin.direction === 'bidirectional' ||
          pin.direction === 'power'
        ) {
          analogDrivers.push(ref);
        }
      } else if (!isHybridNode) {
        hasPureDigitalDevice = true;
        if (pin.direction === 'input' || pin.direction === 'bidirectional') {
          digitalTargets.push(ref);
        }
        if (pin.direction === 'output' || pin.direction === 'bidirectional') {
          digitalDrivers.push(ref);
        }
      }
    }

    const domain: SignalDomain =
      hasAnalogDevice && hasPureDigitalDevice
        ? 'hybrid'
        : hasAnalogDevice
          ? 'analog'
          : 'digital';
    netDomains.push(domain);

    if (domain === 'hybrid') {
      if (analogDrivers.length > 0 && digitalTargets.length > 0) {
        adcBridges.push({
          netIdx,
          analogDriverPins: analogDrivers,
          digitalTargets,
        });
      }
      if (digitalDrivers.length > 0 && analogLoads.length > 0) {
        dacBridges.push({
          netIdx,
          digitalDrivers,
          analogLoads,
        });
      }
    }
  }

  return { netDomains, adcBridges, dacBridges };
}
