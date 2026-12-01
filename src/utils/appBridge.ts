/**
 * Interlinked App Bridge stub (Phase 6):
 * lz-string URL hash sharing & origin-checked postMessage companion app hooks.
 */
export const ALLOWED_BRIDGE_ORIGINS: ReadonlySet<string> = new Set();

export function isAllowedOrigin(origin: string): boolean {
  return ALLOWED_BRIDGE_ORIGINS.has(origin);
}
