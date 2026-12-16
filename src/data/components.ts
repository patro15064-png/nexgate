import type { CircuitNode } from '../types/circuit.ts';
import {
  ANALOG_CATALOG,
  getAnalogParamDefs,
  getDefaultAnalogParams,
  getDefaultComponentDomain,
  isAnalogCategory,
  type AnalogParamDef,
} from './analogCatalog.ts';
import {
  PHASE3_CATALOG,
  type ComponentSpec,
  type PackageType,
} from './icCatalog.ts';

export type { AnalogParamDef, ComponentSpec, PackageType };
export {
  ANALOG_CATALOG,
  getAnalogParamDefs,
  getDefaultAnalogParams,
  getDefaultComponentDomain,
  isAnalogCategory,
};

export const GRID_SIZE = 20;

const BASE_CATALOG: ComponentSpec[] = [
  // 2-Input & 1-Input Basic Logic Gates
  {
    type: 'AND',
    name: 'AND Gate (2-In)',
    shortLabel: 'AND',
    category: 'gates',
    description: '2-input logical AND gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'OR',
    name: 'OR Gate (2-In)',
    shortLabel: 'OR',
    category: 'gates',
    description: '2-input logical OR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'NOT',
    name: 'NOT Inverter',
    shortLabel: 'NOT',
    category: 'gates',
    description: 'Single-input logical inverter',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'NAND',
    name: 'NAND Gate (2-In)',
    shortLabel: 'NAND',
    category: 'gates',
    description: '2-input universal NAND gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'NOR',
    name: 'NOR Gate (2-In)',
    shortLabel: 'NOR',
    category: 'gates',
    description: '2-input universal NOR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'XOR',
    name: 'XOR Gate (2-In)',
    shortLabel: 'XOR',
    category: 'gates',
    description: '2-input exclusive OR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'XNOR',
    name: 'XNOR Gate (2-In)',
    shortLabel: 'XNOR',
    category: 'gates',
    description: '2-input exclusive NOR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },

  // 3-Input Gates
  {
    type: 'AND3',
    name: 'AND Gate (3-In)',
    shortLabel: 'AND3',
    category: 'gates',
    description: '3-input logical AND gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'OR3',
    name: 'OR Gate (3-In)',
    shortLabel: 'OR3',
    category: 'gates',
    description: '3-input logical OR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'NAND3',
    name: 'NAND Gate (3-In)',
    shortLabel: 'NAND3',
    category: 'gates',
    description: '3-input NAND gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'NOR3',
    name: 'NOR Gate (3-In)',
    shortLabel: 'NOR3',
    category: 'gates',
    description: '3-input NOR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'XOR3',
    name: 'XOR Gate (3-In)',
    shortLabel: 'XOR3',
    category: 'gates',
    description: '3-input odd-parity XOR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'XNOR3',
    name: 'XNOR Gate (3-In)',
    shortLabel: 'XNOR3',
    category: 'gates',
    description: '3-input even-parity XNOR gate',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 60 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },

  // 4-Input Gates (NI Multisim Multi-Input)
  {
    type: 'AND4',
    name: 'AND Gate (4-In)',
    shortLabel: 'AND4',
    category: 'gates',
    description: '4-input logical AND gate',
    width: 80,
    height: 120,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 80 },
      { id: 'D', label: 'D', direction: 'input', offsetX: 0, offsetY: 100 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'OR4',
    name: 'OR Gate (4-In)',
    shortLabel: 'OR4',
    category: 'gates',
    description: '4-input logical OR gate',
    width: 80,
    height: 120,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 80 },
      { id: 'D', label: 'D', direction: 'input', offsetX: 0, offsetY: 100 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'NAND4',
    name: 'NAND Gate (4-In)',
    shortLabel: 'NAND4',
    category: 'gates',
    description: '4-input NAND gate (74LS20 equivalent)',
    width: 80,
    height: 120,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 80 },
      { id: 'D', label: 'D', direction: 'input', offsetX: 0, offsetY: 100 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 60 },
    ],
  },
  {
    type: 'NOR4',
    name: 'NOR Gate (4-In)',
    shortLabel: 'NOR4',
    category: 'gates',
    description: '4-input NOR gate',
    width: 80,
    height: 120,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'B', label: 'B', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'C', label: 'C', direction: 'input', offsetX: 0, offsetY: 80 },
      { id: 'D', label: 'D', direction: 'input', offsetX: 0, offsetY: 100 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 60 },
    ],
  },

  // Buffers & Pull Resistors
  {
    type: 'BUFFER',
    name: 'Digital Buffer',
    shortLabel: 'BUF',
    category: 'buffers',
    description: 'Non-inverting digital signal driver',
    width: 80,
    height: 40,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'TRI_BUF',
    name: 'Tri-State Buffer',
    shortLabel: 'TRIBUF',
    category: 'buffers',
    description: 'Outputs HIGH/LOW when OE=1, High-Z (Z) when OE=0',
    width: 80,
    height: 80,
    pins: [
      { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'OE', label: 'OE', direction: 'input', offsetX: 40, offsetY: 0 },
      { id: 'Y', label: 'Y', direction: 'output', offsetX: 80, offsetY: 40 },
    ],
  },
  {
    type: 'PULL_UP',
    name: 'Pull-Up Resistor',
    shortLabel: 'PU',
    category: 'buffers',
    description: 'Weakly pulls floating (Z) net to HIGH (1) or R_pull to rail in analog mode',
    width: 80,
    height: 40,
    pins: [
      { id: 'OUT', label: 'PU', direction: 'power', domain: 'hybrid', offsetX: 40, offsetY: 40 },
    ],
  },
  {
    type: 'PULL_DOWN',
    name: 'Pull-Down Resistor',
    shortLabel: 'PD',
    category: 'buffers',
    description: 'Weakly pulls floating (Z) net to LOW (0) or R_pull to GND in analog mode',
    width: 80,
    height: 40,
    pins: [
      { id: 'OUT', label: 'PD', direction: 'power', domain: 'hybrid', offsetX: 40, offsetY: 0 },
    ],
  },

  // Interactive I/O, Clocks, Power Rails & Indicators (Dual-Mode Digital + Analog)
  {
    type: 'SWITCH',
    name: 'Toggle Switch',
    shortLabel: 'SW',
    category: 'io',
    description: 'Dual-mode latch switch (A–Z / Space key bind, configurable V_high/V_low/R_on)',
    width: 80,
    height: 40,
    pins: [
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'hybrid', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'PUSH_BTN',
    name: 'Push Button',
    shortLabel: 'BTN',
    category: 'io',
    description: 'Dual-mode momentary pulse source (configurable V_high/V_low/R_on)',
    width: 80,
    height: 40,
    pins: [
      { id: 'OUT', label: 'OUT', direction: 'output', domain: 'hybrid', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'DIP_SW4',
    name: '4-Bit DIP Switch',
    shortLabel: 'DIP4',
    category: 'io',
    description: '4-channel interactive binary switch bank',
    width: 80,
    height: 120,
    pins: [
      { id: 'D0', label: 'D0', direction: 'output', offsetX: 80, offsetY: 20 },
      { id: 'D1', label: 'D1', direction: 'output', offsetX: 80, offsetY: 40 },
      { id: 'D2', label: 'D2', direction: 'output', offsetX: 80, offsetY: 80 },
      { id: 'D3', label: 'D3', direction: 'output', offsetX: 80, offsetY: 100 },
    ],
  },
  {
    type: 'CLK',
    name: 'Digital Clock',
    shortLabel: 'CLK',
    category: 'io',
    description: 'Dual-mode clock source (Hz slider, configurable V_high/V_low & edge slew)',
    width: 80,
    height: 40,
    pins: [
      { id: 'CLK', label: 'CLK', direction: 'output', domain: 'hybrid', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'PROBE',
    name: 'Logic Probe / LED',
    shortLabel: 'LED',
    category: 'io',
    description: 'Dual-mode Logic Probe & physical LED (Vf, Imax, R_series + 4-state logic)',
    width: 80,
    height: 40,
    pins: [
      { id: 'IN', label: 'IN', direction: 'input', domain: 'hybrid', offsetX: 0, offsetY: 20 },
    ],
  },
  {
    type: 'LED_BAR4',
    name: '4-LED Bar Indicator',
    shortLabel: 'BAR4',
    category: 'io',
    description: 'Dual-mode 4-channel LED indicator bar (4-state + forward diode curve)',
    width: 80,
    height: 120,
    pins: [
      { id: 'L0', label: 'L0', direction: 'input', domain: 'hybrid', offsetX: 0, offsetY: 20 },
      { id: 'L1', label: 'L1', direction: 'input', domain: 'hybrid', offsetX: 0, offsetY: 40 },
      { id: 'L2', label: 'L2', direction: 'input', domain: 'hybrid', offsetX: 0, offsetY: 80 },
      { id: 'L3', label: 'L3', direction: 'input', domain: 'hybrid', offsetX: 0, offsetY: 100 },
    ],
  },
  {
    type: 'VCC',
    name: 'VCC (+5V Rail)',
    shortLabel: 'VCC',
    category: 'io',
    description: 'Dual-mode positive rail (+5V default, configurable voltage in analog mode)',
    width: 80,
    height: 40,
    pins: [
      { id: 'VCC', label: '+5V', direction: 'power', domain: 'hybrid', offsetX: 40, offsetY: 40 },
    ],
  },
  {
    type: 'GND',
    name: 'GND (0V Rail)',
    shortLabel: 'GND',
    category: 'io',
    description: 'Dual-mode 0V Logic LOW & MNA analog reference ground (node 0)',
    width: 80,
    height: 40,
    pins: [
      { id: 'GND', label: '0V', direction: 'power', domain: 'hybrid', offsetX: 40, offsetY: 0 },
    ],
  },
  {
    type: 'SUB_CIRCUIT',
    name: 'Packed Sub-Circuit IC',
    shortLabel: 'SUB',
    category: 'subcircuits',
    description: 'Custom hierarchical sub-circuit block packed from canvas selection',
    width: 160,
    height: 80,
    pins: [
      { id: 'IN1', label: 'IN1', direction: 'input', offsetX: 0, offsetY: 40 },
      { id: 'OUT1', label: 'OUT1', direction: 'output', offsetX: 160, offsetY: 40 },
    ],
  },
];

export const COMPONENT_CATALOG: ComponentSpec[] = [
  ...BASE_CATALOG,
  ...PHASE3_CATALOG,
  ...ANALOG_CATALOG,
];

const SPEC_MAP = new Map(COMPONENT_CATALOG.map((spec) => [spec.type, spec]));

export function getComponentSpec(type: string): ComponentSpec | undefined {
  return SPEC_MAP.get(type);
}

export function snapToGrid(value: number): number {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

/**
 * Rotates a local offset around the component's center (width/2, height/2).
 */
export function rotateLocalPoint(
  offsetX: number,
  offsetY: number,
  width: number,
  height: number,
  rotation: 0 | 90 | 180 | 270,
): { x: number; y: number } {
  const cx = width / 2;
  const cy = height / 2;
  const dx = offsetX - cx;
  const dy = offsetY - cy;

  switch (rotation) {
    case 90:
      return { x: cx - dy, y: cy + dx };
    case 180:
      return { x: cx - dx, y: cy - dy };
    case 270:
      return { x: cx + dy, y: cy - dx };
    case 0:
    default:
      return { x: offsetX, y: offsetY };
  }
}

export function getNodeDimensions(node: CircuitNode): {
  width: number;
  height: number;
} {
  if (node.type === 'SUB_CIRCUIT' || node.subCircuit) {
    const maxPinX = node.pins.reduce((m, p) => Math.max(m, p.offsetX), 160);
    const maxPinY = node.pins.reduce((m, p) => Math.max(m, p.offsetY), 40);
    return {
      width: Math.max(160, snapToGrid(maxPinX)),
      height: Math.max(80, snapToGrid(maxPinY + 20)),
    };
  }
  const spec = getComponentSpec(node.type);
  return {
    width: spec?.width ?? 80,
    height: spec?.height ?? 80,
  };
}

export function getPinWorldPos(
  node: CircuitNode,
  pinId: string,
): { x: number; y: number } | null {
  const pin = node.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  const { width, height } = getNodeDimensions(node);
  const rotated = rotateLocalPoint(pin.offsetX, pin.offsetY, width, height, node.rotation);
  return {
    x: snapToGrid(node.x + rotated.x),
    y: snapToGrid(node.y + rotated.y),
  };
}

/**
 * Returns the outward unit vector of a pin on a component boundary,
 * accounting for component rotation.
 */
export function getPinExitVector(
  node: CircuitNode,
  pinId: string,
): { dx: number; dy: number } {
  const pin = node.pins.find((p) => p.id === pinId);
  if (!pin) return { dx: 1, dy: 0 };
  const { width, height } = getNodeDimensions(node);

  let baseDx = 0;
  let baseDy = 0;

  if (pin.offsetX === 0) baseDx = -1;
  else if (pin.offsetX === width) baseDx = 1;
  else if (pin.offsetY === 0) baseDy = -1;
  else if (pin.offsetY === height) baseDy = 1;
  else baseDx = pin.direction === 'input' ? -1 : 1;

  switch (node.rotation) {
    case 90:
      return { dx: -baseDy, dy: baseDx };
    case 180:
      return { dx: -baseDx, dy: -baseDy };
    case 270:
      return { dx: baseDy, dy: -baseDx };
    case 0:
    default:
      return { dx: baseDx, dy: baseDy };
  }
}
