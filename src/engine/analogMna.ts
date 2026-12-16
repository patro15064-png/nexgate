import type {
  AnalogSolveSummary,
  AnalogSweepPoint,
  CircuitNode,
  CircuitWire,
  ErcViolation,
  IntegrationMethod,
  LogicThresholdFamily,
  LogicValue,
} from '../types/circuit.ts';
import {
  evaluateBjtCompanion,
  evaluateDiodeCompanion,
  evaluateJfetCompanion,
  evaluateMosfetCompanion,
  evaluateOpAmpTransfer,
  GMIN_CONDUCTANCE,
  limitJunctionVoltage,
  VT_THERMAL,
} from './analogModels.ts';
import {
  ANALOG_ONLY_TYPES,
  classifyMixedSignalNets,
  convertLogicToAnalogDriver,
  HYBRID_PRIMITIVE_TYPES,
} from './mixedSignalBridge.ts';

export const MAX_ANALOG_SUBSTEPS_PER_FRAME = 500;
export const MAX_ANALOG_FRAME_BUDGET_MS = 14;
const MAX_NR_ITERATIONS = 100;

export interface AnalogPersistentState {
  simTimeS: number;
  stepCount: number;
  nodeVoltages: Map<string, number>;
  capStates: Map<string, { vCapPrev: number; vCapPrev2: number; iPrev: number; initialized: boolean }>;
  indStates: Map<string, { iPrev: number; iPrev2: number; vPrev: number; initialized: boolean }>;
  opAmpStates: Map<string, { poleV: number; initialized: boolean }>;
  timer555States: Map<string, { qLatch: boolean }>;
  fuseStates: Map<string, { blown: boolean; overCurrentTimeS: number }>;
  relayStates: Map<string, { energized: boolean }>;
  junctionStates: Map<string, { v0: number; v1: number }>;
}

export function createAnalogPersistentState(): AnalogPersistentState {
  return {
    simTimeS: 0,
    stepCount: 0,
    nodeVoltages: new Map(),
    capStates: new Map(),
    indStates: new Map(),
    opAmpStates: new Map(),
    timer555States: new Map(),
    fuseStates: new Map(),
    relayStates: new Map(),
    junctionStates: new Map(),
  };
}

export interface AnalogSolverOptions {
  dtSec?: number;
  substeps?: number;
  integrationMethod?: IntegrationMethod;
  thresholdFamily?: LogicThresholdFamily;
  digitalPinValues?: Record<string, Record<string, LogicValue>>;
  persistentState?: AnalogPersistentState;
  acSweep?: {
    startHz: number;
    stopHz: number;
    pointsPerDecade?: number;
    targetNodeId?: string;
    targetPinId?: string;
  };
}

export interface AnalogSolveResult {
  summary: AnalogSolveSummary;
  ercViolations: ErcViolation[];
  persistentState: AnalogPersistentState;
  nodePowerWatts: Record<string, number>;
  nodeOperatingRegion: Record<string, string>;
  nodeBlownFuses: Record<string, boolean>;
  wireVoltages: Record<string, number>;
  wireCurrents: Record<string, number>;
  netVoltagesByIndex: number[];
}

function numParam(node: CircuitNode, key: string, fallback: number): number {
  const val = node.analogParams?.[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function boolParam(node: CircuitNode, key: string, fallback: boolean): boolean {
  const val = node.analogParams?.[key];
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  return fallback;
}

function strParam(node: CircuitNode, key: string, fallback: string): string {
  const val = node.analogParams?.[key];
  return typeof val === 'string' && val.length > 0 ? val : fallback;
}

/**
 * Evaluates AC_FUNC_GEN time-domain waveform (Sine, Square, Triangle, Pulse, Chirp, PWL).
 */
export function evaluateFunctionGenerator(node: CircuitNode, timeS: number): number {
  const waveform = strParam(node, 'waveform', 'sine').toLowerCase();
  const amp = numParam(node, 'amplitude', 5);
  const freq = Math.max(1e-4, numParam(node, 'freqHz', 1000));
  const offset = numParam(node, 'offset', 0);
  const phaseRad = (numParam(node, 'phaseDeg', 0) * Math.PI) / 180;
  const duty = Math.max(0.01, Math.min(0.99, numParam(node, 'dutyPct', 50) / 100));

  if (waveform === 'pwl') {
    const raw = strParam(node, 'pwlPoints', '0:0');
    const pts = raw
      .split(',')
      .map((pair) => {
        const [ts, vs] = pair.trim().split(':').map(Number);
        return Number.isFinite(ts) && Number.isFinite(vs) ? { t: ts, v: vs } : null;
      })
      .filter((p): p is { t: number; v: number } => p !== null)
      .sort((a, b) => a.t - b.t);
    if (pts.length === 0) return offset;
    if (timeS <= pts[0].t) return offset + pts[0].v;
    for (let i = 1; i < pts.length; i++) {
      if (timeS <= pts[i].t) {
        const span = Math.max(1e-12, pts[i].t - pts[i - 1].t);
        const frac = (timeS - pts[i - 1].t) / span;
        return offset + pts[i - 1].v + frac * (pts[i].v - pts[i - 1].v);
      }
    }
    return offset + pts[pts.length - 1].v;
  }

  const period = 1 / freq;
  const shiftedT = timeS + (phaseRad / (2 * Math.PI)) * period;
  const cyclePos = ((shiftedT % period) + period) % period;
  const phaseNorm = cyclePos / period;

  if (waveform === 'square') {
    return offset + (phaseNorm < duty ? amp : -amp);
  }
  if (waveform === 'pulse') {
    const riseS = Math.max(1e-11, numParam(node, 'riseNs', 50) * 1e-9);
    const fallS = Math.max(1e-11, numParam(node, 'fallNs', 50) * 1e-9);
    const highWidth = Math.max(1e-11, duty * period);
    if (cyclePos < riseS) {
      return offset + amp * (cyclePos / riseS);
    }
    if (cyclePos < highWidth) {
      return offset + amp;
    }
    if (cyclePos < highWidth + fallS) {
      return offset + amp * (1 - (cyclePos - highWidth) / fallS);
    }
    return offset;
  }
  if (waveform === 'triangle') {
    const tri =
      phaseNorm < 0.25
        ? 4 * phaseNorm
        : phaseNorm < 0.75
          ? 2 - 4 * phaseNorm
          : 4 * phaseNorm - 4;
    return offset + amp * tri;
  }
  if (waveform === 'chirp') {
    const fEnd = freq * 5;
    const sweepTime = Math.max(1e-3, 10 / freq);
    const tMod = timeS % sweepTime;
    const instFreq = freq + ((fEnd - freq) * tMod) / sweepTime;
    return offset + amp * Math.sin(2 * Math.PI * instFreq * tMod + phaseRad);
  }

  return offset + amp * Math.sin(2 * Math.PI * freq * timeS + phaseRad);
}

/**
 * Scaled partial-pivoting Gaussian elimination on Float64Array dense MNA system.
 * Returns null if the system is structurally or numerically singular.
 */
export function solveRealLinearSystem(
  matrix: Float64Array,
  rhs: Float64Array,
  dim: number,
): Float64Array | null {
  if (dim === 0) return new Float64Array(0);
  const a = new Float64Array(matrix);
  const b = new Float64Array(rhs);

  for (let col = 0; col < dim; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(a[col * dim + col]);
    for (let row = col + 1; row < dim; row++) {
      const candidate = Math.abs(a[row * dim + col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = row;
      }
    }

    if (!Number.isFinite(maxAbs) || maxAbs < 1e-18) {
      return null;
    }

    if (pivotRow !== col) {
      for (let j = col; j < dim; j++) {
        const tmp = a[col * dim + j];
        a[col * dim + j] = a[pivotRow * dim + j];
        a[pivotRow * dim + j] = tmp;
      }
      const tmpB = b[col];
      b[col] = b[pivotRow];
      b[pivotRow] = tmpB;
    }

    const pivot = a[col * dim + col];
    for (let row = col + 1; row < dim; row++) {
      const factor = a[row * dim + col] / pivot;
      if (factor === 0) continue;
      a[row * dim + col] = 0;
      for (let j = col + 1; j < dim; j++) {
        a[row * dim + j] -= factor * a[col * dim + j];
      }
      b[row] -= factor * b[col];
    }
  }

  const sol = new Float64Array(dim);
  for (let row = dim - 1; row >= 0; row--) {
    let sum = b[row];
    for (let j = row + 1; j < dim; j++) {
      sum -= a[row * dim + j] * sol[j];
    }
    const diag = a[row * dim + row];
    if (!Number.isFinite(diag) || Math.abs(diag) < 1e-22) return null;
    const x = sum / diag;
    if (!Number.isFinite(x)) return null;
    sol[row] = x;
  }

  return sol;
}

/**
 * Partial-pivoting complex linear solver for AC frequency-domain Y(jw)V = I.
 */
export function solveComplexLinearSystem(
  reA: Float64Array,
  imA: Float64Array,
  reB: Float64Array,
  imB: Float64Array,
  dim: number,
): { re: Float64Array; im: Float64Array } | null {
  if (dim === 0) return { re: new Float64Array(0), im: new Float64Array(0) };
  const ra = new Float64Array(reA);
  const ia = new Float64Array(imA);
  const rb = new Float64Array(reB);
  const ib = new Float64Array(imB);

  for (let col = 0; col < dim; col++) {
    let pivotRow = col;
    let maxMag2 = ra[col * dim + col] ** 2 + ia[col * dim + col] ** 2;
    for (let row = col + 1; row < dim; row++) {
      const mag2 = ra[row * dim + col] ** 2 + ia[row * dim + col] ** 2;
      if (mag2 > maxMag2) {
        maxMag2 = mag2;
        pivotRow = row;
      }
    }
    if (!Number.isFinite(maxMag2) || maxMag2 < 1e-32) return null;

    if (pivotRow !== col) {
      for (let j = col; j < dim; j++) {
        const idx1 = col * dim + j;
        const idx2 = pivotRow * dim + j;
        [ra[idx1], ra[idx2]] = [ra[idx2], ra[idx1]];
        [ia[idx1], ia[idx2]] = [ia[idx2], ia[idx1]];
      }
      [rb[col], rb[pivotRow]] = [rb[pivotRow], rb[col]];
      [ib[col], ib[pivotRow]] = [ib[pivotRow], ib[col]];
    }

    const pr = ra[col * dim + col];
    const pi = ia[col * dim + col];
    const pDenom = pr * pr + pi * pi;

    for (let row = col + 1; row < dim; row++) {
      const ar = ra[row * dim + col];
      const ai = ia[row * dim + col];
      const fr = (ar * pr + ai * pi) / pDenom;
      const fi = (ai * pr - ar * pi) / pDenom;
      if (fr === 0 && fi === 0) continue;
      ra[row * dim + col] = 0;
      ia[row * dim + col] = 0;
      for (let j = col + 1; j < dim; j++) {
        const jr = ra[col * dim + j];
        const ji = ia[col * dim + j];
        ra[row * dim + j] -= fr * jr - fi * ji;
        ia[row * dim + j] -= fr * ji + fi * jr;
      }
      const br = rb[col];
      const bi = ib[col];
      rb[row] -= fr * br - fi * bi;
      ib[row] -= fr * bi + fi * br;
    }
  }

  const reSol = new Float64Array(dim);
  const imSol = new Float64Array(dim);
  for (let row = dim - 1; row >= 0; row--) {
    let sr = rb[row];
    let si = ib[row];
    for (let j = row + 1; j < dim; j++) {
      const ar = ra[row * dim + j];
      const ai = ia[row * dim + j];
      sr -= ar * reSol[j] - ai * imSol[j];
      si -= ar * imSol[j] + ai * reSol[j];
    }
    const dr = ra[row * dim + row];
    const di = ia[row * dim + row];
    const denom = dr * dr + di * di;
    if (!Number.isFinite(denom) || denom < 1e-34) return null;
    const xr = (sr * dr + si * di) / denom;
    const xi = (si * dr - sr * di) / denom;
    if (!Number.isFinite(xr) || !Number.isFinite(xi)) return null;
    reSol[row] = xr;
    imSol[row] = xi;
  }

  return { re: reSol, im: imSol };
}

interface AnalogGraphContext {
  nodes: CircuitNode[];
  wires: CircuitWire[];
  nodeMap: Map<string, CircuitNode>;
  pinToMnaNode: Map<string, number>;
  mnaNodeKeys: string[];
  wireToMnaNode: number[];
  rawNets: Array<Array<{ nodeId: string; pinId: string }>>;
  pinToRawNetIdx: Map<string, number>;
  wireIdsByRawNet: Map<number, string[]>;
  numExternalNodes: number;
  totalNodes: number;
  autoGrounded: boolean;
  dacDriversByNet: Map<number, Array<{ nodeId: string; pinId: string }>>;
  internalNodeBase: number;
  txInternalMap: Map<string, [number, number, number]>;
  timerInternalMap: Map<string, number>;
  branchAlloc: Map<string, number>;
  numBranches: number;
  ercViolations: ErcViolation[];
  fatalTopologyError: boolean;
}

function pKey(nodeId: string, pinId: string): string {
  return `${nodeId}:${pinId}`;
}

function isPinWired(
  pinToRawNetIdx: Map<string, number>,
  rawNets: Array<Array<{ nodeId: string; pinId: string }>>,
  nodeId: string,
  pinId: string,
): boolean {
  const idx = pinToRawNetIdx.get(pKey(nodeId, pinId));
  if (idx === undefined) return false;
  return (rawNets[idx]?.length ?? 0) > 1;
}

function buildAnalogGraphContext(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  isTransient: boolean,
): AnalogGraphContext {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const parent = new Map<string, string>();
  const allPinKeys: string[] = [];

  for (const node of nodes) {
    for (const pin of node.pins) {
      const k = pKey(node.id, pin.id);
      parent.set(k, k);
      allPinKeys.push(k);
    }
  }

  const find = (k: string): string => {
    let curr = k;
    while (parent.get(curr) !== curr) {
      const next = parent.get(curr)!;
      parent.set(curr, parent.get(next)!);
      curr = next;
    }
    return curr;
  };

  const union = (a: string, b: string) => {
    if (!parent.has(a)) parent.set(a, a);
    if (!parent.has(b)) parent.set(b, b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const w of wires) {
    union(pKey(w.fromNodeId, w.fromPinId), pKey(w.toNodeId, w.toPinId));
  }

  const rootToRawNetIdx = new Map<string, number>();
  const rawNets: Array<Array<{ nodeId: string; pinId: string }>> = [];
  const pinToRawNetIdx = new Map<string, number>();

  for (const k of allPinKeys) {
    const r = find(k);
    let idx = rootToRawNetIdx.get(r);
    if (idx === undefined) {
      idx = rawNets.length;
      rootToRawNetIdx.set(r, idx);
      rawNets.push([]);
    }
    const colon = k.indexOf(':');
    rawNets[idx].push({ nodeId: k.slice(0, colon), pinId: k.slice(colon + 1) });
    pinToRawNetIdx.set(k, idx);
  }

  const wireIdsByRawNet = new Map<number, string[]>();
  for (const w of wires) {
    const idx = pinToRawNetIdx.get(pKey(w.fromNodeId, w.fromPinId));
    if (idx === undefined) continue;
    if (!wireIdsByRawNet.has(idx)) wireIdsByRawNet.set(idx, []);
    wireIdsByRawNet.get(idx)!.push(w.id);
  }

  // Classify mixed-signal nets
  const classification = classifyMixedSignalNets(rawNets, nodeMap);
  const dacDriversByNet = new Map<number, Array<{ nodeId: string; pinId: string }>>();
  for (const dac of classification.dacBridges) {
    dacDriversByNet.set(dac.netIdx, dac.digitalDrivers);
  }

  // Identify explicit ground nets (GND component pins)
  const groundRawNets = new Set<number>();
  for (const node of nodes) {
    if (node.type === 'GND') {
      const idx = pinToRawNetIdx.get(pKey(node.id, 'GND'));
      if (idx !== undefined) groundRawNets.add(idx);
    }
  }

  let autoGrounded = false;
  const ercViolations: ErcViolation[] = [];

  if (groundRawNets.size === 0) {
    // Auto-reference negative terminal of primary voltage source; if implicit ground refs (SWITCH/VCC/PROBE)
    // already define MNA node 0, avoid clamping passive resistor nodes to GND_0!
    const hasImplicitGroundDriver = nodes.some(
      (n) =>
        n.type === 'SWITCH' ||
        n.type === 'PUSH_BTN' ||
        n.type === 'CLK' ||
        n.type === 'VCC' ||
        n.type === 'VDD_RAIL' ||
        n.type === 'VEE_RAIL',
    );
    let chosenIdx: number | undefined;
    for (const node of nodes) {
      if (node.type === 'DC_V_SOURCE' || node.type === 'AC_FUNC_GEN') {
        chosenIdx = pinToRawNetIdx.get(pKey(node.id, 'N'));
        break;
      }
      if (node.type === 'TIMER_555' || node.type === 'REG_78XX' || node.type === 'REG_79XX') {
        chosenIdx = pinToRawNetIdx.get(pKey(node.id, 'GND'));
        break;
      }
    }
    if (chosenIdx === undefined && !hasImplicitGroundDriver) {
      for (const node of nodes) {
        if (ANALOG_ONLY_TYPES.has(node.type) && node.pins.length > 0) {
          chosenIdx = pinToRawNetIdx.get(pKey(node.id, node.pins[node.pins.length - 1].id));
          break;
        }
      }
    }
    if (chosenIdx !== undefined) {
      groundRawNets.add(chosenIdx);
      autoGrounded = true;
      ercViolations.push({
        id: 'erc_auto_gnd',
        netIndex: chosenIdx,
        kind: 'missing_ground',
        nodeIds: [],
        wireIds: wireIdsByRawNet.get(chosenIdx) ?? [],
        message: 'No explicit GND symbol found: auto-referenced primary source negative terminal to 0V.',
      });
    }
  }

  // Assign MNA node indices: 0 for ground, 1..N for active analog/hybrid non-ground nets
  const rawNetToMnaNode = new Map<number, number>();
  const mnaNodeKeys: string[] = ['GND_0'];
  const pinToMnaNode = new Map<string, number>();

  for (let netIdx = 0; netIdx < rawNets.length; netIdx++) {
    if (groundRawNets.has(netIdx)) {
      rawNetToMnaNode.set(netIdx, 0);
      continue;
    }
    const net = rawNets[netIdx];
    const touchesAnalogOrHybrid = net.some((ref) => {
      const n = nodeMap.get(ref.nodeId);
      if (!n) return false;
      return (
        ANALOG_ONLY_TYPES.has(n.type) ||
        HYBRID_PRIMITIVE_TYPES.has(n.type) ||
        n.domain === 'analog'
      );
    });
    if (!touchesAnalogOrHybrid) continue;
    const mnaIdx = mnaNodeKeys.length;
    rawNetToMnaNode.set(netIdx, mnaIdx);
    mnaNodeKeys.push(`net_${netIdx}`);
  }

  for (const [pk, netIdx] of pinToRawNetIdx.entries()) {
    const mnaIdx = rawNetToMnaNode.get(netIdx);
    if (mnaIdx !== undefined) pinToMnaNode.set(pk, mnaIdx);
  }

  const wireToMnaNode = wires.map((w) => {
    const netIdx = pinToRawNetIdx.get(pKey(w.fromNodeId, w.fromPinId));
    return netIdx !== undefined ? (rawNetToMnaNode.get(netIdx) ?? -1) : -1;
  });

  const numExternalNodes = mnaNodeKeys.length - 1;
  let internalCursor = mnaNodeKeys.length;
  const txInternalMap = new Map<string, [number, number, number]>();
  const timerInternalMap = new Map<string, number>();

  for (const node of nodes) {
    if (node.type === 'TX_LINE') {
      const a = internalCursor++;
      const b = internalCursor++;
      const c = internalCursor++;
      mnaNodeKeys.push(`${node.id}:t1`, `${node.id}:t2`, `${node.id}:t3`);
      txInternalMap.set(node.id, [a, b, c]);
    } else if (node.type === 'TIMER_555') {
      const div13 = internalCursor++;
      mnaNodeKeys.push(`${node.id}:div1_3`);
      timerInternalMap.set(node.id, div13);
    }
  }

  const totalNodes = mnaNodeKeys.length - 1; // excluding ground 0

  // Allocate MNA branch currents for voltage sources, inductors, transformers, VCVS, CCVS, CCCS sense
  const branchAlloc = new Map<string, number>();
  let branchIdx = 0;
  for (const node of nodes) {
    switch (node.type) {
      case 'DC_V_SOURCE':
      case 'AC_FUNC_GEN':
      case 'VDD_RAIL':
      case 'VEE_RAIL':
      case 'VCC':
      case 'INDUCTOR':
      case 'VCVS':
        branchAlloc.set(node.id, branchIdx++);
        break;
      case 'CCVS':
      case 'CCCS':
        branchAlloc.set(`${node.id}:sense`, branchIdx++);
        if (node.type === 'CCVS') {
          branchAlloc.set(`${node.id}:out`, branchIdx++);
        }
        break;
      case 'TRANSFORMER':
        branchAlloc.set(`${node.id}:pri`, branchIdx++);
        branchAlloc.set(`${node.id}:sec`, branchIdx++);
        break;
      default:
        break;
    }
  }

  // Topology Pre-Check 1: Detect ideal zero-impedance voltage-source loops & shorted sources
  const vLoopParent = Array.from({ length: totalNodes + 1 }, (_, i) => i);
  const vFind = (x: number): number => {
    let curr = x;
    while (vLoopParent[curr] !== curr) {
      vLoopParent[curr] = vLoopParent[vLoopParent[curr]];
      curr = vLoopParent[curr];
    }
    return curr;
  };

  let fatalTopologyError = false;
  const zeroZBranches: Array<{ node: CircuitNode; a: number; b: number; label: string }> = [];

  for (const node of nodes) {
    if (node.type === 'DC_V_SOURCE') {
      if (numParam(node, 'rSeries', 0) === 0) {
        const a = pinToMnaNode.get(pKey(node.id, 'P')) ?? -1;
        const b = pinToMnaNode.get(pKey(node.id, 'N')) ?? -1;
        if (a >= 0 && b >= 0) zeroZBranches.push({ node, a, b, label: node.label });
      }
    } else if (node.type === 'AC_FUNC_GEN') {
      const a = pinToMnaNode.get(pKey(node.id, 'P')) ?? -1;
      const b = pinToMnaNode.get(pKey(node.id, 'N')) ?? -1;
      if (a >= 0 && b >= 0) zeroZBranches.push({ node, a, b, label: node.label });
    } else if (node.type === 'VDD_RAIL') {
      const a = pinToMnaNode.get(pKey(node.id, 'VDD')) ?? -1;
      if (a >= 0) zeroZBranches.push({ node, a, b: 0, label: node.label });
    } else if (node.type === 'VEE_RAIL') {
      const a = pinToMnaNode.get(pKey(node.id, 'VEE')) ?? -1;
      if (a >= 0) zeroZBranches.push({ node, a, b: 0, label: node.label });
    } else if (node.type === 'VCC') {
      // Only include VCC in analog V-loop check if connected to an analog net
      const rawIdx = pinToRawNetIdx.get(pKey(node.id, 'VCC'));
      const mnaA = pinToMnaNode.get(pKey(node.id, 'VCC')) ?? -1;
      if (rawIdx !== undefined && mnaA >= 0 && classification.netDomains[rawIdx] !== 'digital') {
        zeroZBranches.push({ node, a: mnaA, b: 0, label: node.label });
      }
    } else if (node.type === 'INDUCTOR' && !isTransient && numParam(node, 'dcr', 0.05) === 0) {
      const a = pinToMnaNode.get(pKey(node.id, 'A')) ?? -1;
      const b = pinToMnaNode.get(pKey(node.id, 'B')) ?? -1;
      if (a >= 0 && b >= 0) zeroZBranches.push({ node, a, b, label: node.label });
    }
  }

  for (const br of zeroZBranches) {
    const ra = vFind(br.a);
    const rb = vFind(br.b);
    if (ra === rb) {
      fatalTopologyError = true;
      const netA = pinToRawNetIdx.get(pKey(br.node.id, br.node.pins[0]?.id ?? 'P')) ?? 0;
      ercViolations.push({
        id: `erc_vloop_${br.node.id}`,
        netIndex: netA,
        kind: 'voltage_loop',
        nodeIds: [br.node.id],
        wireIds: wireIdsByRawNet.get(netA) ?? [],
        message: `Ideal Voltage-Source / Zero-Impedance Loop detected at ${br.label}. Add series resistance (R_ser > 0) or remove parallel ideal source.`,
      });
    } else {
      vLoopParent[rb] = ra;
    }
  }

  // Topology Pre-Check 2: Detect pure current-source cutsets / isolated ungrounded current islands
  const condParent = Array.from({ length: totalNodes + 1 }, (_, i) => i);
  const cFind = (x: number): number => {
    let curr = x;
    while (condParent[curr] !== curr) {
      condParent[curr] = condParent[condParent[curr]];
      curr = condParent[curr];
    }
    return curr;
  };
  const cUnion = (a: number, b: number) => {
    if (a < 0 || b < 0) return;
    const ra = cFind(a);
    const rb = cFind(b);
    if (ra !== rb) condParent[rb] = ra;
  };

  for (const node of nodes) {
    const pinNodes = node.pins
      .map((p) => pinToMnaNode.get(pKey(node.id, p.id)) ?? -1)
      .filter((idx) => idx >= 0);

    if (node.type === 'DC_I_SOURCE') continue; // Current source is NOT a conductive path
    if (node.type === 'CAPACITOR' && !isTransient) continue; // Open circuit at DC

    if (
      node.type === 'VDD_RAIL' ||
      node.type === 'VEE_RAIL' ||
      node.type === 'VCC' ||
      node.type === 'SWITCH' ||
      node.type === 'PUSH_BTN' ||
      node.type === 'CLK' ||
      node.type === 'PULL_UP' ||
      node.type === 'PULL_DOWN' ||
      node.type === 'OSC_PROBE' ||
      node.type === 'PROBE'
    ) {
      for (const idx of pinNodes) cUnion(idx, 0);
      continue;
    }

    if (node.type === 'VCCS' || node.type === 'CCCS') {
      // Output pins are current sources; only control pins are passive/sense
      const cp = pinToMnaNode.get(pKey(node.id, 'CP')) ?? -1;
      const cn = pinToMnaNode.get(pKey(node.id, 'CN')) ?? -1;
      if (node.type === 'CCCS') cUnion(cp, cn);
      continue;
    }

    for (let i = 1; i < pinNodes.length; i++) {
      cUnion(pinNodes[0], pinNodes[i]);
    }
  }

  for (const node of nodes) {
    if (node.type === 'DC_I_SOURCE') {
      const a = pinToMnaNode.get(pKey(node.id, 'P')) ?? -1;
      const b = pinToMnaNode.get(pKey(node.id, 'N')) ?? -1;
      if (a >= 0 && b >= 0) {
        const aIsolated = a !== 0 && cFind(a) !== cFind(0) && cFind(a) === a;
        const bIsolated = b !== 0 && cFind(b) !== cFind(0) && cFind(b) === b;
        if (aIsolated || bIsolated || (cFind(a) !== cFind(0) && cFind(a) !== cFind(b))) {
          const rawNet = pinToRawNetIdx.get(pKey(node.id, 'P')) ?? 0;
          ercViolations.push({
            id: `erc_cutset_${node.id}`,
            netIndex: rawNet,
            kind: 'current_cutset',
            nodeIds: [node.id],
            wireIds: wireIdsByRawNet.get(rawNet) ?? [],
            message: `Current-Source Cutset / Open Current Path at ${node.label} (stabilized via Gmin = 1e-12 S).`,
          });
        }
      }
    }
  }

  // Flag floating subcircuits (islands with >= 2 connected MNA nodes disconnected from ground 0)
  const islandCounts = new Map<number, number>();
  for (let i = 1; i <= numExternalNodes; i++) {
    const r = cFind(i);
    if (r !== cFind(0)) {
      islandCounts.set(r, (islandCounts.get(r) ?? 0) + 1);
    }
  }
  if (islandCounts.size > 0) {
    for (const [root] of islandCounts.entries()) {
      const floatingNodeIds = nodes
        .filter((n) =>
          n.pins.some((p) => {
            const mna = pinToMnaNode.get(pKey(n.id, p.id));
            return mna !== undefined && mna > 0 && cFind(mna) === root;
          }),
        )
        .map((n) => n.id);
      if (floatingNodeIds.length > 0) {
        ercViolations.push({
          id: `erc_float_${root}`,
          netIndex: 0,
          kind: 'floating_subcircuit',
          nodeIds: floatingNodeIds,
          wireIds: [],
          message: `Floating analog subcircuit (${floatingNodeIds.length} nodes) isolated from GND — stabilized with Gmin = 1e-12 S.`,
        });
      }
    }
  }

  return {
    nodes,
    wires,
    nodeMap,
    pinToMnaNode,
    mnaNodeKeys,
    wireToMnaNode,
    rawNets,
    pinToRawNetIdx,
    wireIdsByRawNet,
    numExternalNodes,
    totalNodes,
    autoGrounded,
    dacDriversByNet,
    internalNodeBase: numExternalNodes + 1,
    txInternalMap,
    timerInternalMap,
    branchAlloc,
    numBranches: branchIdx,
    ercViolations,
    fatalTopologyError,
  };
}

interface AssembleStepResult {
  G: Float64Array;
  rhs: Float64Array;
  dim: number;
  anyLimited: boolean;
  nextJunctionStates: Map<string, { v0: number; v1: number }>;
  nextOpAmpPoles: Map<string, number>;
  nextRegions: Map<string, string>;
  nodePowers: Map<string, number>;
}

function assembleMnaSystem(args: {
  ctx: AnalogGraphContext;
  vPrev: Float64Array;
  state: AnalogPersistentState;
  timeS: number;
  dtSec: number;
  isTransient: boolean;
  integration: IntegrationMethod;
  gmin: number;
  sourceScale: number;
  thresholdFamily: LogicThresholdFamily;
  digitalPinValues?: Record<string, Record<string, LogicValue>>;
}): AssembleStepResult {
  const {
    ctx,
    vPrev,
    state,
    timeS,
    dtSec,
    isTransient,
    integration,
    gmin,
    sourceScale,
    thresholdFamily,
    digitalPinValues,
  } = args;

  const N = ctx.totalNodes;
  const M = ctx.numBranches;
  const dim = N + M;
  const G = new Float64Array(dim * dim);
  const rhs = new Float64Array(dim);
  const nextJunctionStates = new Map<string, { v0: number; v1: number }>();
  const nextOpAmpPoles = new Map<string, number>();
  const nextRegions = new Map<string, string>();
  const nodePowers = new Map<string, number>();
  let anyLimited = false;

  const getV = (mnaNode: number): number => {
    if (mnaNode <= 0 || mnaNode > dim) return 0;
    const val = vPrev[mnaNode - 1];
    return Number.isFinite(val) ? val : 0;
  };

  const getBranchI = (branchIdx: number): number => {
    const idx = N + branchIdx;
    const val = vPrev[idx];
    return Number.isFinite(val) ? val : 0;
  };

  const addG = (row: number, col: number, val: number) => {
    if (row <= 0 || col <= 0 || row > dim || col > dim || !Number.isFinite(val)) return;
    G[(row - 1) * dim + (col - 1)] += val;
  };

  const addRhs = (row: number, val: number) => {
    if (row <= 0 || row > dim || !Number.isFinite(val)) return;
    rhs[row - 1] += val;
  };

  const stampConductance = (a: number, b: number, g: number) => {
    if (!Number.isFinite(g) || g === 0) return;
    addG(a, a, g);
    addG(b, b, g);
    addG(a, b, -g);
    addG(b, a, -g);
  };

  const stampCurrent = (fromNode: number, toNode: number, current: number) => {
    // Current flowing FROM fromNode TO toNode (leaving fromNode, entering toNode)
    addRhs(fromNode, -current);
    addRhs(toNode, current);
  };

  const stampNortonSource = (p: number, n: number, vEq: number, rOut: number) => {
    const g = 1 / Math.max(1e-6, rOut);
    stampConductance(p, n, g);
    // Current leaves p (i = g * vEq injected into p)
    stampCurrent(n, p, g * vEq);
  };

  const stampCapacitor = (key: string, a: number, b: number, capF: number, esr: number, icV = 0) => {
    const c = Math.max(1e-15, capF);
    if (!isTransient) {
      stampConductance(a, b, gmin);
      return;
    }
    const cs = state.capStates.get(key) ?? {
      vCapPrev: icV,
      vCapPrev2: icV,
      iPrev: 0,
      initialized: true,
    };
    const useGear2 = integration === 'gear2' && state.stepCount >= 1 && cs.initialized;
    if (useGear2) {
      const rEff = Math.max(1e-9, esr + (2 * dtSec) / (3 * c));
      const gEq = 1 / rEff;
      const vHist = (4 / 3) * cs.vCapPrev - (1 / 3) * cs.vCapPrev2;
      stampConductance(a, b, gEq);
      stampCurrent(b, a, gEq * vHist);
    } else if (integration === 'trapezoidal' && cs.initialized) {
      const rEff = Math.max(1e-9, esr + dtSec / (2 * c));
      const gEq = 1 / rEff;
      const vHist = cs.vCapPrev + (dtSec / (2 * c)) * cs.iPrev;
      stampConductance(a, b, gEq);
      stampCurrent(b, a, gEq * vHist);
    } else {
      const rEff = Math.max(1e-9, esr + dtSec / c);
      const gEq = 1 / rEff;
      stampConductance(a, b, gEq);
      stampCurrent(b, a, gEq * cs.vCapPrev);
    }
  };

  const stampDiode = (
    key: string,
    a: number,
    k: number,
    params: { is?: number; n?: number; bv?: number; ibv?: number; cjo?: number; vj?: number; m?: number; tt?: number },
  ) => {
    const nVt = Math.max(0.25, params.n ?? 1) * VT_THERMAL;
    const prev = state.junctionStates.get(key)?.v0 ?? 0;
    const vdRaw = getV(a) - getV(k);
    const vd = limitJunctionVoltage(vdRaw, prev, nVt, params.is ?? 1e-14, params.bv, params.ibv);
    if (Math.abs(vd - vdRaw) > 1e-6) anyLimited = true;
    nextJunctionStates.set(key, { v0: vd, v1: 0 });
    const comp = evaluateDiodeCompanion({ ...params, vd });
    stampConductance(a, k, comp.gd);
    stampCurrent(a, k, comp.ieq);
    if (isTransient && comp.capTotal > 0) {
      const vPreStep =
        (a > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[a]) ?? 0) : 0) -
        (k > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[k]) ?? 0) : 0);
      stampCapacitor(`${key}:cj`, a, k, comp.capTotal, 0, vPreStep);
    }
    return comp;
  };

  const stampThreeTerminal = (
    pins: [number, number, number],
    currents: [number, number, number],
    jacobian: [[number, number, number], [number, number, number], [number, number, number]],
    vEval?: [number, number, number],
  ) => {
    const vs = vEval ?? [getV(pins[0]), getV(pins[1]), getV(pins[2])];
    for (let i = 0; i < 3; i++) {
      let jDotV = 0;
      for (let j = 0; j < 3; j++) {
        addG(pins[i], pins[j], jacobian[i][j]);
        jDotV += jacobian[i][j] * vs[j];
      }
      addRhs(pins[i], jDotV - currents[i]);
    }
  };

  // Global Gmin to ground on every non-ground analog node (eliminates singular floating matrices)
  for (let i = 1; i <= N; i++) {
    addG(i, i, gmin);
  }

  // Auto-inserted DACBridge drivers on hybrid nets
  for (const [rawNetIdx, drivers] of ctx.dacDriversByNet.entries()) {
    const net = ctx.rawNets[rawNetIdx];
    const firstPin = net?.[0];
    if (!firstPin) continue;
    const targetMna = ctx.pinToMnaNode.get(pKey(firstPin.nodeId, firstPin.pinId)) ?? -1;
    if (targetMna < 0) continue;
    for (const drv of drivers) {
      const drvNode = ctx.nodeMap.get(drv.nodeId);
      const val =
        digitalPinValues?.[drv.nodeId]?.[drv.pinId] ??
        drvNode?.state?.[drv.pinId] ??
        'Z';
      const dac = convertLogicToAnalogDriver(val, thresholdFamily);
      stampNortonSource(targetMna, 0, sourceScale * dac.vEq, dac.rOut);
    }
  }

  for (const node of ctx.nodes) {
    const pNode = (pinId: string): number => ctx.pinToMnaNode.get(pKey(node.id, pinId)) ?? -1;

    switch (node.type) {
      case 'DC_V_SOURCE': {
        const p = pNode('P');
        const n = pNode('N');
        const bIdx = ctx.branchAlloc.get(node.id);
        if (bIdx === undefined || p < 0 || n < 0) break;
        const row = N + 1 + bIdx;
        const vSrc = sourceScale * numParam(node, 'voltage', 5);
        const rSer = Math.max(0, numParam(node, 'rSeries', 0));
        addG(p, row, 1);
        addG(n, row, -1);
        addG(row, p, 1);
        addG(row, n, -1);
        if (rSer > 0) addG(row, row, -rSer);
        addRhs(row, vSrc);
        nodePowers.set(node.id, -(getV(p) - getV(n)) * getBranchI(bIdx));
        break;
      }

      case 'AC_FUNC_GEN': {
        const p = pNode('P');
        const n = pNode('N');
        const bIdx = ctx.branchAlloc.get(node.id);
        if (bIdx === undefined || p < 0 || n < 0) break;
        const row = N + 1 + bIdx;
        const vSrc = isTransient
          ? sourceScale * evaluateFunctionGenerator(node, timeS)
          : sourceScale * numParam(node, 'offset', 0);
        addG(p, row, 1);
        addG(n, row, -1);
        addG(row, p, 1);
        addG(row, n, -1);
        addRhs(row, vSrc);
        nodePowers.set(node.id, -(getV(p) - getV(n)) * getBranchI(bIdx));
        break;
      }

      case 'VDD_RAIL':
      case 'VEE_RAIL':
      case 'VCC': {
        const pinId = node.type === 'VDD_RAIL' ? 'VDD' : node.type === 'VEE_RAIL' ? 'VEE' : 'VCC';
        const p = pNode(pinId);
        const bIdx = ctx.branchAlloc.get(node.id);
        if (bIdx === undefined || p <= 0) break;
        const defaultV = node.type === 'VDD_RAIL' ? 12 : node.type === 'VEE_RAIL' ? -12 : 5;
        const row = N + 1 + bIdx;
        addG(p, row, 1);
        addG(row, p, 1);
        addRhs(row, sourceScale * numParam(node, 'railVoltage', defaultV));
        break;
      }

      case 'DC_I_SOURCE': {
        const p = pNode('P');
        const n = pNode('N');
        if (p < 0 || n < 0) break;
        const iSrc = sourceScale * numParam(node, 'current', 0.01);
        stampCurrent(n, p, iSrc);
        nodePowers.set(node.id, -(getV(p) - getV(n)) * iSrc);
        break;
      }

      case 'VCVS': {
        const cp = pNode('CP');
        const cn = pNode('CN');
        const p = pNode('P');
        const n = pNode('N');
        const bIdx = ctx.branchAlloc.get(node.id);
        if (bIdx === undefined || p < 0 || n < 0) break;
        const row = N + 1 + bIdx;
        const gain = numParam(node, 'gain', 2);
        addG(p, row, 1);
        addG(n, row, -1);
        addG(row, p, 1);
        addG(row, n, -1);
        if (cp > 0) addG(row, cp, -gain);
        if (cn > 0) addG(row, cn, gain);
        break;
      }

      case 'VCCS': {
        const cp = pNode('CP');
        const cn = pNode('CN');
        const p = pNode('P');
        const n = pNode('N');
        if (p < 0 || n < 0) break;
        const gm = numParam(node, 'gm', 0.01);
        // Current leaves p and enters n: I = gm * (Vcp - Vcn)
        if (cp > 0) {
          addG(p, cp, gm);
          addG(n, cp, -gm);
        }
        if (cn > 0) {
          addG(p, cn, -gm);
          addG(n, cn, gm);
        }
        break;
      }

      case 'CCVS': {
        const cp = pNode('CP');
        const cn = pNode('CN');
        const p = pNode('P');
        const n = pNode('N');
        const sIdx = ctx.branchAlloc.get(`${node.id}:sense`);
        const oIdx = ctx.branchAlloc.get(`${node.id}:out`);
        if (sIdx === undefined || oIdx === undefined) break;
        const sRow = N + 1 + sIdx;
        const oRow = N + 1 + oIdx;
        const rm = numParam(node, 'rm', 1000);
        if (cp >= 0 && cn >= 0) {
          addG(cp, sRow, 1);
          addG(cn, sRow, -1);
          addG(sRow, cp, 1);
          addG(sRow, cn, -1);
        }
        if (p >= 0 && n >= 0) {
          addG(p, oRow, 1);
          addG(n, oRow, -1);
          addG(oRow, p, 1);
          addG(oRow, n, -1);
          addG(oRow, sRow, -rm);
        }
        break;
      }

      case 'CCCS': {
        const cp = pNode('CP');
        const cn = pNode('CN');
        const p = pNode('P');
        const n = pNode('N');
        const sIdx = ctx.branchAlloc.get(`${node.id}:sense`);
        if (sIdx === undefined) break;
        const sRow = N + 1 + sIdx;
        const gain = numParam(node, 'gain', 2);
        if (cp >= 0 && cn >= 0) {
          addG(cp, sRow, 1);
          addG(cn, sRow, -1);
          addG(sRow, cp, 1);
          addG(sRow, cn, -1);
        }
        if (p >= 0 && n >= 0) {
          addG(p, sRow, gain);
          addG(n, sRow, -gain);
        }
        break;
      }

      case 'RESISTOR': {
        const a = pNode('A');
        const b = pNode('B');
        if (a < 0 || b < 0) break;
        const r = Math.max(1e-4, numParam(node, 'resistance', 1000));
        stampConductance(a, b, 1 / r);
        const dv = getV(a) - getV(b);
        nodePowers.set(node.id, (dv * dv) / r);
        break;
      }

      case 'POTENTIOMETER': {
        const a = pNode('A');
        const b = pNode('B');
        const w = pNode('W');
        const rTot = Math.max(1, numParam(node, 'resistance', 10000));
        const wiper = Math.max(0, Math.min(1, numParam(node, 'wiper', 0.5)));
        const rAW = Math.max(0.01, (1 - wiper) * rTot);
        const rWB = Math.max(0.01, wiper * rTot);
        if (a >= 0 && w >= 0) stampConductance(a, w, 1 / rAW);
        if (w >= 0 && b >= 0) stampConductance(w, b, 1 / rWB);
        break;
      }

      case 'CAPACITOR': {
        const a = pNode('A');
        const b = pNode('B');
        if (a < 0 || b < 0) break;
        stampCapacitor(
          node.id,
          a,
          b,
          numParam(node, 'capacitance', 1e-6),
          Math.max(0, numParam(node, 'esr', 0.01)),
          numParam(node, 'icVoltage', 0),
        );
        break;
      }

      case 'INDUCTOR': {
        const a = pNode('A');
        const b = pNode('B');
        const bIdx = ctx.branchAlloc.get(node.id);
        if (bIdx === undefined || a < 0 || b < 0) break;
        const row = N + 1 + bIdx;
        const lVal = Math.max(1e-12, numParam(node, 'inductance', 1e-3));
        const dcr = Math.max(0, numParam(node, 'dcr', 0.05));
        const icI = numParam(node, 'icCurrent', 0);

        addG(a, row, 1);
        addG(b, row, -1);
        addG(row, a, 1);
        addG(row, b, -1);

        if (!isTransient) {
          addG(row, row, -Math.max(1e-6, dcr));
        } else {
          const is = state.indStates.get(node.id) ?? {
            iPrev: icI,
            iPrev2: icI,
            vPrev: 0,
            initialized: true,
          };
          const useGear2 = integration === 'gear2' && state.stepCount >= 1 && is.initialized;
          if (useGear2) {
            const rEq = dcr + (3 * lVal) / (2 * dtSec);
            addG(row, row, -rEq);
            addRhs(row, -(lVal / dtSec) * (2 * is.iPrev - 0.5 * is.iPrev2));
          } else if (integration === 'trapezoidal' && is.initialized) {
            const rEq = dcr + (2 * lVal) / dtSec;
            addG(row, row, -rEq);
            addRhs(row, -((2 * lVal) / dtSec) * is.iPrev - is.vPrev);
          } else {
            const rEq = dcr + lVal / dtSec;
            addG(row, row, -rEq);
            addRhs(row, -(lVal / dtSec) * is.iPrev);
          }
        }
        break;
      }

      case 'TRANSFORMER': {
        const p1 = pNode('P1');
        const p2 = pNode('P2');
        const s1 = pNode('S1');
        const s2 = pNode('S2');
        const b1 = ctx.branchAlloc.get(`${node.id}:pri`);
        const b2 = ctx.branchAlloc.get(`${node.id}:sec`);
        if (b1 === undefined || b2 === undefined) break;
        const r1Row = N + 1 + b1;
        const r2Row = N + 1 + b2;
        const nRatio = Math.max(0.01, numParam(node, 'turnsRatio', 2));
        const k = Math.max(0.01, Math.min(0.9999, numParam(node, 'coupling', 0.99)));
        const l1 = Math.max(1e-6, numParam(node, 'lPrimary', 0.01));
        const l2 = nRatio * nRatio * l1;
        const mVal = k * nRatio * l1;
        const r1 = Math.max(1e-3, numParam(node, 'rPrimary', 0.5));
        const r2 = Math.max(1e-3, numParam(node, 'rSecondary', 0.5));

        if (p1 >= 0 && p2 >= 0) {
          addG(p1, r1Row, 1);
          addG(p2, r1Row, -1);
          addG(r1Row, p1, 1);
          addG(r1Row, p2, -1);
        }
        if (s1 >= 0 && s2 >= 0) {
          addG(s1, r2Row, 1);
          addG(s2, r2Row, -1);
          addG(r2Row, s1, 1);
          addG(r2Row, s2, -1);
        }

        if (!isTransient) {
          addG(r1Row, r1Row, -r1);
          addG(r2Row, r2Row, -r2);
        } else {
          const i1s = state.indStates.get(`${node.id}:pri`) ?? {
            iPrev: 0,
            iPrev2: 0,
            vPrev: 0,
            initialized: true,
          };
          const i2s = state.indStates.get(`${node.id}:sec`) ?? {
            iPrev: 0,
            iPrev2: 0,
            vPrev: 0,
            initialized: true,
          };
          const factor = integration === 'trapezoidal' ? 2 / dtSec : 1 / dtSec;
          addG(r1Row, r1Row, -(r1 + l1 * factor));
          addG(r1Row, r2Row, -(mVal * factor));
          addG(r2Row, r1Row, -(mVal * factor));
          addG(r2Row, r2Row, -(r2 + l2 * factor));
          if (integration === 'trapezoidal') {
            addRhs(r1Row, -(l1 * factor * i1s.iPrev + mVal * factor * i2s.iPrev + i1s.vPrev));
            addRhs(r2Row, -(mVal * factor * i1s.iPrev + l2 * factor * i2s.iPrev + i2s.vPrev));
          } else {
            addRhs(r1Row, -(l1 * factor * i1s.iPrev + mVal * factor * i2s.iPrev));
            addRhs(r2Row, -(mVal * factor * i1s.iPrev + l2 * factor * i2s.iPrev));
          }
        }
        break;
      }

      case 'TX_LINE': {
        const inN = pNode('IN');
        const g1 = pNode('GND1');
        const outN = pNode('OUT');
        const g2 = pNode('GND2');
        const internals = ctx.txInternalMap.get(node.id);
        if (!internals || inN < 0 || outN < 0) break;
        const refG1 = g1 >= 0 ? g1 : 0;
        const refG2 = g2 >= 0 ? g2 : 0;
        const rTot = Math.max(0.1, numParam(node, 'rLoss', 10));
        const z0 = Math.max(1, numParam(node, 'z0', 50));
        const tdS = Math.max(1e-9, numParam(node, 'delayNs', 20) * 1e-9);
        const cTot = Math.max(1e-13, numParam(node, 'cTotal', tdS / z0));
        const rSeg = rTot / 4;
        const cSeg = cTot / 3;
        const [n1, n2, n3] = internals;
        stampConductance(inN, n1, 1 / rSeg);
        stampConductance(n1, n2, 1 / rSeg);
        stampConductance(n2, n3, 1 / rSeg);
        stampConductance(n3, outN, 1 / rSeg);
        stampCapacitor(`${node.id}:c1`, n1, refG1, cSeg, 0);
        stampCapacitor(`${node.id}:c2`, n2, refG1, cSeg, 0);
        stampCapacitor(`${node.id}:c3`, n3, refG2, cSeg, 0);
        break;
      }

      case 'SPST_SW': {
        const a = pNode('A');
        const b = pNode('B');
        if (a < 0 || b < 0) break;
        const closed = boolParam(node, 'closed', false);
        const r = closed
          ? Math.max(1e-4, numParam(node, 'rOn', 0.05))
          : Math.max(100, numParam(node, 'rOff', 1e7));
        stampConductance(a, b, 1 / r);
        nextRegions.set(node.id, closed ? 'closed' : 'open');
        break;
      }

      case 'SPDT_SW': {
        const com = pNode('COM');
        const no = pNode('NO');
        const nc = pNode('NC');
        const thrown = boolParam(node, 'thrown', false);
        const rOn = Math.max(1e-4, numParam(node, 'rOn', 0.05));
        const rOff = Math.max(100, numParam(node, 'rOff', 1e7));
        if (com >= 0 && no >= 0) stampConductance(com, no, 1 / (thrown ? rOn : rOff));
        if (com >= 0 && nc >= 0) stampConductance(com, nc, 1 / (thrown ? rOff : rOn));
        nextRegions.set(node.id, thrown ? 'NO' : 'NC');
        break;
      }

      case 'RELAY': {
        const cp = pNode('COIL_P');
        const cn = pNode('COIL_N');
        const com = pNode('COM');
        const no = pNode('NO');
        const nc = pNode('NC');
        const rCoil = Math.max(1, numParam(node, 'rCoil', 200));
        const vPull = Math.max(0.1, numParam(node, 'vPullIn', 3.5));
        const rOn = Math.max(1e-4, numParam(node, 'rOn', 0.05));
        const rOff = Math.max(100, numParam(node, 'rOff', 1e7));
        if (cp >= 0 && cn >= 0) stampConductance(cp, cn, 1 / rCoil);
        const energized =
          state.relayStates.get(node.id)?.energized ??
          (cp >= 0 && cn >= 0 && Math.abs(getV(cp) - getV(cn)) >= vPull);
        if (com >= 0 && no >= 0) stampConductance(com, no, 1 / (energized ? rOn : rOff));
        if (com >= 0 && nc >= 0) stampConductance(com, nc, 1 / (energized ? rOff : rOn));
        nextRegions.set(node.id, energized ? 'energized' : 'idle');
        break;
      }

      case 'FUSE': {
        const a = pNode('A');
        const b = pNode('B');
        if (a < 0 || b < 0) break;
        const paramBlown = boolParam(node, 'blown', false);
        const stateBlown = state.fuseStates.get(node.id)?.blown ?? false;
        const isBlown = paramBlown || stateBlown;
        const r = isBlown ? 1e7 : Math.max(1e-4, numParam(node, 'rCold', 0.05));
        stampConductance(a, b, 1 / r);
        nextRegions.set(node.id, isBlown ? 'blown' : 'intact');
        break;
      }

      case 'DIODE':
      case 'ZENER_DIODE':
      case 'SCHOTTKY_DIODE':
      case 'VARACTOR_DIODE': {
        const a = pNode('A');
        const k = pNode('K');
        if (a < 0 || k < 0) break;
        const comp = stampDiode(node.id, a, k, {
          is: numParam(node, 'is', node.type === 'SCHOTTKY_DIODE' ? 2e-7 : 1e-14),
          n: numParam(node, 'n', 1.0),
          bv: numParam(node, 'bv', node.type === 'ZENER_DIODE' ? 5.1 : 100),
          ibv: numParam(node, 'ibv', 5e-3),
          cjo: numParam(node, 'cjo', node.type === 'VARACTOR_DIODE' ? 3e-11 : 2e-12),
          vj: numParam(node, 'vj', 0.7),
          m: numParam(node, 'm', 0.5),
          tt: numParam(node, 'tt', 1e-9),
        });
        nextRegions.set(node.id, comp.region);
        nodePowers.set(node.id, Math.max(0, comp.vd * comp.id));
        break;
      }

      case 'BRIDGE_RECTIFIER': {
        const ac1 = pNode('AC1');
        const ac2 = pNode('AC2');
        const pos = pNode('POS');
        const neg = pNode('NEG');
        const dp = {
          is: numParam(node, 'is', 1e-14),
          n: numParam(node, 'n', 1.2),
          bv: numParam(node, 'bv', 100),
          cjo: numParam(node, 'cjo', 5e-12),
        };
        if (ac1 >= 0 && pos >= 0) stampDiode(`${node.id}:d1`, ac1, pos, dp);
        if (ac2 >= 0 && pos >= 0) stampDiode(`${node.id}:d2`, ac2, pos, dp);
        if (neg >= 0 && ac1 >= 0) stampDiode(`${node.id}:d3`, neg, ac1, dp);
        if (neg >= 0 && ac2 >= 0) stampDiode(`${node.id}:d4`, neg, ac2, dp);
        break;
      }

      case 'BJT_NPN':
      case 'BJT_PNP': {
        const b = pNode('B');
        const c = pNode('C');
        const e = pNode('E');
        if (b < 0 || c < 0 || e < 0) break;
        const polarity: 1 | -1 = node.type === 'BJT_NPN' ? 1 : -1;
        const prev = state.junctionStates.get(node.id) ?? { v0: 0, v1: 0 };
        const comp = evaluateBjtCompanion({
          vB: getV(b),
          vC: getV(c),
          vE: getV(e),
          vBePrev: prev.v0,
          vBcPrev: prev.v1,
          polarity,
          is: numParam(node, 'is', 1e-14),
          bf: numParam(node, 'bf', 100),
          br: numParam(node, 'br', 1),
          nf: numParam(node, 'nf', 1),
          vaf: numParam(node, 'vaf', 100),
          cje: numParam(node, 'cje', 5e-12),
          cjc: numParam(node, 'cjc', 2e-12),
        });
        if (comp.wasLimited) anyLimited = true;
        nextJunctionStates.set(node.id, { v0: comp.vLim0, v1: comp.vLim1 });
        stampThreeTerminal([b, c, e], comp.currents, comp.jacobian, comp.vEval);
        if (isTransient) {
          const vbPrev = b > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[b]) ?? 0) : 0;
          const vcPrev = c > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[c]) ?? 0) : 0;
          const vePrev = e > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[e]) ?? 0) : 0;
          if (comp.c01 && comp.c01 > 0) stampCapacitor(`${node.id}:cjc`, b, c, comp.c01, 0, vbPrev - vcPrev);
          if (comp.c02 && comp.c02 > 0) stampCapacitor(`${node.id}:cje`, b, e, comp.c02, 0, vbPrev - vePrev);
        }
        nextRegions.set(node.id, comp.operatingRegion);
        nodePowers.set(
          node.id,
          Math.max(0, getV(b) * comp.currents[0] + getV(c) * comp.currents[1] + getV(e) * comp.currents[2]),
        );
        break;
      }

      case 'MOSFET_NMOS':
      case 'MOSFET_PMOS':
      case 'MOSFET_DEP': {
        const g = pNode('G');
        const d = pNode('D');
        const s = pNode('S');
        if (g < 0 || d < 0 || s < 0) break;
        const polarity: 1 | -1 = node.type === 'MOSFET_PMOS' ? -1 : 1;
        const prev = state.junctionStates.get(node.id) ?? { v0: 0, v1: 0 };
        const comp = evaluateMosfetCompanion({
          vG: getV(g),
          vD: getV(d),
          vS: getV(s),
          vGsPrev: prev.v0,
          polarity,
          vth: numParam(
            node,
            'vth',
            numParam(
              node,
              'vto',
              node.type === 'MOSFET_PMOS' ? -1.5 : node.type === 'MOSFET_DEP' ? -2.0 : 1.5,
            ),
          ),
          kp: numParam(node, 'kp', node.type === 'MOSFET_PMOS' ? 1e-3 : 2e-3),
          w: numParam(node, 'w', 10),
          l: numParam(node, 'l', 1),
          lambda: numParam(node, 'lambda', 0.02),
          cgs: numParam(node, 'cgs', 2e-12),
          cgd: numParam(node, 'cgd', 5e-13),
        });
        if (comp.wasLimited) anyLimited = true;
        nextJunctionStates.set(node.id, { v0: comp.vLim0, v1: comp.vLim1 });
        stampThreeTerminal([g, d, s], comp.currents, comp.jacobian, comp.vEval);
        if (isTransient) {
          const vgPrev = g > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[g]) ?? 0) : 0;
          const vdPrev = d > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[d]) ?? 0) : 0;
          const vsPrev = s > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[s]) ?? 0) : 0;
          if (comp.c01 && comp.c01 > 0) stampCapacitor(`${node.id}:cgd`, g, d, comp.c01, 0, vgPrev - vdPrev);
          if (comp.c02 && comp.c02 > 0) stampCapacitor(`${node.id}:cgs`, g, s, comp.c02, 0, vgPrev - vsPrev);
        }
        nextRegions.set(node.id, comp.operatingRegion);
        nodePowers.set(node.id, Math.max(0, (getV(d) - getV(s)) * comp.currents[1]));
        break;
      }

      case 'JFET_N':
      case 'JFET_P': {
        const g = pNode('G');
        const d = pNode('D');
        const s = pNode('S');
        if (g < 0 || d < 0 || s < 0) break;
        const polarity: 1 | -1 = node.type === 'JFET_P' ? -1 : 1;
        const prev = state.junctionStates.get(node.id) ?? { v0: 0, v1: 0 };
        const comp = evaluateJfetCompanion({
          vG: getV(g),
          vD: getV(d),
          vS: getV(s),
          vGsPrev: prev.v0,
          polarity,
          vp: numParam(node, 'vp', node.type === 'JFET_P' ? 2.5 : -2.5),
          idss: numParam(node, 'idss', 0.01),
          lambda: numParam(node, 'lambda', 0.01),
          cgs: numParam(node, 'cgs', 2e-12),
          cgd: numParam(node, 'cgd', 1e-12),
        });
        if (comp.wasLimited) anyLimited = true;
        nextJunctionStates.set(node.id, { v0: comp.vLim0, v1: comp.vLim1 });
        stampThreeTerminal([g, d, s], comp.currents, comp.jacobian, comp.vEval);
        if (isTransient) {
          const vgPrev = g > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[g]) ?? 0) : 0;
          const vdPrev = d > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[d]) ?? 0) : 0;
          const vsPrev = s > 0 ? (state.nodeVoltages.get(ctx.mnaNodeKeys[s]) ?? 0) : 0;
          if (comp.c01 && comp.c01 > 0) stampCapacitor(`${node.id}:cgd`, g, d, comp.c01, 0, vgPrev - vdPrev);
          if (comp.c02 && comp.c02 > 0) stampCapacitor(`${node.id}:cgs`, g, s, comp.c02, 0, vgPrev - vsPrev);
        }
        nextRegions.set(node.id, comp.operatingRegion);
        break;
      }

      case 'OPAMP_IDEAL':
      case 'OPAMP_LM741':
      case 'OPAMP_TL072': {
        const inP = pNode('IN_P');
        const inN = pNode('IN_N');
        const out = pNode('OUT');
        const vpPin = pNode('VP');
        const vnPin = pNode('VN');
        if (out < 0) break;
        const rIn = Math.max(1e3, numParam(node, 'rIn', node.type === 'OPAMP_LM741' ? 2e6 : 1e12));
        const rOut = Math.max(0.1, numParam(node, 'rOut', node.type === 'OPAMP_IDEAL' ? 1 : node.type === 'OPAMP_LM741' ? 75 : 50));
        const aol = Math.max(10, numParam(node, 'aol', numParam(node, 'gain', node.type === 'OPAMP_IDEAL' ? 1e6 : 2e5)));
        const gbwHz = Math.max(1e3, numParam(node, 'gbwHz', node.type === 'OPAMP_IDEAL' ? 1e8 : node.type === 'OPAMP_LM741' ? 1e6 : 3e6));
        const slewRateVus = Math.max(0.01, numParam(node, 'slewRateVus', node.type === 'OPAMP_IDEAL' ? 1000 : node.type === 'OPAMP_LM741' ? 0.5 : 13));

        if (inP >= 0 && inN >= 0) {
          stampConductance(inP, inN, 1 / rIn);
        }

        const vpWired = isPinWired(ctx.pinToRawNetIdx, ctx.rawNets, node.id, 'VP');
        const vnWired = isPinWired(ctx.pinToRawNetIdx, ctx.rawNets, node.id, 'VN');
        const headroom = node.type === 'OPAMP_IDEAL' ? 0 : 1.5;
        const vHi = vpWired && vpPin >= 0 ? getV(vpPin) - headroom : numParam(node, 'vSatPos', numParam(node, 'vRailPos', node.type === 'OPAMP_IDEAL' ? 15 : 13.5));
        const vLo = vnWired && vnPin >= 0 ? getV(vnPin) + headroom : numParam(node, 'vSatNeg', numParam(node, 'vRailNeg', node.type === 'OPAMP_IDEAL' ? -15 : -13.5));
        const vDiff = (inP >= 0 ? getV(inP) : 0) - (inN >= 0 ? getV(inN) : 0);

        const prevPole = state.opAmpStates.get(node.id);
        const xfer = evaluateOpAmpTransfer({
          vDiff,
          aol: sourceScale * aol,
          vHi: sourceScale * vHi,
          vLo: sourceScale * vLo,
          gbwHz,
          slewRateVus,
          prevPoleV: isTransient && prevPole?.initialized ? prevPole.poleV : undefined,
          dtSec: isTransient ? dtSec : undefined,
        });
        nextOpAmpPoles.set(node.id, xfer.nextPoleV);

        const gOut = 1 / rOut;
        const gmOut = xfer.dvOutDvDiff * gOut;
        const vOutCur = getV(out);
        const iOutCur = (vOutCur - xfer.vOutTarget) * gOut;

        addG(out, out, gOut);
        if (inP > 0) addG(out, inP, -gmOut);
        if (inN > 0) addG(out, inN, gmOut);

        const jDotV =
          gOut * vOutCur -
          gmOut * (inP > 0 ? getV(inP) : 0) +
          gmOut * (inN > 0 ? getV(inN) : 0);
        addRhs(out, jDotV - iOutCur);
        nextRegions.set(node.id, xfer.saturated ? 'saturated' : 'linear');
        break;
      }

      case 'COMP_LM339': {
        const inP = pNode('IN_P');
        const inN = pNode('IN_N');
        const out = pNode('OUT');
        const vpPin = pNode('VP');
        const vnPin = pNode('VN');
        if (out < 0) break;
        if (inP >= 0 && inN >= 0) stampConductance(inP, inN, 1 / 1e7);
        const vpWired = isPinWired(ctx.pinToRawNetIdx, ctx.rawNets, node.id, 'VP');
        const vnWired = isPinWired(ctx.pinToRawNetIdx, ctx.rawNets, node.id, 'VN');
        const vHi = sourceScale * (vpWired && vpPin >= 0 ? getV(vpPin) : numParam(node, 'vHigh', 5));
        const vLo = sourceScale * (vnWired && vnPin >= 0 ? getV(vnPin) : numParam(node, 'vLow', 0));
        const hystV = numParam(node, 'hysteresisMv', 2) * 1e-3;
        const prevHigh = getV(out) > 0.5 * (vHi + vLo);
        const vDiff = (inP >= 0 ? getV(inP) : 0) - (inN >= 0 ? getV(inN) : 0) + (prevHigh ? hystV * 0.5 : -hystV * 0.5);
        const xfer = evaluateOpAmpTransfer({
          vDiff,
          aol: 2e5,
          vHi,
          vLo,
          gbwHz: 5e6,
          slewRateVus: 20,
        });
        stampNortonSource(out, 0, xfer.vOutTarget, 50);
        nextRegions.set(node.id, vDiff >= 0 ? 'high' : 'low');
        break;
      }

      case 'TIMER_555': {
        const vccPin = pNode('VCC');
        const gndPin = pNode('GND');
        const ctrlPin = pNode('CTRL');
        const outPin = pNode('OUT');
        const disPin = pNode('DIS');
        const div13 = ctx.timerInternalMap.get(node.id);
        if (div13 === undefined) break;

        const gndRef = gndPin >= 0 ? gndPin : 0;
        const vccWired = isPinWired(ctx.pinToRawNetIdx, ctx.rawNets, node.id, 'VCC');
        const vccVal = vccWired && vccPin >= 0
          ? getV(vccPin)
          : getV(gndRef) + sourceScale * numParam(node, 'vccDefault', 5);
        if (!vccWired && vccPin > 0) {
          stampNortonSource(vccPin, gndRef, sourceScale * numParam(node, 'vccDefault', 5), 1);
        }

        // Internal 5k-5k-5k divider
        const r5k = 5000;
        if (vccPin >= 0 && ctrlPin >= 0) stampConductance(vccPin, ctrlPin, 1 / r5k);
        if (ctrlPin >= 0) stampConductance(ctrlPin, div13, 1 / r5k);
        stampConductance(div13, gndRef, 1 / r5k);

        const qLatch = state.timer555States.get(node.id)?.qLatch ?? false;
        const vOutLevel = getV(gndRef) + (qLatch ? Math.max(0, vccVal - getV(gndRef) - 0.15) : 0.1);
        const rOut = Math.max(1, numParam(node, 'rOut', 50));
        const rDis = Math.max(1, numParam(node, 'rDischarge', 15));

        if (outPin >= 0) stampNortonSource(outPin, gndRef, vOutLevel, rOut);
        if (disPin >= 0) stampConductance(disPin, gndRef, 1 / (qLatch ? 1e7 : rDis));
        nextRegions.set(node.id, qLatch ? 'output_high' : 'discharge');
        break;
      }

      case 'REG_78XX':
      case 'REG_79XX': {
        const inPin = pNode('IN');
        const gndPin = pNode('GND');
        const outPin = pNode('OUT');
        if (inPin < 0 || outPin < 0) break;
        const gndRef = gndPin >= 0 ? gndPin : 0;
        const isPos = node.type === 'REG_78XX';
        const vReg = sourceScale * Math.abs(numParam(node, 'vReg', 5));
        const vDo = numParam(node, 'vDropout', 2);
        const rOut = Math.max(0.01, numParam(node, 'rOut', 0.05));
        const vInMag = isPos ? getV(inPin) - getV(gndRef) : getV(gndRef) - getV(inPin);
        const vAvailable = Math.max(0, vInMag - vDo);
        const vOutMag = Math.min(vReg, vAvailable);
        const vTarget = getV(gndRef) + (isPos ? vOutMag : -vOutMag);
        stampNortonSource(outPin, gndRef, vTarget, rOut);
        // Quiescent 5mA + load current drawn from IN
        const iLoad = Math.max(0, (vTarget - getV(outPin)) / rOut);
        stampCurrent(inPin, gndRef, (isPos ? 1 : -1) * (0.005 + iLoad));
        nextRegions.set(node.id, vInMag >= vReg + vDo ? 'regulating' : 'dropout');
        break;
      }

      case 'VOLTMETER':
      case 'DIFF_PROBE': {
        const p = pNode('P');
        const n = pNode('N');
        if (p >= 0 && n >= 0) {
          stampConductance(p, n, 1 / Math.max(1e4, numParam(node, 'rInput', 1e7)));
        }
        break;
      }

      case 'AMMETER': {
        const p = pNode('P');
        const n = pNode('N');
        if (p >= 0 && n >= 0) {
          stampConductance(p, n, 1 / Math.max(1e-5, numParam(node, 'rShunt', 0.001)));
        }
        break;
      }

      case 'WATTMETER': {
        const vp = pNode('V_P');
        const vn = pNode('V_N');
        const ii = pNode('I_IN');
        const io = pNode('I_OUT');
        if (vp >= 0 && vn >= 0) stampConductance(vp, vn, 1 / 1e7);
        if (ii >= 0 && io >= 0) stampConductance(ii, io, 1 / Math.max(1e-5, numParam(node, 'rShunt', 0.001)));
        break;
      }

      case 'OSC_PROBE': {
        const inp = pNode('IN');
        if (inp > 0) stampConductance(inp, 0, 1 / 1e7);
        break;
      }

      // Upgraded Dual-Mode Hybrid Primitives
      case 'SWITCH':
      case 'PUSH_BTN': {
        const out = pNode('OUT');
        if (out <= 0) break;
        const isHigh = node.switchValue === 1;
        const vDrive = sourceScale * (isHigh ? numParam(node, 'vHigh', 5) : numParam(node, 'vLow', 0));
        const rDrive = Math.max(1e-3, numParam(node, 'rOn', 0.1));
        stampNortonSource(out, 0, vDrive, rDrive);
        break;
      }

      case 'CLK': {
        const out = pNode('CLK');
        if (out <= 0) break;
        const vHi = numParam(node, 'vHigh', 5);
        const vLo = numParam(node, 'vLow', 0);
        const vDrive = sourceScale * (node.switchValue === 1 ? vHi : vLo);
        stampNortonSource(out, 0, vDrive, 50);
        break;
      }

      case 'PULL_UP': {
        const out = pNode('OUT');
        if (out <= 0) break;
        const rPull = Math.max(10, numParam(node, 'rPull', 10000));
        const vRail = sourceScale * numParam(node, 'railVoltage', 5);
        stampNortonSource(out, 0, vRail, rPull);
        break;
      }

      case 'PULL_DOWN': {
        const out = pNode('OUT');
        if (out <= 0) break;
        const rPull = Math.max(10, numParam(node, 'rPull', 10000));
        stampConductance(out, 0, 1 / rPull);
        break;
      }

      case 'PROBE': {
        const inp = pNode('IN');
        if (inp <= 0) break;
        const loadMode = strParam(node, 'loadMode', 'hi_z');
        if (loadMode === 'led') {
          const vf = numParam(node, 'vForward', 2.0);
          const rSer = Math.max(1, numParam(node, 'rSeries', 150));
          const vIn = getV(inp);
          if (vIn > vf) {
            stampNortonSource(inp, 0, vf, rSer);
          } else {
            stampConductance(inp, 0, 1e-6);
          }
        } else {
          stampConductance(inp, 0, 1e-7);
        }
        break;
      }

      case 'LED_BAR4': {
        for (const pId of ['L0', 'L1', 'L2', 'L3']) {
          const inp = pNode(pId);
          if (inp > 0) stampConductance(inp, 0, 1e-7);
        }
        break;
      }

      case 'RGB_LED': {
        for (const pId of ['R', 'G', 'B']) {
          const inp = pNode(pId);
          if (inp > 0) stampConductance(inp, 0, 1e-7);
        }
        break;
      }

      default:
        break;
    }
  }

  return {
    G,
    rhs,
    dim,
    anyLimited,
    nextJunctionStates,
    nextOpAmpPoles,
    nextRegions,
    nodePowers,
  };
}

function solveNewtonRaphsonStep(args: {
  ctx: AnalogGraphContext;
  vInit: Float64Array;
  state: AnalogPersistentState;
  timeS: number;
  dtSec: number;
  isTransient: boolean;
  integration: IntegrationMethod;
  gmin: number;
  sourceScale: number;
  thresholdFamily: LogicThresholdFamily;
  digitalPinValues?: Record<string, Record<string, LogicValue>>;
}): {
  converged: boolean;
  solution: Float64Array;
  iterations: number;
  lastAssembly: AssembleStepResult;
} {
  let vCurr = new Float64Array(args.vInit);
  let lastAssembly = assembleMnaSystem({ ...args, vPrev: vCurr });
  const dim = lastAssembly.dim;
  if (dim === 0) {
    return { converged: true, solution: vCurr, iterations: 1, lastAssembly };
  }

  let converged = false;
  let iterations = 0;
  const maxStepV = 15.0;

  for (let iter = 0; iter < MAX_NR_ITERATIONS; iter++) {
    iterations += 1;
    const assembly = assembleMnaSystem({ ...args, vPrev: vCurr });
    lastAssembly = assembly;
    const solved = solveRealLinearSystem(assembly.G, assembly.rhs, dim);
    if (!solved) {
      return { converged: false, solution: vCurr, iterations, lastAssembly };
    }

    let maxDelta = 0;
    let stepLimited = false;
    const damp = iter > 35 ? 0.65 : 1.0;
    const vLimit = ctxDimVoltLimit(args.ctx);
    const vNext = new Float64Array(dim);
    for (let i = 0; i < dim; i++) {
      let stepDelta = damp * (solved[i] - vCurr[i]);
      if (!Number.isFinite(stepDelta)) {
        return { converged: false, solution: vCurr, iterations, lastAssembly };
      }
      if (i < vLimit && iter < 50 && Math.abs(stepDelta) > maxStepV) {
        stepDelta = Math.sign(stepDelta) * maxStepV;
        stepLimited = true;
      }
      const nextVal = vCurr[i] + stepDelta;
      const absDelta = Math.abs(stepDelta);
      if (absDelta > maxDelta) maxDelta = absDelta;
      vNext[i] = nextVal;
    }

    vCurr = vNext;
    for (const [jk, jv] of assembly.nextJunctionStates.entries()) {
      args.state.junctionStates.set(jk, jv);
    }

    if (maxDelta < 1e-6 && !assembly.anyLimited && !stepLimited && iter >= 1) {
      converged = true;
      break;
    }
  }

  return { converged, solution: vCurr, iterations, lastAssembly };
}

function ctxDimVoltLimit(ctx: AnalogGraphContext): number {
  return ctx.totalNodes;
}

function updateDynamicStatesAfterStep(
  ctx: AnalogGraphContext,
  sol: Float64Array,
  assembly: AssembleStepResult,
  state: AnalogPersistentState,
  dtSec: number,
  integration: IntegrationMethod,
): void {
  const N = ctx.totalNodes;
  const getV = (mnaNode: number): number => {
    if (mnaNode <= 0 || mnaNode > sol.length) return 0;
    const v = sol[mnaNode - 1];
    return Number.isFinite(v) ? v : 0;
  };
  const getBranchI = (bIdx: number): number => {
    const idx = N + bIdx;
    return idx < sol.length && Number.isFinite(sol[idx]) ? sol[idx] : 0;
  };

  for (let i = 1; i <= N; i++) {
    state.nodeVoltages.set(ctx.mnaNodeKeys[i], getV(i));
  }

  for (const [k, poleV] of assembly.nextOpAmpPoles.entries()) {
    state.opAmpStates.set(k, { poleV, initialized: true });
  }

  for (const node of ctx.nodes) {
    const pNode = (pinId: string): number => ctx.pinToMnaNode.get(pKey(node.id, pinId)) ?? -1;

    if (node.type === 'CAPACITOR') {
      const a = pNode('A');
      const b = pNode('B');
      if (a < 0 || b < 0) continue;
      const vTotal = getV(a) - getV(b);
      const capF = Math.max(1e-15, numParam(node, 'capacitance', 1e-6));
      const esr = Math.max(0, numParam(node, 'esr', 0.01));
      const prev = state.capStates.get(node.id) ?? {
        vCapPrev: numParam(node, 'icVoltage', 0),
        vCapPrev2: numParam(node, 'icVoltage', 0),
        iPrev: 0,
        initialized: true,
      };
      let iCap = 0;
      let vCap = vTotal;
      if (dtSec > 0) {
        const useGear2 = integration === 'gear2' && state.stepCount >= 1 && prev.initialized;
        if (useGear2) {
          const rEff = Math.max(1e-9, esr + (2 * dtSec) / (3 * capF));
          const vHist = (4 / 3) * prev.vCapPrev - (1 / 3) * prev.vCapPrev2;
          iCap = (vTotal - vHist) / rEff;
        } else if (integration === 'trapezoidal' && prev.initialized) {
          const rEff = Math.max(1e-9, esr + dtSec / (2 * capF));
          const vHist = prev.vCapPrev + (dtSec / (2 * capF)) * prev.iPrev;
          iCap = (vTotal - vHist) / rEff;
        } else {
          const rEff = Math.max(1e-9, esr + dtSec / capF);
          iCap = (vTotal - prev.vCapPrev) / rEff;
        }
        vCap = vTotal - iCap * esr;
      }
      state.capStates.set(node.id, {
        vCapPrev2: prev.vCapPrev,
        vCapPrev: vCap,
        iPrev: iCap,
        initialized: true,
      });
    } else if (node.type === 'TX_LINE') {
      const g1 = pNode('GND1');
      const g2 = pNode('GND2');
      const internals = ctx.txInternalMap.get(node.id);
      if (internals && dtSec > 0) {
        const refG1 = g1 >= 0 ? g1 : 0;
        const refG2 = g2 >= 0 ? g2 : 0;
        const refs = [refG1, refG1, refG2];
        const z0 = Math.max(1, numParam(node, 'z0', 50));
        const tdS = Math.max(1e-9, numParam(node, 'delayNs', 20) * 1e-9);
        const cSeg = Math.max(1e-13, numParam(node, 'cTotal', tdS / z0) / 3);
        internals.forEach((nInt, idx) => {
          const capKey = `${node.id}:c${idx + 1}`;
          const prev = state.capStates.get(capKey) ?? {
            vCapPrev: 0,
            vCapPrev2: 0,
            iPrev: 0,
            initialized: true,
          };
          const vC = getV(nInt) - getV(refs[idx]);
          const iC = dtSec > 0 ? ((vC - prev.vCapPrev) * cSeg) / dtSec : 0;
          state.capStates.set(capKey, {
            vCapPrev2: prev.vCapPrev,
            vCapPrev: vC,
            iPrev: iC,
            initialized: true,
          });
        });
      }
    } else if (node.type === 'INDUCTOR') {
      const a = pNode('A');
      const b = pNode('B');
      const bIdx = ctx.branchAlloc.get(node.id);
      if (bIdx === undefined || a < 0 || b < 0) continue;
      const iL = dtSec > 0 ? getBranchI(bIdx) : numParam(node, 'icCurrent', getBranchI(bIdx));
      const dcr = Math.max(0, numParam(node, 'dcr', 0.05));
      const vL = getV(a) - getV(b) - dcr * iL;
      const prev = state.indStates.get(node.id) ?? {
        iPrev: iL,
        iPrev2: iL,
        vPrev: vL,
        initialized: true,
      };
      state.indStates.set(node.id, {
        iPrev2: prev.iPrev,
        iPrev: iL,
        vPrev: vL,
        initialized: true,
      });
    } else if (node.type === 'TRANSFORMER') {
      const b1 = ctx.branchAlloc.get(`${node.id}:pri`);
      const b2 = ctx.branchAlloc.get(`${node.id}:sec`);
      if (b1 !== undefined) {
        const i1 = getBranchI(b1);
        const v1 = getV(pNode('P1')) - getV(pNode('P2'));
        const prev = state.indStates.get(`${node.id}:pri`) ?? { iPrev: 0, iPrev2: 0, vPrev: 0, initialized: true };
        state.indStates.set(`${node.id}:pri`, { iPrev2: prev.iPrev, iPrev: i1, vPrev: v1, initialized: true });
      }
      if (b2 !== undefined) {
        const i2 = getBranchI(b2);
        const v2 = getV(pNode('S1')) - getV(pNode('S2'));
        const prev = state.indStates.get(`${node.id}:sec`) ?? { iPrev: 0, iPrev2: 0, vPrev: 0, initialized: true };
        state.indStates.set(`${node.id}:sec`, { iPrev2: prev.iPrev, iPrev: i2, vPrev: v2, initialized: true });
      }
    } else if (node.type === 'TIMER_555') {
      const vccPin = pNode('VCC');
      const gndPin = pNode('GND');
      const rstPin = pNode('RST');
      const thresPin = pNode('THRES');
      const trigPin = pNode('TRIG');
      const ctrlPin = pNode('CTRL');
      const div13 = ctx.timerInternalMap.get(node.id);
      const gndRef = gndPin >= 0 ? gndPin : 0;
      const vGnd = getV(gndRef);
      const vCtrl = ctrlPin >= 0 ? getV(ctrlPin) : vGnd + (2 / 3) * numParam(node, 'vccDefault', 5);
      const vDiv13 = div13 !== undefined ? getV(div13) : vGnd + 0.5 * (vCtrl - vGnd);
      const rstWired = isPinWired(ctx.pinToRawNetIdx, ctx.rawNets, node.id, 'RST');
      const rstLow = rstWired && rstPin >= 0 && getV(rstPin) - vGnd < 0.7;
      let q = state.timer555States.get(node.id)?.qLatch ?? false;
      if (rstLow) {
        q = false;
      } else if (trigPin >= 0 && getV(trigPin) < vDiv13) {
        q = true;
      } else if (thresPin >= 0 && getV(thresPin) > vCtrl) {
        q = false;
      }
      void vccPin;
      state.timer555States.set(node.id, { qLatch: q });
    } else if (node.type === 'RELAY') {
      const cp = pNode('COIL_P');
      const cn = pNode('COIL_N');
      const vPull = Math.max(0.1, numParam(node, 'vPullIn', 3.5));
      const energized = cp >= 0 && cn >= 0 && Math.abs(getV(cp) - getV(cn)) >= vPull;
      state.relayStates.set(node.id, { energized });
    } else if (node.type === 'FUSE') {
      const a = pNode('A');
      const b = pNode('B');
      if (a >= 0 && b >= 0) {
        const cur = state.fuseStates.get(node.id) ?? { blown: false, overCurrentTimeS: 0 };
        const r = cur.blown ? 1e7 : Math.max(1e-4, numParam(node, 'rCold', 0.05));
        const iFuse = Math.abs(getV(a) - getV(b)) / r;
        const iRated = Math.max(1e-3, numParam(node, 'iRated', 0.5));
        if (!cur.blown && iFuse > iRated) {
          cur.overCurrentTimeS += Math.max(1e-4, dtSec);
          if (cur.overCurrentTimeS >= 5e-4 || iFuse > iRated * 1.5) {
            cur.blown = true;
          }
        }
        state.fuseStates.set(node.id, cur);
      }
    }
  }
}

/**
 * Small-signal AC Frequency Sweep (Bode Magnitude dB & Phase deg) linearized around DC OP.
 */
export function runAcFrequencySweep(
  ctx: AnalogGraphContext,
  dcSolution: Float64Array,
  state: AnalogPersistentState,
  options: { startHz: number; stopHz: number; pointsPerDecade?: number; targetNodeId?: string; targetPinId?: string },
): { points: AnalogSweepPoint[]; probeLabel: string } {
  const N = ctx.totalNodes;
  const M = ctx.numBranches;
  const dim = N + M;
  if (dim === 0 || ctx.fatalTopologyError) {
    return { points: [], probeLabel: 'NONE' };
  }

  // Locate target output node for Bode plot (OSC_PROBE / DIFF_PROBE / VOLTMETER / OPAMP OUT)
  let posTargetMna = -1;
  let negTargetMna = 0;
  let probeLabel = 'OUT';

  if (options.targetNodeId && options.targetPinId) {
    posTargetMna = ctx.pinToMnaNode.get(pKey(options.targetNodeId, options.targetPinId)) ?? -1;
    const tNode = ctx.nodeMap.get(options.targetNodeId);
    probeLabel = `${tNode?.label ?? options.targetNodeId}.${options.targetPinId}`;
  }
  if (posTargetMna <= 0) {
    const osc = ctx.nodes.find((n) => n.type === 'OSC_PROBE' || n.type === 'DIFF_PROBE' || n.type === 'VOLTMETER');
    if (osc) {
      const pinId = osc.type === 'OSC_PROBE' ? 'IN' : 'P';
      posTargetMna = ctx.pinToMnaNode.get(pKey(osc.id, pinId)) ?? -1;
      negTargetMna = osc.type === 'OSC_PROBE' ? 0 : (ctx.pinToMnaNode.get(pKey(osc.id, 'N')) ?? 0);
      probeLabel = osc.label;
    } else {
      const opamp = ctx.nodes.find((n) => n.type.startsWith('OPAMP_') || n.type === 'BJT_NPN' || n.type === 'MOSFET_NMOS');
      if (opamp) {
        const pinId = opamp.type.startsWith('OPAMP_') ? 'OUT' : opamp.type.startsWith('BJT_') ? 'C' : 'D';
        posTargetMna = ctx.pinToMnaNode.get(pKey(opamp.id, pinId)) ?? -1;
        probeLabel = `${opamp.label}.${pinId}`;
      }
    }
  }
  if (posTargetMna <= 0) {
    posTargetMna = Math.min(ctx.numExternalNodes, 1);
  }
  if (posTargetMna <= 0) return { points: [], probeLabel: 'NONE' };

  const startHz = Math.max(0.1, options.startHz);
  const stopHz = Math.max(startHz * 1.1, options.stopHz);
  const ptsPerDec = Math.max(4, Math.min(30, options.pointsPerDecade ?? 10));
  const decades = Math.log10(stopHz / startHz);
  const totalPts = Math.max(2, Math.min(160, Math.ceil(decades * ptsPerDec) + 1));

  // Find primary AC excitation amplitude for gain normalization
  const acGen = ctx.nodes.find((n) => n.type === 'AC_FUNC_GEN');
  const vInAmp = acGen ? Math.max(1e-6, numParam(acGen, 'amplitude', 1)) : 1;

  const getDcV = (mna: number): number => {
    if (mna <= 0 || mna > dcSolution.length) return 0;
    return Number.isFinite(dcSolution[mna - 1]) ? dcSolution[mna - 1] : 0;
  };

  const points: AnalogSweepPoint[] = [];

  for (let idx = 0; idx < totalPts; idx++) {
    const frac = idx / Math.max(1, totalPts - 1);
    const freqHz = startHz * Math.pow(stopHz / startHz, frac);
    const omega = 2 * Math.PI * freqHz;

    const reA = new Float64Array(dim * dim);
    const imA = new Float64Array(dim * dim);
    const reB = new Float64Array(dim);
    const imB = new Float64Array(dim);

    const addComplexG = (r: number, c: number, re: number, im: number) => {
      if (r <= 0 || c <= 0 || r > dim || c > dim) return;
      const k = (r - 1) * dim + (c - 1);
      reA[k] += re;
      imA[k] += im;
    };
    const stampComplexY = (a: number, b: number, reY: number, imY: number) => {
      addComplexG(a, a, reY, imY);
      addComplexG(b, b, reY, imY);
      addComplexG(a, b, -reY, -imY);
      addComplexG(b, a, -reY, -imY);
    };

    for (let i = 1; i <= N; i++) {
      addComplexG(i, i, GMIN_CONDUCTANCE, 0);
    }

    for (const node of ctx.nodes) {
      const pNode = (pinId: string): number => ctx.pinToMnaNode.get(pKey(node.id, pinId)) ?? -1;

      switch (node.type) {
        case 'DC_V_SOURCE':
        case 'VDD_RAIL':
        case 'VEE_RAIL':
        case 'VCC':
        case 'AC_FUNC_GEN': {
          const bIdx = ctx.branchAlloc.get(node.id);
          if (bIdx === undefined) break;
          const row = N + 1 + bIdx;
          const p = pNode(
            node.type === 'VDD_RAIL'
              ? 'VDD'
              : node.type === 'VEE_RAIL'
                ? 'VEE'
                : node.type === 'VCC'
                  ? 'VCC'
                  : 'P',
          );
          const n =
            node.type === 'VDD_RAIL' || node.type === 'VEE_RAIL' || node.type === 'VCC'
              ? 0
              : pNode('N');
          if (p < 0 || n < 0) break;
          addComplexG(p, row, 1, 0);
          addComplexG(n, row, -1, 0);
          addComplexG(row, p, 1, 0);
          addComplexG(row, n, -1, 0);
          if (node.type === 'DC_V_SOURCE') {
            const rSer = Math.max(0, numParam(node, 'rSeries', 0));
            if (rSer > 0) addComplexG(row, row, -rSer, 0);
          } else if (node.type === 'AC_FUNC_GEN') {
            const ph = (numParam(node, 'phaseDeg', 0) * Math.PI) / 180;
            const amp = numParam(node, 'amplitude', 1);
            reB[row - 1] += amp * Math.cos(ph);
            imB[row - 1] += amp * Math.sin(ph);
          }
          break;
        }

        case 'VCVS': {
          const bIdx = ctx.branchAlloc.get(node.id);
          if (bIdx === undefined) break;
          const row = N + 1 + bIdx;
          const gain = numParam(node, 'gain', 2);
          addComplexG(pNode('P'), row, 1, 0);
          addComplexG(pNode('N'), row, -1, 0);
          addComplexG(row, pNode('P'), 1, 0);
          addComplexG(row, pNode('N'), -1, 0);
          addComplexG(row, pNode('CP'), -gain, 0);
          addComplexG(row, pNode('CN'), gain, 0);
          break;
        }

        case 'VCCS': {
          const gm = numParam(node, 'gm', 0.01);
          const p = pNode('P');
          const n = pNode('N');
          const cp = pNode('CP');
          const cn = pNode('CN');
          addComplexG(p, cp, gm, 0);
          addComplexG(n, cp, -gm, 0);
          addComplexG(p, cn, -gm, 0);
          addComplexG(n, cn, gm, 0);
          break;
        }

        case 'RESISTOR':
        case 'VOLTMETER':
        case 'DIFF_PROBE':
        case 'AMMETER':
        case 'OSC_PROBE': {
          const a = pNode(node.type === 'OSC_PROBE' ? 'IN' : node.type === 'VOLTMETER' || node.type === 'DIFF_PROBE' || node.type === 'AMMETER' ? 'P' : 'A');
          const b = node.type === 'OSC_PROBE' ? 0 : pNode(node.type === 'VOLTMETER' || node.type === 'DIFF_PROBE' || node.type === 'AMMETER' ? 'N' : 'B');
          if (a < 0 || b < 0) break;
          const r =
            node.type === 'RESISTOR'
              ? Math.max(1e-4, numParam(node, 'resistance', 1000))
              : node.type === 'AMMETER'
                ? Math.max(1e-5, numParam(node, 'rShunt', 0.001))
                : 1e7;
          stampComplexY(a, b, 1 / r, 0);
          break;
        }

        case 'POTENTIOMETER': {
          const rTot = Math.max(1, numParam(node, 'resistance', 10000));
          const wiper = Math.max(0, Math.min(1, numParam(node, 'wiper', 0.5)));
          stampComplexY(pNode('A'), pNode('W'), 1 / Math.max(0.01, (1 - wiper) * rTot), 0);
          stampComplexY(pNode('W'), pNode('B'), 1 / Math.max(0.01, wiper * rTot), 0);
          break;
        }

        case 'CAPACITOR': {
          const a = pNode('A');
          const b = pNode('B');
          if (a < 0 || b < 0) break;
          const c = Math.max(1e-15, numParam(node, 'capacitance', 1e-6));
          const esr = Math.max(0, numParam(node, 'esr', 0.01));
          const denom = 1 + (omega * c * esr) ** 2;
          const reY = (omega * omega * c * c * esr) / denom;
          const imY = (omega * c) / denom;
          stampComplexY(a, b, reY, imY);
          break;
        }

        case 'INDUCTOR': {
          const bIdx = ctx.branchAlloc.get(node.id);
          if (bIdx === undefined) break;
          const row = N + 1 + bIdx;
          const a = pNode('A');
          const b = pNode('B');
          const lVal = Math.max(1e-12, numParam(node, 'inductance', 1e-3));
          const dcr = Math.max(0, numParam(node, 'dcr', 0.05));
          addComplexG(a, row, 1, 0);
          addComplexG(b, row, -1, 0);
          addComplexG(row, a, 1, 0);
          addComplexG(row, b, -1, 0);
          addComplexG(row, row, -dcr, -omega * lVal);
          break;
        }

        case 'DIODE':
        case 'ZENER_DIODE':
        case 'SCHOTTKY_DIODE':
        case 'VARACTOR_DIODE': {
          const a = pNode('A');
          const k = pNode('K');
          if (a < 0 || k < 0) break;
          const vd = getDcV(a) - getDcV(k);
          const comp = evaluateDiodeCompanion({
            vd,
            is: numParam(node, 'is', node.type === 'SCHOTTKY_DIODE' ? 2e-7 : 1e-14),
            n: numParam(node, 'n', 1.0),
            bv: numParam(node, 'bv', node.type === 'ZENER_DIODE' ? 5.1 : 100),
            cjo: numParam(node, 'cjo', 2e-12),
            vj: numParam(node, 'vj', 0.7),
            m: numParam(node, 'm', 0.5),
            tt: numParam(node, 'tt', 1e-9),
          });
          stampComplexY(a, k, comp.gd, omega * comp.capTotal);
          break;
        }

        case 'BJT_NPN':
        case 'BJT_PNP': {
          const b = pNode('B');
          const c = pNode('C');
          const e = pNode('E');
          if (b < 0 || c < 0 || e < 0) break;
          const prev = state.junctionStates.get(node.id) ?? { v0: 0, v1: 0 };
          const comp = evaluateBjtCompanion({
            vB: getDcV(b),
            vC: getDcV(c),
            vE: getDcV(e),
            vBePrev: prev.v0,
            vBcPrev: prev.v1,
            polarity: node.type === 'BJT_NPN' ? 1 : -1,
            is: numParam(node, 'is', 1e-14),
            bf: numParam(node, 'bf', 100),
            vaf: numParam(node, 'vaf', 100),
            cje: numParam(node, 'cje', 5e-12),
            cjc: numParam(node, 'cjc', 2e-12),
          });
          const pins = [b, c, e];
          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
              addComplexG(pins[i], pins[j], comp.jacobian[i][j], 0);
            }
          }
          if (comp.c01) stampComplexY(b, c, 0, omega * comp.c01);
          if (comp.c02) stampComplexY(b, e, 0, omega * comp.c02);
          break;
        }

        case 'MOSFET_NMOS':
        case 'MOSFET_PMOS':
        case 'MOSFET_DEP': {
          const g = pNode('G');
          const d = pNode('D');
          const s = pNode('S');
          if (g < 0 || d < 0 || s < 0) break;
          const prev = state.junctionStates.get(node.id) ?? { v0: 0, v1: 0 };
          const comp = evaluateMosfetCompanion({
            vG: getDcV(g),
            vD: getDcV(d),
            vS: getDcV(s),
            vGsPrev: prev.v0,
            polarity: node.type === 'MOSFET_PMOS' ? -1 : 1,
            vth: numParam(node, 'vth', node.type === 'MOSFET_PMOS' ? -1.5 : node.type === 'MOSFET_DEP' ? -2.0 : 1.5),
            kp: numParam(node, 'kp', 2e-3),
            w: numParam(node, 'w', 10),
            l: numParam(node, 'l', 1),
            lambda: numParam(node, 'lambda', 0.02),
            cgs: numParam(node, 'cgs', 2e-12),
            cgd: numParam(node, 'cgd', 5e-13),
          });
          const pins = [g, d, s];
          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
              addComplexG(pins[i], pins[j], comp.jacobian[i][j], 0);
            }
          }
          if (comp.c01) stampComplexY(g, d, 0, omega * comp.c01);
          if (comp.c02) stampComplexY(g, s, 0, omega * comp.c02);
          break;
        }

        case 'OPAMP_IDEAL':
        case 'OPAMP_LM741':
        case 'OPAMP_TL072': {
          const inP = pNode('IN_P');
          const inN = pNode('IN_N');
          const out = pNode('OUT');
          if (out < 0) break;
          const rIn = Math.max(1e3, numParam(node, 'rIn', node.type === 'OPAMP_LM741' ? 2e6 : 1e12));
          const rOut = Math.max(0.1, numParam(node, 'rOut', node.type === 'OPAMP_IDEAL' ? 1 : node.type === 'OPAMP_LM741' ? 75 : 50));
          const aol = Math.max(10, numParam(node, 'aol', node.type === 'OPAMP_IDEAL' ? 1e6 : 2e5));
          const gbwHz = Math.max(1e3, numParam(node, 'gbwHz', node.type === 'OPAMP_IDEAL' ? 1e8 : node.type === 'OPAMP_LM741' ? 1e6 : 3e6));
          if (inP >= 0 && inN >= 0) stampComplexY(inP, inN, 1 / rIn, 0);

          const omegaP = (2 * Math.PI * gbwHz) / aol;
          const denom = 1 + (omega / omegaP) ** 2;
          const reGain = aol / denom;
          const imGain = (-aol * (omega / omegaP)) / denom;
          const gOut = 1 / rOut;

          addComplexG(out, out, gOut, 0);
          addComplexG(out, inP, -reGain * gOut, -imGain * gOut);
          addComplexG(out, inN, reGain * gOut, imGain * gOut);
          break;
        }

        default:
          break;
      }
    }

    const solved = solveComplexLinearSystem(reA, imA, reB, imB, dim);
    if (!solved) continue;
    const vr =
      (posTargetMna > 0 ? solved.re[posTargetMna - 1] : 0) -
      (negTargetMna > 0 ? solved.re[negTargetMna - 1] : 0);
    const vi =
      (posTargetMna > 0 ? solved.im[posTargetMna - 1] : 0) -
      (negTargetMna > 0 ? solved.im[negTargetMna - 1] : 0);
    const mag = Math.hypot(vr, vi) / vInAmp;
    const magnitudeDb = 20 * Math.log10(Math.max(1e-9, mag));
    const phaseDeg = (Math.atan2(vi, vr) * 180) / Math.PI;
    points.push({
      freqHz: Number(freqHz.toPrecision(4)),
      magnitudeDb: Number(magnitudeDb.toFixed(3)),
      phaseDeg: Number(phaseDeg.toFixed(2)),
    });
  }

  return { points, probeLabel };
}

/**
 * Solves DC Operating Point, Adaptive Transient Step (Gear-2 / Trapezoidal),
 * and Optional AC Small-Signal Sweep with crash-proof Gmin & source-stepping fallback.
 */
export function solveAnalogNetwork(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  options: AnalogSolverOptions = {},
): AnalogSolveResult {
  const state = options.persistentState ?? createAnalogPersistentState();
  const integration: IntegrationMethod = options.integrationMethod ?? 'gear2';
  const thresholdFamily: LogicThresholdFamily = options.thresholdFamily ?? 'TTL_5V';
  const totalDtSec = Math.max(0, options.dtSec ?? 0);
  const isTransient = totalDtSec > 0;

  const ctx = buildAnalogGraphContext(nodes, wires, isTransient);
  const dim = ctx.totalNodes + ctx.numBranches;

  const buildEmptyResult = (converged: boolean): AnalogSolveResult => ({
    summary: {
      active: true,
      converged,
      simTimeS: state.simTimeS,
      integrationMethod: integration,
      iterations: 0,
      autoGrounded: ctx.autoGrounded,
      nodeVoltages: {},
      pinVoltages: {},
      branchCurrents: {},
    },
    ercViolations: ctx.ercViolations,
    persistentState: state,
    nodePowerWatts: {},
    nodeOperatingRegion: {},
    nodeBlownFuses: {},
    wireVoltages: {},
    wireCurrents: {},
    netVoltagesByIndex: ctx.rawNets.map(() => 0),
  });

  if (ctx.fatalTopologyError || dim === 0) {
    return buildEmptyResult(dim === 0 && !ctx.fatalTopologyError);
  }

  const vSeed = new Float64Array(dim);
  for (let i = 1; i <= ctx.totalNodes; i++) {
    const prev = state.nodeVoltages.get(ctx.mnaNodeKeys[i]);
    if (prev !== undefined && Number.isFinite(prev)) vSeed[i - 1] = prev;
  }

  let finalSol: Float64Array = vSeed;
  let finalAssembly = assembleMnaSystem({
    ctx,
    vPrev: vSeed,
    state,
    timeS: state.simTimeS,
    dtSec: totalDtSec,
    isTransient,
    integration,
    gmin: GMIN_CONDUCTANCE,
    sourceScale: 1,
    thresholdFamily,
    digitalPinValues: options.digitalPinValues,
  });
  let totalIterations = 0;
  let converged = false;

  if (!isTransient) {
    // DC Operating Point: direct NR -> Gmin stepping -> Source stepping fallback
    const direct = solveNewtonRaphsonStep({
      ctx,
      vInit: vSeed,
      state,
      timeS: state.simTimeS,
      dtSec: 0,
      isTransient: false,
      integration,
      gmin: GMIN_CONDUCTANCE,
      sourceScale: 1,
      thresholdFamily,
      digitalPinValues: options.digitalPinValues,
    });
    totalIterations += direct.iterations;
    if (direct.converged) {
      converged = true;
      finalSol = direct.solution;
      finalAssembly = direct.lastAssembly;
    } else {
      // Fallback 1: Gmin stepping (1e-3 -> 1e-12)
      let vWork = new Float64Array(vSeed);
      for (const gminStep of [1e-3, 1e-5, 1e-7, 1e-9, GMIN_CONDUCTANCE]) {
        const res = solveNewtonRaphsonStep({
          ctx,
          vInit: vWork,
          state,
          timeS: state.simTimeS,
          dtSec: 0,
          isTransient: false,
          integration,
          gmin: gminStep,
          sourceScale: 1,
          thresholdFamily,
          digitalPinValues: options.digitalPinValues,
        });
        totalIterations += res.iterations;
        if (res.converged) {
          vWork = new Float64Array(res.solution);
          finalSol = res.solution;
          finalAssembly = res.lastAssembly;
          converged = gminStep === GMIN_CONDUCTANCE;
        }
      }

      // Fallback 2: Source stepping (0 -> 1)
      if (!converged) {
        let vStepped = new Float64Array(dim);
        let stepOk = true;
        for (const alpha of [0.0, 0.05, 0.15, 0.35, 0.65, 1.0]) {
          const res = solveNewtonRaphsonStep({
            ctx,
            vInit: vStepped,
            state,
            timeS: state.simTimeS,
            dtSec: 0,
            isTransient: false,
            integration,
            gmin: alpha < 1 ? 1e-6 : GMIN_CONDUCTANCE,
            sourceScale: alpha,
            thresholdFamily,
            digitalPinValues: options.digitalPinValues,
          });
          totalIterations += res.iterations;
          if (!res.converged) {
            stepOk = false;
            break;
          }
          vStepped = new Float64Array(res.solution);
          finalSol = res.solution;
          finalAssembly = res.lastAssembly;
        }
        converged = stepOk;
      }
    }

    if (converged) {
      updateDynamicStatesAfterStep(ctx, finalSol, finalAssembly, state, 0, integration);
    }
  } else {
    // Adaptive Bounded Transient Loop (maxSubstepsPerFrame = 500, <= 14ms wall budget)
    const requestedSubsteps = Math.max(
      1,
      Math.min(MAX_ANALOG_SUBSTEPS_PER_FRAME, options.substeps ?? 8),
    );
    let remainingDt = totalDtSec;
    let subDt = totalDtSec / requestedSubsteps;
    let substepCount = 0;
    const tWallStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let vWork = new Float64Array(vSeed);
    converged = true;

    while (remainingDt > 1e-15 && substepCount < MAX_ANALOG_SUBSTEPS_PER_FRAME) {
      const nowWall = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowWall - tWallStart > MAX_ANALOG_FRAME_BUDGET_MS && substepCount >= 1) {
        break;
      }
      const curDt = Math.min(remainingDt, subDt);
      const nextTime = state.simTimeS + curDt;

      let res = solveNewtonRaphsonStep({
        ctx,
        vInit: vWork,
        state,
        timeS: nextTime,
        dtSec: curDt,
        isTransient: true,
        integration,
        gmin: GMIN_CONDUCTANCE,
        sourceScale: 1,
        thresholdFamily,
        digitalPinValues: options.digitalPinValues,
      });
      totalIterations += res.iterations;

      if (!res.converged) {
        // Halve timestep and retry cleanly up to 3 reductions
        let recovered = false;
        let retryDt = curDt * 0.5;
        for (let r = 0; r < 3 && retryDt > 1e-12; r++) {
          res = solveNewtonRaphsonStep({
            ctx,
            vInit: vWork,
            state,
            timeS: state.simTimeS + retryDt,
            dtSec: retryDt,
            isTransient: true,
            integration,
            gmin: 1e-9,
            sourceScale: 1,
            thresholdFamily,
            digitalPinValues: options.digitalPinValues,
          });
          totalIterations += res.iterations;
          if (res.converged) {
            recovered = true;
            state.simTimeS += retryDt;
            remainingDt -= retryDt;
            subDt = retryDt;
            vWork = new Float64Array(res.solution);
            finalSol = res.solution;
            finalAssembly = res.lastAssembly;
            updateDynamicStatesAfterStep(ctx, finalSol, finalAssembly, state, retryDt, integration);
            state.stepCount += 1;
            break;
          }
          retryDt *= 0.5;
        }
        if (!recovered) {
          converged = false;
          break;
        }
      } else {
        state.simTimeS = nextTime;
        remainingDt -= curDt;
        vWork = new Float64Array(res.solution);
        finalSol = res.solution;
        finalAssembly = res.lastAssembly;
        updateDynamicStatesAfterStep(ctx, finalSol, finalAssembly, state, curDt, integration);
        state.stepCount += 1;
      }
      substepCount += 1;
    }
  }

  if (!converged) {
    ctx.ercViolations.push({
      id: 'erc_nr_nonconverged',
      netIndex: 0,
      kind: 'convergence_warning',
      nodeIds: [],
      wireIds: [],
      message: 'Analog Newton-Raphson hit iteration ceiling — verify component values or bias path.',
    });
  }

  const getV = (mna: number): number => {
    if (mna <= 0 || mna > finalSol.length) return 0;
    const v = finalSol[mna - 1];
    return Number.isFinite(v) ? v : 0;
  };
  const getBranchI = (bIdx: number): number => {
    const idx = ctx.totalNodes + bIdx;
    return idx < finalSol.length && Number.isFinite(finalSol[idx]) ? finalSol[idx] : 0;
  };

  const nodeVoltages: Record<string, number> = {};
  for (let i = 1; i <= ctx.numExternalNodes; i++) {
    nodeVoltages[ctx.mnaNodeKeys[i]] = Number(getV(i).toFixed(6));
  }

  const pinVoltages: Record<string, number> = {};
  const netVoltagesByIndex: number[] = ctx.rawNets.map(() => 0);
  for (const [pk, mna] of ctx.pinToMnaNode.entries()) {
    const v = getV(mna);
    pinVoltages[pk] = v;
    const rawNetIdx = ctx.pinToRawNetIdx.get(pk);
    if (rawNetIdx !== undefined) netVoltagesByIndex[rawNetIdx] = v;
  }

  const branchCurrents: Record<string, number> = {};
  const nodePowerWatts: Record<string, number> = {};
  const nodeOperatingRegion: Record<string, string> = {};
  const nodeBlownFuses: Record<string, boolean> = {};

  for (const node of ctx.nodes) {
    const pNode = (pinId: string): number => ctx.pinToMnaNode.get(pKey(node.id, pinId)) ?? -1;
    const reg = finalAssembly.nextRegions.get(node.id);
    if (reg) nodeOperatingRegion[node.id] = reg;
    const pwr = finalAssembly.nodePowers.get(node.id);
    if (pwr !== undefined) nodePowerWatts[node.id] = pwr;

    if (node.type === 'RESISTOR') {
      const iRes = (getV(pNode('A')) - getV(pNode('B'))) / Math.max(1e-4, numParam(node, 'resistance', 1000));
      branchCurrents[node.id] = iRes;
    } else if (node.type === 'AMMETER') {
      const iAmp = (getV(pNode('P')) - getV(pNode('N'))) / Math.max(1e-5, numParam(node, 'rShunt', 0.001));
      branchCurrents[node.id] = iAmp;
    } else if (node.type === 'WATTMETER') {
      const vSense = getV(pNode('V_P')) - getV(pNode('V_N'));
      const iSense = (getV(pNode('I_IN')) - getV(pNode('I_OUT'))) / Math.max(1e-5, numParam(node, 'rShunt', 0.001));
      branchCurrents[node.id] = iSense;
      nodePowerWatts[node.id] = vSense * iSense;
    } else if (node.type === 'VOLTMETER' || node.type === 'DIFF_PROBE') {
      const rIn = Math.max(1e4, numParam(node, 'rInput', 1e7));
      branchCurrents[node.id] = (getV(pNode('P')) - getV(pNode('N'))) / rIn;
    } else if (node.type === 'INDUCTOR') {
      const bIdx = ctx.branchAlloc.get(node.id);
      if (bIdx !== undefined) branchCurrents[node.id] = getBranchI(bIdx);
    } else if (node.type === 'DC_V_SOURCE' || node.type === 'AC_FUNC_GEN' || node.type === 'VCC' || node.type === 'VDD_RAIL' || node.type === 'VEE_RAIL') {
      const bIdx = ctx.branchAlloc.get(node.id);
      if (bIdx !== undefined) branchCurrents[node.id] = getBranchI(bIdx);
    } else if (node.type === 'FUSE') {
      const blown = Boolean(state.fuseStates.get(node.id)?.blown || boolParam(node, 'blown', false));
      nodeBlownFuses[node.id] = blown;
      const r = blown ? 1e7 : Math.max(1e-4, numParam(node, 'rCold', 0.05));
      branchCurrents[node.id] = (getV(pNode('A')) - getV(pNode('B'))) / r;
    } else if (node.type === 'PROBE') {
      const vIn = getV(pNode('IN'));
      const vf = numParam(node, 'vForward', 2.0);
      const rSer = Math.max(1, numParam(node, 'rSeries', 150));
      branchCurrents[node.id] = vIn > vf ? (vIn - vf) / rSer : 0;
    } else if (node.type === 'DIODE' || node.type === 'ZENER_DIODE' || node.type === 'SCHOTTKY_DIODE' || node.type === 'VARACTOR_DIODE') {
      const vd = getV(pNode('A')) - getV(pNode('K'));
      const comp = evaluateDiodeCompanion({
        vd,
        is: numParam(node, 'is', node.type === 'SCHOTTKY_DIODE' ? 2e-7 : 1e-14),
        n: numParam(node, 'n', 1.0),
        bv: numParam(node, 'bv', node.type === 'ZENER_DIODE' ? 5.1 : 100),
      });
      branchCurrents[node.id] = comp.id;
    }
  }

  const wireVoltages: Record<string, number> = {};
  const wireCurrents: Record<string, number> = {};
  for (let i = 0; i < wires.length; i++) {
    const w = wires[i];
    const mna = ctx.wireToMnaNode[i];
    if (mna >= 0) {
      wireVoltages[w.id] = getV(mna);
    }
    const fromI = branchCurrents[w.fromNodeId];
    if (fromI !== undefined) wireCurrents[w.id] = fromI;
  }

  let acSweep: AnalogSweepPoint[] | undefined;
  let acProbeLabel: string | undefined;
  if (options.acSweep && converged) {
    const acRes = runAcFrequencySweep(ctx, finalSol, state, options.acSweep);
    acSweep = acRes.points;
    acProbeLabel = acRes.probeLabel;
  }

  return {
    summary: {
      active: true,
      converged,
      simTimeS: state.simTimeS,
      integrationMethod: integration,
      iterations: totalIterations,
      autoGrounded: ctx.autoGrounded,
      nodeVoltages,
      pinVoltages,
      branchCurrents,
      acSweep,
      acProbeLabel,
    },
    ercViolations: ctx.ercViolations,
    persistentState: state,
    nodePowerWatts,
    nodeOperatingRegion,
    nodeBlownFuses,
    wireVoltages,
    wireCurrents,
    netVoltagesByIndex,
  };
}
