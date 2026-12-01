import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ClientKeyRateLimiter,
  fingerprintApiKey,
} from '../src/agent/rateLimiter.ts';
import {
  evaluateBooleanAst,
  MAX_BOOLEAN_EXPRESSION_LENGTH,
  parseBooleanExpression,
} from '../src/engine/booleanParser.ts';
import {
  escapeXml,
  MAX_IMPORT_BYTES,
  parseSafeCircuitJson,
  sanitizeJsonValue,
} from '../src/utils/security.ts';

describe('ClientKeyRateLimiter (per-API-key token bucket)', () => {
  it('allows requests under limit and isolates limits per API key', () => {
    const limiter = new ClientKeyRateLimiter({
      requestsPerMinute: 100,
      burstCapacity: 20,
    });
    const t0 = 1_000_000;

    for (let i = 0; i < 20; i++) {
      const res = limiter.consume('sk-user-alpha-secret', t0);
      assert.equal(res.allowed, true);
      assert.equal(res.remaining, 19 - i);
    }

    const otherUser = limiter.consume('sk-user-beta-secret', t0);
    assert.equal(otherUser.allowed, true);
    assert.equal(otherUser.remaining, 19);
    assert.notEqual(
      fingerprintApiKey('sk-user-alpha-secret'),
      'sk-user-alpha-secret',
    );
  });

  it('rejects requests over burst limit with rate_limited and retryAfterSeconds', () => {
    const limiter = new ClientKeyRateLimiter({
      requestsPerMinute: 100,
      burstCapacity: 20,
    });
    const t0 = 2_000_000;

    for (let i = 0; i < 20; i++) {
      assert.equal(limiter.consume('sk-burst-key', t0).allowed, true);
    }

    const blocked = limiter.consume('sk-burst-key', t0);
    assert.equal(blocked.allowed, false);
    if (!blocked.allowed) {
      assert.equal(blocked.error, 'rate_limited');
      assert.equal(blocked.retryAfterSeconds, 1);
    }
  });

  it('refills tokens and resets capacity after window expiry', () => {
    const limiter = new ClientKeyRateLimiter({
      requestsPerMinute: 100,
      burstCapacity: 20,
    });
    const t0 = 3_000_000;

    for (let i = 0; i < 20; i++) {
      limiter.consume('sk-reset-key', t0);
    }
    assert.equal(limiter.consume('sk-reset-key', t0).allowed, false);

    // After 15 seconds, ~25 tokens refill (clamped at burstCapacity 20)
    const afterExpiry = limiter.consume('sk-reset-key', t0 + 15_000);
    assert.equal(afterExpiry.allowed, true);
    assert.equal(afterExpiry.remaining, 19);
  });
});

describe('Safe Recursive-Descent Boolean Parser', () => {
  it('evaluates standard Boolean expressions without eval', () => {
    const ast = parseBooleanExpression("A'B + AB'");
    assert.equal(evaluateBooleanAst(ast, { A: 0, B: 0 }), 0);
    assert.equal(evaluateBooleanAst(ast, { A: 0, B: 1 }), 1);
    assert.equal(evaluateBooleanAst(ast, { A: 1, B: 0 }), 1);
    assert.equal(evaluateBooleanAst(ast, { A: 1, B: 1 }), 0);
  });

  it('rejects disallowed non-Boolean tokens and excessive length/depth', () => {
    assert.throws(() => parseBooleanExpression('document.cookie'));
    assert.throws(() => parseBooleanExpression('<script>alert(1)</script>'));
    assert.throws(() => parseBooleanExpression('${process.env}'));
    assert.throws(() => parseBooleanExpression('A; process.exit(0)'));
    assert.throws(() =>
      parseBooleanExpression('A'.repeat(MAX_BOOLEAN_EXPRESSION_LENGTH + 1)),
    );
    assert.throws(() =>
      parseBooleanExpression(`${'('.repeat(70)}A${')'.repeat(70)}`),
    );
  });
});

describe('Security Sanitization, Import Guards & XML Escaping', () => {
  it('strips prototype-pollution keys recursively', () => {
    const payload = JSON.parse(
      '{"id":"c1","__proto__":{"polluted":true},"nested":{"constructor":"bad","prototype":"bad","ok":1}}',
    );
    const clean = sanitizeJsonValue(payload) as Record<string, unknown>;
    assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false);
    assert.equal((clean as { polluted?: boolean }).polluted, undefined);
    const nested = clean.nested as Record<string, unknown>;
    assert.equal(Object.prototype.hasOwnProperty.call(nested, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(nested, 'prototype'), false);
    assert.equal(nested.ok, 1);
  });

  it('rejects oversized imports and dangling wire references', () => {
    const oversized = parseSafeCircuitJson('x'.repeat(MAX_IMPORT_BYTES + 10), 10);
    assert.equal(oversized.ok, false);

    const dangling = parseSafeCircuitJson(
      JSON.stringify({
        id: 'c1',
        name: 'bad-wire',
        schemaVersion: 1,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        nodes: [],
        wires: [
          {
            id: 'w1',
            fromNodeId: 'missing1',
            fromPinId: 'Y',
            toNodeId: 'missing2',
            toPinId: 'A',
          },
        ],
      }),
      256,
    );
    assert.equal(dangling.ok, false);
  });

  it('escapes XML special characters for SVG export safety', () => {
    assert.equal(
      escapeXml(`<script>alert("xss"&'1')</script>`),
      '&lt;script&gt;alert(&quot;xss&quot;&amp;&#39;1&#39;)&lt;/script&gt;',
    );
  });
});
