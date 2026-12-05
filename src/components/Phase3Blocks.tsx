import type { CircuitNode, LogicValue } from '../types/circuit';
import { getNodeDimensions, type ComponentSpec } from '../data/components';

interface Phase3BlockProps {
  node: CircuitNode;
  spec: ComponentSpec;
  stroke: string;
  simActive: boolean;
  onToggleSevenSegPolarity: (nodeId: string) => void;
}

function isSegmentLit(val: LogicValue | undefined, activeLow: boolean, simActive: boolean): boolean {
  if (!simActive || val === undefined) return false;
  return activeLow ? val === 0 : val === 1;
}

function segFill(lit: boolean): string {
  return lit ? '#A78BFA' : '#1E1B2E';
}

export function renderPhase3Block({
  node,
  spec,
  stroke,
  simActive,
  onToggleSevenSegPolarity,
}: Phase3BlockProps) {
  const states = node.state ?? {};

  switch (node.type) {
    case 'SR_LATCH':
    case 'D_FF':
    case 'JK_FF':
    case 'T_FF': {
      const w = spec.width;
      const h = spec.height;
      const qVal = states.Q;
      const isQHigh = simActive && qVal === 1;

      return (
        <>
          <rect
            x="10"
            y="8"
            width={w - 20}
            height={h - 16}
            rx="2"
            fill="#0E0D15"
            stroke={isQHigh ? '#A78BFA' : stroke}
            strokeWidth="1.5"
          />
          {node.pins.map((pin) => {
            const isLeft = pin.offsetX === 0;
            const isRight = pin.offsetX === w;
            const isTop = pin.offsetY === 0;
            const isBottom = pin.offsetY === h;
            const val = states[pin.id];
            const pinStroke = simActive && val === 1 ? '#A78BFA' : stroke;

            return (
              <g key={pin.id}>
                {isLeft && (
                  <>
                    <line x1="0" y1={pin.offsetY} x2="10" y2={pin.offsetY} stroke={pinStroke} strokeWidth="1.5" />
                    {pin.id === 'CLK' && (
                      <polyline
                        points={`10,${pin.offsetY - 4} 16,${pin.offsetY} 10,${pin.offsetY + 4}`}
                        fill="none"
                        stroke="#A78BFA"
                        strokeWidth="1.2"
                      />
                    )}
                    <text
                      x={pin.id === 'CLK' ? 20 : 14}
                      y={pin.offsetY + 3}
                      fill="#F0EEF6"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8.5"
                      fontWeight="600"
                    >
                      {pin.label}
                    </text>
                  </>
                )}
                {isRight && (
                  <>
                    <line x1={w - 10} y1={pin.offsetY} x2={w} y2={pin.offsetY} stroke={pinStroke} strokeWidth="1.5" />
                    <text
                      x={w - 14}
                      y={pin.offsetY + 3}
                      textAnchor="end"
                      fill={simActive && val === 1 ? '#A78BFA' : '#F0EEF6'}
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8.5"
                      fontWeight="600"
                    >
                      {pin.label}
                    </text>
                  </>
                )}
                {isTop && (
                  <>
                    <line x1={pin.offsetX} y1="0" x2={pin.offsetX} y2="8" stroke={pinStroke} strokeWidth="1.5" />
                    <text
                      x={pin.offsetX}
                      y="18"
                      textAnchor="middle"
                      fill="#8A84A3"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8"
                      fontWeight="600"
                    >
                      {pin.label}
                    </text>
                  </>
                )}
                {isBottom && (
                  <>
                    <line x1={pin.offsetX} y1={h - 8} x2={pin.offsetX} y2={h} stroke={pinStroke} strokeWidth="1.5" />
                    <text
                      x={pin.offsetX}
                      y={h - 12}
                      textAnchor="middle"
                      fill="#8A84A3"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8"
                      fontWeight="600"
                    >
                      {pin.label}
                    </text>
                  </>
                )}
              </g>
            );
          })}
          <text
            x={w / 2}
            y={h / 2 + 3}
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            fontWeight="700"
          >
            {spec.shortLabel}
          </text>
        </>
      );
    }

    case 'RGB_LED': {
      const w = spec.width;
      const h = spec.height;
      const red = simActive && states.R === 1;
      const green = simActive && states.G === 1;
      const blue = simActive && states.B === 1;
      return (
        <>
          <rect x="14" y="8" width={w - 28} height={h - 16} rx="2" fill="#0E0D15" stroke={stroke} strokeWidth="1.5" />
          <circle cx={w - 40} cy={32} r="11" fill={red ? '#EF4444' : '#2E2A42'} stroke="#3B3558" />
          <circle cx={w - 40} cy={52} r="11" fill={green ? '#22C55E' : '#2E2A42'} stroke="#3B3558" />
          <circle cx={w - 40} cy={72} r="11" fill={blue ? '#38BDF8' : '#2E2A42'} stroke="#3B3558" />
          {node.pins.map((pin) => (
            <g key={pin.id}>
              <line x1="0" y1={pin.offsetY} x2="14" y2={pin.offsetY} stroke={states[pin.id] === 1 ? '#A78BFA' : stroke} strokeWidth="1.5" />
              <text x="18" y={pin.offsetY + 3} fill="#8A84A3" fontFamily="JetBrains Mono, monospace" fontSize="8" fontWeight="600">
                {pin.label}
              </text>
            </g>
          ))}
        </>
      );
    }

    case 'MUX_4X1':
    case 'DEMUX_1X4':
    case 'DEMUX_1X8': {
      const w = spec.width;
      const h = spec.height;
      return (
        <>
          <rect
            x="14"
            y="8"
            width={w - 28}
            height={h - 16}
            rx="2"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {node.pins.map((pin) => {
            const isLeft = pin.offsetX === 0;
            const isRight = pin.offsetX === w;
            const isBottom = pin.offsetY === h;
            const val = states[pin.id];
            const pinStroke = simActive && val === 1 ? '#A78BFA' : stroke;

            return (
              <g key={pin.id}>
                {isLeft && (
                  <>
                    <line x1="0" y1={pin.offsetY} x2="14" y2={pin.offsetY} stroke={pinStroke} strokeWidth="1.5" />
                    <text
                      x="19"
                      y={pin.offsetY + 3}
                      fill="#F0EEF6"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8.5"
                    >
                      {pin.label}
                    </text>
                  </>
                )}
                {isRight && (
                  <>
                    <line x1={w - 14} y1={pin.offsetY} x2={w} y2={pin.offsetY} stroke={pinStroke} strokeWidth="1.5" />
                    <text
                      x={w - 19}
                      y={pin.offsetY + 3}
                      textAnchor="end"
                      fill={simActive && val === 1 ? '#A78BFA' : '#F0EEF6'}
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8.5"
                    >
                      {pin.label}
                    </text>
                  </>
                )}
                {isBottom && (
                  <>
                    <line x1={pin.offsetX} y1={h - 8} x2={pin.offsetX} y2={h} stroke={pinStroke} strokeWidth="1.5" />
                    <text
                      x={pin.offsetX}
                      y={h - 12}
                      textAnchor="middle"
                      fill="#8A84A3"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8"
                    >
                      {pin.label}
                    </text>
                  </>
                )}
              </g>
            );
          })}
          <text
            x={w / 2}
            y={h / 2 + 3}
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="10"
            fontWeight="700"
          >
            {spec.shortLabel}
          </text>
        </>
      );
    }

    case 'SEVEN_SEG': {
      const activeLow = (node.internalState?.polarity ?? 0) === 0;
      const segs = {
        a: isSegmentLit(states.a, activeLow, simActive),
        b: isSegmentLit(states.b, activeLow, simActive),
        c: isSegmentLit(states.c, activeLow, simActive),
        d: isSegmentLit(states.d, activeLow, simActive),
        e: isSegmentLit(states.e, activeLow, simActive),
        f: isSegmentLit(states.f, activeLow, simActive),
        g: isSegmentLit(states.g, activeLow, simActive),
      };

      return (
        <>
          {node.pins.map((pin) => {
            const lit = isSegmentLit(states[pin.id], activeLow, simActive);
            return (
              <g key={pin.id}>
                <line
                  x1="0"
                  y1={pin.offsetY}
                  x2="16"
                  y2={pin.offsetY}
                  stroke={lit ? '#A78BFA' : stroke}
                  strokeWidth="1.5"
                />
                <text
                  x="22"
                  y={pin.offsetY + 3}
                  fill={lit ? '#A78BFA' : '#8A84A3'}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8.5"
                  fontWeight="600"
                >
                  {pin.label}
                </text>
              </g>
            );
          })}
          <rect
            x="16"
            y="8"
            width="96"
            height="144"
            rx="2"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />

          {/* 7-Segment Geometry */}
          <g transform="translate(46, 26)">
            {/* a (top horizontal) */}
            <polygon points="8,0 44,0 40,6 12,6" fill={segFill(segs.a)} />
            {/* b (top-right vertical) */}
            <polygon points="46,2 52,6 52,42 46,46 42,42 42,6" fill={segFill(segs.b)} />
            {/* c (bottom-right vertical) */}
            <polygon points="46,50 52,54 52,90 46,94 42,90 42,54" fill={segFill(segs.c)} />
            {/* d (bottom horizontal) */}
            <polygon points="12,90 40,90 44,96 8,96" fill={segFill(segs.d)} />
            {/* e (bottom-left vertical) */}
            <polygon points="6,50 10,54 10,90 6,94 0,90 0,54" fill={segFill(segs.e)} />
            {/* f (top-left vertical) */}
            <polygon points="6,2 10,6 10,42 6,46 0,42 0,6" fill={segFill(segs.f)} />
            {/* g (middle horizontal) */}
            <polygon points="10,45 42,45 45,48 42,51 10,51 7,48" fill={segFill(segs.g)} />
          </g>

          {/* Clickable CA / CC Polarity Toggle */}
          <g
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSevenSegPolarity(node.id);
            }}
            className="cursor-pointer"
          >
            <rect
              x="36"
              y="130"
              width="68"
              height="16"
              rx="1"
              fill="#08070C"
              stroke="#3B3558"
              strokeWidth="1"
            />
            <text
              x="70"
              y="141"
              textAnchor="middle"
              fill="#A78BFA"
              fontFamily="JetBrains Mono, monospace"
              fontSize="8"
              fontWeight="600"
            >
              {activeLow ? 'CA (LOW=ON)' : 'CC (HI=ON)'}
            </text>
          </g>
        </>
      );
    }

    case 'HEX_DISP4': {
      const bits: [LogicValue, LogicValue, LogicValue, LogicValue] = [
        states.D3 ?? 'Z',
        states.D2 ?? 'Z',
        states.D1 ?? 'Z',
        states.D0 ?? 'Z',
      ];
      const allBinary = bits.every((b) => b === 0 || b === 1);
      const val = allBinary
        ? ((bits[0] as number) << 3) |
          ((bits[1] as number) << 2) |
          ((bits[2] as number) << 1) |
          (bits[3] as number)
        : null;

      return (
        <>
          {['D3', 'D2', 'D1', 'D0'].map((pinId, idx) => {
            const y = [20, 40, 80, 100][idx];
            const b = bits[idx];
            return (
              <g key={pinId}>
                <line
                  x1="0"
                  y1={y}
                  x2="16"
                  y2={y}
                  stroke={simActive && b === 1 ? '#A78BFA' : stroke}
                  strokeWidth="1.5"
                />
                <text x="20" y={y + 3} fill="#8A84A3" fontFamily="JetBrains Mono, monospace" fontSize="8">
                  {pinId}
                </text>
              </g>
            );
          })}
          <line x1="60" y1="112" x2="60" y2="120" stroke="#A78BFA" strokeWidth="2" />
          <rect x="16" y="8" width="96" height="104" rx="2" fill="#0E0D15" stroke={stroke} strokeWidth="1.5" />
          <text
            x="68"
            y="62"
            textAnchor="middle"
            fill={simActive && val !== null ? '#A78BFA' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="32"
            fontWeight="700"
          >
            {simActive ? (val !== null ? val.toString(16).toUpperCase() : '?') : '-'}
          </text>
          <text
            x="68"
            y="88"
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="10"
            fontWeight="600"
          >
            {simActive && val !== null ? `DEC: ${val}` : 'HEX / DEC'}
          </text>
          <text x="60" y="106" textAnchor="middle" fill="#8A84A3" fontFamily="JetBrains Mono, monospace" fontSize="7.5">
            BUS4
          </text>
        </>
      );
    }

    case 'BUS_COMBINE4':
    case 'BUS_SPLIT4': {
      const isComb = node.type === 'BUS_COMBINE4';
      const busTuple = isComb
        ? node.busState?.BUS
        : ([
            states.B3 ?? 'Z',
            states.B2 ?? 'Z',
            states.B1 ?? 'Z',
            states.B0 ?? 'Z',
          ] as [LogicValue, LogicValue, LogicValue, LogicValue]);

      const yOffsets = [20, 40, 80, 100];
      return (
        <>
          <rect x="16" y="8" width="48" height="104" rx="2" fill="#0E0D15" stroke={stroke} strokeWidth="1.5" />
          {/* 4-bit lines */}
          {yOffsets.map((py, idx) => {
            const pId = `B${3 - idx}`;
            const bitVal = busTuple?.[idx] ?? states[pId];
            const bitStroke = simActive && bitVal === 1 ? '#A78BFA' : stroke;
            return (
              <g key={pId}>
                <line
                  x1={isComb ? 0 : 64}
                  y1={py}
                  x2={isComb ? 16 : 80}
                  y2={py}
                  stroke={bitStroke}
                  strokeWidth="1.5"
                />
                <text
                  x={isComb ? 20 : 60}
                  y={py + 3}
                  textAnchor={isComb ? 'start' : 'end'}
                  fill="#F0EEF6"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8"
                >
                  {pId}
                </text>
              </g>
            );
          })}
          {/* Thick Bus Line */}
          <line
            x1={isComb ? 64 : 0}
            y1="60"
            x2={isComb ? 80 : 16}
            y2="60"
            stroke="#A78BFA"
            strokeWidth="3"
          />
          <text
            x="40"
            y="58"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            BUS4
          </text>
          <text
            x="40"
            y="70"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
          >
            {simActive && busTuple ? busTuple.join('') : '4-BIT'}
          </text>
        </>
      );
    }

    case 'SUB_CIRCUIT': {
      const { width: w, height: h } = getNodeDimensions(node);
      const innerCount = node.subCircuit?.nodes.length ?? 0;
      const title = (node.subCircuit?.name ?? node.label).slice(0, 14);
      return (
        <>
          <rect
            x="16"
            y="8"
            width={w - 32}
            height={h - 16}
            rx="2"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <line
            x1="16"
            y1="26"
            x2={w - 16}
            y2="26"
            stroke="#231F35"
            strokeWidth="1"
          />
          <text
            x={w / 2}
            y="20"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            IC:{title} ({innerCount})
          </text>
          {node.pins.map((pin) => {
            const isLeft = pin.offsetX === 0;
            const val = states[pin.id];
            const leadColor = simActive && val === 1 ? '#A78BFA' : stroke;
            return (
              <g key={pin.id}>
                <line
                  x1={isLeft ? 0 : w - 16}
                  y1={pin.offsetY}
                  x2={isLeft ? 16 : w}
                  y2={pin.offsetY}
                  stroke={leadColor}
                  strokeWidth="1.5"
                />
                <text
                  x={isLeft ? 21 : w - 21}
                  y={pin.offsetY + 3}
                  textAnchor={isLeft ? 'start' : 'end'}
                  fill={simActive && val === 1 ? '#F0EEF6' : '#8A84A3'}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8.5"
                  fontWeight="600"
                >
                  {pin.label}
                </text>
              </g>
            );
          })}
        </>
      );
    }

    case 'ROM_LUT':
    case 'RAM_LUT': {
      const w = spec.width;
      const h = spec.height;
      const isRam = node.type === 'RAM_LUT';
      const cfg = isRam
        ? (node.ramConfig ?? { addressBits: 4 as const, dataBits: 4 as const, table: [] })
        : (node.romConfig ?? { addressBits: 4 as const, dataBits: 4 as const, table: [] });
      const depth = 1 << cfg.addressBits;
      let wordVal = 0;
      for (let b = 0; b < cfg.dataBits; b++) {
        if (states[`${isRam ? 'DO' : 'D'}${b}`] === 1) wordVal |= 1 << b;
      }
      const hexDigits = cfg.dataBits === 4 ? 1 : 2;
      const hexReadout = `0x${wordVal.toString(16).toUpperCase().padStart(hexDigits, '0')}`;

      return (
        <>
          <rect
            x="16"
            y="8"
            width={w - 32}
            height={h - 16}
            rx="2"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <rect
            x="24"
            y="26"
            width={w - 48}
            height="34"
            rx="2"
            fill="#181624"
            stroke="#231F35"
            strokeWidth="1"
          />
          <text
            x={w / 2}
            y="20"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            {isRam ? 'RAM' : 'ROM'} {depth}x{cfg.dataBits}
          </text>
          <text
            x={w / 2}
            y="47"
            textAnchor="middle"
            fill={simActive ? '#A78BFA' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="12"
            fontWeight="700"
          >
            {simActive ? hexReadout : 'LUT'}
          </text>
          {node.pins.map((pin) => {
            const isLeft = pin.offsetX === 0;
            const idx = Number(pin.id.slice(1));
            const pinActive = isLeft ? idx < cfg.addressBits : idx < cfg.dataBits;
            const val = states[pin.id];
            const leadColor = !pinActive
              ? '#231F35'
              : simActive && val === 1
                ? '#A78BFA'
                : stroke;
            return (
              <g key={pin.id}>
                <line
                  x1={isLeft ? 0 : w - 16}
                  y1={pin.offsetY}
                  x2={isLeft ? 16 : w}
                  y2={pin.offsetY}
                  stroke={leadColor}
                  strokeWidth="1.5"
                />
                <text
                  x={isLeft ? 20 : w - 20}
                  y={pin.offsetY + 3}
                  textAnchor={isLeft ? 'start' : 'end'}
                  fill={
                    !pinActive
                      ? '#3B3558'
                      : simActive && val === 1
                        ? '#F0EEF6'
                        : '#8A84A3'
                  }
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8"
                  fontWeight="600"
                >
                  {pin.label}
                </text>
              </g>
            );
          })}
        </>
      );
    }

    default:
      return null;
  }
}
