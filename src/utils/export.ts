import {
  getComponentSpec,
  getNodeDimensions,
  rotateLocalPoint,
} from '../data/components';
import { runSimulationTick } from '../engine/simulator';
import { simplifyTruthTable, type TruthTableCell } from '../engine/synthesizer';
import type { CircuitNode, CircuitWire, LogicValue } from '../types/circuit';
import { escapeXml } from './security';
import { computeJunctionDots, getWirePoints } from './wireRouter';

export type ExportTheme = 'dark' | 'print';

export function sanitizeSvgText(text: string): string {
  return escapeXml(text);
}

export interface BoundingBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

export function computeCircuitBoundingBox(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  padding = 40,
): BoundingBox {
  if (nodes.length === 0) {
    return { minX: 0, minY: 0, width: 480, height: 280 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    const dim = getNodeDimensions(node);
    const rot90 = node.rotation === 90 || node.rotation === 270;
    const w = rot90 ? dim.height : dim.width;
    const h = rot90 ? dim.width : dim.height;
    const cx = node.x + dim.width / 2;
    const cy = node.y + dim.height / 2;
    const left = cx - w / 2;
    const top = cy - h / 2;

    minX = Math.min(minX, left);
    minY = Math.min(minY, top);
    maxX = Math.max(maxX, left + w);
    maxY = Math.max(maxY, top + h + 22); // include bottom instance label
  }

  for (const wire of wires) {
    for (const pt of getWirePoints(wire, nodes)) {
      minX = Math.min(minX, pt.x);
      minY = Math.min(minY, pt.y);
      maxX = Math.max(maxX, pt.x);
      maxY = Math.max(maxY, pt.y);
    }
  }

  const width = Math.max(320, Math.ceil(maxX - minX + padding * 2));
  const height = Math.max(200, Math.ceil(maxY - minY + padding * 2 + 34));

  return {
    minX: Math.floor(minX - padding),
    minY: Math.floor(minY - padding),
    width,
    height,
  };
}

interface PaletteTokens {
  bg: string;
  frameStroke: string;
  gridDot: string;
  bodyFill: string;
  bodyStroke: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  highWire: string;
  lowWire: string;
  amber: string;
  icInnerLine: string;
}

function getExportPalette(theme: ExportTheme): PaletteTokens {
  if (theme === 'print') {
    return {
      bg: '#FFFFFF',
      frameStroke: '#D4D4D8',
      gridDot: '#E4E4E7',
      bodyFill: '#FAFAFA',
      bodyStroke: '#18181B',
      textPrimary: '#09090B',
      textMuted: '#52525B',
      accent: '#6D28D9',
      highWire: '#6D28D9',
      lowWire: '#3F3F46',
      amber: '#D97706',
      icInnerLine: '#D4D4D8',
    };
  }

  return {
    bg: '#08070C',
    frameStroke: '#231F35',
    gridDot: '#1E1B2E',
    bodyFill: '#0E0D15',
    bodyStroke: '#8A84A3',
    textPrimary: '#F0EEF6',
    textMuted: '#8A84A3',
    accent: '#A78BFA',
    highWire: '#A78BFA',
    lowWire: '#3B3558',
    amber: '#F59E0B',
    icInnerLine: '#231F35',
  };
}

function resolveWireStrokeColor(
  val: LogicValue | undefined,
  simActive: boolean,
  palette: PaletteTokens,
): { color: string; width: number; dash?: string } {
  if (!simActive || val === undefined) {
    return { color: palette.lowWire, width: 1.75 };
  }
  if (val === 1) return { color: palette.highWire, width: 2.25 };
  if (val === 'X') return { color: palette.amber, width: 2 };
  if (val === 'Z') return { color: palette.textMuted, width: 1.5, dash: '4 3' };
  return { color: palette.lowWire, width: 1.75 };
}

function renderExportGateShape(
  node: CircuitNode,
  width: number,
  height: number,
  palette: PaletteTokens,
  simActive: boolean,
): string {
  const spec = getComponentSpec(node.type);
  const stroke = palette.bodyStroke;
  const fill = palette.bodyFill;
  const parts: string[] = [];

  switch (node.type) {
    case 'AND':
    case 'NAND':
    case 'AND3':
    case 'NAND3': {
      const is3 = node.type === 'AND3' || node.type === 'NAND3';
      const inv = node.type === 'NAND' || node.type === 'NAND3';
      parts.push(
        `<line x1="0" y1="20" x2="16" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        is3 ? `<line x1="0" y1="40" x2="16" y2="40" stroke="${stroke}" stroke-width="1.5"/>` : '',
        `<line x1="0" y1="60" x2="16" y2="60" stroke="${stroke}" stroke-width="1.5"/>`,
        `<path d="M 16 12 H 40 C 56 12 64 24 64 40 C 64 56 56 68 40 68 H 16 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
        inv
          ? `<circle cx="69" cy="40" r="4.5" fill="${palette.bg}" stroke="${stroke}" stroke-width="1.5"/><line x1="73.5" y1="40" x2="80" y2="40" stroke="${stroke}" stroke-width="1.5"/>`
          : `<line x1="64" y1="40" x2="80" y2="40" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'OR':
    case 'NOR':
    case 'OR3':
    case 'NOR3': {
      const is3 = node.type === 'OR3' || node.type === 'NOR3';
      const inv = node.type === 'NOR' || node.type === 'NOR3';
      parts.push(
        `<line x1="0" y1="20" x2="21" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        is3 ? `<line x1="0" y1="40" x2="21" y2="40" stroke="${stroke}" stroke-width="1.5"/>` : '',
        `<line x1="0" y1="60" x2="21" y2="60" stroke="${stroke}" stroke-width="1.5"/>`,
        `<path d="M 14 12 H 34 C 50 12 60 26 65 40 C 60 54 50 68 34 68 H 14 C 23 50 23 30 14 12 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
        inv
          ? `<circle cx="70" cy="40" r="4.5" fill="${palette.bg}" stroke="${stroke}" stroke-width="1.5"/><line x1="74.5" y1="40" x2="80" y2="40" stroke="${stroke}" stroke-width="1.5"/>`
          : `<line x1="65" y1="40" x2="80" y2="40" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'XOR':
    case 'XNOR':
    case 'XOR3':
    case 'XNOR3': {
      const is3 = node.type === 'XOR3' || node.type === 'XNOR3';
      const inv = node.type === 'XNOR' || node.type === 'XNOR3';
      parts.push(
        `<line x1="0" y1="20" x2="18" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        is3 ? `<line x1="0" y1="40" x2="18" y2="40" stroke="${stroke}" stroke-width="1.5"/>` : '',
        `<line x1="0" y1="60" x2="18" y2="60" stroke="${stroke}" stroke-width="1.5"/>`,
        `<path d="M 10 12 C 19 30 19 50 10 68" fill="none" stroke="${stroke}" stroke-width="1.5"/>`,
        `<path d="M 16 12 H 36 C 51 12 60 26 65 40 C 60 54 51 68 36 68 H 16 C 25 50 25 30 16 12 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
        inv
          ? `<circle cx="70" cy="40" r="4.5" fill="${palette.bg}" stroke="${stroke}" stroke-width="1.5"/><line x1="74.5" y1="40" x2="80" y2="40" stroke="${stroke}" stroke-width="1.5"/>`
          : `<line x1="65" y1="40" x2="80" y2="40" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'NOT':
    case 'BUFFER': {
      const inv = node.type === 'NOT';
      parts.push(
        `<line x1="0" y1="20" x2="16" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        `<polygon points="16,4 16,36 58,20" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
        inv
          ? `<circle cx="63" cy="20" r="4.5" fill="${palette.bg}" stroke="${stroke}" stroke-width="1.5"/><line x1="67.5" y1="20" x2="80" y2="20" stroke="${stroke}" stroke-width="1.5"/>`
          : `<line x1="58" y1="20" x2="80" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'SWITCH':
    case 'PUSH_BTN':
    case 'CLK': {
      const val = node.switchValue ?? 0;
      const active = val === 1;
      parts.push(
        `<rect x="10" y="6" width="54" height="28" rx="2" fill="${fill}" stroke="${active ? palette.accent : stroke}" stroke-width="1.5"/>`,
        `<line x1="64" y1="20" x2="80" y2="20" stroke="${active ? palette.accent : stroke}" stroke-width="1.5"/>`,
        `<text x="37" y="24" text-anchor="middle" fill="${active ? palette.accent : palette.textPrimary}" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">${escapeXml(node.type === 'CLK' ? 'CLK' : String(val))}</text>`,
      );
      break;
    }

    case 'PROBE': {
      const inVal = simActive ? node.state?.IN : undefined;
      const isHigh = inVal === 1;
      parts.push(
        `<line x1="0" y1="20" x2="22" y2="20" stroke="${isHigh ? palette.accent : stroke}" stroke-width="1.5"/>`,
        `<circle cx="42" cy="20" r="14" fill="${isHigh ? palette.accent : fill}" stroke="${isHigh ? palette.accent : stroke}" stroke-width="1.5"/>`,
        `<text x="42" y="24" text-anchor="middle" fill="${isHigh ? '#FFFFFF' : palette.textPrimary}" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">${escapeXml(inVal !== undefined ? String(inVal) : '-')}</text>`,
      );
      break;
    }

    case 'RESISTOR': {
      parts.push(
        `<line x1="0" y1="20" x2="16" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        `<polyline points="16,20 21,12 29,28 37,12 45,28 53,12 60,28 64,20" fill="none" stroke="${palette.accent}" stroke-width="1.5"/>`,
        `<line x1="64" y1="20" x2="80" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'CAPACITOR': {
      parts.push(
        `<line x1="0" y1="20" x2="35" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        `<line x1="35" y1="8" x2="35" y2="32" stroke="${palette.accent}" stroke-width="2"/>`,
        `<line x1="45" y1="8" x2="45" y2="32" stroke="${palette.accent}" stroke-width="2"/>`,
        `<line x1="45" y1="20" x2="80" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'INDUCTOR': {
      parts.push(
        `<line x1="0" y1="20" x2="14" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        `<path d="M 14 20 A 6.5 8 0 0 1 27 20 A 6.5 8 0 0 1 40 20 A 6.5 8 0 0 1 53 20 A 6.5 8 0 0 1 66 20" fill="none" stroke="${palette.accent}" stroke-width="1.5"/>`,
        `<line x1="66" y1="20" x2="80" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'DIODE':
    case 'ZENER_DIODE':
    case 'SCHOTTKY_DIODE':
    case 'VARACTOR_DIODE': {
      parts.push(
        `<line x1="0" y1="20" x2="28" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        `<polygon points="28,8 28,32 50,20" fill="${fill}" stroke="${palette.accent}" stroke-width="1.5"/>`,
        node.type === 'ZENER_DIODE'
          ? `<polyline points="45,7 50,10 50,30 55,33" fill="none" stroke="${palette.accent}" stroke-width="1.8"/>`
          : `<line x1="50" y1="8" x2="50" y2="32" stroke="${palette.accent}" stroke-width="2"/>`,
        `<line x1="50" y1="20" x2="80" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      break;
    }

    case 'DC_V_SOURCE':
    case 'DC_I_SOURCE':
    case 'AC_FUNC_GEN': {
      const symbolText =
        node.type === 'AC_FUNC_GEN' ? '~' : node.type === 'DC_I_SOURCE' ? 'I' : 'V';
      parts.push(
        `<line x1="40" y1="0" x2="40" y2="18" stroke="${stroke}" stroke-width="1.5"/>`,
        `<line x1="40" y1="62" x2="40" y2="80" stroke="${stroke}" stroke-width="1.5"/>`,
        `<circle cx="40" cy="40" r="22" fill="${fill}" stroke="${palette.accent}" stroke-width="1.5"/>`,
        `<text x="40" y="44" text-anchor="middle" fill="${palette.textPrimary}" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">${escapeXml(symbolText)}</text>`,
      );
      break;
    }

    case 'OPAMP_IDEAL':
    case 'OPAMP_LM741':
    case 'OPAMP_TL072':
    case 'COMP_LM339': {
      parts.push(
        `<line x1="0" y1="20" x2="18" y2="20" stroke="${stroke}" stroke-width="1.5"/>`,
        `<line x1="0" y1="60" x2="18" y2="60" stroke="${stroke}" stroke-width="1.5"/>`,
        `<line x1="40" y1="0" x2="40" y2="17" stroke="${palette.accent}" stroke-width="1.2"/>`,
        `<line x1="40" y1="80" x2="40" y2="63" stroke="${stroke}" stroke-width="1.2"/>`,
        `<polygon points="18,6 18,74 84,40" fill="${fill}" stroke="${palette.accent}" stroke-width="1.5"/>`,
        `<line x1="84" y1="40" x2="100" y2="40" stroke="${palette.accent}" stroke-width="1.5"/>`,
        `<text x="25" y="24" fill="${palette.textPrimary}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">+</text>`,
        `<text x="25" y="63" fill="${palette.textPrimary}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">-</text>`,
      );
      break;
    }

    default: {
      // Uniform IC / Flip-Flop / Plexer / Display / Sub-Circuit box with pins & notch
      const isDip = Boolean(spec?.packageType);
      const boxX = isDip ? 12 : 16;
      const boxY = isDip ? 14 : 8;
      const boxW = isDip ? width - 24 : width - 32;
      const boxH = isDip ? height - 28 : height - 16;
      parts.push(
        `<rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
      );
      if (isDip) {
        parts.push(
          `<path d="M ${boxX} ${boxY + boxH / 2 - 10} A 10 10 0 0 1 ${boxX} ${boxY + boxH / 2 + 10}" fill="none" stroke="${palette.accent}" stroke-width="1.5"/>`,
        );
      }
      for (const pin of node.pins) {
        const py = pin.offsetY;
        const px = pin.offsetX;
        if (px === 0) {
          parts.push(`<line x1="0" y1="${py}" x2="${boxX}" y2="${py}" stroke="${stroke}" stroke-width="1.2"/>`);
        } else if (px === width) {
          parts.push(`<line x1="${boxX + boxW}" y1="${py}" x2="${width}" y2="${py}" stroke="${stroke}" stroke-width="1.2"/>`);
        } else if (py === 0) {
          parts.push(`<line x1="${px}" y1="0" x2="${px}" y2="${boxY}" stroke="${stroke}" stroke-width="1.2"/>`);
          parts.push(`<text x="${px}" y="${boxY + 11}" text-anchor="middle" fill="${palette.textMuted}" font-family="JetBrains Mono, monospace" font-size="8">${escapeXml(pin.label)}</text>`);
        } else if (py === height) {
          parts.push(`<line x1="${px}" y1="${boxY + boxH}" x2="${px}" y2="${height}" stroke="${stroke}" stroke-width="1.2"/>`);
          parts.push(`<text x="${px}" y="${boxY + boxH - 5}" text-anchor="middle" fill="${palette.textMuted}" font-family="JetBrains Mono, monospace" font-size="8">${escapeXml(pin.label)}</text>`);
        }
      }
      const centerTag = node.subCircuit
        ? `IC:${node.subCircuit.name}`
        : spec?.shortLabel ?? node.type;
      parts.push(
        `<text x="${width / 2}" y="${height / 2 + 3}" text-anchor="middle" fill="${palette.accent}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">${escapeXml(centerTag)}</text>`,
      );
      break;
    }
  }

  return parts.join('');
}

/**
 * Generates an XML-escaped, auto-cropped vector SVG for either Dark Studio or Clean Print mode.
 */
export function generateCircuitSvgExport(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: {
    theme: ExportTheme;
    title: string;
    simActive?: boolean;
  },
): { svg: string; width: number; height: number } {
  const palette = getExportPalette(options.theme);
  const simActive = Boolean(options.simActive);
  const box = computeCircuitBoundingBox(nodes, wires, 40);
  const junctions = computeJunctionDots(wires, nodes);
  const titleText = escapeXml(options.title.trim() || 'untitled-circuit');

  const wireMarkup = wires
    .map((wire) => {
      const pts = getWirePoints(wire, nodes);
      if (pts.length < 2) return '';
      const style = resolveWireStrokeColor(wire.value, simActive, palette);
      const ptsAttr = pts.map((p) => `${p.x},${p.y}`).join(' ');
      const dashAttr = style.dash ? ` stroke-dasharray="${style.dash}"` : '';
      return `<polyline points="${ptsAttr}" fill="none" stroke="${style.color}" stroke-width="${wire.busValue ? Math.max(3, style.width) : style.width}"${dashAttr} stroke-linejoin="miter"/>`;
    })
    .join('');

  const junctionMarkup = junctions
    .map(
      (pt) =>
        `<rect x="${pt.x - 3}" y="${pt.y - 3}" width="6" height="6" rx="1" fill="${palette.accent}"/>`,
    )
    .join('');

  const nodeMarkup = nodes
    .map((node) => {
      const { width, height } = getNodeDimensions(node);
      const cx = width / 2;
      const cy = height / 2;
      const body = renderExportGateShape(node, width, height, palette, simActive);
      const pinDots = node.pins
        .map((p) => {
          const rotPt = rotateLocalPoint(p.offsetX, p.offsetY, width, height, node.rotation);
          return `<rect x="${rotPt.x - 2.5}" y="${rotPt.y - 2.5}" width="5" height="5" fill="${palette.bg}" stroke="${palette.bodyStroke}" stroke-width="1"/>`;
        })
        .join('');
      const label = `<text x="${cx}" y="${height + 14}" text-anchor="middle" fill="${palette.textMuted}" font-family="JetBrains Mono, monospace" font-size="10">${escapeXml(node.label)}</text>`;
      return `<g transform="translate(${node.x}, ${node.y})"><g transform="rotate(${node.rotation} ${cx} ${cy})">${body}</g>${label}${pinDots}</g>`;
    })
    .join('');

  const footerY = box.minY + box.height - 14;
  const gridPattern =
    options.theme === 'dark'
      ? `<defs><pattern id="nx-export-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="${palette.gridDot}"/></pattern></defs><rect x="${box.minX}" y="${box.minY}" width="${box.width}" height="${box.height}" fill="url(#nx-export-grid)"/>`
      : '';

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.minX} ${box.minY} ${box.width} ${box.height}" width="${box.width}" height="${box.height}">`,
    `<rect x="${box.minX}" y="${box.minY}" width="${box.width}" height="${box.height}" fill="${palette.bg}"/>`,
    gridPattern,
    wireMarkup,
    junctionMarkup,
    nodeMarkup,
    `<line x1="${box.minX + 16}" y1="${footerY - 16}" x2="${box.minX + box.width - 16}" y2="${footerY - 16}" stroke="${palette.frameStroke}" stroke-width="1"/>`,
    `<text x="${box.minX + 18}" y="${footerY}" fill="${palette.textMuted}" font-family="JetBrains Mono, monospace" font-size="10">${titleText} • ${nodes.length} NODES • ${wires.length} WIRES • NEXGATE EDA</text>`,
    `</svg>`,
  ].join('');

  return { svg, width: box.width, height: box.height };
}

/**
 * Rasterizes an SVG schematic cleanly to a PNG Blob at 2x scale in the browser.
 */
export async function renderSvgToPngBlob(
  svgMarkup: string,
  width: number,
  height: number,
  scale = 2,
): Promise<Blob> {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize schematic SVG.'));
      image.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable.');
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!pngBlob) {
      throw new Error('Failed to encode PNG output.');
    }
    return pngBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Generates a Markdown Truth Table + SOP formula by evaluating placed switches/DIP inputs
 * against placed Probe/LED outputs on cloned graph nodes.
 */
export function generateMarkdownTruthTable(args: {
  nodes: CircuitNode[];
  wires: CircuitWire[];
  requirePower: boolean;
  title: string;
}): string {
  const { nodes, wires, requirePower, title } = args;

  const inputRefs: Array<{
    label: string;
    nodeId: string;
    bitIndex?: 0 | 1 | 2 | 3;
  }> = [];

  for (const n of nodes) {
    if (n.type === 'SWITCH') {
      inputRefs.push({ label: n.label, nodeId: n.id });
    } else if (n.type === 'DIP_SW4') {
      for (let b = 0; b < 4; b++) {
        inputRefs.push({
          label: `${n.label}_D${b}`,
          nodeId: n.id,
          bitIndex: b as 0 | 1 | 2 | 3,
        });
      }
    }
  }

  const outputRefs: Array<{
    label: string;
    nodeId: string;
    pinId: string;
  }> = [];

  for (const n of nodes) {
    if (n.type === 'PROBE') {
      outputRefs.push({ label: n.label, nodeId: n.id, pinId: 'IN' });
    } else if (n.type === 'LED_BAR4') {
      for (let b = 0; b < 4; b++) {
        outputRefs.push({ label: `${n.label}_L${b}`, nodeId: n.id, pinId: `L${b}` });
      }
    }
  }

  if (inputRefs.length === 0 || outputRefs.length === 0) {
    return `# ${title}\n\n_Place at least one Toggle/DIP Switch and one Logic Probe (LED) to generate a Truth Table._\n`;
  }

  const cappedInputs = inputRefs.slice(0, 5);
  const totalRows = 1 << cappedInputs.length;
  const rows: string[] = [];
  const perOutputCols: TruthTableCell[][] = outputRefs.map(() => []);

  for (let r = 0; r < totalRows; r++) {
    const cloned: CircuitNode[] = nodes.map((n) => ({
      ...n,
      pins: n.pins.map((p) => ({ ...p })),
      dipValues: n.dipValues ? [...n.dipValues] : undefined,
      state: undefined,
      internalState: undefined,
    }));

    const inBits: string[] = [];
    for (let i = 0; i < cappedInputs.length; i++) {
      const bitPos = cappedInputs.length - 1 - i;
      const bit = ((r >> bitPos) & 1) as 0 | 1;
      inBits.push(String(bit));
      const inp = cappedInputs[i];
      const target = cloned.find((n) => n.id === inp.nodeId);
      if (!target) continue;
      if (inp.bitIndex === undefined) {
        target.switchValue = bit;
      } else {
        const nextDip = target.dipValues ?? [0, 0, 0, 0];
        nextDip[inp.bitIndex] = bit;
        target.dipValues = nextDip;
      }
    }

    const sim = runSimulationTick(cloned, wires, { requirePower });
    const outCells = outputRefs.map((o, idx) => {
      const v = sim.nodeStates[o.nodeId]?.[o.pinId] ?? 'Z';
      perOutputCols[idx].push(v === 1 ? 1 : v === 0 ? 0 : 'X');
      return String(v);
    });

    rows.push(`| ${inBits.join(' | ')} | ${outCells.join(' | ')} |`);
  }

  const headers = [
    ...cappedInputs.map((i) => i.label),
    ...outputRefs.map((o) => o.label),
  ];
  const sep = headers.map(() => '---').join(' | ');
  const lines = [
    `## Truth Table — ${title}`,
    '',
    `| ${headers.join(' | ')} |`,
    `| ${sep} |`,
    ...rows,
  ];

  if (cappedInputs.length <= 4) {
    lines.push('');
    const varNames = cappedInputs.map((_, idx) => String.fromCharCode(65 + idx));
    outputRefs.forEach((outRef, idx) => {
      const sim = simplifyTruthTable(varNames, perOutputCols[idx]);
      lines.push(`- **${outRef.label} SOP:** \`${sim.sopExpression}\` | **POS:** \`${sim.posExpression}\``);
    });
  }

  return `${lines.join('\n')}\n`;
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
