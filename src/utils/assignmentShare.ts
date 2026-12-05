import { z } from 'zod';
import type { SavedCircuit, TestbenchRow } from '../types/circuit';
import {
  MAX_IMPORT_BYTES,
  sanitizeJsonValue,
  SavedCircuitSchema,
  validateCircuitGraphIntegrity,
} from './security.ts';

export const ASSIGNMENT_HASH_PREFIX = '#assignment=';
export const MAX_ASSIGNMENT_COMPRESSED_CHARS = 512 * 1024;
export const MAX_ASSIGNMENT_VECTORS = 10_000;

const AssignmentVectorSchema = z.object({
  cycle: z.number().int().positive().max(MAX_ASSIGNMENT_VECTORS),
  inputs: z.record(z.string().min(1).max(64), z.union([z.literal(0), z.literal(1)])),
  expected: z.record(
    z.string().min(1).max(64),
    z.union([z.literal(0), z.literal(1), z.literal('Z'), z.literal('X')]),
  ),
});

export const AssignmentPayloadSchema = z.object({
  version: z.literal(1),
  title: z.string().min(1).max(120),
  circuit: SavedCircuitSchema,
  vectors: z.array(AssignmentVectorSchema).max(MAX_ASSIGNMENT_VECTORS),
  passingScorePct: z.number().finite().min(0).max(100),
});

export type AssignmentPayload = z.infer<typeof AssignmentPayloadSchema>;

function encodeBase64Url(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(encoded: string): string {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function createAssignmentPayload(
  title: string,
  circuit: SavedCircuit,
  vectors: TestbenchRow[],
  passingScorePct = 100,
): { ok: true; payload: AssignmentPayload } | { ok: false; error: string } {
  const candidate: AssignmentPayload = {
    version: 1,
    title: title.trim(),
    circuit,
    vectors,
    passingScorePct,
  };
  const parsed = AssignmentPayloadSchema.safeParse(sanitizeJsonValue(candidate));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `Assignment rejected (${issue?.path?.join('.') || 'schema'}): ${issue?.message ?? 'invalid assignment'}`,
    };
  }
  const integrity = validateCircuitGraphIntegrity(parsed.data.circuit);
  if (!integrity.ok) return { ok: false, error: integrity.error };
  return { ok: true, payload: parsed.data };
}

export function encodeAssignmentToShareHash(payload: AssignmentPayload):
  | { ok: true; hash: string }
  | { ok: false; error: string } {
  const checked = AssignmentPayloadSchema.safeParse(sanitizeJsonValue(payload));
  if (!checked.success) {
    return { ok: false, error: 'Assignment payload failed Zod validation.' };
  }
  const json = JSON.stringify(checked.data);
  if (new TextEncoder().encode(json).byteLength > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'Assignment exceeds the 2 MB payload limit.' };
  }
  const encoded = encodeBase64Url(json);
  if (encoded.length > MAX_ASSIGNMENT_COMPRESSED_CHARS) {
    return { ok: false, error: 'Assignment share payload is too large.' };
  }
  return { ok: true, hash: `${ASSIGNMENT_HASH_PREFIX}${encoded}` };
}

export function decodeAssignmentFromShareHash(rawHash: string):
  | { ok: true; payload: AssignmentPayload }
  | { ok: false; error: string } {
  const trimmed = rawHash.trim();
  if (!trimmed.startsWith(ASSIGNMENT_HASH_PREFIX)) {
    return { ok: false, error: 'No NexGate assignment payload found.' };
  }
  const encoded = trimmed.slice(ASSIGNMENT_HASH_PREFIX.length);
  if (!encoded || encoded.length > MAX_ASSIGNMENT_COMPRESSED_CHARS) {
    return { ok: false, error: 'Assignment share payload is empty or too large.' };
  }
  let jsonText: string | null = null;
  try {
    jsonText = decodeBase64Url(encoded);
  } catch {
    return { ok: false, error: 'Failed to decompress assignment payload.' };
  }
  if (!jsonText) return { ok: false, error: 'Assignment payload could not be decoded.' };
  if (new TextEncoder().encode(jsonText).byteLength > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'Decoded assignment exceeds the 2 MB payload limit.' };
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Assignment payload contained malformed JSON.' };
  }
  const parsed = AssignmentPayloadSchema.safeParse(sanitizeJsonValue(parsedJson));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `Assignment rejected (${issue?.path?.join('.') || 'schema'}): ${issue?.message ?? 'invalid assignment'}`,
    };
  }
  const integrity = validateCircuitGraphIntegrity(parsed.data.circuit);
  if (!integrity.ok) return integrity;
  return { ok: true, payload: parsed.data };
}

export function buildAssignmentShareUrl(payload: AssignmentPayload): string {
  const encoded = encodeAssignmentToShareHash(payload);
  if (!encoded.ok) throw new Error(encoded.error);
  if (typeof window === 'undefined') return encoded.hash;
  return `${window.location.origin}${window.location.pathname}${encoded.hash}`;
}

export const encodeAssignmentShare = encodeAssignmentToShareHash;
export const decodeAssignmentShare = decodeAssignmentFromShareHash;
