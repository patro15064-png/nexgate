import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BlueprintIdSchema,
  parseBlueprintPreference,
} from '../src/utils/blueprintPrefs.ts';
import {
  WORKSPACE_LAYOUTS,
  WorkspaceLayoutSchema,
  parseWorkspaceLayout,
} from '../src/utils/layoutPrefs.ts';
import {
  DEFAULT_PANEL_SIZES,
  clampPanelValue,
  parsePanelSizes,
} from '../src/utils/panelSizePrefs.ts';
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

test('parseWorkspaceLayout validates 1..7 and fails safe to 1 on tampered input', () => {
  assert.equal(WORKSPACE_LAYOUTS.length, 7);
  for (const id of ['1', '2', '3', '4', '5', '6', '7'] as const) {
    assert.equal(WorkspaceLayoutSchema.parse(id), id);
    assert.equal(parseWorkspaceLayout(id), id);
  }
  assert.equal(parseWorkspaceLayout(null), '1');
  assert.equal(parseWorkspaceLayout('99'), '1');
  assert.equal(parseWorkspaceLayout('0'), '1');
  assert.equal(parseWorkspaceLayout('__proto__'), '1');
  assert.equal(parseWorkspaceLayout({ layout: '4' }), '1');
});

test('parsePanelSizes validates and clamps tampered panel dimensions safely', () => {
  assert.equal(clampPanelValue(9999, 110, 560), 560);
  assert.equal(clampPanelValue(12, 110, 560), 110);
  assert.deepEqual(parsePanelSizes(null), DEFAULT_PANEL_SIZES);
  const clamped = parsePanelSizes({
    leftDrawerWidth: 9999,
    benchBottomHeight: 10,
    rightDockWidth: 'bad',
    bottomSplitPct: 70,
  });
  assert.equal(clamped.leftDrawerWidth, 520);
  assert.equal(clamped.benchBottomHeight, 110);
  assert.equal(clamped.rightDockWidth, DEFAULT_PANEL_SIZES.rightDockWidth);
  assert.equal(clamped.bottomSplitPct, 70);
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
