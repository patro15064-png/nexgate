import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeLatexText,
  generateCircuitikzExport,
  generateStructuralVerilog,
  generateVcdExport,
  IEEE_1364_IDENT_REGEX,
  sanitizeVerilogIdentifier,
} from '../src/utils/academicExport.ts';
import {
  createAirGappedFetch,
  isAirGappedMode,
  isAllowedAirGappedUrl,
  setAirGappedMode,
} from '../src/utils/offlineGuard.ts';
import type { CircuitNode, CircuitWire } from '../src/types/circuit.ts';

describe('Phase 12 — TeX-Escaped CircuiTikZ, IEEE-1364 Verilog & VCD Exports', () => {
  it('escapes all 10 special TeX characters and prevents LaTeX command injection', () => {
    const hostile = '\\write18{rm -rf} $a & b # c ^ d _ e ~ f % comment';
    const escaped = escapeLatexText(hostile);
    assert.ok(escaped.includes('\\textbackslash{}'));
    assert.ok(escaped.includes('\\{rm -rf\\}'));
    assert.ok(escaped.includes('\\$a'));
    assert.ok(escaped.includes('\\&'));
    assert.ok(escaped.includes('\\#'));
    assert.ok(escaped.includes('\\textasciicircum{}'));
    assert.ok(escaped.includes('\\_'));
    assert.ok(escaped.includes('\\textasciitilde{}'));
    assert.ok(escaped.includes('\\%'));

    const tikz = generateCircuitikzExport([], [], hostile);
    assert.ok(tikz.includes('\\begin{circuitikz}'));
    assert.ok(tikz.includes('\\end{circuitikz}'));
    assert.ok(!tikz.includes('\\write18{'));
  });

  it('enforces strict IEEE-1364 identifier regex in structural Verilog output', () => {
    const badId = sanitizeVerilogIdentifier('123; $finish(); // module');
    assert.ok(IEEE_1364_IDENT_REGEX.test(badId));

    const kwId = sanitizeVerilogIdentifier('module');
    assert.ok(IEEE_1364_IDENT_REGEX.test(kwId));
    assert.notEqual(kwId, 'module');

    const swA: CircuitNode = {
      id: 'sw1',
      type: 'SWITCH',
      label: 'A$in',
      x: 0,
      y: 0,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
    };
    const not1: CircuitNode = {
      id: 'not1',
      type: 'NOT',
      label: '9bad-inv; $stop',
      x: 120,
      y: 0,
      rotation: 0,
      pins: [
        { id: 'A', label: 'A', direction: 'input', offsetX: 0, offsetY: 20 },
        { id: 'Y', label: 'Y', direction: 'output', offsetX: 60, offsetY: 20 },
      ],
    };
    const p1: CircuitNode = {
      id: 'p1',
      type: 'PROBE',
      label: 'OUT_Y',
      x: 240,
      y: 0,
      rotation: 0,
      pins: [{ id: 'IN', label: 'IN', direction: 'input', offsetX: 0, offsetY: 20 }],
    };
    const wires: CircuitWire[] = [
      { id: 'w1', fromNodeId: 'sw1', fromPinId: 'OUT', toNodeId: 'not1', toPinId: 'A' },
      { id: 'w2', fromNodeId: 'not1', fromPinId: 'Y', toNodeId: 'p1', toPinId: 'IN' },
    ];

    const verilog = generateStructuralVerilog([swA, not1, p1], wires, 'test_mod');
    assert.ok(verilog.includes('module test_mod ('));
    assert.ok(verilog.includes('not u_9bad_inv_$stop ('));
    assert.ok(!verilog.includes('$stop;'));
    assert.ok(verilog.includes('endmodule'));
  });

  it('generates valid IEEE-1364 VCD waveform dumps across transitions', () => {
    const swA: CircuitNode = {
      id: 'sw1',
      type: 'SWITCH',
      label: 'CLK_IN',
      x: 0,
      y: 0,
      rotation: 0,
      pins: [{ id: 'OUT', label: 'OUT', direction: 'output', offsetX: 60, offsetY: 20 }],
    };
    const vcd = generateVcdExport(
      [swA],
      [
        { tMs: 0, values: { 'sw1:OUT': 0 } },
        { tMs: 25, values: { 'sw1:OUT': 1 } },
        { tMs: 50, values: { 'sw1:OUT': 0 } },
      ],
      'wave_demo',
    );
    assert.ok(vcd.includes('$timescale 1us $end'));
    assert.ok(vcd.includes('$var wire 1 a CLK_IN_OUT $end'));
    assert.ok(vcd.includes('$dumpvars'));
    assert.ok(vcd.includes('#25000'));
    assert.ok(vcd.includes('1a'));
  });
});

describe('Phase 12 — Air-Gapped Institutional Lock Guard', () => {
  it('blocks outbound external fetch and cross-origin bridge messages when locked', async () => {
    assert.equal(isAllowedAirGappedUrl('https://api.openai.com/v1/chat', 'http://localhost:5173'), false);
    assert.equal(isAllowedAirGappedUrl('/assets/app.js', 'http://localhost:5173'), true);
    assert.equal(isAllowedAirGappedUrl('http://localhost:5173/index.html', 'http://localhost:5173'), true);

    let locked = true;
    const calledUrls: string[] = [];
    const mockBaseFetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response('ok', { status: 200 });
    }) as typeof fetch;

    const guarded = createAirGappedFetch(
      mockBaseFetch,
      () => locked,
      () => 'https://nexgate.patro15064.workers.dev',
    );

    await assert.rejects(
      () => guarded('https://api.openai.com/v1/chat/completions'),
      /Air-Gapped Institutional Mode is active/,
    );
    assert.equal(calledUrls.length, 0);

    // Same-origin / offline PWA asset fetch stays allowed
    await guarded('/assets/simWorker.js');
    assert.equal(calledUrls.length, 1);

    // Toggle local Air-Gapped lock state cleanly without disrupting same-origin assets
    assert.equal(isAirGappedMode(), false);
    setAirGappedMode(true);
    try {
      assert.equal(isAirGappedMode(), true);
      const blockedDirect = createAirGappedFetch(mockBaseFetch);
      await assert.rejects(
        () => blockedDirect('https://openrouter.ai/api/v1/chat/completions'),
        /Air-Gapped Institutional Mode is active/,
      );
    } finally {
      setAirGappedMode(false);
    }
    assert.equal(isAirGappedMode(), false);

    locked = false;
  });
});
