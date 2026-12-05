import { z } from 'zod';
import type { SavedCircuit } from '../types/circuit';

/**
 * Security utilities enforcing PRD Section 6 controls from Day 1:
 * - Prototype-pollution key stripping (__proto__, constructor, prototype)
 * - XML entity escaping for safe SVG exports
 * - Import size (2 MB) and entity count limits (500 nodes / 1,500 wires)
 * - Strict Zod schema validation on imported .nexgate.json circuits
 */

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CIRCUIT_NODES = 500;
export const MAX_CIRCUIT_WIRES = 1500;
export const MAX_ROM_BYTES = 64 * 1024; // 64 KB hard DoS cap (PRD Part 2 Sec 5)

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively clones plain JSON data while stripping prototype-pollution keys.
 */
export function sanitizeJsonValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonValue(item)) as unknown as T;
  }

  const clean: Record<string, unknown> = Object.create(null);
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      continue;
    }
    clean[key] = sanitizeJsonValue(val);
  }
  return clean as T;
}

/**
 * Escapes XML special characters (<, >, &, ", ') to prevent SVG/XSS injection.
 */
export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LogicValueSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal('Z'),
  z.literal('X'),
]);

const PinDefinitionSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().min(1).max(32),
  direction: z.enum(['input', 'output', 'bidirectional', 'power']),
  busWidth: z.literal(4).optional(),
  pinNumber: z.number().int().min(1).max(64).optional(),
  offsetX: z.number().finite().min(-2000).max(2000),
  offsetY: z.number().finite().min(-2000).max(2000),
});

const BusTupleSchema = z.tuple([
  LogicValueSchema,
  LogicValueSchema,
  LogicValueSchema,
  LogicValueSchema,
]);

const WirePointSchema = z.object({
  x: z.number().finite().min(-100000).max(100000),
  y: z.number().finite().min(-100000).max(100000),
});

const CircuitWireSchema = z.object({
  id: z.string().min(1).max(64),
  fromNodeId: z.string().min(1).max(64),
  fromPinId: z.string().min(1).max(32),
  toNodeId: z.string().min(1).max(64),
  toPinId: z.string().min(1).max(32),
  waypoints: z.array(WirePointSchema).max(64).optional(),
  value: LogicValueSchema.optional(),
  busValue: BusTupleSchema.optional(),
});

const SubCircuitPortMappingSchema = z.object({
  pinId: z.string().min(1).max(32),
  label: z.string().min(1).max(32),
  direction: z.enum(['input', 'output']),
  internalNodeId: z.string().min(1).max(64),
  internalPinId: z.string().min(1).max(32),
  extraTargets: z
    .array(
      z.object({
        nodeId: z.string().min(1).max(64),
        pinId: z.string().min(1).max(32),
      }),
    )
    .max(32)
    .optional(),
});

const PinFaultTypeSchema = z.enum(['SA0', 'SA1', 'OPEN']);

const RomLutConfigSchema = z.object({
  addressBits: z.union([z.literal(4), z.literal(5), z.literal(6), z.literal(8)]),
  dataBits: z.union([z.literal(4), z.literal(8)]),
  table: z.array(z.number().int().min(0).max(255)).max(MAX_ROM_BYTES),
});

const BaseCircuitNodeFields = {
  id: z.string().min(1).max(64),
  type: z.string().min(1).max(40),
  label: z.string().min(1).max(64),
  x: z.number().finite().min(-100000).max(100000),
  y: z.number().finite().min(-100000).max(100000),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  pins: z.array(PinDefinitionSchema).min(1).max(40),
  state: z.record(z.string(), LogicValueSchema).optional(),
  internalState: z.record(z.string(), z.number().finite()).optional(),
  busState: z.record(z.string(), BusTupleSchema).optional(),
  switchValue: z.union([z.literal(0), z.literal(1)]).optional(),
  dipValues: z
    .tuple([
      z.union([z.literal(0), z.literal(1)]),
      z.union([z.literal(0), z.literal(1)]),
      z.union([z.literal(0), z.literal(1)]),
      z.union([z.literal(0), z.literal(1)]),
    ])
    .optional(),
  keyBind: z
    .string()
    .regex(/^(?:[A-Z]|Space)$/)
    .optional(),
  romConfig: RomLutConfigSchema.optional(),
  pinFaults: z.record(z.string().max(32), PinFaultTypeSchema).optional(),
};

const InnerSubCircuitNodeSchema = z.object(BaseCircuitNodeFields);

const SubCircuitDefinitionSchema = z.object({
  name: z.string().min(1).max(64),
  nodes: z.array(InnerSubCircuitNodeSchema).max(200),
  wires: z.array(CircuitWireSchema).max(500),
  ports: z.array(SubCircuitPortMappingSchema).min(1).max(40),
});

export const CircuitNodeSchema = z.object({
  ...BaseCircuitNodeFields,
  subCircuit: SubCircuitDefinitionSchema.optional(),
});

export const SavedCircuitSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  schemaVersion: z.number().int().min(1).max(10),
  createdAt: z.string().max(64),
  updatedAt: z.string().max(64),
  nodes: z.array(CircuitNodeSchema).max(MAX_CIRCUIT_NODES),
  wires: z.array(CircuitWireSchema).max(MAX_CIRCUIT_WIRES),
});

export function validateCircuitGraphIntegrity(
  circuit: SavedCircuit,
): { ok: true } | { ok: false; error: string } {
  const nodeIds = new Set(circuit.nodes.map((n) => n.id));
  for (const wire of circuit.wires) {
    if (!nodeIds.has(wire.fromNodeId) || !nodeIds.has(wire.toNodeId)) {
      return {
        ok: false,
        error: 'Import rejected: wire references non-existent component node.',
      };
    }
  }

  for (const node of circuit.nodes) {
    if (node.type === 'SUB_CIRCUIT' && !node.subCircuit) {
      return {
        ok: false,
        error: `Import rejected: sub-circuit node "${node.label}" is missing definition.`,
      };
    }
    if (node.subCircuit) {
      const innerIds = new Set(node.subCircuit.nodes.map((n) => n.id));
      for (const w of node.subCircuit.wires) {
        if (!innerIds.has(w.fromNodeId) || !innerIds.has(w.toNodeId)) {
          return {
            ok: false,
            error: `Import rejected: sub-circuit "${node.subCircuit.name}" has dangling wire.`,
          };
        }
      }
      for (const port of node.subCircuit.ports) {
        if (!innerIds.has(port.internalNodeId)) {
          return {
            ok: false,
            error: `Import rejected: sub-circuit "${node.subCircuit.name}" port references missing node.`,
          };
        }
      }
    }
  }

  return { ok: true };
}

export function parseSafeCircuitJson(
  rawText: string,
  byteSize: number,
): { ok: true; circuit: SavedCircuit } | { ok: false; error: string } {
  const actualBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(rawText).byteLength
      : rawText.length * 2;

  if (Math.max(byteSize, actualBytes) > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Import rejected: file exceeds ${MAX_IMPORT_BYTES / (1024 * 1024)} MB limit.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Import rejected: invalid JSON syntax.' };
  }

  const sanitized = sanitizeJsonValue(parsed);
  const result = SavedCircuitSchema.safeParse(sanitized);

  if (!result.success) {
    const issue = result.error.issues[0];
    return {
      ok: false,
      error: `Import rejected: ${issue?.path.join('.') || 'schema'} ${issue?.message || 'validation failed'}.`,
    };
  }

  const circuit = result.data as SavedCircuit;
  const integrity = validateCircuitGraphIntegrity(circuit);
  if (!integrity.ok) {
    return integrity;
  }

  return { ok: true, circuit };
}
