import type { CircuitNode } from '../types/circuit';
import { getComponentSpec } from '../data/components';

export function formatAnalogUnit(val: number, unit: string): string {
  if (!Number.isFinite(val)) return `0${unit}`;
  const abs = Math.abs(val);
  if (abs === 0) return `0${unit}`;
  if (abs >= 1e6) return `${(val / 1e6).toPrecision(3)}M${unit}`;
  if (abs >= 1e3) return `${(val / 1e3).toPrecision(3)}k${unit}`;
  if (abs >= 1) return `${val.toPrecision(3)}${unit}`;
  if (abs >= 1e-3) return `${(val * 1e3).toPrecision(3)}m${unit}`;
  if (abs >= 1e-6) return `${(val * 1e6).toPrecision(3)}µ${unit}`;
  if (abs >= 1e-9) return `${(val * 1e9).toPrecision(3)}n${unit}`;
  return `${(val * 1e12).toPrecision(3)}p${unit}`;
}

function pNum(node: CircuitNode, key: string, fallback: number): number {
  const v = node.analogParams?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const p = Number(v);
    if (Number.isFinite(p)) return p;
  }
  return fallback;
}

export function renderAnalogSymbol(params: {
  node: CircuitNode;
  stroke: string;
  simActive: boolean;
  onToggleAnalogSwitch?: (nodeId: string) => void;
}) {
  const { node, stroke, simActive, onToggleAnalogSwitch } = params;
  const spec = getComponentSpec(node.type);
  const tel = node.analogState;
  const activeStroke = simActive ? '#A78BFA' : stroke;

  switch (node.type) {
    case 'DC_V_SOURCE': {
      const v = pNum(node, 'voltage', 5);
      return (
        <>
          <line x1="40" y1="0" x2="40" y2="18" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="40" y1="62" x2="40" y2="80" stroke={stroke} strokeWidth="1.5" />
          <circle cx="40" cy="40" r="22" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="35" y1="30" x2="45" y2="30" stroke="#10B981" strokeWidth="1.5" />
          <line x1="40" y1="25" x2="40" y2="35" stroke="#10B981" strokeWidth="1.5" />
          <line x1="35" y1="51" x2="45" y2="51" stroke="#8A84A3" strokeWidth="1.5" />
          <text
            x="40"
            y="43"
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            {formatAnalogUnit(v, 'V')}
          </text>
        </>
      );
    }

    case 'DC_I_SOURCE': {
      const cur = pNum(node, 'current', 0.01);
      return (
        <>
          <line x1="40" y1="0" x2="40" y2="18" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="40" y1="62" x2="40" y2="80" stroke={stroke} strokeWidth="1.5" />
          <circle cx="40" cy="40" r="22" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="40" y1="53" x2="40" y2="27" stroke="#38BDF8" strokeWidth="1.5" />
          <polyline points="35,34 40,27 45,34" fill="none" stroke="#38BDF8" strokeWidth="1.5" />
          <text
            x="40"
            y="60"
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="7.5"
            fontWeight="600"
          >
            {formatAnalogUnit(cur, 'A')}
          </text>
        </>
      );
    }

    case 'AC_FUNC_GEN': {
      const amp = pNum(node, 'amplitude', 5);
      const freq = pNum(node, 'freqHz', 1000);
      const wf = String(node.analogParams?.waveform ?? 'sine');
      const wavePath =
        wf === 'square' || wf === 'pulse'
          ? 'M 25 42 H 31 V 34 H 41 V 46 H 49 V 42 H 55'
          : wf === 'triangle'
            ? 'M 25 40 L 33 32 L 47 48 L 55 40'
            : 'M 25 40 Q 32.5 28 40 40 T 55 40';
      return (
        <>
          <line x1="40" y1="0" x2="40" y2="18" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="40" y1="62" x2="40" y2="80" stroke={stroke} strokeWidth="1.5" />
          <circle cx="40" cy="40" r="22" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <path d={wavePath} fill="none" stroke="#A78BFA" strokeWidth="1.6" />
          <text
            x="40"
            y="56"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="7.2"
          >
            {formatAnalogUnit(freq, 'Hz')} {amp}V
          </text>
        </>
      );
    }

    case 'VDD_RAIL': {
      const v = pNum(node, 'railVoltage', 12);
      return (
        <>
          <line x1="20" y1="18" x2="60" y2="18" stroke="#A78BFA" strokeWidth="2" />
          <line x1="40" y1="18" x2="40" y2="40" stroke="#A78BFA" strokeWidth="1.5" />
          <text
            x="40"
            y="12"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9.5"
            fontWeight="700"
          >
            VDD {v >= 0 ? `+${v}` : v}V
          </text>
        </>
      );
    }

    case 'VEE_RAIL': {
      const v = pNum(node, 'railVoltage', -12);
      return (
        <>
          <line x1="40" y1="0" x2="40" y2="22" stroke="#38BDF8" strokeWidth="1.5" />
          <line x1="20" y1="22" x2="60" y2="22" stroke="#38BDF8" strokeWidth="2" />
          <text
            x="40"
            y="35"
            textAnchor="middle"
            fill="#38BDF8"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9.5"
            fontWeight="700"
          >
            VEE {v}V
          </text>
        </>
      );
    }

    case 'VCVS':
    case 'VCCS':
    case 'CCVS':
    case 'CCCS': {
      const isVoltOut = node.type === 'VCVS' || node.type === 'CCVS';
      const val =
        node.type === 'VCCS'
          ? `${formatAnalogUnit(pNum(node, 'gm', 0.01), 'S')}`
          : node.type === 'CCVS'
            ? `${formatAnalogUnit(pNum(node, 'rm', 1000), 'Ω')}`
            : `×${pNum(node, 'gain', 2)}`;
      return (
        <>
          <line x1="0" y1="20" x2="22" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="22" y2="60" stroke={stroke} strokeWidth="1.5" />
          <line x1="78" y1="20" x2="100" y2="20" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="78" y1="60" x2="100" y2="60" stroke={stroke} strokeWidth="1.5" />
          <polygon
            points="50,10 82,40 50,70 18,40"
            fill="#0E0D15"
            stroke={activeStroke}
            strokeWidth="1.5"
          />
          <text
            x="50"
            y="37"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            {node.type}
          </text>
          <text
            x="50"
            y="49"
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
          >
            {isVoltOut ? 'V=' : 'I='}{val}
          </text>
        </>
      );
    }

    case 'RESISTOR': {
      const r = pNum(node, 'resistance', 1000);
      return (
        <>
          <line x1="0" y1="20" x2="16" y2="20" stroke={stroke} strokeWidth="1.5" />
          <polyline
            points="16,20 21,12 29,28 37,12 45,28 53,12 60,28 64,20"
            fill="none"
            stroke={activeStroke}
            strokeWidth="1.5"
          />
          <line x1="64" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <text
            x="40"
            y="9"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
          >
            {formatAnalogUnit(r, 'Ω')}
          </text>
        </>
      );
    }

    case 'POTENTIOMETER': {
      const r = pNum(node, 'resistance', 10000);
      const wiper = Math.max(0.01, Math.min(0.99, pNum(node, 'wiper', 0.5)));
      const wy = 20 + wiper * 40;
      return (
        <>
          <line x1="0" y1="20" x2="24" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="24" y2="60" stroke={stroke} strokeWidth="1.5" />
          <polyline
            points="24,20 32,24 18,31 32,38 18,45 32,52 24,56 24,60"
            fill="none"
            stroke={activeStroke}
            strokeWidth="1.5"
          />
          <line x1="80" y1="40" x2="52" y2="40" stroke="#A78BFA" strokeWidth="1.5" />
          <line x1="52" y1="40" x2="34" y2={wy} stroke="#A78BFA" strokeWidth="1.5" />
          <polygon points={`33,${wy} 40,${wy - 3.5} 40,${wy + 3.5}`} fill="#A78BFA" />
          <text
            x="58"
            y="18"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
          >
            {formatAnalogUnit(r, 'Ω')}
          </text>
          <text
            x="58"
            y="60"
            textAnchor="middle"
            fill="#A78BFA"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
          >
            {Math.round(wiper * 100)}%
          </text>
        </>
      );
    }

    case 'CAPACITOR': {
      const c = pNum(node, 'capacitance', 1e-6);
      return (
        <>
          <line x1="0" y1="20" x2="35" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="35" y1="8" x2="35" y2="32" stroke={activeStroke} strokeWidth="2" />
          <line x1="45" y1="8" x2="45" y2="32" stroke={activeStroke} strokeWidth="2" />
          <line x1="45" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <text
            x="40"
            y="7"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
          >
            {formatAnalogUnit(c, 'F')}
          </text>
        </>
      );
    }

    case 'INDUCTOR': {
      const l = pNum(node, 'inductance', 1e-3);
      return (
        <>
          <line x1="0" y1="20" x2="14" y2="20" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 14 20 A 6.5 8 0 0 1 27 20 A 6.5 8 0 0 1 40 20 A 6.5 8 0 0 1 53 20 A 6.5 8 0 0 1 66 20"
            fill="none"
            stroke={activeStroke}
            strokeWidth="1.5"
          />
          <line x1="66" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <text
            x="40"
            y="9"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8"
          >
            {formatAnalogUnit(l, 'H')}
          </text>
        </>
      );
    }

    case 'TRANSFORMER': {
      const nRatio = pNum(node, 'turnsRatio', 2);
      return (
        <>
          <rect x="16" y="8" width="68" height="64" rx="2" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
          <line x1="0" y1="20" x2="34" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="34" y2="60" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 34 20 C 44 20 44 33 34 33 C 44 33 44 46 34 46 C 44 46 44 60 34 60"
            fill="none"
            stroke={activeStroke}
            strokeWidth="1.5"
          />
          <line x1="48" y1="16" x2="48" y2="64" stroke="#8A84A3" strokeWidth="1.5" />
          <line x1="52" y1="16" x2="52" y2="64" stroke="#8A84A3" strokeWidth="1.5" />
          <path
            d="M 66 20 C 56 20 56 33 66 33 C 56 33 56 46 66 46 C 56 46 56 60 66 60"
            fill="none"
            stroke={activeStroke}
            strokeWidth="1.5"
          />
          <line x1="66" y1="20" x2="100" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="66" y1="60" x2="100" y2="60" stroke={stroke} strokeWidth="1.5" />
          <circle cx="24" cy="26" r="2" fill="#A78BFA" />
          <circle cx="76" cy="26" r="2" fill="#A78BFA" />
          <text
            x="50"
            y="76"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="7.5"
          >
            1:{nRatio}
          </text>
        </>
      );
    }

    case 'TX_LINE': {
      const z0 = pNum(node, 'z0', 50);
      return (
        <>
          <line x1="0" y1="20" x2="18" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="18" y2="60" stroke={stroke} strokeWidth="1.5" />
          <rect x="18" y="14" width="64" height="52" rx="2" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="82" y1="20" x2="100" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="82" y1="60" x2="100" y2="60" stroke={stroke} strokeWidth="1.5" />
          <ellipse cx="26" cy="40" rx="5" ry="16" fill="none" stroke="#3B3558" strokeWidth="1.2" />
          <line x1="26" y1="24" x2="74" y2="24" stroke="#3B3558" strokeWidth="1.2" />
          <line x1="26" y1="56" x2="74" y2="56" stroke="#3B3558" strokeWidth="1.2" />
          <text
            x="52"
            y="43"
            textAnchor="middle"
            fill="#F0EEF6"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="600"
          >
            {z0}Ω
          </text>
        </>
      );
    }

    case 'SPST_SW': {
      const closed = pNum(node, 'closed', 0) === 1;
      return (
        <g
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleAnalogSwitch?.(node.id);
          }}
          className="cursor-pointer"
        >
          <rect x="14" y="4" width="52" height="32" rx="2" fill="transparent" />
          <line x1="0" y1="20" x2="22" y2="20" stroke={stroke} strokeWidth="1.5" />
          <circle cx="24" cy="20" r="3" fill="#0E0D15" stroke={closed ? '#10B981' : stroke} strokeWidth="1.5" />
          <circle cx="56" cy="20" r="3" fill="#0E0D15" stroke={closed ? '#10B981' : stroke} strokeWidth="1.5" />
          <line
            x1="27"
            y1="20"
            x2="55"
            y2={closed ? 20 : 8}
            stroke={closed ? '#10B981' : '#F59E0B'}
            strokeWidth="2"
          />
          <line x1="58" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <text
            x="40"
            y="36"
            textAnchor="middle"
            fill={closed ? '#10B981' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="7.5"
            fontWeight="700"
          >
            {closed ? 'CLOSED' : 'OPEN'}
          </text>
        </g>
      );
    }

    case 'SPDT_SW': {
      const thrown = pNum(node, 'thrown', 0) === 1;
      return (
        <g
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleAnalogSwitch?.(node.id);
          }}
          className="cursor-pointer"
        >
          <rect x="14" y="8" width="52" height="64" rx="2" fill="transparent" />
          <line x1="0" y1="40" x2="22" y2="40" stroke={stroke} strokeWidth="1.5" />
          <circle cx="24" cy="40" r="3" fill="#0E0D15" stroke="#A78BFA" strokeWidth="1.5" />
          <circle cx="56" cy="20" r="3" fill="#0E0D15" stroke={thrown ? '#10B981' : stroke} strokeWidth="1.5" />
          <circle cx="56" cy="60" r="3" fill="#0E0D15" stroke={!thrown ? '#10B981' : stroke} strokeWidth="1.5" />
          <line
            x1="27"
            y1="40"
            x2="54"
            y2={thrown ? 21 : 59}
            stroke="#10B981"
            strokeWidth="2"
          />
          <line x1="58" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="58" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
        </g>
      );
    }

    case 'RELAY': {
      const energized = tel?.operatingRegion === 'ENERGIZED';
      return (
        <>
          <rect x="16" y="8" width="68" height="64" rx="2" fill="#0E0D15" stroke={energized ? '#10B981' : stroke} strokeWidth="1.5" />
          <line x1="0" y1="20" x2="24" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="24" y2="60" stroke={stroke} strokeWidth="1.5" />
          <rect x="24" y="20" width="14" height="40" rx="1" fill="#181624" stroke={energized ? '#A78BFA' : '#3B3558'} strokeWidth="1.2" />
          <line x1="38" y1="40" x2="54" y2="40" stroke="#8A84A3" strokeDasharray="3 2" strokeWidth="1" />
          <line x1="56" y1="40" x2="76" y2={energized ? 21 : 59} stroke="#10B981" strokeWidth="1.8" />
          <line x1="76" y1="20" x2="100" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="56" y1="40" x2="100" y2="40" stroke={stroke} strokeWidth="1.5" />
          <line x1="76" y1="60" x2="100" y2="60" stroke={stroke} strokeWidth="1.5" />
        </>
      );
    }

    case 'FUSE': {
      const blown = Boolean(tel?.blown || pNum(node, 'blown', 0) === 1);
      const ir = pNum(node, 'iRated', 0.5);
      return (
        <g
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            if (blown && onToggleAnalogSwitch) {
              e.stopPropagation();
              onToggleAnalogSwitch(node.id);
            }
          }}
          className={blown ? 'cursor-pointer' : undefined}
        >
          <line x1="0" y1="20" x2="16" y2="20" stroke={stroke} strokeWidth="1.5" />
          <rect
            x="16"
            y="10"
            width="48"
            height="20"
            rx="2"
            fill="#0E0D15"
            stroke={blown ? '#EF4444' : activeStroke}
            strokeWidth="1.5"
          />
          {blown ? (
            <text
              x="40"
              y="23"
              textAnchor="middle"
              fill="#EF4444"
              fontFamily="JetBrains Mono, monospace"
              fontSize="8.5"
              fontWeight="700"
            >
              BLOWN
            </text>
          ) : (
            <path
              d="M 18 20 C 26 11 32 11 40 20 C 48 29 54 29 62 20"
              fill="none"
              stroke="#10B981"
              strokeWidth="1.5"
            />
          )}
          <line x1="64" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <text
            x="40"
            y="7"
            textAnchor="middle"
            fill="#8A84A3"
            fontFamily="JetBrains Mono, monospace"
            fontSize="7.5"
          >
            {formatAnalogUnit(ir, 'A')}
          </text>
        </g>
      );
    }

    case 'DIODE':
    case 'ZENER_DIODE':
    case 'SCHOTTKY_DIODE':
    case 'VARACTOR_DIODE': {
      const reg = tel?.operatingRegion;
      const condColor =
        simActive && reg === 'FWD'
          ? '#10B981'
          : simActive && reg === 'BRK'
            ? '#38BDF8'
            : activeStroke;
      return (
        <>
          <line x1="0" y1="20" x2="28" y2="20" stroke={stroke} strokeWidth="1.5" />
          <polygon points="28,8 28,32 50,20" fill="#0E0D15" stroke={condColor} strokeWidth="1.5" />
          {node.type === 'ZENER_DIODE' ? (
            <polyline points="45,7 50,10 50,30 55,33" fill="none" stroke={condColor} strokeWidth="1.8" />
          ) : node.type === 'SCHOTTKY_DIODE' ? (
            <path d="M 46 8 H 50 V 32 H 54" fill="none" stroke={condColor} strokeWidth="1.8" />
          ) : node.type === 'VARACTOR_DIODE' ? (
            <>
              <line x1="50" y1="8" x2="50" y2="32" stroke={condColor} strokeWidth="1.8" />
              <line x1="55" y1="10" x2="55" y2="30" stroke={condColor} strokeWidth="1.5" />
            </>
          ) : (
            <line x1="50" y1="8" x2="50" y2="32" stroke={condColor} strokeWidth="2" />
          )}
          <line x1="50" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          {simActive && reg && (
            <text
              x="40"
              y="7"
              textAnchor="middle"
              fill={condColor}
              fontFamily="JetBrains Mono, monospace"
              fontSize="7"
              fontWeight="700"
            >
              {reg}
            </text>
          )}
        </>
      );
    }

    case 'BRIDGE_RECTIFIER':
      return (
        <>
          <rect x="16" y="10" width="68" height="80" rx="2" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="0" y1="20" x2="16" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="80" x2="16" y2="80" stroke={stroke} strokeWidth="1.5" />
          <line x1="84" y1="20" x2="100" y2="20" stroke="#10B981" strokeWidth="1.5" />
          <line x1="84" y1="80" x2="100" y2="80" stroke={stroke} strokeWidth="1.5" />
          <polygon points="50,22 72,50 50,78 28,50" fill="none" stroke="#8A84A3" strokeWidth="1.2" />
          <text x="50" y="53" textAnchor="middle" fill="#A78BFA" fontFamily="JetBrains Mono, monospace" fontSize="8.5" fontWeight="700">
            FWR
          </text>
        </>
      );

    case 'BJT_NPN':
    case 'BJT_PNP': {
      const isNpn = node.type === 'BJT_NPN';
      const reg = tel?.operatingRegion;
      return (
        <>
          <circle cx="44" cy="40" r="24" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="0" y1="40" x2="34" y2="40" stroke={stroke} strokeWidth="1.5" />
          <line x1="34" y1="24" x2="34" y2="56" stroke={activeStroke} strokeWidth="2.5" />
          <line x1="34" y1="32" x2="56" y2="20" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="56" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="34" y1="48" x2="56" y2="60" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="56" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
          {isNpn ? (
            <polygon points="54,59 46,58 49,51" fill="#A78BFA" />
          ) : (
            <polygon points="36,31 44,32 41,25" fill="#38BDF8" />
          )}
          <text x="12" y="14" fill="#8A84A3" fontFamily="JetBrains Mono, monospace" fontSize="8" fontWeight="700">
            {isNpn ? 'NPN' : 'PNP'}
          </text>
          {simActive && reg && (
            <text x="64" y="43" fill="#10B981" fontFamily="JetBrains Mono, monospace" fontSize="7" fontWeight="700">
              {reg.slice(0, 3)}
            </text>
          )}
        </>
      );
    }

    case 'MOSFET_NMOS':
    case 'MOSFET_PMOS':
    case 'MOSFET_DEP': {
      const isP = node.type === 'MOSFET_PMOS';
      const isDep = node.type === 'MOSFET_DEP';
      const reg = tel?.operatingRegion;
      return (
        <>
          <circle cx="44" cy="40" r="24" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="0" y1="40" x2="29" y2="40" stroke={stroke} strokeWidth="1.5" />
          <line x1="29" y1="24" x2="29" y2="56" stroke={activeStroke} strokeWidth="1.8" />
          {isDep ? (
            <line x1="36" y1="22" x2="36" y2="58" stroke="#A78BFA" strokeWidth="2" />
          ) : (
            <>
              <line x1="36" y1="22" x2="36" y2="30" stroke="#A78BFA" strokeWidth="2" />
              <line x1="36" y1="35" x2="36" y2="45" stroke="#A78BFA" strokeWidth="2" />
              <line x1="36" y1="50" x2="36" y2="58" stroke="#A78BFA" strokeWidth="2" />
            </>
          )}
          <line x1="36" y1="24" x2="58" y2="24" stroke={stroke} strokeWidth="1.5" />
          <line x1="58" y1="24" x2="58" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="58" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="36" y1="56" x2="58" y2="56" stroke={stroke} strokeWidth="1.5" />
          <line x1="58" y1="56" x2="58" y2="60" stroke={stroke} strokeWidth="1.5" />
          <line x1="58" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
          <line x1="36" y1="40" x2="54" y2="40" stroke={stroke} strokeWidth="1.2" />
          <polygon points={isP ? '52,40 45,36 45,44' : '38,40 45,36 45,44'} fill={isP ? '#38BDF8' : '#A78BFA'} />
          <text x="12" y="14" fill="#8A84A3" fontFamily="JetBrains Mono, monospace" fontSize="7.5" fontWeight="700">
            {spec?.shortLabel ?? 'FET'}
          </text>
          {simActive && reg && (
            <text x="64" y="43" fill="#10B981" fontFamily="JetBrains Mono, monospace" fontSize="7" fontWeight="700">
              {reg.slice(0, 3)}
            </text>
          )}
        </>
      );
    }

    case 'JFET_N':
    case 'JFET_P': {
      const isP = node.type === 'JFET_P';
      return (
        <>
          <circle cx="44" cy="40" r="24" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="0" y1="40" x2="35" y2="40" stroke={stroke} strokeWidth="1.5" />
          <polygon points={isP ? '18,40 25,36 25,44' : '33,40 26,36 26,44'} fill="#A78BFA" />
          <line x1="36" y1="22" x2="36" y2="58" stroke="#A78BFA" strokeWidth="2" />
          <line x1="36" y1="22" x2="58" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="58" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="36" y1="58" x2="58" y2="60" stroke={stroke} strokeWidth="1.5" />
          <line x1="58" y1="60" x2="80" y2="60" stroke={stroke} strokeWidth="1.5" />
        </>
      );
    }

    case 'OPAMP_IDEAL':
    case 'OPAMP_LM741':
    case 'OPAMP_TL072':
    case 'COMP_LM339': {
      const vOut = tel?.pinVoltages?.OUT;
      return (
        <>
          <line x1="0" y1="20" x2="18" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="0" y1="60" x2="18" y2="60" stroke={stroke} strokeWidth="1.5" />
          <line x1="40" y1="0" x2="40" y2="17" stroke="#A78BFA" strokeWidth="1.2" />
          <line x1="40" y1="80" x2="40" y2="63" stroke="#38BDF8" strokeWidth="1.2" />
          <polygon points="18,6 18,74 84,40" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="84" y1="40" x2="100" y2="40" stroke={activeStroke} strokeWidth="1.5" />
          <text x="25" y="24" fill="#10B981" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700">+</text>
          <text x="25" y="63" fill="#EF4444" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700">-</text>
          <text x="48" y="42" textAnchor="middle" fill="#F0EEF6" fontFamily="JetBrains Mono, monospace" fontSize="8" fontWeight="700">
            {spec?.shortLabel ?? 'OP'}
          </text>
          {simActive && vOut !== undefined && (
            <text x="50" y="53" textAnchor="middle" fill="#A78BFA" fontFamily="JetBrains Mono, monospace" fontSize="7.2" fontWeight="700">
              {formatAnalogUnit(vOut, 'V')}
            </text>
          )}
        </>
      );
    }

    case 'TIMER_555': {
      const vOut = tel?.pinVoltages?.OUT;
      return (
        <>
          <rect x="14" y="10" width="92" height="100" rx="2" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          {node.pins.map((p) => (
            <g key={p.id}>
              {p.offsetX === 0 && (
                <>
                  <line x1="0" y1={p.offsetY} x2="14" y2={p.offsetY} stroke={stroke} strokeWidth="1.2" />
                  <text x="18" y={p.offsetY + 3} fill="#8A84A3" fontFamily="JetBrains Mono, monospace" fontSize="7.5">
                    {p.label}
                  </text>
                </>
              )}
              {p.offsetX === 120 && (
                <>
                  <line x1="106" y1={p.offsetY} x2="120" y2={p.offsetY} stroke={stroke} strokeWidth="1.2" />
                  <text x="102" y={p.offsetY + 3} textAnchor="end" fill="#A78BFA" fontFamily="JetBrains Mono, monospace" fontSize="7.5">
                    {p.label}
                  </text>
                </>
              )}
              {p.offsetY === 0 && (
                <line x1={p.offsetX} y1="0" x2={p.offsetX} y2="10" stroke="#A78BFA" strokeWidth="1.2" />
              )}
              {p.offsetY === 120 && (
                <line x1={p.offsetX} y1="110" x2={p.offsetX} y2="120" stroke={stroke} strokeWidth="1.2" />
              )}
            </g>
          ))}
          <text x="60" y="56" textAnchor="middle" fill="#F0EEF6" fontFamily="JetBrains Mono, monospace" fontSize="13" fontWeight="700">
            555
          </text>
          <text x="60" y="70" textAnchor="middle" fill="#10B981" fontFamily="JetBrains Mono, monospace" fontSize="7.5" fontWeight="700">
            {simActive && vOut !== undefined ? `${vOut.toFixed(2)}V` : 'TIMER'}
          </text>
        </>
      );
    }

    case 'REG_78XX':
    case 'REG_79XX': {
      const vReg = pNum(node, 'vReg', node.type === 'REG_79XX' ? -5 : 5);
      const vOut = tel?.pinVoltages?.OUT;
      return (
        <>
          <rect x="16" y="10" width="68" height="54" rx="2" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="0" y1="20" x2="16" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="84" y1="20" x2="100" y2="20" stroke="#10B981" strokeWidth="1.5" />
          <line x1="40" y1="64" x2="40" y2="80" stroke={stroke} strokeWidth="1.5" />
          <text x="50" y="34" textAnchor="middle" fill="#F0EEF6" fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="700">
            {node.type === 'REG_79XX' ? '79XX' : '78XX'}
          </text>
          <text x="50" y="48" textAnchor="middle" fill="#A78BFA" fontFamily="JetBrains Mono, monospace" fontSize="8">
            {simActive && vOut !== undefined ? `${vOut.toFixed(2)}V` : `${vReg}V`}
          </text>
        </>
      );
    }

    case 'VOLTMETER':
    case 'DIFF_PROBE': {
      const vDiff =
        tel ? (tel.pinVoltages?.P ?? 0) - (tel.pinVoltages?.N ?? 0) : undefined;
      return (
        <>
          <line x1="0" y1="20" x2="16" y2="20" stroke="#10B981" strokeWidth="1.5" />
          <line x1="0" y1="60" x2="16" y2="60" stroke={stroke} strokeWidth="1.5" />
          <rect x="16" y="8" width="60" height="64" rx="2" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <text x="46" y="25" textAnchor="middle" fill="#A78BFA" fontFamily="JetBrains Mono, monospace" fontSize="8.5" fontWeight="700">
            {node.type === 'DIFF_PROBE' ? 'DIFF ΔV' : 'VOLTS'}
          </text>
          <rect x="22" y="32" width="48" height="22" rx="1" fill="#08070C" stroke="#231F35" strokeWidth="1" />
          <text
            x="46"
            y="47"
            textAnchor="middle"
            fill={simActive ? '#10B981' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            fontWeight="700"
          >
            {simActive && vDiff !== undefined ? formatAnalogUnit(vDiff, 'V') : '-- V'}
          </text>
        </>
      );
    }

    case 'AMMETER': {
      const amps = tel?.branchCurrents?.main;
      return (
        <>
          <line x1="0" y1="20" x2="14" y2="20" stroke={stroke} strokeWidth="1.5" />
          <line x1="66" y1="20" x2="80" y2="20" stroke={stroke} strokeWidth="1.5" />
          <rect x="14" y="6" width="52" height="28" rx="2" fill="#0E0D15" stroke="#38BDF8" strokeWidth="1.5" />
          <text
            x="40"
            y="24"
            textAnchor="middle"
            fill={simActive ? '#38BDF8' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            {simActive && amps !== undefined ? formatAnalogUnit(amps, 'A') : '-- A'}
          </text>
        </>
      );
    }

    case 'WATTMETER': {
      const pwr = tel?.powerWatts;
      return (
        <>
          <rect x="16" y="8" width="68" height="64" rx="2" fill="#0E0D15" stroke={activeStroke} strokeWidth="1.5" />
          <line x1="0" y1="20" x2="16" y2="20" stroke="#10B981" strokeWidth="1.5" />
          <line x1="0" y1="60" x2="16" y2="60" stroke={stroke} strokeWidth="1.5" />
          <line x1="84" y1="20" x2="100" y2="20" stroke="#38BDF8" strokeWidth="1.5" />
          <line x1="84" y1="60" x2="100" y2="60" stroke="#38BDF8" strokeWidth="1.5" />
          <text x="50" y="28" textAnchor="middle" fill="#A78BFA" fontFamily="JetBrains Mono, monospace" fontSize="8.5" fontWeight="700">
            WATTS
          </text>
          <text
            x="50"
            y="48"
            textAnchor="middle"
            fill={simActive ? '#F59E0B' : '#8A84A3'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            fontWeight="700"
          >
            {simActive && pwr !== undefined ? formatAnalogUnit(pwr, 'W') : '-- W'}
          </text>
        </>
      );
    }

    case 'OSC_PROBE': {
      const vIn = tel?.pinVoltages?.IN;
      const gain = pNum(node, 'channelGain', 1);
      return (
        <>
          <line x1="0" y1="20" x2="14" y2="20" stroke="#A78BFA" strokeWidth="1.5" />
          <rect x="14" y="4" width="62" height="32" rx="2" fill="#0E0D15" stroke="#A78BFA" strokeWidth="1.5" />
          <polyline points="19,20 23,12 27,28 31,20" fill="none" stroke="#10B981" strokeWidth="1.4" />
          <text
            x="53"
            y="24"
            textAnchor="middle"
            fill={simActive ? '#F0EEF6' : '#A78BFA'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            {simActive && vIn !== undefined ? formatAnalogUnit(vIn * gain, 'V') : 'SCOPE'}
          </text>
        </>
      );
    }

    default:
      return null;
  }
}
