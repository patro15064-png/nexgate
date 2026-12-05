import { z } from 'zod';
import { getComponentSpec, snapToGrid } from '../data/components.ts';
import type { CircuitNode, CircuitWire, SavedCircuit } from '../types/circuit.ts';
import { MAX_CIRCUIT_NODES, MAX_CIRCUIT_WIRES, MAX_IMPORT_BYTES } from './security.ts';

export const MAX_CIRC_FILE_BYTES = MAX_IMPORT_BYTES;

const LOGISIM_GATE_MAP: Record<string, string> = {
  'AND Gate': 'AND',
  'OR Gate': 'OR',
  'NOT Gate': 'NOT',
  'NAND Gate': 'NAND',
  'NOR Gate': 'NOR',
  'XOR Gate': 'XOR',
  'XNOR Gate': 'XNOR',
  'D Flip-Flop': 'D_FF',
  'Register': 'D_FF',
  'Pin': 'SWITCH',
  'LED': 'PROBE',
  'RGB LED': 'RGB_LED',
};

const LocSchema = z.tuple([z.number().finite(), z.number().finite()]);

function readTagAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /\b([A-Za-z][A-Za-z0-9_-]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(tag)) !== null) attrs[match[1]] = match[2];
  return attrs;
}

function readLocation(raw: string | undefined): [number, number] | null {
  if (!raw) return null;
  const match = raw.match(/^\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)$/);
  if (!match) return null;
  const parsed = LocSchema.safeParse([Number(match[1]), Number(match[2])]);
  return parsed.success ? [parsed.data[0], parsed.data[1]] : null;
}

export function parseLogisimCircXml(
  xmlText: string,
  nameFallback = 'Imported Logisim Circuit',
):
  | { ok: true; circuit: SavedCircuit }
  | { ok: false; error: string } {
  const trimmed = xmlText.trim();
  if (!trimmed) return { ok: false, error: 'Logisim .circ file is empty.' };
  if (new TextEncoder().encode(trimmed).byteLength > MAX_CIRC_FILE_BYTES) {
    return { ok: false, error: 'Logisim import exceeds the 2 MB file limit.' };
  }
  if (!/<\?xml|<project|<circuit/i.test(trimmed)) {
    return { ok: false, error: 'File is not a Logisim .circ XML project.' };
  }
  if (/<script\b|<iframe\b|<!doctype\s+html/i.test(trimmed)) {
    return { ok: false, error: 'Logisim import contains unsupported executable markup.' };
  }

  const circuitMatch = trimmed.match(/<circuit\b([^>]*)>/i);
  const attrs = circuitMatch ? readTagAttributes(circuitMatch[0]) : {};
  const projectName = attrs.name?.trim().slice(0, 80) || nameFallback;
  const compRegex = /<comp\b([^>]*)\/?>/gi;
  const nodes: CircuitNode[] = [];
  let match: RegExpExecArray | null;
  while ((match = compRegex.exec(trimmed)) !== null) {
    if (nodes.length >= MAX_CIRCUIT_NODES) {
      return { ok: false, error: 'Logisim import exceeds 500 component nodes.' };
    }
    const compAttrs = readTagAttributes(match[0]);
    const logisimName =
      compAttrs.name ??
      compAttrs.libName ??
      '';
    const type = LOGISIM_GATE_MAP[logisimName];
    if (!type) continue;
    const loc = readLocation(compAttrs.loc);
    if (!loc) continue;
    const spec = getComponentSpec(type);
    if (!spec) continue;
    const id = `circ_${nodes.length + 1}`;
    nodes.push({
      id,
      type,
      label: compAttrs.label?.trim().slice(0, 64) || `${logisimName}-${nodes.length + 1}`,
      x: snapToGrid(loc[0]),
      y: snapToGrid(loc[1]),
      rotation: 0,
      pins: spec.pins.map((pin) => ({ ...pin })),
      switchValue: type === 'SWITCH' ? 0 : undefined,
      internalState: type === 'SEVEN_SEG' ? { polarity: 0 } : undefined,
    });
  }
  if (nodes.length === 0) {
    return { ok: false, error: 'No supported Logisim components found.' };
  }

  const wires: CircuitWire[] = [];
  const wireRegex = /<wire\b([^>]*)\/?>/gi;
  const findPinAt = (point: [number, number]): { node: CircuitNode; pin: CircuitNode['pins'][number] } | null => {
    for (const node of nodes) {
      for (const pin of node.pins) {
        if (node.x + pin.offsetX === point[0] && node.y + pin.offsetY === point[1]) {
          return { node, pin };
        }
      }
    }
    return null;
  };
  while ((match = wireRegex.exec(trimmed)) !== null) {
    if (wires.length >= MAX_CIRCUIT_WIRES) {
      return { ok: false, error: 'Logisim import exceeds 1,500 wires.' };
    }
    const attrs = readTagAttributes(match[0]);
    const from = readLocation(attrs.from);
    const to = readLocation(attrs.to);
    if (!from || !to) continue;
    const fromMatch = findPinAt(from);
    const toMatch = findPinAt(to);
    if (!fromMatch || !toMatch) continue;
    const fromNodeObj = fromMatch.node;
    const toNodeObj = toMatch.node;
    const fromPin = fromMatch.pin;
    const toPin = toMatch.pin;
    wires.push({
      id: `circ_w_${wires.length + 1}`,
      fromNodeId: fromNodeObj.id,
      fromPinId: fromPin.id,
      toNodeId: toNodeObj.id,
      toPinId: toPin.id,
    });
  }

  const now = new Date().toISOString();
  return {
    ok: true,
    circuit: {
      id: `ckt_circ_${Math.random().toString(36).slice(2, 10)}`,
      name: projectName,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      nodes,
      wires,
    },
  };
}

export async function importLogisimCircFile(
  file: File,
): Promise<{ ok: true; circuit: SavedCircuit } | { ok: false; error: string }> {
  if (file.size > MAX_CIRC_FILE_BYTES) {
    return Promise.resolve({
      ok: false,
      error: 'Import rejected: Logisim file exceeds the 2 MB limit.',
    });
  }
  return file.text().then((text) => parseLogisimCircXml(text, file.name.replace(/\.circ$/i, '')));
}
