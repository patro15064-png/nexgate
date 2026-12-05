import { useMemo, useState } from 'react';
import { Cpu, RefreshCw, ScanSearch } from 'lucide-react';
import { runSimulationTick } from '../engine/simulator';
import {
  simplifyTruthTable,
  synthesizeCircuitViaElk,
  truthTableFromBooleanExpression,
  type TruthTableCell,
} from '../engine/synthesizer';
import {
  generateFsmVerilog,
  generateFsmVhdl,
  parseFsmDefinitionJson,
} from '../engine/fsmSynthesizer';
import { useCircuitStore } from '../store/useCircuitStore';
import type { CircuitNode } from '../types/circuit';

const DEFAULT_VARS = ['A', 'B', 'C', 'D'];
const GROUP_COLORS = ['#A78BFA', '#38BDF8', '#34D399', '#FBBF24', '#F472B6'];

interface ScannedInput {
  nodeId: string;
  label: string;
  kind: 'SWITCH' | 'DIP_BIT';
  bitIndex?: 0 | 1 | 2 | 3;
}

function defaultOutputs(numVars: number): TruthTableCell[] {
  const len = 1 << numVars;
  // Default 2-var XOR (0, 1, 1, 0) or all zeros so converter is immediately instructive
  if (numVars === 2) return [0, 1, 1, 0];
  return Array.from({ length: len }, () => 0);
}

function formatBinaryRow(row: number, numVars: number): string {
  return row.toString(2).padStart(numVars, '0');
}

export function LogicConverter() {
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const appendSynthesizedCircuit = useCircuitStore((s) => s.appendSynthesizedCircuit);

  const [varCount, setVarCount] = useState(2);
  const [vars, setVars] = useState<string[]>(['A', 'B']);
  const [outputs, setOutputs] = useState<TruthTableCell[]>(() => defaultOutputs(2));
  const [exprInput, setExprInput] = useState("A'B + AB'");
  const [selectedProbeId, setSelectedProbeId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'kmap' | 'fsm'>('table');
  const [fsmJson, setFsmJson] = useState(
    '{\n  "name": "traffic_fsm",\n  "initialState": "IDLE",\n  "states": ["IDLE", "RUN"],\n  "transitions": [\n    {"from":"IDLE","to":"RUN","input":"start","output":"active"},\n    {"from":"RUN","to":"IDLE","input":"reset","output":""}\n  ]\n}',
  );
  const [fsmHdl, setFsmHdl] = useState<'verilog' | 'vhdl'>('verilog');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const probes = useMemo(
    () => nodes.filter((n) => n.type === 'PROBE'),
    [nodes],
  );

  const simplified = useMemo(
    () => simplifyTruthTable(vars, outputs),
    [vars, outputs],
  );

  const handleVarCountChange = (count: number) => {
    const nextVars = DEFAULT_VARS.slice(0, count);
    setVarCount(count);
    setVars(nextVars);
    setOutputs(defaultOutputs(count));
    setStatusMsg(null);
  };

  const toggleOutputAt = (minterm: number) => {
    setOutputs((prev) => {
      const next = [...prev];
      const cur = next[minterm] ?? 0;
      next[minterm] = cur === 0 ? 1 : cur === 1 ? 'X' : 0;
      return next;
    });
  };

  /**
   * Scans placed switches & selected probe into Truth Table + SOP/POS,
   * while guaranteeing original switch states are preserved/restored cleanly.
   */
  const handleScanCircuit = () => {
    const targetProbe =
      probes.find((p) => p.id === selectedProbeId) ?? probes[0];

    if (!targetProbe) {
      setStatusMsg({
        kind: 'error',
        text: 'Place at least one Logic Probe (LED) to scan circuit output.',
      });
      return;
    }

    const inputs: ScannedInput[] = [];
    for (const node of nodes) {
      if (node.type === 'SWITCH') {
        inputs.push({ nodeId: node.id, label: node.label, kind: 'SWITCH' });
      } else if (node.type === 'DIP_SW4') {
        for (let b = 0; b < 4; b++) {
          inputs.push({
            nodeId: node.id,
            label: `${node.label}.D${b}`,
            kind: 'DIP_BIT',
            bitIndex: b as 0 | 1 | 2 | 3,
          });
        }
      }
    }

    if (inputs.length === 0) {
      setStatusMsg({
        kind: 'error',
        text: 'Place at least one Toggle Switch or DIP Switch to scan inputs.',
      });
      return;
    }

    if (inputs.length > 4) {
      setStatusMsg({
        kind: 'error',
        text: `Found ${inputs.length} input switches (scanner supports up to 4 variables).`,
      });
      return;
    }

    // Snapshot original switch states so scanning never alters live switch positions
    const originalSwitchSnapshot = new Map<
      string,
      { switchValue?: 0 | 1; dipValues?: [0 | 1, 0 | 1, 0 | 1, 0 | 1] }
    >();
    for (const n of nodes) {
      if (n.type === 'SWITCH' || n.type === 'DIP_SW4') {
        originalSwitchSnapshot.set(n.id, {
          switchValue: n.switchValue,
          dipValues: n.dipValues ? [...n.dipValues] : undefined,
        });
      }
    }

    const totalRows = 1 << inputs.length;
    const nextOutputs: TruthTableCell[] = [];

    try {
      for (let row = 0; row < totalRows; row++) {
        const clonedNodes: CircuitNode[] = nodes.map((n) => ({
          ...n,
          pins: n.pins.map((p) => ({ ...p })),
          dipValues: n.dipValues ? [...n.dipValues] : undefined,
        }));

        for (let i = 0; i < inputs.length; i++) {
          const bitPos = inputs.length - 1 - i;
          const bitVal = ((row >> bitPos) & 1) as 0 | 1;
          const inp = inputs[i];
          const targetNode = clonedNodes.find((n) => n.id === inp.nodeId);
          if (!targetNode) continue;

          if (inp.kind === 'SWITCH') {
            targetNode.switchValue = bitVal;
          } else if (inp.kind === 'DIP_BIT' && inp.bitIndex !== undefined) {
            const bits: [0 | 1, 0 | 1, 0 | 1, 0 | 1] = targetNode.dipValues ?? [0, 0, 0, 0];
            bits[inp.bitIndex] = bitVal;
            targetNode.dipValues = bits;
          }
        }

        const sim = runSimulationTick(clonedNodes, wires, { requirePower });
        const outVal = sim.nodeStates[targetProbe.id]?.IN;
        nextOutputs.push(outVal === 1 ? 1 : outVal === 0 ? 0 : 'X');
      }
    } finally {
      // Explicitly verify/restore original switch states in store if anything touched them
      useCircuitStore.setState((state) => ({
        nodes: state.nodes.map((n) => {
          const snap = originalSwitchSnapshot.get(n.id);
          if (!snap) return n;
          return {
            ...n,
            switchValue: snap.switchValue,
            dipValues: snap.dipValues,
          };
        }),
      }));
    }

    const scannedVars = inputs.map((_, idx) => DEFAULT_VARS[idx] ?? `X${idx}`);
    setVarCount(scannedVars.length);
    setVars(scannedVars);
    setOutputs(nextOutputs);
    const nextSimp = simplifyTruthTable(scannedVars, nextOutputs);
    setExprInput(nextSimp.sopExpression);
    setStatusMsg({
      kind: 'info',
      text: `Scanned ${inputs.length} input(s) -> ${targetProbe.label} (switch states restored).`,
    });
  };

  const handleParseBoolean = () => {
    try {
      const parsed = truthTableFromBooleanExpression(exprInput);
      setVarCount(parsed.vars.length);
      setVars(parsed.vars);
      setOutputs(parsed.outputs);
      setStatusMsg({
        kind: 'info',
        text: `Parsed "${exprInput.trim()}" (${parsed.vars.join(', ')}).`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Invalid Boolean expression.',
      });
    }
  };

  const handleSynthesize = async (mode: 'gates' | 'nand') => {
    setBusy(true);
    try {
      const maxExistingY = nodes.reduce((acc, n) => Math.max(acc, n.y + 160), 60);
      const { nodes: synNodes, wires: synWires, sopExpression } =
        await synthesizeCircuitViaElk(vars, outputs, mode, {
          x: 60,
          y: nodes.length > 0 ? maxExistingY : 60,
        });
      appendSynthesizedCircuit(synNodes, synWires);
      setStatusMsg({
        kind: 'info',
        text: `Built ${mode === 'nand' ? 'NAND-only' : 'Gate'} circuit for Y = ${sopExpression}.`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Synthesis failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
      {/* Top Action Bar: Scan Circuit + Variable Selector */}
      <div className="p-2.5 border-b border-outline bg-surface flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleScanCircuit}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-surface-container border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
          >
            <ScanSearch className="w-3.5 h-3.5 text-accent" />
            <span>SCAN CIRCUIT</span>
          </button>

          {probes.length > 1 && (
            <select
              aria-label="Target Probe for Scan"
              value={selectedProbeId || probes[0]?.id || ''}
              onChange={(e) => setSelectedProbeId(e.target.value)}
              className="bg-surface-container border border-outline rounded-sm px-2 py-1.5 font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary"
            >
              {probes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Boolean Expression Input (Safe Recursive-Descent Parser) */}
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={exprInput}
            onChange={(e) => setExprInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleParseBoolean();
            }}
            placeholder="e.g. A'B + AB' or !(A*B)"
            aria-label="Boolean expression input"
            className="flex-1 min-w-0 px-2.5 py-1.5 bg-surface-container border border-outline rounded-sm font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={handleParseBoolean}
            className="px-2.5 py-1.5 bg-surface-container border border-outline rounded-sm font-mono text-mono-sm text-accent hover:bg-surface-elevated hover:border-primary transition-colors"
          >
            PARSE
          </button>
        </div>

        {/* Inputs count + View switcher */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 font-mono text-mono-sm text-on-surface-variant">
            <span>VARS:</span>
            {[2, 3, 4].map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => handleVarCountChange(cnt)}
                className={`px-2 py-0.5 border rounded-sm transition-colors ${
                  varCount === cnt
                    ? 'bg-primary text-on-primary border-primary font-semibold'
                    : 'bg-surface-container border-outline text-on-surface hover:border-primary'
                }`}
              >
                {cnt}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 font-mono text-mono-sm">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2 py-0.5 border rounded-sm transition-colors ${
                viewMode === 'table'
                  ? 'bg-surface-elevated border-primary text-accent'
                  : 'bg-surface-container border-outline text-on-surface-variant'
              }`}
            >
              TABLE
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kmap')}
              className={`px-2 py-0.5 border rounded-sm transition-colors ${
                viewMode === 'kmap'
                  ? 'bg-surface-elevated border-primary text-accent'
                  : 'bg-surface-container border-outline text-on-surface-variant'
              }`}
            >
              K-MAP
            </button>
            <button
              type="button"
              onClick={() => setViewMode('fsm')}
              className={`px-2 py-0.5 border rounded-sm transition-colors ${
                viewMode === 'fsm'
                  ? 'bg-surface-elevated border-primary text-accent'
                  : 'bg-surface-container border-outline text-on-surface-variant'
              }`}
            >
              FSM
            </button>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`px-3 py-1.5 border-b border-outline font-mono text-[11px] ${
            statusMsg.kind === 'error'
              ? 'bg-surface-elevated text-amber-400'
              : 'bg-surface text-accent'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Truth Table OR K-Map Interactive Editor */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {viewMode === 'fsm' ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-on-surface-variant uppercase">
                FSM state table JSON
              </span>
              <div className="flex gap-1">
                {(['verilog', 'vhdl'] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    onClick={() => setFsmHdl(format)}
                    className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] ${
                      fsmHdl === format
                        ? 'bg-primary border-primary text-on-primary'
                        : 'bg-surface-container border-outline text-on-surface-variant'
                    }`}
                  >
                    {format.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={fsmJson}
              onChange={(e) => setFsmJson(e.target.value)}
              rows={11}
              aria-label="FSM state table JSON"
              className="w-full p-2 bg-canvas border border-outline rounded-sm font-mono text-[10px] text-on-surface focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => {
                const parsed = parseFsmDefinitionJson(fsmJson);
                if (!parsed.ok) {
                  setStatusMsg({ kind: 'error', text: parsed.error });
                  return;
                }
                const hdl =
                  fsmHdl === 'verilog'
                    ? generateFsmVerilog(parsed.definition)
                    : generateFsmVhdl(parsed.definition);
                setStatusMsg({
                  kind: 'info',
                  text: `FSM "${parsed.definition.name}" synthesized (${parsed.definition.states.length} states, ${parsed.definition.transitions.length} transitions).`,
                });
                void navigator.clipboard.writeText(hdl).catch(() => undefined);
              }}
              className="px-2.5 py-1.5 bg-primary border border-primary rounded-sm font-mono text-[10px] text-on-primary font-semibold"
            >
              SYNTHESIZE FSM · COPY HDL
            </button>
          </div>
        ) : viewMode === 'table' || !simplified.kmap ? (
          <table className="w-full border border-outline bg-surface font-mono text-mono-sm tabular-nums text-center border-collapse">
            <thead>
              <tr className="border-b border-outline bg-surface-container text-on-surface-variant">
                <th className="py-1 px-1.5 border-r border-outline text-[10px]">m</th>
                {vars.map((v) => (
                  <th key={v} className="py-1 px-1.5 border-r border-outline">
                    {v}
                  </th>
                ))}
                <th className="py-1 px-2 text-accent">Y (CLICK)</th>
              </tr>
            </thead>
            <tbody>
              {outputs.map((val, row) => {
                const bits = formatBinaryRow(row, vars.length).split('');
                return (
                  <tr key={row} className="border-t border-outline hover:bg-surface-elevated">
                    <td className="py-1 px-1.5 border-r border-outline text-on-surface-variant text-[10px]">
                      {row}
                    </td>
                    {bits.map((b, bi) => (
                      <td
                        key={bi}
                        className="py-1 px-1.5 border-r border-outline text-on-surface"
                      >
                        {b}
                      </td>
                    ))}
                    <td className="p-0.5">
                      <button
                        type="button"
                        onClick={() => toggleOutputAt(row)}
                        className={`w-full py-0.5 rounded-sm font-semibold transition-colors ${
                          val === 1
                            ? 'bg-primary text-on-primary'
                            : val === 'X'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/50'
                              : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {val}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          /* Gray-Code K-Map Grid */
          <div className="flex flex-col gap-2">
            <div className="font-mono text-[10px] text-on-surface-variant">
              KARNAUGH MAP ({simplified.kmap.rowLabel} \ {simplified.kmap.colLabel}) — CLICK CELLS TO TOGGLE 0/1/X
            </div>
            <table className="w-full border border-outline bg-surface font-mono text-mono-sm tabular-nums text-center border-collapse">
              <thead>
                <tr className="border-b border-outline bg-surface-container">
                  <th className="p-1.5 border-r border-outline text-[10px] text-accent">
                    {simplified.kmap.rowLabel}\{simplified.kmap.colLabel}
                  </th>
                  {simplified.kmap.colHeaders.map((ch) => (
                    <th key={ch} className="p-1.5 border-r border-outline text-on-surface-variant">
                      {ch}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {simplified.kmap.cells.map((rowCells, rIdx) => (
                  <tr key={rIdx} className="border-t border-outline">
                    <th className="p-1.5 border-r border-outline bg-surface-container text-on-surface-variant">
                      {simplified.kmap!.rowHeaders[rIdx]}
                    </th>
                    {rowCells.map((cell) => {
                      const groupColor =
                        cell.groupIndices.length > 0
                          ? GROUP_COLORS[cell.groupIndices[0] % GROUP_COLORS.length]
                          : undefined;
                      return (
                        <td key={cell.minterm} className="p-1 border-r border-outline">
                          <button
                            type="button"
                            onClick={() => toggleOutputAt(cell.minterm)}
                            style={
                              groupColor
                                ? { borderColor: groupColor }
                                : undefined
                            }
                            className={`w-full py-1.5 border rounded-sm font-semibold transition-colors ${
                              cell.value === 1
                                ? 'bg-primary text-on-primary border-primary'
                                : cell.value === 'X'
                                  ? 'bg-amber-500/20 text-amber-400 border-amber-500/60'
                                  : 'bg-surface-container text-on-surface-variant border-outline'
                            }`}
                            title={`Minterm m${cell.minterm}`}
                          >
                            {cell.value}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            {simplified.sopImplicants.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {simplified.sopImplicants.map((imp, idx) => (
                  <span
                    key={`${imp.term}-${idx}`}
                    style={{ borderColor: GROUP_COLORS[idx % GROUP_COLORS.length] }}
                    className="px-2 py-0.5 bg-surface border rounded-sm font-mono text-[10px] text-on-surface"
                  >
                    {imp.term}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Simplified SOP/POS Output & Synthesis Buttons */}
      <div className="p-2.5 border-t border-outline bg-surface flex flex-col gap-2">
        <div className="border border-outline bg-surface-container p-2 rounded-sm font-mono text-[11px] flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-on-surface-variant shrink-0">SOP:</span>
            <span className="text-accent text-right break-all">
              Y = {simplified.sopExpression}
            </span>
          </div>
          <div className="flex items-start justify-between gap-2 border-t border-outline pt-1">
            <span className="text-on-surface-variant shrink-0">POS:</span>
            <span className="text-on-surface text-right break-all">
              Y = {simplified.posExpression}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSynthesize('gates')}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-primary text-on-primary rounded-sm font-mono text-[11px] font-semibold uppercase tracking-wider hover:bg-accent-strong hover:text-on-surface disabled:opacity-50 transition-colors"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>BUILD GATES</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSynthesize('nand')}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-surface-container border border-outline rounded-sm font-mono text-[11px] text-on-surface hover:bg-surface-elevated hover:border-primary disabled:opacity-50 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-accent" />
            <span>NAND-ONLY</span>
          </button>
        </div>
      </div>
    </div>
  );
}
