import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LAB_PRESETS } from '../src/data/presets.ts';
import {
  getShowcaseEntry,
  parseShowcaseId,
  SHOWCASE_SUITE,
} from '../src/data/showcase.ts';
import { VIEW_MODES, parseViewMode } from '../src/utils/viewModePrefs.ts';

describe('M9 — cockpit polish, command palette and showcase suite', () => {
  it('provides exactly five Zod-validated single-screen cockpit view modes', () => {
    assert.equal(VIEW_MODES.length, 5);
    assert.equal(parseViewMode('scope'), 'scope');
    assert.equal(parseViewMode('tampered'), 'design');
  });

  it('defines six unique showcase demos mapped to existing lab presets', () => {
    assert.equal(SHOWCASE_SUITE.length, 6);
    const ids = new Set(SHOWCASE_SUITE.map((entry) => entry.id));
    assert.equal(ids.size, 6);
    const presetIds = new Set(LAB_PRESETS.map((preset) => preset.id));
    for (const entry of SHOWCASE_SUITE) {
      assert.ok(presetIds.has(entry.presetKey), `missing preset ${entry.presetKey}`);
      assert.ok(getShowcaseEntry(entry.id));
    }
  });

  it('rejects unknown showcase IDs and preserves known demo metadata', () => {
    assert.equal(parseShowcaseId('not-a-demo'), null);
    assert.equal(parseShowcaseId('4bit-adder'), '4bit-adder');
    assert.equal(getShowcaseEntry('shift-register').presetKey, 'preset-shift-194');
  });

  it('keeps all showcase view modes inside the supported cockpit set', () => {
    const modeIds = new Set(VIEW_MODES.map((mode) => mode.id));
    for (const entry of SHOWCASE_SUITE) assert.ok(modeIds.has(entry.viewMode));
  });
});
