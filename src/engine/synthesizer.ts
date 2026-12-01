import ELK, { type ElkExtendedEdge, type ElkNode } from 'elkjs/lib/elk.bundled.js';
import { getComponentSpec, snapToGrid } from '../data/components';
import type { CircuitNode, CircuitWire } from '../types/circuit';
import { recomputeWireWaypoints } from '../utils/wireRouter';
import {
  evaluateBooleanAst,
  extractBooleanVariables,
  parseBooleanExpression,
  type BooleanAst,
} from './booleanParser';

export type TruthTableCell = 0 | 1 | 'X';

export interface PrimeImplicant {
  value: number;
  mask: number; // 1 = don't-care bit
  minterms: number[];
  term: string;
}

export interface KMapCell {
  row: number;
  col: number;
  minterm: number;
  value: TruthTableCell;
  groupIndices: number[];
}

export interface KMapData {
  rowLabel: string;
  colLabel: string;
  rowHeaders: string[];
  colHeaders: string[];
  cells: KMapCell[][];
}

export interface SimplificationResult {
  sopExpression: string;
  posExpression: string;
  sopImplicants: PrimeImplicant[];
  posImplicants: PrimeImplicant[];
  kmap: KMapData | null;
}

interface ImplicantInternal {
  value: number;
  mask: number;
  minterms: Set<number>;
}

function countBits(n: number): number {
  let count = 0;
  let x = n;
  while (x > 0) {
    count += x & 1;
    x >>= 1;
  }
  return count;
}

function formatProductImplicant(
  value: number,
  mask: number,
  vars: string[],
): string {
  const literals: string[] = [];
  const n = vars.length;
  for (let i = 0; i < n; i++) {
    const bitPos = n - 1 - i;
    if ((mask >> bitPos) & 1) continue;
    const isOne = ((value >> bitPos) & 1) === 1;
    literals.push(isOne ? vars[i] : `${vars[i]}'`);
  }
  return literals.length > 0 ? literals.join('') : '1';
}

function formatSumImplicant(
  value: number,
  mask: number,
  vars: string[],
): string {
  const literals: string[] = [];
  const n = vars.length;
  for (let i = 0; i < n; i++) {
    const bitPos = n - 1 - i;
    if ((mask >> bitPos) & 1) continue;
    // Maxterm clause: bit=0 -> X, bit=1 -> X'
    const isOne = ((value >> bitPos) & 1) === 1;
    literals.push(isOne ? `${vars[i]}'` : vars[i]);
  }
  return literals.length > 0 ? `(${literals.join(' + ')})` : '0';
}

/**
 * Quine-McCluskey exact prime implicant extraction + minimum cover solver.
 */
function solveQuineMcCluskey(
  numVars: number,
  targetTerms: number[],
  dontCares: number[],
  vars: string[],
  isPos: boolean,
): { expression: string; implicants: PrimeImplicant[] } {
  const totalRows = 1 << numVars;
  if (targetTerms.length === 0) {
    return { expression: isPos ? '1' : '0', implicants: [] };
  }
  if (targetTerms.length + dontCares.length === totalRows) {
    return {
      expression: isPos ? '0' : '1',
      implicants: [
        {
          value: 0,
          mask: totalRows - 1,
          minterms: [...targetTerms],
          term: isPos ? '0' : '1',
        },
      ],
    };
  }

  const allOn = Array.from(new Set([...targetTerms, ...dontCares]));
  let current: ImplicantInternal[] = allOn.map((m) => ({
    value: m,
    mask: 0,
    minterms: new Set([m]),
  }));

  const primeImplicants: ImplicantInternal[] = [];
  const seenPrimes = new Set<string>();

  while (current.length > 0) {
    const groups = new Map<number, ImplicantInternal[]>();
    for (const imp of current) {
      const ones = countBits(imp.value & ~imp.mask);
      const bucket = groups.get(ones);
      if (bucket) bucket.push(imp);
      else groups.set(ones, [imp]);
    }

    const used = new Set<ImplicantInternal>();
    const nextMap = new Map<string, ImplicantInternal>();

    const sortedKeys = Array.from(groups.keys()).sort((a, b) => a - b);
    for (const k of sortedKeys) {
      const g1 = groups.get(k) ?? [];
      const g2 = groups.get(k + 1) ?? [];
      for (const a of g1) {
        for (const b of g2) {
          if (a.mask !== b.mask) continue;
          const diff = (a.value ^ b.value) & ~a.mask;
          if (diff !== 0 && (diff & (diff - 1)) === 0) {
            used.add(a);
            used.add(b);
            const newMask = a.mask | diff;
            const newValue = a.value & ~newMask;
            const key = `${newValue}:${newMask}`;
            if (!nextMap.has(key)) {
              const merged = new Set<number>(a.minterms);
              for (const m of b.minterms) merged.add(m);
              nextMap.set(key, {
                value: newValue,
                mask: newMask,
                minterms: merged,
              });
            }
          }
        }
      }
    }

    for (const imp of current) {
      if (!used.has(imp)) {
        const pKey = `${imp.value}:${imp.mask}`;
        if (!seenPrimes.has(pKey)) {
          seenPrimes.add(pKey);
          primeImplicants.push(imp);
        }
      }
    }

    current = Array.from(nextMap.values());
  }

  // Extract essential prime implicants
  const uncovered = new Set(targetTerms);
  const selected: ImplicantInternal[] = [];

  for (const m of targetTerms) {
    const covering = primeImplicants.filter((p) => p.minterms.has(m));
    if (covering.length === 1) {
      const essential = covering[0];
      if (!selected.includes(essential)) {
        selected.push(essential);
        for (const cm of essential.minterms) {
          uncovered.delete(cm);
        }
      }
    }
  }

  // Greedy cover for any remaining non-essential minterms
  while (uncovered.size > 0) {
    let best: ImplicantInternal | null = null;
    let bestScore = -1;
    let bestLiterals = Infinity;

    for (const p of primeImplicants) {
      if (selected.includes(p)) continue;
      let coverCount = 0;
      for (const m of uncovered) {
        if (p.minterms.has(m)) coverCount += 1;
      }
      if (coverCount === 0) continue;
      const literalCount = numVars - countBits(p.mask);
      if (
        coverCount > bestScore ||
        (coverCount === bestScore && literalCount < bestLiterals)
      ) {
        best = p;
        bestScore = coverCount;
        bestLiterals = literalCount;
      }
    }

    if (!best) break;
    selected.push(best);
    for (const cm of best.minterms) {
      uncovered.delete(cm);
    }
  }

  const formatted: PrimeImplicant[] = selected.map((imp) => ({
    value: imp.value,
    mask: imp.mask,
    minterms: Array.from(imp.minterms).sort((a, b) => a - b),
    term: isPos
      ? formatSumImplicant(imp.value, imp.mask, vars)
      : formatProductImplicant(imp.value, imp.mask, vars),
  }));

  const expression = isPos
    ? formatted.map((f) => f.term).join('')
    : formatted.map((f) => f.term).join(' + ');

  return { expression, implicants: formatted };
}

const GRAY_2BIT = [0, 1, 3, 2];
const GRAY_2BIT_LABELS = ['00', '01', '11', '10'];

export function buildKMapData(
  vars: string[],
  outputs: TruthTableCell[],
  implicants: PrimeImplicant[],
): KMapData | null {
  const n = vars.length;
  if (n < 2 || n > 4) return null;

  if (n === 2) {
    const cells: KMapCell[][] = [0, 1].map((r) =>
      [0, 1].map((c) => {
        const minterm = (r << 1) | c;
        const groupIndices = implicants
          .map((imp, idx) => (imp.minterms.includes(minterm) ? idx : -1))
          .filter((idx) => idx >= 0);
        return { row: r, col: c, minterm, value: outputs[minterm] ?? 0, groupIndices };
      }),
    );
    return {
      rowLabel: vars[0],
      colLabel: vars[1],
      rowHeaders: ['0', '1'],
      colHeaders: ['0', '1'],
      cells,
    };
  }

  if (n === 3) {
    const cells: KMapCell[][] = [0, 1].map((r) =>
      GRAY_2BIT.map((bc, c) => {
        const minterm = (r << 2) | bc;
        const groupIndices = implicants
          .map((imp, idx) => (imp.minterms.includes(minterm) ? idx : -1))
          .filter((idx) => idx >= 0);
        return { row: r, col: c, minterm, value: outputs[minterm] ?? 0, groupIndices };
      }),
    );
    return {
      rowLabel: vars[0],
      colLabel: `${vars[1]}${vars[2]}`,
      rowHeaders: ['0', '1'],
      colHeaders: GRAY_2BIT_LABELS,
      cells,
    };
  }

  // 4 variables
  const cells: KMapCell[][] = GRAY_2BIT.map((ab, r) =>
    GRAY_2BIT.map((cd, c) => {
      const minterm = (ab << 2) | cd;
      const groupIndices = implicants
        .map((imp, idx) => (imp.minterms.includes(minterm) ? idx : -1))
        .filter((idx) => idx >= 0);
      return { row: r, col: c, minterm, value: outputs[minterm] ?? 0, groupIndices };
    }),
  );

  return {
    rowLabel: `${vars[0]}${vars[1]}`,
    colLabel: `${vars[2]}${vars[3]}`,
    rowHeaders: GRAY_2BIT_LABELS,
    colHeaders: GRAY_2BIT_LABELS,
    cells,
  };
}

export function simplifyTruthTable(
  vars: string[],
  outputs: TruthTableCell[],
): SimplificationResult {
  const numVars = vars.length;
  const minterms: number[] = [];
  const maxterms: number[] = [];
  const dontCares: number[] = [];

  const limit = 1 << numVars;
  for (let i = 0; i < limit; i++) {
    const val = outputs[i] ?? 0;
    if (val === 1) minterms.push(i);
    else if (val === 0) maxterms.push(i);
    else dontCares.push(i);
  }

  const sop = solveQuineMcCluskey(numVars, minterms, dontCares, vars, false);
  const pos = solveQuineMcCluskey(numVars, maxterms, dontCares, vars, true);
  const kmap = buildKMapData(vars, outputs, sop.implicants);

  return {
    sopExpression: sop.expression,
    posExpression: pos.expression,
    sopImplicants: sop.implicants,
    posImplicants: pos.implicants,
    kmap,
  };
}

export function truthTableFromBooleanExpression(
  expression: string,
  preferredVars?: string[],
): { vars: string[]; outputs: TruthTableCell[] } {
  const ast: BooleanAst = parseBooleanExpression(expression);
  const detectedVars = extractBooleanVariables(ast);
  const vars =
    preferredVars && preferredVars.length > 0
      ? Array.from(new Set([...preferredVars, ...detectedVars])).sort().slice(0, 5)
      : detectedVars.length > 0
        ? detectedVars.slice(0, 5)
        : ['A', 'B'];

  const totalRows = 1 << vars.length;
  const outputs: TruthTableCell[] = [];

  for (let row = 0; row < totalRows; row++) {
    const env: Record<string, 0 | 1> = {};
    for (let i = 0; i < vars.length; i++) {
      const bitPos = vars.length - 1 - i;
      env[vars[i]] = ((row >> bitPos) & 1) as 0 | 1;
    }
    outputs.push(evaluateBooleanAst(ast, env));
  }

  return { vars, outputs };
}

export function getEmptySynthesisSummary() {
  return {
    sopExpression: '0',
    posExpression: '1',
  };
}

// ============================================================================
// ELKJS AUTO-WIRED CIRCUIT SYNTHESIS (STANDARD GATES & NAND-ONLY)
// ============================================================================

interface DraftEdge {
  id: string;
  fromNodeId: string;
  fromPinId: string;
  toNodeId: string;
  toPinId: string;
}

function makeSynthesisNode(
  id: string,
  type: string,
  label: string,
  keyBind?: string,
): CircuitNode {
  const spec = getComponentSpec(type);
  if (!spec) {
    throw new Error(`Unknown component type "${type}" in synthesizer.`);
  }
  return {
    id,
    type: spec.type,
    label,
    x: 0,
    y: 0,
    rotation: 0,
    pins: spec.pins.map((p) => ({ ...p })),
    switchValue: type === 'SWITCH' ? 0 : undefined,
    keyBind,
  };
}

/**
 * Generates and lays out a non-overlapping schematic circuit from a simplified SOP
 * using ELKjs layered layout (supports both Standard Gates and 100% NAND-Only synthesis).
 */
export async function synthesizeCircuitViaElk(
  vars: string[],
  outputs: TruthTableCell[],
  mode: 'gates' | 'nand',
  originOffset: { x: number; y: number } = { x: 80, y: 80 },
): Promise<{ nodes: CircuitNode[]; wires: CircuitWire[]; sopExpression: string }> {
  const simplified = simplifyTruthTable(vars, outputs);
  const sop = simplified.sopExpression;
  const implicants = simplified.sopImplicants;

  let seq = 1;
  const nextId = (prefix: string) =>
    `${prefix}_syn_${Date.now().toString(36)}_${seq++}`;

  const draftNodes: CircuitNode[] = [];
  const draftEdges: DraftEdge[] = [];

  const connect = (
    fromNodeId: string,
    fromPinId: string,
    toNodeId: string,
    toPinId: string,
  ) => {
    draftEdges.push({
      id: nextId('wire'),
      fromNodeId,
      fromPinId,
      toNodeId,
      toPinId,
    });
  };

  // Create input switches A..Z
  const inputRefs = new Map<string, { nodeId: string; pinId: string }>();
  for (const v of vars) {
    const swId = nextId('sw');
    const swNode = makeSynthesisNode(
      swId,
      'SWITCH',
      v,
      /^[A-Z]$/.test(v) ? v : undefined,
    );
    draftNodes.push(swNode);
    inputRefs.set(v, { nodeId: swId, pinId: 'OUT' });
  }

  const probeId = nextId('led');
  const probeNode = makeSynthesisNode(probeId, 'PROBE', 'Y_OUT');
  draftNodes.push(probeNode);

  // Constant 0 / 1 shortcut
  if (sop === '0' || sop === '1') {
    const railType = sop === '1' ? 'VCC' : 'GND';
    const railPin = sop === '1' ? 'VCC' : 'GND';
    const railId = nextId('pwr');
    draftNodes.push(makeSynthesisNode(railId, railType, railType));
    connect(railId, railPin, probeId, 'IN');
  } else {
    // Cache inverted variable signals so we never duplicate inverters
    const invertedRefs = new Map<string, { nodeId: string; pinId: string }>();
    const getLiteralSignal = (varName: string, negated: boolean) => {
      const base = inputRefs.get(varName)!;
      if (!negated) return base;
      const existing = invertedRefs.get(varName);
      if (existing) return existing;

      const invId = nextId('inv');
      if (mode === 'nand') {
        const invGate = makeSynthesisNode(invId, 'NAND', `INV_${varName}`);
        draftNodes.push(invGate);
        connect(base.nodeId, base.pinId, invId, 'A');
        connect(base.nodeId, base.pinId, invId, 'B');
        const ref = { nodeId: invId, pinId: 'Y' };
        invertedRefs.set(varName, ref);
        return ref;
      } else {
        const invGate = makeSynthesisNode(invId, 'NOT', `NOT_${varName}`);
        draftNodes.push(invGate);
        connect(base.nodeId, base.pinId, invId, 'A');
        const ref = { nodeId: invId, pinId: 'Y' };
        invertedRefs.set(varName, ref);
        return ref;
      }
    };

    const reduceCascade = (
      signals: Array<{ nodeId: string; pinId: string }>,
      gate2: string,
      gate3: string,
      gate4: string,
      prefix: string,
    ): { nodeId: string; pinId: string } => {
      if (signals.length === 1) return signals[0];
      if (signals.length <= 4) {
        const type =
          signals.length === 2 ? gate2 : signals.length === 3 ? gate3 : gate4;
        const gId = nextId(prefix);
        draftNodes.push(makeSynthesisNode(gId, type, `${type}_${seq}`));
        const pinNames = ['A', 'B', 'C', 'D'];
        signals.forEach((sig, i) => connect(sig.nodeId, sig.pinId, gId, pinNames[i]));
        return { nodeId: gId, pinId: 'Y' };
      }
      // Binary tree of 2-input gates when > 4 inputs
      let current = signals;
      while (current.length > 1) {
        const nextLevel: Array<{ nodeId: string; pinId: string }> = [];
        for (let i = 0; i < current.length; i += 2) {
          if (i + 1 >= current.length) {
            nextLevel.push(current[i]);
          } else {
            const gId = nextId(prefix);
            draftNodes.push(makeSynthesisNode(gId, gate2, `${gate2}_${seq}`));
            connect(current[i].nodeId, current[i].pinId, gId, 'A');
            connect(current[i + 1].nodeId, current[i + 1].pinId, gId, 'B');
            nextLevel.push({ nodeId: gId, pinId: 'Y' });
          }
        }
        current = nextLevel;
      }
      return current[0];
    };

    // Extract literals per prime implicant
    const termSignals: Array<{
      literals: Array<{ varName: string; negated: boolean }>;
    }> = implicants.map((imp) => {
      const literals: Array<{ varName: string; negated: boolean }> = [];
      const n = vars.length;
      for (let i = 0; i < n; i++) {
        const bitPos = n - 1 - i;
        if ((imp.mask >> bitPos) & 1) continue;
        const isOne = ((imp.value >> bitPos) & 1) === 1;
        literals.push({ varName: vars[i], negated: !isOne });
      }
      return { literals };
    });

    if (mode === 'gates') {
      const productOutputs = termSignals.map((term) => {
        const lits = term.literals.map((l) => getLiteralSignal(l.varName, l.negated));
        return reduceCascade(lits, 'AND', 'AND3', 'AND4', 'and');
      });
      const finalSig = reduceCascade(productOutputs, 'OR', 'OR3', 'OR4', 'or');
      connect(finalSig.nodeId, finalSig.pinId, probeId, 'IN');
    } else {
      // Pure NAND-only 2-level synthesis (De Morgan SOP: ((T1')*(T2')*...)' )
      if (termSignals.length === 1) {
        const lits = termSignals[0].literals.map((l) =>
          getLiteralSignal(l.varName, l.negated),
        );
        if (lits.length === 1) {
          connect(lits[0].nodeId, lits[0].pinId, probeId, 'IN');
        } else {
          // Product via NAND -> invert via tied-input NAND
          const nandTerm = reduceNandAnd(lits);
          connect(nandTerm.nodeId, nandTerm.pinId, probeId, 'IN');
        }
      } else {
        // Multi-term NAND-NAND network:
        // If term has >=2 literals: 1 NAND gives (L1*L2...)'.
        // If term has 1 literal L: feed L' (already inverted via NAND(L,L)) into final NAND!
        const invertedProductInputs = termSignals.map((term) => {
          if (term.literals.length === 1) {
            const only = term.literals[0];
            return getLiteralSignal(only.varName, !only.negated);
          }
          const lits = term.literals.map((l) => getLiteralSignal(l.varName, l.negated));
          if (lits.length <= 4) {
            const type =
              lits.length === 2 ? 'NAND' : lits.length === 3 ? 'NAND3' : 'NAND4';
            const gId = nextId('nand');
            draftNodes.push(makeSynthesisNode(gId, type, `${type}_${seq}`));
            const pinNames = ['A', 'B', 'C', 'D'];
            lits.forEach((sig, i) => connect(sig.nodeId, sig.pinId, gId, pinNames[i]));
            return { nodeId: gId, pinId: 'Y' };
          }
          // >4 literals: AND tree converted to NAND + inverter
          const innerAnd = reduceNandAnd(lits);
          const invId = nextId('nand_inv');
          draftNodes.push(makeSynthesisNode(invId, 'NAND', `NAND_${seq}`));
          connect(innerAnd.nodeId, innerAnd.pinId, invId, 'A');
          connect(innerAnd.nodeId, innerAnd.pinId, invId, 'B');
          return { nodeId: invId, pinId: 'Y' };
        });

        const finalNand = makeNandOrFromInverted(invertedProductInputs);
        connect(finalNand.nodeId, finalNand.pinId, probeId, 'IN');
      }
    }

    function reduceNandAnd(
      lits: Array<{ nodeId: string; pinId: string }>,
    ): { nodeId: string; pinId: string } {
      if (lits.length <= 4) {
        const type =
          lits.length === 2 ? 'NAND' : lits.length === 3 ? 'NAND3' : 'NAND4';
        const gId = nextId('nand');
        draftNodes.push(makeSynthesisNode(gId, type, `${type}_${seq}`));
        const pinNames = ['A', 'B', 'C', 'D'];
        lits.forEach((sig, i) => connect(sig.nodeId, sig.pinId, gId, pinNames[i]));
        const invId = nextId('nand_inv');
        draftNodes.push(makeSynthesisNode(invId, 'NAND', `NAND_${seq}`));
        connect(gId, 'Y', invId, 'A');
        connect(gId, 'Y', invId, 'B');
        return { nodeId: invId, pinId: 'Y' };
      }
      let cur = lits;
      while (cur.length > 1) {
        const nextLvl: Array<{ nodeId: string; pinId: string }> = [];
        for (let i = 0; i < cur.length; i += 2) {
          if (i + 1 >= cur.length) {
            nextLvl.push(cur[i]);
          } else {
            const gId = nextId('nand');
            draftNodes.push(makeSynthesisNode(gId, 'NAND', `NAND_${seq}`));
            connect(cur[i].nodeId, cur[i].pinId, gId, 'A');
            connect(cur[i + 1].nodeId, cur[i + 1].pinId, gId, 'B');
            const invId = nextId('nand_inv');
            draftNodes.push(makeSynthesisNode(invId, 'NAND', `NAND_${seq}`));
            connect(gId, 'Y', invId, 'A');
            connect(gId, 'Y', invId, 'B');
            nextLvl.push({ nodeId: invId, pinId: 'Y' });
          }
        }
        cur = nextLvl;
      }
      return cur[0];
    }

    function makeNandOrFromInverted(
      invInputs: Array<{ nodeId: string; pinId: string }>,
    ): { nodeId: string; pinId: string } {
      if (invInputs.length <= 4) {
        const type =
          invInputs.length === 2
            ? 'NAND'
            : invInputs.length === 3
              ? 'NAND3'
              : 'NAND4';
        const gId = nextId('nand_out');
        draftNodes.push(makeSynthesisNode(gId, type, `${type}_${seq}`));
        const pinNames = ['A', 'B', 'C', 'D'];
        invInputs.forEach((sig, i) => connect(sig.nodeId, sig.pinId, gId, pinNames[i]));
        return { nodeId: gId, pinId: 'Y' };
      }
      // >4 terms: combine pairwise into NAND+NAND-inverter OR-tree
      let cur = invInputs.map((sig) => {
        const inv = nextId('nand_norm');
        draftNodes.push(makeSynthesisNode(inv, 'NAND', `NAND_${seq}`));
        connect(sig.nodeId, sig.pinId, inv, 'A');
        connect(sig.nodeId, sig.pinId, inv, 'B');
        return { nodeId: inv, pinId: 'Y' };
      });
      while (cur.length > 1) {
        const nextLvl: Array<{ nodeId: string; pinId: string }> = [];
        for (let i = 0; i < cur.length; i += 2) {
          if (i + 1 >= cur.length) {
            nextLvl.push(cur[i]);
          } else {
            // OR(A, B) = NAND(NAND(A,A), NAND(B,B))
            const ia = nextId('nand');
            const ib = nextId('nand');
            const out = nextId('nand');
            draftNodes.push(makeSynthesisNode(ia, 'NAND', `NAND_${seq}`));
            draftNodes.push(makeSynthesisNode(ib, 'NAND', `NAND_${seq}`));
            draftNodes.push(makeSynthesisNode(out, 'NAND', `NAND_${seq}`));
            connect(cur[i].nodeId, cur[i].pinId, ia, 'A');
            connect(cur[i].nodeId, cur[i].pinId, ia, 'B');
            connect(cur[i + 1].nodeId, cur[i + 1].pinId, ib, 'A');
            connect(cur[i + 1].nodeId, cur[i + 1].pinId, ib, 'B');
            connect(ia, 'Y', out, 'A');
            connect(ib, 'Y', out, 'B');
            nextLvl.push({ nodeId: out, pinId: 'Y' });
          }
        }
        cur = nextLvl;
      }
      return cur[0];
    }
  }

  // Run ELKjs layered layout to space components cleanly without overlap
  const elk = new ELK();
  const elkChildren: ElkNode[] = draftNodes.map((n) => {
    const spec = getComponentSpec(n.type);
    return {
      id: n.id,
      width: (spec?.width ?? 80) + 40,
      height: (spec?.height ?? 80) + 40,
    };
  });

  const elkEdges: ElkExtendedEdge[] = draftEdges.map((e) => ({
    id: e.id,
    sources: [e.fromNodeId],
    targets: [e.toNodeId],
  }));

  const laidOut = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '40',
      'elk.layered.spacing.nodeNodeBetweenLayers': '80',
      'elk.padding': '[top=20,left=20,bottom=20,right=20]',
    },
    children: elkChildren,
    edges: elkEdges,
  });

  const posById = new Map<string, { x: number; y: number }>();
  for (const child of laidOut.children ?? []) {
    posById.set(child.id, {
      x: snapToGrid(originOffset.x + (child.x ?? 0)),
      y: snapToGrid(originOffset.y + (child.y ?? 0)),
    });
  }

  const positionedNodes = draftNodes.map((n) => {
    const pos = posById.get(n.id) ?? originOffset;
    return { ...n, x: pos.x, y: pos.y };
  });

  const routedWires: CircuitWire[] = draftEdges.map((edge) =>
    recomputeWireWaypoints(
      {
        id: edge.id,
        fromNodeId: edge.fromNodeId,
        fromPinId: edge.fromPinId,
        toNodeId: edge.toNodeId,
        toPinId: edge.toPinId,
      },
      positionedNodes,
    ),
  );

  return {
    nodes: positionedNodes,
    wires: routedWires,
    sopExpression: sop,
  };
}
