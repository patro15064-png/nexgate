import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BlueprintIdSchema,
  parseBlueprintPreference,
} from '../src/utils/blueprintPrefs.ts';
import { fuzzyMatchScore } from '../src/utils/fuzzySearch.ts';

test('parseBlueprintPreference validates A/B and fails safe to A on tampered input', () => {
  assert.equal(BlueprintIdSchema.parse('A'), 'A');
  assert.equal(BlueprintIdSchema.parse('B'), 'B');

  assert.equal(parseBlueprintPreference('B'), 'B');
  assert.equal(parseBlueprintPreference('A'), 'A');
  assert.equal(parseBlueprintPreference(null), 'A');
  assert.equal(parseBlueprintPreference('C_INJECTED'), 'A');
  assert.equal(parseBlueprintPreference('__proto__'), 'A');
  assert.equal(parseBlueprintPreference({ blueprint: 'B' }), 'A');
});

test('fuzzyMatchScore ranks exact, prefix, substring, and subsequence matches cleanly', () => {
  const exact = fuzzyMatchScore('74ls00 quad 2-input nand', '74LS00 Quad 2-Input NAND');
  const prefix = fuzzyMatchScore('74ls', '74LS00 Quad 2-Input NAND');
  const substr = fuzzyMatchScore('quad', '74LS00 Quad 2-Input NAND');
  const subseq = fuzzyMatchScore('74nd', '74LS00 Quad 2-Input NAND');
  const miss = fuzzyMatchScore('zzzz', '74LS00 Quad 2-Input NAND');

  assert.equal(exact, 1000);
  assert.ok(prefix !== null && substr !== null && subseq !== null);
  assert.ok(prefix > substr);
  assert.ok(substr > subseq);
  assert.ok(subseq > 0);
  assert.equal(miss, null);
  assert.equal(fuzzyMatchScore('', 'Any Item'), 0);
});
