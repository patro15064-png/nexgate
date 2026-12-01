import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CircuitNode, PinDefinition } from '../types/circuit';
import { getComponentSpec, rotateLocalPoint } from '../data/components';

export interface HoveredPinInfo {
  nodeId: string;
  pin: PinDefinition;
  worldX: number;
  worldY: number;
}

interface GateSymbolProps {
  node: CircuitNode;
  selected: boolean;
  activeWireStart: { nodeId: string; pinId: string } | null;
  hoveredPinId: string | null;
  onNodePointerDown: (e: ReactPointerEvent<SVGGElement>, nodeId: string) => void;
  onPinClick: (nodeId: string, pinId: string) => void;
  onPinHover: (info: HoveredPinInfo | null) => void;
}

function renderGateBody(node: CircuitNode, stroke: string) {
  switch (node.type) {
    case 'AND':
    case 'NAND':
      return (
        <>
          <line x1="0" y1="20" x2="16" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="16" y2="60" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 16 12 H 40 C 56 12 64 24 64 40 C 64 56 56 68 40 68 H 16 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {node.type === 'NAND' ? (
            <>
              <circle cx="69" cy="40" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="73.5" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="64" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );

    case 'OR':
    case 'NOR':
      return (
        <>
          <line x1="0" y1="20" x2="21" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="21" y2="60" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 14 12 H 34 C 50 12 60 26 65 40 C 60 54 50 68 34 68 H 14 C 23 50 23 30 14 12 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {node.type === 'NOR' ? (
            <>
              <circle cx="70" cy="40" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="74.5" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="65" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );

    case 'XOR':
    case 'XNOR':
      return (
        <>
          <line x1="0" y1="20" x2="18" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="18" y2="60" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 10 12 C 19 30 19 50 10 68"
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path
            d="M 18 12 H 36 C 51 12 60 26 65 40 C 60 54 51 68 36 68 H 18 C 27 50 27 30 18 12 Z"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          {node.type === 'XNOR' ? (
            <>
              <circle cx="70" cy="40" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
              <line x1="74.5" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="65" y1="40" x2="80" y2="40" stroke={stroke} strokeWidth="1.5" />
          )}
        </>
      );

    case 'NOT':
      return (
        <>
          <line x1="0" y1="20" x2="18" y2="20" stroke={stroke} strokeWidth="1.5" />
          <polygon
            points="18,4 18,36 56,20"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <circle cx="61" cy="20" r="4.5" fill="#08070C" stroke={stroke} strokeWidth="1.5" />
          <line x1="65.5" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
        </>
      );

    case 'SWITCH':
      return (
        <>
          <rect
            x="4"
            y="4"
            width="64"
            height="32"
            rx="2"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <line x1="68" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <text
            x="36"
            y="24"
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="11"
            fontWeight="600"
          >
            {node.label}
          </text>
        </>
      );

    case 'PROBE':
      return (
        <>
          <line x1="0" y1="20" x2="12" y2="20" stroke={stroke} strokeWidth="1.5" />
          <rect
            x="12"
            y="4"
            width="64"
            height="32"
            rx="2"
            fill="#0E0D15"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <rect x="20" y="13" width="14" height="14" rx="1" fill="#2E2A42" stroke="#3B3558" strokeWidth="1" />
          <text
            x="54"
            y="24"
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="11"
            fontWeight="600"
          >
            {node.label}
          </text>
        </>
      );

    case 'VCC':
      return (
        <>
          <line x1="20" y1="16" x2="60" y2="16" stroke="#A78BFA" strokeWidth="2" />
          <line x1="40" y1="16" x2="40" y2="40" stroke={stroke} strokeWidth="1.5" />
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
  activeWireStart,
  hoveredPinId,
  onNodePointerDown,
  onPinClick,
  onPinHover,
}: GateSymbolProps) {
  const spec = getComponentSpec(node.type);
  const width = spec?.width ?? 80;
  const height = spec?.height ?? 80;
  const cx = width / 2;
  const cy = height / 2;
  const stroke = selected ? '#A78BFA' : '#8A84A3';
  const showCenterTag =
    node.type !== 'SWITCH' &&
    node.type !== 'PROBE' &&
    node.type !== 'VCC' &&
    node.type !== 'GND';

  return (
    <g
      transform={`translate(${node.x}, ${node.y})`}
      data-node-id={node.id}
      onPointerDown={(e) => onNodePointerDown(e, node.id)}
      className="cursor-move select-none"
    >
      {/* Selection Outline */}
      {selected && (
        <rect
          x="-4"
          y="-4"
          width={width + 8}
          height={height + 8}
          rx="2"
          fill="none"
          stroke="#A78BFA"
          strokeWidth="1"
          strokeDasharray="4 3"
          pointerEvents="none"
        />
      )}

      {/* Rotated Symbol Geometry */}
      <g transform={`rotate(${node.rotation} ${cx} ${cy})`}>
        {renderGateBody(node, stroke)}
        {showCenterTag && (
          <text
            x={node.type === 'NOT' ? 33 : 40}
            y={node.type === 'NOT' ? 23 : 43}
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="10"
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

      {/* Interactive Pins (rendered in world-aligned positions on 20px grid) */}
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
              fill={isSource || isHovered ? '#A78BFA' : '#0E0D15'}
              stroke={isSource || isHovered ? '#F0EEF6' : '#8A84A3'}
              strokeWidth="1"
            />
          </g>
        );
      })}
    </g>
  );
}
