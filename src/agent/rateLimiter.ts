/**
 * Client-side per-API-key token-bucket rate limiter for BYOK AI requests (Phase 7).
 * Zero external dependencies; keys are hashed with FNV-1a before indexing so raw
 * secrets are never retained in limiter buckets or telemetry.
 */

export interface RateLimiterOptions {
  requestsPerMinute?: number;
  burstCapacity?: number;
}

export type RateLimitCheckResult =
  | {
      allowed: true;
      remaining: number;
      limit: number;
      burst: number;
    }
  | {
      allowed: false;
      error: 'rate_limited';
      retryAfterSeconds: number;
      remaining: 0;
      limit: number;
      burst: number;
    };

interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

export const DEFAULT_REQUESTS_PER_MINUTE = 100;
export const DEFAULT_BURST_CAPACITY = 20;

export function fingerprintApiKey(rawKey: string): string {
  const normalized = rawKey.trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `key_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export class ClientKeyRateLimiter {
  private readonly requestsPerMinute: number;
  private readonly burstCapacity: number;
  private readonly refillRatePerMs: number;
  private readonly buckets = new Map<string, BucketState>();

  constructor(options: RateLimiterOptions = {}) {
    this.requestsPerMinute = Math.max(
      1,
      options.requestsPerMinute ?? DEFAULT_REQUESTS_PER_MINUTE,
    );
    this.burstCapacity = Math.max(
      1,
      options.burstCapacity ?? DEFAULT_BURST_CAPACITY,
    );
    this.refillRatePerMs = this.requestsPerMinute / 60_000;
  }

  private refillBucket(keyId: string, nowMs: number): BucketState {
    const existing = this.buckets.get(keyId);
    if (!existing) {
      const fresh: BucketState = {
        tokens: this.burstCapacity,
        lastRefillMs: nowMs,
      };
      this.buckets.set(keyId, fresh);
      return fresh;
    }

    const elapsedMs = Math.max(0, nowMs - existing.lastRefillMs);
    if (elapsedMs > 0) {
      existing.tokens = Math.min(
        this.burstCapacity,
        existing.tokens + elapsedMs * this.refillRatePerMs,
      );
      existing.lastRefillMs = nowMs;
    }
    return existing;
  }

  consume(apiKey: string, nowMs = Date.now()): RateLimitCheckResult {
    const keyId = fingerprintApiKey(apiKey);
    const bucket = this.refillBucket(keyId, nowMs);

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return {
        allowed: true,
        remaining: Math.floor(bucket.tokens),
        limit: this.requestsPerMinute,
        burst: this.burstCapacity,
      };
    }

    const missingTokens = 1 - bucket.tokens;
    const waitMs = missingTokens / this.refillRatePerMs;
    const retryAfterSeconds = Math.max(1, Math.ceil(waitMs / 1000));

    return {
      allowed: false,
      error: 'rate_limited',
      retryAfterSeconds,
      remaining: 0,
      limit: this.requestsPerMinute,
      burst: this.burstCapacity,
    };
  }

  peekRemaining(apiKey: string, nowMs = Date.now()): number {
    const keyId = fingerprintApiKey(apiKey);
    const existing = this.buckets.get(keyId);
    if (!existing) return this.burstCapacity;
    const elapsedMs = Math.max(0, nowMs - existing.lastRefillMs);
    const tokens = Math.min(
      this.burstCapacity,
      existing.tokens + elapsedMs * this.refillRatePerMs,
    );
    return Math.floor(tokens);
  }

  reset(apiKey?: string): void {
    if (apiKey !== undefined) {
      this.buckets.delete(fingerprintApiKey(apiKey));
      return;
    }
    this.buckets.clear();
  }
}

export class ClientRateLimitError extends Error {
  readonly code = 'rate_limited' as const;
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(
      `Rate limit reached (rate_limited): wait ${retryAfterSeconds}s before sending another AI request.`,
    );
    this.name = 'ClientRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const agentKeyRateLimiter = new ClientKeyRateLimiter({
  requestsPerMinute: DEFAULT_REQUESTS_PER_MINUTE,
  burstCapacity: DEFAULT_BURST_CAPACITY,
});
