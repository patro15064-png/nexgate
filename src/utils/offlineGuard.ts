/**
 * Air-Gapped Institutional Mode guard (PRD Part 2 Section 5).
 * When enabled, blocks all external outbound fetch(), BYOK AI requests,
 * and cross-origin postMessage bridge traffic while keeping local EDA 100% functional.
 */
export const AIR_GAPPED_STORAGE_KEY = 'nexgate_airgapped_mode';

let cachedAirGapped: boolean | null = null;
const listeners = new Set<() => void>();
let fetchGuardInstalled = false;

function readInitialAirGapped(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(AIR_GAPPED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isAirGappedMode(): boolean {
  if (cachedAirGapped === null) {
    cachedAirGapped = readInitialAirGapped();
  }
  return cachedAirGapped;
}

export function setAirGappedMode(enabled: boolean): void {
  cachedAirGapped = Boolean(enabled);
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AIR_GAPPED_STORAGE_KEY, cachedAirGapped ? '1' : '0');
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeAirGappedMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isAllowedAirGappedUrl(rawUrl: string, currentOrigin: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;

  try {
    const base = currentOrigin && currentOrigin !== 'null' ? currentOrigin : 'http://localhost';
    const parsed = new URL(trimmed, base);
    return parsed.origin === base;
  } catch {
    return false;
  }
}

/**
 * Wraps any fetch implementation so Air-Gapped Institutional Mode blocks
 * all external origins while permitting local/same-origin PWA assets.
 */
export function createAirGappedFetch(
  baseFetch: typeof fetch,
  getLocked: () => boolean = isAirGappedMode,
  getOrigin: () => string = () =>
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (getLocked()) {
      const targetUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (!isAllowedAirGappedUrl(targetUrl, getOrigin())) {
        return Promise.reject(
          new Error('Air-Gapped Institutional Mode is active: outbound fetch blocked.'),
        );
      }
    }
    return baseFetch(input, init);
  };
}

export function installAirGappedFetchGuard(): void {
  if (fetchGuardInstalled || typeof globalThis.fetch !== 'function') return;
  const nativeFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = createAirGappedFetch(nativeFetch);
  fetchGuardInstalled = true;
}
