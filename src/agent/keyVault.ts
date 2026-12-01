import type { AiProviderId, KeyStorageMode } from '../types/circuit';

const STORAGE_KEY_PREFIX = 'nexgate.byok.';
const ALL_PROVIDERS: ReadonlyArray<AiProviderId> = [
  'openai',
  'anthropic',
  'gemini',
  'openrouter',
];

function getBrowserStorage(mode: KeyStorageMode): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return mode === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function keyName(provider: AiProviderId): string {
  return `${STORAGE_KEY_PREFIX}${provider}`;
}

/**
 * Persists a BYOK API key cleanly in sessionStorage by default (tab-scoped),
 * or in localStorage only when the user explicitly opts in.
 */
export function setStoredKey(
  provider: AiProviderId,
  rawKey: string,
  mode: KeyStorageMode = 'session',
): void {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    throw new Error('API key cannot be empty.');
  }

  const targetStorage = getBrowserStorage(mode);
  const otherStorage = getBrowserStorage(mode === 'session' ? 'local' : 'session');

  try {
    otherStorage?.removeItem(keyName(provider));
  } catch {
    // Ignore storage cleanup errors
  }

  if (!targetStorage) {
    throw new Error('Browser storage is unavailable in this environment.');
  }

  targetStorage.setItem(keyName(provider), trimmed);
}

/**
 * Retrieves the stored API key for a provider (sessionStorage prioritized over localStorage).
 */
export function getStoredKey(provider: AiProviderId): string | null {
  try {
    const sessionVal = getBrowserStorage('session')?.getItem(keyName(provider));
    if (sessionVal && sessionVal.trim()) return sessionVal.trim();

    const localVal = getBrowserStorage('local')?.getItem(keyName(provider));
    if (localVal && localVal.trim()) return localVal.trim();

    return null;
  } catch {
    return null;
  }
}

export function getKeyStorageMode(provider: AiProviderId): KeyStorageMode | null {
  try {
    const sessionVal = getBrowserStorage('session')?.getItem(keyName(provider));
    if (sessionVal && sessionVal.trim()) return 'session';

    const localVal = getBrowserStorage('local')?.getItem(keyName(provider));
    if (localVal && localVal.trim()) return 'local';

    return null;
  } catch {
    return null;
  }
}

export function hasStoredKey(provider: AiProviderId): boolean {
  return Boolean(getStoredKey(provider));
}

export function hasAnyStoredKey(): boolean {
  return ALL_PROVIDERS.some((p) => hasStoredKey(p));
}

export function getFirstConnectedProvider(): AiProviderId | null {
  return ALL_PROVIDERS.find((p) => hasStoredKey(p)) ?? null;
}

/**
 * Immediately clears the provider API key from both sessionStorage and localStorage.
 */
export function clearStoredKey(provider: AiProviderId): void {
  try {
    getBrowserStorage('session')?.removeItem(keyName(provider));
    getBrowserStorage('local')?.removeItem(keyName(provider));
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

export function clearAllStoredKeys(): void {
  for (const provider of ALL_PROVIDERS) {
    clearStoredKey(provider);
  }
}

/**
 * Returns a masked visual token (never reveals the full secret key in DOM text).
 */
export function maskStoredKey(provider: AiProviderId): string {
  const key = getStoredKey(provider);
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `••••••••${key.slice(-4)}`;
}

/**
 * Strips raw API keys, auth headers, and provider key token patterns from any text/error.
 */
export function redactSecretFromText(
  rawText: string,
  explicitSecret?: string | null,
): string {
  let clean = rawText || 'Request failed.';

  if (explicitSecret && explicitSecret.trim().length >= 4) {
    const escaped = explicitSecret.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(escaped, 'g'), '[REDACTED_KEY]');
  }

  // Scrub all connected keys in case another key surfaced
  for (const p of ALL_PROVIDERS) {
    const k = getStoredKey(p);
    if (k && k.length >= 4) {
      const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      clean = clean.replace(new RegExp(escaped, 'g'), '[REDACTED_KEY]');
    }
  }

  // Scrub generic API key / header patterns
  clean = clean
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/(x-api-key|x-goog-api-key)\s*[:=]\s*[A-Za-z0-9._\-+/=]+/gi, '$1: [REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b(sk-ant-[A-Za-z0-9\-_]{8,}|sk-or-v1-[A-Za-z0-9\-_]{8,}|sk-[A-Za-z0-9\-_]{12,}|AIza[A-Za-z0-9\-_]{16,})\b/g, '[REDACTED_KEY]');

  return clean;
}
