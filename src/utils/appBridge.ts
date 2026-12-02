import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from 'lz-string';
import { z } from 'zod';
import type { SavedCircuit } from '../types/circuit';
import {
  MAX_IMPORT_BYTES,
  sanitizeJsonValue,
  SavedCircuitSchema,
  validateCircuitGraphIntegrity,
} from './security.ts';
import { isAirGappedMode } from './offlineGuard.ts';

const HASH_PARAM_PREFIX = '#ckt=';
const MAX_COMPRESSED_HASH_CHARS = 512 * 1024;

/**
 * Explicit allowlist of trusted companion app origins permitted to interact
 * via window.postMessage (never wildcard '*').
 */
export const ALLOWED_BRIDGE_ORIGINS: ReadonlySet<string> = new Set([
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'https://nexgate.patro15064.workers.dev',
  'https://nexgate-eda.vercel.app',
  'https://patro15064-png.github.io',
]);

export function isAllowedOrigin(
  origin: string,
  extraAllowlist?: ReadonlySet<string>,
): boolean {
  if (!origin || origin === 'null' || origin === '*') return false;
  if (ALLOWED_BRIDGE_ORIGINS.has(origin)) return true;
  if (extraAllowlist?.has(origin)) return true;
  return false;
}

/**
 * Encodes a schematic cleanly into a compact lz-string URL hash (#ckt=...)
 * stripping transient simulation state and guaranteeing zero secrets are included.
 */
export function encodeCircuitToShareHash(circuit: SavedCircuit): string {
  const compact: SavedCircuit = sanitizeJsonValue({
    id: circuit.id,
    name: circuit.name.slice(0, 80),
    schemaVersion: circuit.schemaVersion,
    createdAt: circuit.createdAt,
    updatedAt: circuit.updatedAt,
    nodes: circuit.nodes.map((n) => ({
      ...n,
      state: undefined,
      busState: undefined,
    })),
    wires: circuit.wires.map((w) => ({
      ...w,
      value: undefined,
      busValue: undefined,
    })),
  });

  const compressed = compressToEncodedURIComponent(JSON.stringify(compact));
  return `${HASH_PARAM_PREFIX}${compressed}`;
}

export function buildShareableUrl(circuit: SavedCircuit): string {
  const hash = encodeCircuitToShareHash(circuit);
  if (typeof window === 'undefined') return hash;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}${hash}`;
}

/**
 * Safely decodes an lz-string URL hash payload with size caps, prototype-pollution
 * key stripping, and full Zod schema validation.
 */
export function decodeCircuitFromShareHash(
  rawHash: string,
): { ok: true; circuit: SavedCircuit } | { ok: false; error: string } {
  const trimmed = rawHash.trim();
  if (!trimmed.startsWith(HASH_PARAM_PREFIX)) {
    return { ok: false, error: 'No NexGate circuit hash payload found.' };
  }

  const encoded = trimmed.slice(HASH_PARAM_PREFIX.length);
  if (!encoded || encoded.length > MAX_COMPRESSED_HASH_CHARS) {
    return {
      ok: false,
      error: 'Shared URL payload is empty or exceeds size cap.',
    };
  }

  let jsonText: string | null = null;
  try {
    jsonText = decompressFromEncodedURIComponent(encoded);
  } catch {
    return { ok: false, error: 'Failed to decompress shared URL payload.' };
  }

  if (!jsonText) {
    return { ok: false, error: 'Shared URL payload could not be decoded.' };
  }

  const byteSize = new TextEncoder().encode(jsonText).byteLength;
  if (byteSize > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Shared circuit exceeds ${MAX_IMPORT_BYTES / (1024 * 1024)} MB limit.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Shared URL payload contained malformed JSON.' };
  }

  const sanitized = sanitizeJsonValue(parsed);
  const check = SavedCircuitSchema.safeParse(sanitized);
  if (!check.success) {
    const issue = check.error.issues[0];
    return {
      ok: false,
      error: `Shared circuit rejected (${issue?.path?.join('.') || 'schema'}): ${issue?.message ?? 'invalid schema'}`,
    };
  }

  const circuit = check.data as SavedCircuit;
  const integrity = validateCircuitGraphIntegrity(circuit);
  if (!integrity.ok) {
    return integrity;
  }

  return { ok: true, circuit };
}

export const BridgeIncomingMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('NEXGATE_PING'),
    requestId: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal('NEXGATE_LOAD_CIRCUIT'),
    requestId: z.string().max(64).optional(),
    circuit: SavedCircuitSchema,
  }),
  z.object({
    type: z.literal('NEXGATE_REQUEST_EXPORT'),
    requestId: z.string().max(64).optional(),
  }),
]);

export type BridgeIncomingMessage = z.infer<typeof BridgeIncomingMessageSchema>;

export interface BridgeHandlers {
  onLoadCircuit: (circuit: SavedCircuit) => void;
  getCurrentSnapshot: () => SavedCircuit;
}

export function processBridgeMessageEvent(
  event: {
    origin: string;
    data: unknown;
    source?: { postMessage: (message: unknown, targetOrigin: string) => void } | null;
  },
  handlers: BridgeHandlers,
  extraAllowlist?: ReadonlySet<string>,
):
  | { accepted: true; type: BridgeIncomingMessage['type']; response?: unknown }
  | { accepted: false; reason: 'untrusted_origin' | 'invalid_payload' | 'air_gapped_locked' } {
  if (isAirGappedMode()) {
    return { accepted: false, reason: 'air_gapped_locked' };
  }
  if (!isAllowedOrigin(event.origin, extraAllowlist)) {
    return { accepted: false, reason: 'untrusted_origin' };
  }

  const sanitized = sanitizeJsonValue(event.data);
  const parsed = BridgeIncomingMessageSchema.safeParse(sanitized);
  if (!parsed.success) {
    return { accepted: false, reason: 'invalid_payload' };
  }

  const msg = parsed.data;
  if (msg.type === 'NEXGATE_PING') {
    const response = {
      type: 'NEXGATE_PONG',
      requestId: msg.requestId,
      app: 'nexgate',
    };
    event.source?.postMessage(response, event.origin);
    return { accepted: true, type: msg.type, response };
  }

  if (msg.type === 'NEXGATE_LOAD_CIRCUIT') {
    const incomingCircuit = msg.circuit as SavedCircuit;
    const integrity = validateCircuitGraphIntegrity(incomingCircuit);
    if (!integrity.ok) {
      return { accepted: false, reason: 'invalid_payload' };
    }
    handlers.onLoadCircuit(incomingCircuit);
    const response = {
      type: 'NEXGATE_CIRCUIT_LOADED',
      requestId: msg.requestId,
      circuitId: incomingCircuit.id,
    };
    event.source?.postMessage(response, event.origin);
    return { accepted: true, type: msg.type, response };
  }

  const snapshot = handlers.getCurrentSnapshot();
  const response = {
    type: 'NEXGATE_EXPORT_SNAPSHOT',
    requestId: msg.requestId,
    circuit: snapshot,
  };
  event.source?.postMessage(response, event.origin);
  return { accepted: true, type: msg.type, response };
}
