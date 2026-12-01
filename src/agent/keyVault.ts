import type { AiProviderId } from '../types/circuit';

const SESSION_KEY_PREFIX = 'nexgate.byok.';

/**
 * Ephemeral BYOK API key manager stub (Phase 5).
 * Stores keys in sessionStorage by default (auto-wiped when tab closes), never logged.
 */
export function hasStoredKey(provider: AiProviderId): boolean {
  try {
    return Boolean(window.sessionStorage.getItem(`${SESSION_KEY_PREFIX}${provider}`));
  } catch {
    return false;
  }
}

export function clearStoredKey(provider: AiProviderId): void {
  try {
    window.sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${provider}`);
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}
