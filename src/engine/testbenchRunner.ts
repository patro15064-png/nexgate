import type {
  CircuitNode,
  CircuitWire,
  LogicValue,
  TestbenchMismatch,
  TestbenchRow,
  TestbenchRunReport,
  TestbenchGrade,
  TimingMode,
} from '../types/circuit.ts';
import { runSimulationTick } from './simulator.ts';

export const MAX_TESTBENCH_CYCLES = 10_000;
export const DEFAULT_PASSING_SCORE_PCT = 100;

export function gradeTestbenchReport(
  report: TestbenchRunReport,
  passingScorePct = DEFAULT_PASSING_SCORE_PCT,
): TestbenchGrade {
  const clampedPassingScore = Math.max(0, Math.min(100, passingScorePct));
  const scorePct =
    report.totalVectors > 0
      ? Number(((report.passedVectors / report.totalVectors) * 100).toFixed(1))
      : 0;
  return {
    scorePct,
    passed: scorePct >= clampedPassingScore && report.failedVectors === 0,
    passingScorePct: clampedPassingScore,
    correctVectors: report.passedVectors,
    totalVectors: report.totalVectors,
    coveragePct: report.coveragePct,
  };
}

function parseLogicToken(raw: unknown): LogicValue | null {
  if (raw === 0 || raw === '0' || raw === false) return 0;
  if (raw === 1 || raw === '1' || raw === true) return 1;
  if (typeof raw === 'string') {
    const up = raw.trim().toUpperCase();
    if (up === 'Z') return 'Z';
    if (up === 'X') return 'X';
  }
  return null;
}

export interface ParsedTestbench {
  vectors: TestbenchRow[];
  error?: string;
}

/**
 * Parses JSON or CSV test-vector suites strictly without eval, enforcing the 10,000 cycle cap.
 */
export function parseTestbenchInput(rawText: string): ParsedTestbench {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { vectors: [], error: 'Testbench input is empty.' };
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const rows = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { vectors?: unknown[] }).vectors)
          ? (parsed as { vectors: unknown[] }).vectors
          : null;

      if (!rows) {
        return {
          vectors: [],
          error: 'JSON testbench must be an array of { inputs, expected } objects.',
        };
      }
      if (rows.length > MAX_TESTBENCH_CYCLES) {
        return {
          vectors: [],
          error: `Testbench exceeds max ${MAX_TESTBENCH_CYCLES.toLocaleString()} vectors.`,
        };
      }

      const vectors: TestbenchRow[] = [];
      for (let i = 0; i < rows.length; i++) {
        const entry = rows[i] as Record<string, unknown>;
        if (!entry || typeof entry !== 'object') {
          return { vectors: [], error: `Invalid vector object at index ${i}.` };
        }
        const rawIn = (entry.inputs ?? {}) as Record<string, unknown>;
        const rawExp = (entry.expected ?? {}) as Record<string, unknown>;
        const inputs: Record<string, 0 | 1> = {};
        const expected: Record<string, LogicValue> = {};

        for (const [k, v] of Object.entries(rawIn)) {
          const bit = parseLogicToken(v);
          if (bit !== 0 && bit !== 1) {
            return { vectors: [], error: `Cycle ${i + 1}: input "${k}" must be 0 or 1.` };
          }
          inputs[k.trim()] = bit;
        }
        for (const [k, v] of Object.entries(rawExp)) {
          const val = parseLogicToken(v);
          if (val === null) {
            return {
              vectors: [],
              error: `Cycle ${i + 1}: expected "${k}" must be 0, 1, Z, or X.`,
            };
          }
          expected[k.trim()] = val;
        }

        vectors.push({ cycle: i + 1, inputs, expected });
      }
      return { vectors };
    } catch {
      return { vectors: [], error: 'Invalid JSON syntax in testbench.' };
    }
  }

  // CSV format: first line headers, prefix expected outputs with `?` or `EXP:` or match probe/pin names
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  if (lines.length < 2) {
    return {
      vectors: [],
      error: 'CSV testbench requires a header row and at least 1 data row.',
    };
  }
  if (lines.length - 1 > MAX_TESTBENCH_CYCLES) {
    return {
      vectors: [],
      error: `CSV testbench exceeds max ${MAX_TESTBENCH_CYCLES.toLocaleString()} cycles.`,
    };
  }

  const headers = lines[0].split(',').map((h) => h.trim());
  const vectors: TestbenchRow[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r].split(',').map((c) => c.trim());
    if (cols.length !== headers.length) {
      return {
        vectors: [],
        error: `Row ${r}: expected ${headers.length} columns, got ${cols.length}.`,
      };
    }

    const inputs: Record<string, 0 | 1> = {};
    const expected: Record<string, LogicValue> = {};

    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      const v = parseLogicToken(cols[c]);
      if (v === null) {
        return {
          vectors: [],
          error: `Row ${r}, column "${h}": invalid logic value "${cols[c]}".`,
        };
      }
      if (h.startsWith('?') || h.toUpperCase().startsWith('EXP:')) {
        const cleanKey = h.startsWith('?') ? h.slice(1).trim() : h.slice(4).trim();
        expected[cleanKey] = v;
      } else {
        inputs[h] = v === 1 ? 1 : 0;
      }
    }

    vectors.push({ cycle: r, inputs, expected });
  }

  return { vectors };
}

function cloneNodes(nodes: CircuitNode[]): CircuitNode[] {
  return nodes.map((n) => ({
    ...n,
    pins: n.pins.map((p) => ({ ...p })),
    state: n.state ? { ...n.state } : undefined,
    internalState: n.internalState ? { ...n.internalState } : undefined,
    busState: n.busState ? { ...n.busState } : undefined,
    dipValues: n.dipValues ? ([...n.dipValues] as [0 | 1, 0 | 1, 0 | 1, 0 | 1]) : undefined,
    romConfig: n.romConfig
      ? { ...n.romConfig, table: [...n.romConfig.table] }
      : undefined,
    ramConfig: n.ramConfig
      ? { ...n.ramConfig, table: [...n.ramConfig.table] }
      : undefined,
    pinFaults: n.pinFaults ? { ...n.pinFaults } : undefined,
  }));
}

function readObservedSignal(nodes: CircuitNode[], key: string): LogicValue {
  const [labelOrId, pinId] = key.includes('.') ? key.split('.', 2) : [key, ''];
  const node =
    nodes.find((n) => n.label === labelOrId || n.id === labelOrId) ??
    nodes.find((n) => n.pins.some((p) => `${n.label}.${p.id}` === key));
  if (!node) return 'Z';

  if (pinId && node.state && node.state[pinId] !== undefined) {
    return node.state[pinId];
  }
  if (node.type === 'PROBE') return node.state?.IN ?? 'Z';
  const outPin = node.pins.find((p) => p.direction === 'output');
  if (outPin && node.state?.[outPin.id] !== undefined) {
    return node.state[outPin.id];
  }
  return 'Z';
}

export interface HeadlessTestbenchOptions {
  requirePower?: boolean;
  timingMode?: TimingMode;
  applyFaults?: boolean;
}

/**
 * Executes up to 10,000 test vectors deterministically across combinational/sequential circuits
 * without React state re-renders, tracking assertions, coverage, and critical-path latency.
 */
export function runHeadlessTestbench(
  initialNodes: CircuitNode[],
  wires: CircuitWire[],
  vectors: TestbenchRow[],
  options: HeadlessTestbenchOptions = {},
): TestbenchRunReport {
  const tStart = performance.now();
  const cappedVectors = vectors.slice(0, MAX_TESTBENCH_CYCLES);
  let simNodes = cloneNodes(initialNodes);

  let passedVectors = 0;
  let criticalPathNs = 0;
  const mismatches: TestbenchMismatch[] = [];
  const signalSeenStates = new Map<string, Set<LogicValue>>();

  for (const node of simNodes) {
    for (const pin of node.pins) {
      signalSeenStates.set(`${node.id}:${pin.id}`, new Set());
    }
  }

  for (const row of cappedVectors) {
    // Apply input vector values by node label / PIN key (including CLK)
    simNodes = simNodes.map((node) => {
      let nextSwitch = node.switchValue;
      let nextDip = node.dipValues;

      for (const [k, bit] of Object.entries(row.inputs)) {
        const [targetLabel, subPin] = k.includes('.') ? k.split('.', 2) : [k, ''];
        if (targetLabel !== node.label && targetLabel !== node.id) continue;
        if (node.type === 'SWITCH' || node.type === 'PUSH_BTN' || node.type === 'CLK') {
          nextSwitch = bit;
        } else if (node.type === 'DIP_SW4' && /^D[0-3]$/.test(subPin)) {
          const idx = Number(subPin[1]) as 0 | 1 | 2 | 3;
          const copy: [0 | 1, 0 | 1, 0 | 1, 0 | 1] = nextDip ? [...nextDip] : [0, 0, 0, 0];
          copy[idx] = bit;
          nextDip = copy;
        }
      }

      if (nextSwitch !== node.switchValue || nextDip !== node.dipValues) {
        return { ...node, switchValue: nextSwitch, dipValues: nextDip };
      }
      return node;
    });

    const tick = runSimulationTick(simNodes, wires, {
      requirePower: options.requirePower,
      timingMode: options.timingMode ?? 'ideal',
      applyFaults: options.applyFaults ?? true,
    });

    criticalPathNs = Math.max(criticalPathNs, tick.criticalPathNs);

    simNodes = simNodes.map((n) => ({
      ...n,
      state: tick.nodeStates[n.id] ?? n.state,
      internalState: tick.internalStates[n.id] ?? n.internalState,
      busState: tick.busStates[n.id] ?? n.busState,
    }));

    for (const [nId, pins] of Object.entries(tick.nodeStates)) {
      for (const [pId, val] of Object.entries(pins)) {
        if (val === 0 || val === 1) {
          signalSeenStates.get(`${nId}:${pId}`)?.add(val);
        }
      }
    }

    let rowOk = true;
    for (const [expKey, expVal] of Object.entries(row.expected)) {
      const actual = readObservedSignal(simNodes, expKey);
      if (actual !== expVal) {
        rowOk = false;
        if (mismatches.length < 100) {
          mismatches.push({
            cycle: row.cycle,
            pinKey: expKey,
            expected: expVal,
            actual,
          });
        }
      }
    }

    if (rowOk) passedVectors += 1;
  }

  let toggledSignals = 0;
  for (const states of signalSeenStates.values()) {
    if (states.has(0) && states.has(1)) toggledSignals += 1;
  }
  const totalSignals = Math.max(1, signalSeenStates.size);
  const coveragePct = Number(((toggledSignals / totalSignals) * 100).toFixed(1));
  const durationMs = Number((performance.now() - tStart).toFixed(2));

  return {
    totalVectors: cappedVectors.length,
    passedVectors,
    failedVectors: cappedVectors.length - passedVectors,
    durationMs,
    coveragePct,
    toggledSignals,
    totalSignals: signalSeenStates.size,
    criticalPathNs,
    mismatches,
  };
}
