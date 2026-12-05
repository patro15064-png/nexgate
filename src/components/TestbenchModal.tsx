import { useEffect, useState } from 'react';
import { FlaskConical, Link2, Play, Sparkles, X } from 'lucide-react';
import { simWorkerClient } from '../engine/simWorkerClient';
import {
  gradeTestbenchReport,
  MAX_TESTBENCH_CYCLES,
  parseTestbenchInput,
} from '../engine/testbenchRunner';
import { useCircuitStore } from '../store/useCircuitStore';
import type { TestbenchGrade, TestbenchRunReport } from '../types/circuit';
import {
  buildAssignmentShareUrl,
  createAssignmentPayload,
  AssignmentPayloadSchema,
} from '../utils/assignmentShare';
import { buildSavedCircuitSnapshot } from '../utils/vaultStorage';

function buildStarterCsv(
  nodes: ReturnType<typeof useCircuitStore.getState>['nodes'],
): string {
  const inputs: string[] = [];
  const expected: string[] = [];

  for (const n of nodes) {
    if (n.type === 'SWITCH' || n.type === 'PUSH_BTN' || n.type === 'CLK') {
      inputs.push(n.label);
    } else if (n.type === 'PROBE') {
      expected.push(`?${n.label}`);
    }
  }

  if (inputs.length === 0 && expected.length === 0) {
    return '# Example CSV (match node labels or ?Label.PIN):\n# SW-1, SW-2, ?PROBE-1\n0, 0, 0\n1, 1, 1\n';
  }

  const cols = [...inputs, ...expected];
  const zeroRow = cols.map(() => '0').join(', ');
  const oneRow = cols.map(() => '1').join(', ');
  return `${cols.join(', ')}\n${zeroRow}\n${oneRow}`;
}

export function TestbenchModal({ embedded = false }: { embedded?: boolean }) {
  const open = useCircuitStore((s) => s.testbenchModalOpen);
  const setOpen = useCircuitStore((s) => s.setTestbenchModalOpen);
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const timingMode = useCircuitStore((s) => s.timingMode);
  const workspaceMode = useCircuitStore((s) => s.workspaceMode);
  const circuitName = useCircuitStore((s) => s.circuitName);
  const activeCircuitId = useCircuitStore((s) => s.activeCircuitId);
  const activeCreatedAt = useCircuitStore((s) => s.activeCreatedAt);

  const [vectorInput, setVectorInput] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<TestbenchRunReport | null>(null);
  const [grade, setGrade] = useState<TestbenchGrade | null>(null);
  const [passingScorePct, setPassingScorePct] = useState(100);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const active = embedded || open;

  useEffect(() => {
    if (!active) return;
    setVectorInput((prev) => {
      if (prev.trim().length > 0) return prev;
      try {
        const raw = sessionStorage.getItem('nexgate_shared_assignment');
        if (raw) {
          const parsed = AssignmentPayloadSchema.safeParse(JSON.parse(raw));
          if (parsed.success) {
            setPassingScorePct(parsed.data.passingScorePct);
            const inputKeys = Array.from(
              new Set(parsed.data.vectors.flatMap((v) => Object.keys(v.inputs))),
            );
            const expectedKeys = Array.from(
              new Set(parsed.data.vectors.flatMap((v) => Object.keys(v.expected))),
            );
            const headers = [
              ...inputKeys,
              ...expectedKeys.map((key) => `?${key}`),
            ];
            const rows = parsed.data.vectors.map((v) =>
              [
                ...inputKeys.map((key) => String(v.inputs[key] ?? 0)),
                ...expectedKeys.map((key) => String(v.expected[key] ?? 0)),
              ].join(', '),
            );
            sessionStorage.removeItem('nexgate_shared_assignment');
            return [headers.join(', '), ...rows].join('\n');
          }
        }
      } catch {
        sessionStorage.removeItem('nexgate_shared_assignment');
      }
      return buildStarterCsv(nodes);
    });
    setErrorMsg(null);
  }, [active, nodes]);

  useEffect(() => {
    if (!open || embedded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, embedded, setOpen]);

  if (!active) return null;

  const handleGenerate1kStress = () => {
    const inputs: string[] = [];
    const expected: string[] = [];
    for (const n of nodes) {
      if (n.type === 'SWITCH' || n.type === 'PUSH_BTN' || n.type === 'CLK') {
        inputs.push(n.label);
      } else if (n.type === 'PROBE') {
        expected.push(`?${n.label}`);
      }
    }
    if (inputs.length === 0) {
      inputs.push('CLK-1');
    }
    const header = [...inputs, ...expected].join(', ');
    const rows: string[] = [header];
    for (let i = 0; i < 1000; i++) {
      const inVals = inputs.map((_, idx) => ((i >> idx) & 1).toString());
      const expVals = expected.map(() => '0');
      rows.push([...inVals, ...expVals].join(', '));
    }
    setVectorInput(rows.join('\n'));
    setErrorMsg(null);
  };

  const handleShareAssignment = async () => {
    setErrorMsg(null);
    setShareStatus(null);
    const parsed = parseTestbenchInput(vectorInput);
    if (parsed.error) {
      setErrorMsg(parsed.error);
      return;
    }
    const snapshot = buildSavedCircuitSnapshot(
      circuitName,
      nodes,
      wires,
      activeCircuitId ?? undefined,
      activeCreatedAt ?? undefined,
    );
    const created = createAssignmentPayload(
      circuitName,
      snapshot,
      parsed.vectors,
      passingScorePct,
    );
    if (!created.ok) {
      setErrorMsg(created.error);
      return;
    }
    try {
      await navigator.clipboard.writeText(buildAssignmentShareUrl(created.payload));
      setShareStatus('ASSIGNMENT LINK COPIED');
    } catch {
      setErrorMsg('Clipboard access denied by browser permissions.');
    }
  };

  const handleRun = async () => {
    const parsed = parseTestbenchInput(vectorInput);
    if (parsed.error) {
      setErrorMsg(parsed.error);
      return;
    }

    setErrorMsg(null);
    setRunning(true);
    try {
      const res = await simWorkerClient.runTestbench(nodes, wires, parsed.vectors, {
        requirePower,
        timingMode,
        applyFaults: workspaceMode === 'research',
      });
      setReport(res);
      setGrade(gradeTestbenchReport(res, passingScorePct));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      role={embedded ? 'region' : 'dialog'}
      aria-label="Deterministic Headless Testbench Runner"
      className={
        embedded
          ? 'flex-1 flex flex-col min-h-0 bg-surface-container overflow-hidden'
          : 'fixed inset-x-0 top-14 z-50 mx-auto w-[min(780px,calc(100vw-24px))] max-h-[calc(100vh-76px)] bg-surface-container border border-outline-strong rounded-sm flex flex-col overflow-hidden'
      }
    >
      {/* Header */}
      {!embedded && (
        <div className="px-3 py-2 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-3.5 h-3.5 text-accent" />
            <span className="font-mono text-mono-sm text-accent uppercase tracking-wider">
              HEADLESS TESTBENCH RUNNER (MAX {MAX_TESTBENCH_CYCLES.toLocaleString()} CYCLES)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close Testbench Runner"
            className="w-6 h-6 inline-flex items-center justify-center bg-surface-container border border-outline rounded-sm text-on-surface-variant hover:text-on-surface"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Controls */}
      <div className="px-3 py-2 border-b border-outline bg-surface-container flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVectorInput(buildStarterCsv(nodes))}
            className="px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface"
          >
            AUTO-GENERATE CSV TEMPLATE
          </button>
          <button
            type="button"
            onClick={handleGenerate1kStress}
            className="inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-[10px] text-accent hover:border-primary"
          >
            <Sparkles className="w-3 h-3" />
            <span>1,000-VECTOR SUITE</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 font-mono text-[10px] text-on-surface-variant">
            PASS
            <input
              type="number"
              min={0}
              max={100}
              value={passingScorePct}
              onChange={(e) => setPassingScorePct(Math.max(0, Math.min(100, Number(e.target.value))))}
              aria-label="Passing score percentage"
              className="w-14 px-1.5 py-1 bg-canvas border border-outline rounded-sm text-accent tabular-nums"
            />
            %
          </label>
          <button
            type="button"
            onClick={() => void handleShareAssignment()}
            className="inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-[10px] text-accent hover:border-primary"
          >
            <Link2 className="w-3 h-3" />
            <span>SHARE ASSIGNMENT</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary border border-primary rounded-sm font-mono text-[10px] text-on-primary font-semibold hover:bg-primary-strong disabled:opacity-50 transition-colors"
          >
            <Play className="w-3 h-3" />
            <span>{running ? 'RUNNING IN WORKER...' : 'RUN TESTBENCH'}</span>
          </button>
        </div>
      </div>

      {/* Editor + Results */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
        <textarea
          value={vectorInput}
          onChange={(e) => setVectorInput(e.target.value)}
          rows={7}
          aria-label="Testbench JSON or CSV vectors"
          placeholder="Paste CSV (SW-1, SW-2, ?PROBE-1) or JSON array of { inputs, expected }..."
          className="w-full p-2.5 bg-canvas border border-outline rounded-sm font-mono text-[11px] text-on-surface focus:outline-none focus:border-primary"
        />

        {errorMsg && (
          <div className="px-2.5 py-1.5 border border-[#EF4444] bg-surface rounded-sm font-mono text-[11px] text-[#EF4444]">
            {errorMsg}
          </div>
        )}

        {shareStatus && (
          <div className="px-2.5 py-1.5 border border-emerald-500/60 bg-surface rounded-sm font-mono text-[11px] text-emerald-400">
            {shareStatus}
          </div>
        )}

        {report && (
          <div className="border border-outline bg-surface rounded-sm flex flex-col divide-y divide-outline">
            <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span className="text-on-surface">
                  TOTAL: <strong className="text-accent">{report.totalVectors}</strong>
                </span>
                <span className="text-emerald-400">
                  PASS: <strong>{report.passedVectors}</strong>
                </span>
                <span className={report.failedVectors > 0 ? 'text-[#EF4444]' : 'text-on-surface-variant'}>
                  FAIL: <strong>{report.failedVectors}</strong>
                </span>
                <span className="text-on-surface-variant">
                  TIME: <strong className="text-accent">{report.durationMs}ms</strong>
                </span>
                <span className="text-on-surface-variant">
                  TOGGLE COV: <strong className="text-accent">{report.coveragePct}%</strong> ({report.toggledSignals}/{report.totalSignals})
                </span>
                {report.criticalPathNs > 0 && (
                  <span className="text-on-surface-variant">
                    MAX t_pd: <strong className="text-accent">{report.criticalPathNs}ns</strong>
                  </span>
                )}
              </div>
              {grade && (
                <span
                  className={`px-2 py-0.5 border rounded-sm font-semibold text-[10px] ${
                    grade.passed
                      ? 'border-emerald-500/60 text-emerald-400'
                      : 'border-[#EF4444] text-[#EF4444]'
                  }`}
                >
                  GRADE {grade.scorePct}% · PASS ≥ {grade.passingScorePct}% · {grade.passed ? 'PASSED' : 'FAILED'}
                </span>
              )}
              <span
                className={`px-2 py-0.5 border rounded-sm font-semibold text-[10px] ${
                  report.failedVectors === 0
                    ? 'border-emerald-500/60 text-emerald-400'
                    : 'border-[#EF4444] text-[#EF4444]'
                }`}
              >
                {report.failedVectors === 0 ? 'ALL ASSERTIONS PASSED' : 'ASSERTIONS FAILED'}
              </span>
            </div>

            {report.mismatches.length > 0 && (
              <div className="max-h-40 overflow-y-auto divide-y divide-outline font-mono text-[10px]">
                {report.mismatches.map((m, i) => (
                  <div key={i} className="px-3 py-1 flex items-center justify-between text-on-surface">
                    <span>
                      Cycle <strong className="text-accent">#{m.cycle}</strong> · {m.pinKey}
                    </span>
                    <span className="text-[#EF4444]">
                      Expected {String(m.expected)} != Actual {String(m.actual)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
