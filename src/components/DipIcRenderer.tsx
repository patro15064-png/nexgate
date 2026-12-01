import type { CircuitNode } from '../types/circuit';
import type { ComponentSpec } from '../data/components';
import { isIcNodePowered } from '../engine/icEvaluator';

interface DipIcRendererProps {
  node: CircuitNode;
  spec: ComponentSpec;
  stroke: string;
  simActive: boolean;
  requirePower: boolean;
}

export function DipIcRenderer({
  node,
  spec,
  stroke,
  simActive,
  requirePower,
}: DipIcRendererProps) {
  const width = spec.width;
  const height = spec.height;
  const bodyTop = 14;
  const bodyHeight = height - 28; // 92px tall IC package, 14px pin legs top & bottom
  const bodyMidY = height / 2;
  const totalPins = node.pins.length;
  const half = totalPins / 2;

  const states = node.state ?? {};
  const powered = isIcNodePowered(node, states, requirePower);

  const badgeText = requirePower
    ? simActive
      ? powered
        ? 'PWR OK'
        : 'NO PWR'
      : 'REQ VCC/GND'
    : 'AUTO PWR';

  const badgeColor =
    requirePower && simActive && !powered
      ? '#F59E0B'
      : requirePower && simActive && powered
        ? '#A78BFA'
        : '#8A84A3';

  return (
    <g>
      {/* Pin Legs & Internal Silkscreen Pin Labels */}
      {node.pins.map((pin) => {
        const pinNum = pin.pinNumber ?? 0;
        const isBottom = pinNum > 0 && pinNum <= half;
        const x = pin.offsetX;
        const legY = isBottom ? bodyTop + bodyHeight : 0;
        const val = states[pin.id];
        const isHigh = simActive && val === 1;
        const isX = simActive && val === 'X';
        const legStroke = isX ? '#F59E0B' : isHigh ? '#A78BFA' : '#3B3558';

        return (
          <g key={pin.id}>
            <rect
              x={x - 6}
              y={legY}
              width="12"
              height="14"
              fill="#0E0D15"
              stroke={legStroke}
              strokeWidth="1"
            />
            {/* Pin Number Outside/On Leg */}
            <text
              x={x}
              y={isBottom ? bodyTop + bodyHeight + 11 : 10}
              textAnchor="middle"
              fill={isHigh ? '#A78BFA' : '#8A84A3'}
              fontFamily="JetBrains Mono, monospace"
              fontSize="8.5"
              fontWeight="600"
            >
              {pinNum}
            </text>
            {/* Internal Signal Label */}
            <text
              x={x}
              y={isBottom ? bodyTop + bodyHeight - 6 : bodyTop + 13}
              textAnchor="middle"
              fill={
                pin.id === 'VCC'
                  ? '#A78BFA'
                  : pin.id === 'GND'
                    ? '#8A84A3'
                    : isHigh
                      ? '#A78BFA'
                      : '#F0EEF6'
              }
              fontFamily="JetBrains Mono, monospace"
              fontSize="8.5"
              fontWeight="600"
            >
              {pin.label}
            </text>
          </g>
        );
      })}

      {/* IC Package Body */}
      <rect
        x="0"
        y={bodyTop}
        width={width}
        height={bodyHeight}
        rx="2"
        fill="#0E0D15"
        stroke={requirePower && simActive && !powered ? '#F59E0B' : stroke}
        strokeWidth="1.5"
      />

      {/* Pin 1 Orientation Notch (Left Edge) */}
      <path
        d={`M 0 ${bodyMidY - 12} A 12 12 0 0 1 0 ${bodyMidY + 12}`}
        fill="#08070C"
        stroke={stroke}
        strokeWidth="1.5"
      />

      {/* Pin 1 Marker Dot */}
      <circle cx="12" cy={bodyTop + bodyHeight - 16} r="2.5" fill="#A78BFA" />

      {/* IC Part Number & Description Silkscreen */}
      <text
        x={width / 2}
        y={bodyMidY - 3}
        textAnchor="middle"
        fill="#F0EEF6"
        fontFamily="JetBrains Mono, monospace"
        fontSize="13"
        fontWeight="700"
      >
        {spec.shortLabel}
      </text>
      <text
        x={width / 2}
        y={bodyMidY + 10}
        textAnchor="middle"
        fill="#8A84A3"
        fontFamily="JetBrains Mono, monospace"
        fontSize="8.5"
      >
        {spec.packageType} • {totalPins}-PIN TTL
      </text>

      {/* Optional Require VCC/GND Badge */}
      <g transform={`translate(${width - 82}, ${bodyMidY - 9})`}>
        <rect
          x="0"
          y="0"
          width="74"
          height="16"
          rx="1"
          fill="#08070C"
          stroke={badgeColor}
          strokeWidth="1"
        />
        <text
          x="37"
          y="11"
          textAnchor="middle"
          fill={badgeColor}
          fontFamily="JetBrains Mono, monospace"
          fontSize="8"
          fontWeight="600"
        >
          {badgeText}
        </text>
      </g>
    </g>
  );
}
