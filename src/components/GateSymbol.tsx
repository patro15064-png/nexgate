import type { PointerEvent as ReactPointerEvent } from 'react';
import type {
  CircuitNode,
  LogicValue,
  PinDefinition,
  TimingViolation,
} from '../types/circuit';
import {
  getComponentSpec,
  getNodeDimensions,
  rotateLocalPoint,
} from '../data/components';
import { DipIcRenderer } from './DipIcRenderer';
import { renderPhase3Block } from './Phase3Blocks';
import { renderAnalogSymbol, formatAnalogUnit } from './AnalogSymbols';
import { isAnalogCategory } from '../data/components';

export interface HoveredPinInfo {
  nodeId: string;
  pin: PinDefinition;
  worldX: number;
  worldY: number;
}

interface GateSymbolProps {
  node: CircuitNode;
  selected: boolean;
  simActive: boolean;
  requirePower: boolean;
  lowDetail?: boolean;
  activeWireStart: { nodeId: string; pinId: string } | null;
  hoveredPinId: string | null;
  timingViolation?: TimingViolation;
  hasErcContention?: boolean;
  isOscillating?: boolean;
  showFaults?: boolean;
  onNodePointerDown: (e: ReactPointerEvent<SVGGElement>, nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  onPinClick: (nodeId: string, pinId: string) => void;
  onPinContextMenu?: (info: {
    nodeId: string;
    pin: PinDefinition;
    clientX: number;
    clientY: number;
  }) => void;
  onPinHover: (info: HoveredPinInfo | null) => void;
  onToggleSwitch: (nodeId: string) => void;
  onSetSwitchValue: (nodeId: string, value: 0 | 1) => void;
  onToggleDipBit: (nodeId: string, bitIndex: 0 | 1 | 2 | 3) => void;
  onToggleSevenSegPolarity: (nodeId: string) => void;
  onToggleAnalogSwitch?: (nodeId: string) => void;
}

function ledFill(val: LogicValue | undefined, simActive: boolean): string {
  if (!simActive || val === undefined) return '#334155';
  if (val === 1) return '#10B981';
  if (val === 'X') return '#EF4444';
  if (val === 'Z') return '#F59E0B';
  return '#334155';
}

function ledText(val: LogicValue | undefined, simActive: boolean): string {
  if (!simActive || val === undefined) return '-';
  return String(val);
}

function pinBorderColor(
  val: LogicValue | undefined,
  simActive: boolean,
  isSource: boolean,
  isHovered: boolean,
): string {
  if (isSource || isHovered) return '#F0EEF6';
  if (!simActive || val === undefined) return '#8A84A3';
  if (val === 1) return '#10B981';
  if (val === 'X') return '#EF4444';
  if (val === 'Z') return '#F59E0B';
  return '#334155';
}

function renderGateBody(
  node: CircuitNode,
  stroke: string,
  simActive: boolean,
  onToggleSwitch: (nodeId: string) => void,
  onSetSwitchValue: (nodeId: string, value: 0 | 1) => void,
  onToggleDipBit: (nodeId: string, bitIndex: 0 | 1 | 2 | 3) => void,
) {
  switch (node.type) {
    case 'AND':
    case 'NAND':
    case 'AND3':
    case 'NAND3': {
      const is3 = node.type === 'AND3' || node.type === 'NAND3';
      const isInverted = node.type === 'NAND' || node.type === 'NAND3';
      return (
        <>
          <line x1="0" y1="20" x2="16" y2="20" stroke={stroke} strokeWidth="1.5" />
          {is3 && <line x1="0" y1="40" x2="16" y2="40" stroke={stroke} strokeWidth="1.5" />}
          <line x1="0" y1="60" x2="16" y2="60" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 16 12 H 40 C 56 12 64 24 64 40 C 64 56 56 68 40 68 H 16 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {isInverted ? (
            <>
              <circle cx="69" cy="40" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="73.5" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="64" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );
    }

    case 'OR':
    case 'NOR':
    case 'OR3':
    case 'NOR3': {
      const is3 = node.type === 'OR3' || node.type === 'NOR3';
      const isInverted = node.type === 'NOR' || node.type === 'NOR3';
      return (
        <>
          <line x1="0" y1="20" x2="21" y2="20" stroke={stroke} strokeWidth="1.5" />
          {is3 && <line x1="0" y1="40" x2="21" y2="40" stroke={stroke} strokeWidth="1.5" />}
          <line x1="0" y1="60" x2="21" y2="60" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 14 12 H 34 C 50 12 60 26 65 40 C 60 54 50 68 34 68 H 14 C 23 50 23 30 14 12 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {isInverted ? (
            <>
              <circle cx="70" cy="40" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="74.5" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="65" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );
    }

    case 'XOR':
    case 'XNOR':
    case 'XOR3':
    case 'XNOR3': {
      const is3 = node.type === 'XOR3' || node.type === 'XNOR3';
      const isInverted = node.type === 'XNOR' || node.type === 'XNOR3';
      return (
        <>
          <line x1="0" y1="20" x2="18" y2="20" stroke={stroke} strokeWidth="1.5" />
          {is3 && <line x1="0" y1="40" x2="18" y2="40" stroke={stroke} strokeWidth="1.5" />}
          <line x1="0" y1="60" x2="18" y2="60" stroke={stroke} strokeWidth="1.5" />
          <path d="M 10 12 C 19 30 19 50 10 68" fill="none" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 18 12 H 36 C 51 12 60 26 65 40 C 60 54 51 68 36 68 H 18 C 27 50 27 30 18 12 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {isInverted ? (
            <>
              <circle cx="70" cy="40" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="74.5" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="65" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );
    }

    case 'AND4':
    case 'NAND4': {
      const isInverted = node.type === 'NAND4';
      return (
        <>
          <line x1="0" y1="20" x2="16" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="40" x2="16" y2="40" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="80" x2="16" y2="80" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="100" x2="16" y2="100" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 16 12 H 40 C 56 12 64 32 64 60 C 64 88 56 108 40 108 H 16 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {isInverted ? (
            <>
              <circle cx="69" cy="60" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="73.5" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="64" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );
    }

    case 'OR4':
    case 'NOR4': {
      const isInverted = node.type === 'NOR4';
      return (
        <>
          <line x1="0" y1="20" x2="21" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="40" x2="21" y2="40" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="80" x2="21" y2="80" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="100" x2="21" y2="100" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 14 12 H 34 C 50 12 60 36 65 60 C 60 84 50 108 34 108 H 14 C 23 80 23 40 14 12 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {isInverted ? (
            <>
              <circle cx="70" cy="60" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="74.5" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="65" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );
    }

    case 'NOT':
      return (
        <>
          <line x1="0" y1="20" x2="18" y2="20" stroke={stroke} strokeWidth="1.5" />
          <polygon points="18,4 18,36 56,20" fill="#0E0D15" stroke={stroke} strokeWidth="1.5" />
          <circle cx="61" cy="20" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
          <line x1="65.5" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
        </>
      );

    case 'BUFFER':
      return (
        <>
          <line x1="0" y1="20" x2="18" y2="20" stroke={stroke} strokeWidth="1.5" />
          <polygon points="18,4 18,36 62,20" fill="#0E0D15" stroke={stroke} strokeWidth="1.5" />
          <line x1="62" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
        </>
      );

    case 'TRI_BUF':
      return (
        <>
          <line x1="0" y1="40" x2="18" y2="40" stroke={stroke} strokeWidth="1.5" />
          <line x1="40" y1="0" x2="40" y2="29" stroke={stroke} strokeWidth="1.5" />
          <polygon points="18,22 18,58 62,40" fill="#0E0D15" stroke={stroke} strokeWidth="1.5" />
          <line x1="62" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
          <text
            x="46"
            y="14"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
            fontWeight="600"
          >
            OE
          </text>
        </>
      );

    case 'PULL_UP':
      return (
        <>
          <rect x="26" y="4" width="28" height="22" rx="2" fill="#0E0D15" stroke="#A78BFA" strokeWidth="1.5" />
          <line x1="40" y1="26" x2="40" y2="40" stroke={stroke} strokeWidth="1.5" />
          <text
            x="40"
            y="18"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            fontWeight="600"
          >
            PU
          </text>
        </>
      );

    case 'PULL_DOWN':
      return (
        <>
          <line x1="40" y1="0" x2="40" y2="14" stroke={stroke} strokeWidth="1.5" />
          <rect x="26" y="14" width="28" height="22" rx="2" fill="#0E0D15" stroke="#3B3558" strokeWidth="1.5" />
          <text
            x="40"
            y="28"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            fontWeight="600"
          >
            PD
          </text>
        </>
      );

    case 'SWITCH': {
      const isHigh = node.switchValue === 1;
      return (
        <>
          <rect
            x="4"
            y="4"
            width="64"
            height="32"
            rx="2"
            fill="#0E0D15"
            stroke={isHigh ? '#A78BFA' : stroke}
            strokeWidth="1.5"
          />
          <line x1="68" y1="20" x2="80" y2="20" stroke={isHigh ? '#A78BFA' : stroke} strokeWidth="1.5" />
          {/* Interactive Switch Toggle Pill-free Box */}
          <g
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSwitch(node.id);
            }}
            className="cursor-pointer"
          >
            <rect
              x="10"
              y="10"
              width="22"
              height="20"
              rx="2"
              fill={isHigh ? '#A78BFA' : '#2E2A42'}
              stroke={isHigh ? '#F0EEF6' : '#3B3558'}
              strokeWidth="1"
            />
            <text
              x="21"
              y="24"
              textAnchor="middle"
              fill={isHigh ? '#08070C' : '#F0EEF6'}
              fontFamily="JetBrains Mono, monospace"
              fontSize="11"
              fontWeight="700"
            >
              {isHigh ? '1' : '0'}
            </text>
          </g>
          <text
            x="51"
            y="24"
            textAnchor="middle"
            fill={node.keyBind ? '#A78BFA' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            fontWeight="600"
          >
            {node.keyBind ? `[${node.keyBind === 'Space' ? 'SPC' : node.keyBind}]` : 'SW'}
          </text>
        </>
      );
    }

    case 'PUSH_BTN': {
      const isHigh = node.switchValue === 1;
      return (
        <>
          <rect
            x="4"
            y="4"
            width="64"
            height="32"
            rx="2"
            fill="#0E0D15"
            stroke={isHigh ? '#A78BFA' : stroke}
            strokeWidth="1.5"
          />
          <line x1="68" y1="20" x2="80" y2="20" stroke={isHigh ? '#A78BFA' : stroke} strokeWidth="1.5" />
          <g
            onPointerDown={(e) => {
              e.stopPropagation();
              onSetSwitchValue(node.id, 1);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onSetSwitchValue(node.id, 0);
            }}
            onPointerLeave={() => {
              if (node.switchValue === 1) onSetSwitchValue(node.id, 0);
            }}
            className="cursor-pointer"
          >
            <rect
              x="10"
              y="10"
              width="32"
              height="20"
              rx="2"
              fill={isHigh ? '#A78BFA' : '#181624'}
              stroke={isHigh ? '#F0EEF6' : '#3B3558'}
              strokeWidth="1"
            />
            <text
              x="26"
              y="23"
              textAnchor="middle"
              fill={isHigh ? '#08070C' : '#F0EEF6'}
              fontFamily="JetBrains Mono, monospace"
              fontSize="9"
              fontWeight="700"
            >
              PUSH
            </text>
          </g>
          <text
            x="56"
            y="24"
            textAnchor="middle"
            fill={node.keyBind ? '#A78BFA' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            fontWeight="600"
          >
            {node.keyBind ? `[${node.keyBind === 'Space' ? 'SPC' : node.keyBind}]` : isHigh ? '1' : '0'}
          </text>
        </>
      );
    }

    case 'DIP_SW4': {
      const bits = node.dipValues ?? [0, 0, 0, 0];
      const yOffsets = [20, 40, 80, 100];
      return (
        <>
          <rect
            x="6"
            y="6"
            width="62"
            height="108"
            rx="2"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {yOffsets.map((py, idx) => {
            const bitIndex = idx as 0 | 1 | 2 | 3;
            const isOn = bits[bitIndex] === 1;
            return (
              <g key={py}>
                <line
                  x1="68"
                  y1={py}
                  x2="80"
                  y2={py}
                  stroke={isOn ? '#A78BFA' : stroke}
                  strokeWidth="1.5"
                />
                <g
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleDipBit(node.id, bitIndex);
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    x="13"
                    y={py - 8}
                    width="48"
                    height="16"
                    rx="1"
                    fill={isOn ? '#A78BFA' : '#181624'}
                    stroke={isOn ? '#F0EEF6' : '#3B3558'}
                    strokeWidth="1"
                  />
                  <text
                    x="37"
                    y={py + 3}
                    textAnchor="middle"
                    fill={isOn ? '#08070C' : '#F0EEF6'}
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="9"
                    fontWeight="700"
                  >
                    D{idx}:{isOn ? '1' : '0'}
                  </text>
                </g>
              </g>
            );
          })}
        </>
      );
    }

    case 'CLK': {
      const isHigh = node.switchValue === 1;
      return (
        <>
          <rect
            x="4"
            y="4"
            width="64"
            height="32"
            rx="2"
            fill="#0E0D15"
            stroke={isHigh && simActive ? '#A78BFA' : stroke}
            strokeWidth="1.5"
          />
          <line
            x1="68"
            y1="20"
            x2="80"
            y2="20"
            stroke={isHigh && simActive ? '#A78BFA' : stroke}
            strokeWidth="1.5"
          />
          <polyline
            points="12,26 18,26 18,14 28,14 28,26 36,26"
            fill="none"
            stroke={isHigh && simActive ? '#A78BFA' : '#8A84A3'}
            strokeWidth="1.5"
          />
          <text
            x="52"
            y="24"
            textAnchor="middle"
            fill={isHigh && simActive ? '#A78BFA' : '#F0EEF6'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="10"
            fontWeight="700"
          >
            {simActive ? (isHigh ? '1' : '0') : 'CLK'}
          </text>
        </>
      );
    }

    case 'PROBE': {
      const val = node.state?.IN;
      const fill = ledFill(val, simActive);
      const isHigh = simActive && val === 1;
      const analogV = simActive ? node.analogState?.pinVoltages?.IN : undefined;
      const rightText =
        analogV !== undefined
          ? formatAnalogUnit(analogV, 'V')
          : node.label;
      return (
        <>
          <line x1="0" y1="20" x2="12" y2="20" stroke={isHigh ? '#A78BFA' : stroke} strokeWidth="1.5" />
          <rect
            x="12"
            y="4"
            width="64"
            height="32"
            rx="2"
            fill="#0E0D15"
            stroke={isHigh ? '#A78BFA' : val === 'X' && simActive ? '#F59E0B' : stroke}
            strokeWidth="1.5"
          />
          <rect
            x="19"
            y="11"
            width="18"
            height="18"
            rx="1"
            fill={fill}
            stroke={isHigh ? '#F0EEF6' : '#3B3558'}
            strokeWidth="1"
          />
          <text
            x="28"
            y="24"
            textAnchor="middle"
            fill={isHigh ? '#08070C' : '#F0EEF6'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="10"
            fontWeight="700"
          >
            {ledText(val, simActive)}
          </text>
          <text
            x="56"
            y="24"
            textAnchor="middle"
            fill={analogV !== undefined ? '#10B981' : '#F0EEF6'}
            fontFamily="JetBrains Mono, monospace"
            fontSize={analogV !== undefined ? '8.5' : '10'}
            fontWeight="600"
          >
            {rightText}
          </text>
        </>
      );
    }

    case 'LED_BAR4': {
      const pinIds = ['L0', 'L1', 'L2', 'L3'];
      const yOffsets = [20, 40, 80, 100];
      return (
        <>
          <rect x="12" y="6" width="62" height="108" rx="2" fill="#0E0D15" stroke={stroke} strokeWidth="1.5" />
          {yOffsets.map((py, idx) => {
            const pId = pinIds[idx];
            const val = node.state?.[pId];
            const isHigh = simActive && val === 1;
            return (
              <g key={pId}>
                <line
                  x1="0"
                  y1={py}
                  x2="12"
                  y2={py}
                  stroke={isHigh ? '#A78BFA' : stroke}
                  strokeWidth="1.5"
                />
                <rect
                  x="19"
                  y={py - 7}
                  width="48"
                  height="14"
                  rx="1"
                  fill={ledFill(val, simActive)}
                  stroke={isHigh ? '#F0EEF6' : '#3B3558'}
                  strokeWidth="1"
                />
                <text
                  x="43"
                  y={py + 3}
                  textAnchor="middle"
                  fill={isHigh ? '#08070C' : '#F0EEF6'}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="9"
                  fontWeight="700"
                >
                  {pId}:{ledText(val, simActive)}
                </text>
              </g>
            );
          })}
        </>
      );
    }

    case 'VCC':
      return (
        <>
          <line x1="20" y1="16" x2="60" y2="16" stroke="#A78BFA" strokeWidth="2" />
          <line x1="40" y1="16" x2="40" y2="40" stroke="#A78BFA" strokeWidth="1.5" />
          <text
            x="40"
            y="11"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="10"
            fontWeight="600"
          >
            VCC +5V
          </text>
        </>
      );

    case 'GND':
      return (
        <>
          <line x1="40" y1="0" x2="40" y2="22" stroke={stroke} strokeWidth="1.5" />
          <line x1="22" y1="22" x2="58" y2="22" stroke={stroke} strokeWidth="2" />
          <line x1="28" y1="28" x2="52" y2="28" stroke={stroke} strokeWidth="1.5" />
          <line x1="34" y1="34" x2="46" y2="34" stroke={stroke} strokeWidth="1.5" />
        </>
      );

    default:
      return (
        <rect
          x="8"
          y="8"
          width="64"
          height="64"
          rx="2"
          fill="#0E0D15"
          stroke={stroke}
          strokeWidth="1.5"
        />
      );
  }
}

export function GateSymbol({
  node,
  selected,
  simActive,
  requirePower,
  lowDetail = false,
  activeWireStart,
  hoveredPinId,
  onNodePointerDown,
  onPinClick,
  onPinHover,
  onToggleSwitch,
  onSetSwitchValue,
  onToggleDipBit,
  onToggleSevenSegPolarity,
  onToggleAnalogSwitch,
  timingViolation,
  hasErcContention = false,
  isOscillating = false,
  showFaults = false,
  onNodeDoubleClick,
  onPinContextMenu,
}: GateSymbolProps) {
  const spec = getComponentSpec(node.type);
  const { width, height } = getNodeDimensions(node);
  const cx = width / 2;
  const cy = height / 2;
  const stroke = selected ? '#A78BFA' : '#8A84A3';

  const hideCenterTag = new Set([
    'SWITCH',
    'PUSH_BTN',
    'DIP_SW4',
    'CLK',
    'PROBE',
    'LED_BAR4',
    'RGB_LED',
    'VCC',
    'GND',
    'PULL_UP',
    'PULL_DOWN',
  ]);

  const analogCustom =
    spec && isAnalogCategory(spec.category)
      ? renderAnalogSymbol({
          node,
          stroke,
          simActive,
          onToggleAnalogSwitch,
        })
      : null;

  const phase3Custom =
    !analogCustom && spec && !spec.packageType
      ? renderPhase3Block({
          node,
          spec,
          stroke,
          simActive,
          onToggleSevenSegPolarity,
        })
      : null;

  const showCenterTag =
    !spec?.packageType && !analogCustom && !phase3Custom && !hideCenterTag.has(node.type);

  if (lowDetail) {
    const hasHigh =
      simActive &&
      node.state !== undefined &&
      Object.values(node.state).some((v) => v === 1);
    const hasError =
      simActive &&
      node.state !== undefined &&
      Object.values(node.state).some((v) => v === 'X');
    const lodStroke = selected
      ? '#A78BFA'
      : isOscillating || hasError
        ? '#EF4444'
        : hasHigh
          ? '#10B981'
          : '#334155';

    return (
      <g
        transform={`translate(${node.x}, ${node.y})`}
        data-node-id={node.id}
        onPointerDown={(e) => onNodePointerDown(e, node.id)}
        className="cursor-move select-none"
      >
        <g transform={`rotate(${node.rotation} ${cx} ${cy})`}>
          <rect
            x="2"
            y="2"
            width={Math.max(16, width - 4)}
            height={Math.max(16, height - 4)}
            rx="2"
            fill="#0E0D15"
            stroke={lodStroke}
            strokeWidth={selected || hasHigh ? '2' : '1.5'}
          />
          <text
            x={cx}
            y={cy + 4}
            textAnchor="middle"
            fill={hasHigh ? '#A78BFA' : '#F0EEF6'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="11"
            fontWeight="700"
            pointerEvents="none"
          >
            {node.subCircuit ? node.subCircuit.name : (spec?.shortLabel ?? node.type)}
          </text>
        </g>
        {node.pins.map((pin) => {
          const localPos = rotateLocalPoint(
            pin.offsetX,
            pin.offsetY,
            width,
            height,
            node.rotation,
          );
          return (
            <rect
              key={pin.id}
              x={localPos.x - 2}
              y={localPos.y - 2}
              width="4"
              height="4"
              fill={
                simActive && node.state?.[pin.id] === 1
                  ? '#10B981'
                  : simActive && node.state?.[pin.id] === 'X'
                    ? '#EF4444'
                    : simActive && node.state?.[pin.id] === 'Z'
                      ? '#F59E0B'
                      : '#334155'
              }
              pointerEvents="none"
            />
          );
        })}
      </g>
    );
  }

  return (
    <g
      transform={`translate(${node.x}, ${node.y})`}
      data-node-id={node.id}
      onPointerDown={(e) => onNodePointerDown(e, node.id)}
      onDoubleClick={(e) => {
        if (onNodeDoubleClick) {
          e.stopPropagation();
          onNodeDoubleClick(node.id);
        }
      }}
      className="cursor-move select-none"
    >
      {/* Selection / ERC / Oscillation Loop Outline */}
      {(selected || hasErcContention || isOscillating) && (
        <rect
          x="-4"
          y="-4"
          width={width + 8}
          height={height + 8}
          rx="2"
          fill="none"
          stroke={isOscillating || hasErcContention ? '#EF4444' : '#A78BFA'}
          strokeWidth={isOscillating ? '2' : '1'}
          strokeDasharray={isOscillating ? undefined : '4 3'}
          pointerEvents="none"
        />
      )}
      {isOscillating && (
        <g transform={`translate(${cx}, -12)`} pointerEvents="none">
          <rect
            x="-38"
            y="-10"
            width="76"
            height="14"
            rx="2"
            fill="#12121C"
            stroke="#EF4444"
            strokeWidth="1"
          />
          <text
            x="0"
            y="0"
            textAnchor="middle"
            fill="#EF4444"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
            fontWeight="700"
          >
            OSC LOOP
          </text>
        </g>
      )}

      {/* RESEARCH Mode Inline Timing Violation Badge */}
      {timingViolation && (
        <g transform={`translate(${cx}, -12)`} pointerEvents="none">
          <rect
            x="-68"
            y="-10"
            width="136"
            height="16"
            rx="2"
            fill="#0E0D15"
            stroke="#EF4444"
            strokeWidth="1"
          />
          <text
            x="0"
            y="1"
            textAnchor="middle"
            fill="#EF4444"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="600"
          >
            {timingViolation.kind === 'setup' ? 'SETUP' : 'HOLD'} RACE ({timingViolation.marginNs}ns)
          </text>
        </g>
      )}

      {/* Rotated Symbol Geometry */}
      <g transform={`rotate(${node.rotation} ${cx} ${cy})`}>
        {spec?.packageType ? (
          <DipIcRenderer
            node={node}
            spec={spec}
            stroke={stroke}
            simActive={simActive}
            requirePower={requirePower}
          />
        ) : (
          analogCustom ??
          phase3Custom ??
          renderGateBody(
            node,
            stroke,
            simActive,
            onToggleSwitch,
            onSetSwitchValue,
            onToggleDipBit,
          )
        )}
        {showCenterTag && (
          <text
            x={node.type === 'NOT' || node.type === 'BUFFER' ? 33 : 40}
            y={
              node.type === 'NOT' || node.type === 'BUFFER'
                ? 23
                : height === 120
                  ? 63
                  : 43
            }
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9.5"
            fontWeight="600"
            pointerEvents="none"
          >
            {spec?.shortLabel ?? node.type}
          </text>
        )}
      </g>

      {/* Instance Label Below Component */}
      <text
        x={cx}
        y={height + 14}
        textAnchor="middle"
        fill={selected ? '#A78BFA' : '#8A84A3'}
        fontFamily="JetBrains Mono, monospace"
        fontSize="10"
        pointerEvents="none"
      >
        {node.label}
      </text>

      {/* Interactive Pins */}
      {node.pins.map((pin) => {
        const localPos = rotateLocalPoint(
          pin.offsetX,
          pin.offsetY,
          width,
          height,
          node.rotation,
        );
        const worldX = node.x + localPos.x;
        const worldY = node.y + localPos.y;
        const isSource =
          activeWireStart?.nodeId === node.id && activeWireStart?.pinId === pin.id;
        const isHovered = hoveredPinId === pin.id;
        const pinVal = node.state?.[pin.id];
        const pinFault = showFaults ? node.pinFaults?.[pin.id] : undefined;
        const isRightSide = localPos.x >= width / 2;

        return (
          <g
            key={pin.id}
            transform={`translate(${localPos.x}, ${localPos.y})`}
            className="cursor-crosshair"
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              onPinClick(node.id, pin.id);
            }}
            onContextMenu={(e) => {
              if (!onPinContextMenu) return;
              e.preventDefault();
              e.stopPropagation();
              onPinContextMenu({
                nodeId: node.id,
                pin,
                clientX: e.clientX,
                clientY: e.clientY,
              });
            }}
            onPointerEnter={() =>
              onPinHover({
                nodeId: node.id,
                pin,
                worldX,
                worldY,
              })
            }
            onPointerLeave={() => onPinHover(null)}
          >
            <rect x="-8" y="-8" width="16" height="16" fill="transparent" />
            {(isHovered || isSource) && (
              <rect
                x="-6"
                y="-6"
                width="12"
                height="12"
                rx="1"
                fill="none"
                stroke="#A78BFA"
                strokeWidth="1"
              />
            )}
            <rect
              x="-3"
              y="-3"
              width="6"
              height="6"
              fill={
                pinFault ||
                (timingViolation &&
                  (timingViolation.pinId === pin.id || timingViolation.clockPinId === pin.id))
                  ? '#EF4444'
                  : isSource || isHovered
                    ? '#A78BFA'
                    : simActive && pinVal === 1
                      ? '#10B981'
                      : simActive && pinVal === 'X'
                        ? '#EF4444'
                        : simActive && pinVal === 'Z'
                          ? '#F59E0B'
                          : '#12121C'
              }
              stroke={
                pinFault ||
                (timingViolation &&
                  (timingViolation.pinId === pin.id || timingViolation.clockPinId === pin.id))
                  ? '#EF4444'
                  : pinBorderColor(pinVal, simActive, isSource, isHovered)
              }
              strokeWidth="1"
            />
            {pinFault && (
              <g
                transform={`translate(${isRightSide ? 8 : -76}, -7)`}
                pointerEvents="none"
              >
                <rect
                  x="0"
                  y="0"
                  width="68"
                  height="13"
                  rx="2"
                  fill="#0E0D15"
                  stroke="#EF4444"
                  strokeWidth="1"
                />
                <text
                  x="34"
                  y="9"
                  textAnchor="middle"
                  fill="#EF4444"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="7.5"
                  fontWeight="700"
                >
                  FAULT: {pinFault === 'SA0' ? 'S-A-0' : pinFault === 'SA1' ? 'S-A-1' : 'OPEN'}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
