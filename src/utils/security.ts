/**
 * Baseline security utilities enforcing PRD Section 6 controls from Day 1:
 * - Prototype-pollution key stripping (__proto__, constructor, prototype)
 * - XML entity escaping for safe SVG exports
 * - Import size and entity count limits
 */

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CIRCUIT_NODES = 500;
export const MAX_CIRCUIT_WIRES = 1500;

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
