import type {
  CircuitNode,
  ComponentCategory,
  PinDefinition,
} from '../types/circuit';

export interface ComponentSpec {
  type: string;
  name: string;
  shortLabel: string;
  category: ComponentCategory;
  description: string;
  width: number;
  height: number;
  pins: PinDefinition[];
}

export const GRID_SIZE = 20;

export const COMPONENT_CATALOG: ComponentSpec[] = [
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
  {
    type: 'SWITCH',
    name: 'Input Switch',
    shortLabel: 'SW',
    category: 'io',
    description: 'Digital input toggle block',
    width: 80,
    height: 40,
    pins: [
      { id: 'OUT', label: 'OUT', direction: 'output', offsetX: 80, offsetY: 20 },
    ],
  },
  {
    type: 'PROBE',
    name: 'Logic Probe / LED',
    shortLabel: 'LED',
    category: 'io',
    description: 'Digital signal indicator probe',
    width: 80,
    height: 40,
    pins: [
      { id: 'IN', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20 },
    ],
  },
  {
    type: 'VCC',
    name: 'VCC (+5V Rail)',
    shortLabel: 'VCC',
    category: 'io',
    description: 'Logic HIGH power supply rail',
    width: 80,
    height: 40,
    pins: [
      { id: 'VCC', label: '+5V', direction: 'power', offsetX: 40, offsetY: 40 },
    ],
  },
  {
    type: 'GND',
    name: 'GND (0V Rail)',
    shortLabel: 'GND',
    category: 'io',
    description: 'Logic LOW ground reference rail',
    width: 80,
    height: 40,
    pins: [
      { id: 'GND', label: '0V', direction: 'power', offsetX: 40, offsetY: 0 },
    ],
  },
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

export function getPinWorldPos(
  node: CircuitNode,
  pinId: string,
): { x: number; y: number } | null {
  const pin = node.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  const spec = getComponentSpec(node.type);
  const width = spec?.width ?? 80;
  const height = spec?.height ?? 80;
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
  const spec = getComponentSpec(node.type);
  if (!pin || !spec) return { dx: 1, dy: 0 };

  let baseDx = 0;
  let baseDy = 0;

  if (pin.offsetX === 0) baseDx = -1;
  else if (pin.offsetX === spec.width) baseDx = 1;
  else if (pin.offsetY === 0) baseDy = -1;
  else if (pin.offsetY === spec.height) baseDy = 1;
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
