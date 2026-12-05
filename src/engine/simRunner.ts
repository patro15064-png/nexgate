import type {
  CircuitNode,
  CircuitWire,
  LogicValue,
  TimingMode,
} from '../types/circuit.ts';
import {
  compileNetlistTopology,
  runBatchedSimulationTicks,
  type CompiledNetlistTopology,
  type SimulationTickResult,
} from './simulator.ts';
import { packPinStatesToUint32 } from './simWorkerCore.ts';

export interface SubFrameSample {
  tMs: number;
  values: Record<string, LogicValue>;
}

export interface SimFrameSnapshot {
  nodes: CircuitNode[];
  result: SimulationTickResult;
  packedPinStates: Uint32Array;
  subFrameSamples: SubFrameSample[];
  frameLoadPct: number;
  effectiveFps: number;
}

export interface SimRunnerConfig {
  nodes: CircuitNode[];
  wires: CircuitWire[];
  clockHz: number;
  requirePower: boolean;
  timingMode: TimingMode;
  applyFaults: boolean;
  compiledTopology?: CompiledNetlistTopology;
}

let cachedTopologyKey: { nodesCount: number; wires: CircuitWire[]; topology: CompiledNetlistTopology } | null = null;

function getOrCompileTopology(nodes: CircuitNode[], wires: CircuitWire[]): CompiledNetlistTopology {
  if (
    cachedTopologyKey &&
    cachedTopologyKey.wires === wires &&
    cachedTopologyKey.nodesCount === nodes.length
  ) {
    return cachedTopologyKey.topology;
  }
  const topology = compileNetlistTopology(nodes, wires);
  cachedTopologyKey = { nodesCount: nodes.length, wires, topology };
  return topology;
}

function nowPerfMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function buildSamplePlan(nodes: CircuitNode[]): Array<{
  nodeId: string;
  pinId: string;
  kind: 'probe' | 'clk' | 'switch' | 'pin';
}> {
  const plan: Array<{
    nodeId: string;
    pinId: string;
    kind: 'probe' | 'clk' | 'switch' | 'pin';
  }> = [];
  let sampled = 0;
  for (const node of nodes) {
    if (node.type === 'PROBE') {
      plan.push({ nodeId: node.id, pinId: 'IN', kind: 'probe' });
      sampled += 1;
      continue;
    }
    if (node.type === 'CLK') {
      plan.push({ nodeId: node.id, pinId: 'CLK', kind: 'clk' });
      sampled += 1;
      continue;
    }
    if (node.type === 'SWITCH' || node.type === 'PUSH_BTN') {
      plan.push({ nodeId: node.id, pinId: 'OUT', kind: 'switch' });
      sampled += 1;
      continue;
    }
    if (sampled >= 24) continue;
    for (const pin of node.pins) {
      if (pin.direction === 'output' || pin.direction === 'bidirectional') {
        plan.push({ nodeId: node.id, pinId: pin.id, kind: 'pin' });
        sampled += 1;
        if (sampled >= 24) break;
      }
    }
  }
  return plan;
}

function extractSampleValuesFromPlan(
  plan: Array<{ nodeId: string; pinId: string; kind: 'probe' | 'clk' | 'switch' | 'pin' }>,
  nodeStates: Record<string, Record<string, LogicValue>>,
): Record<string, LogicValue> {
  const values: Record<string, LogicValue> = {};
  for (const item of plan) {
    const st = nodeStates[item.nodeId];
    if (item.kind === 'probe') {
      values[`${item.nodeId}:IN`] = st?.IN ?? 'Z';
    } else if (item.kind === 'clk') {
      values[`${item.nodeId}:CLK`] = st?.CLK ?? 0;
    } else if (item.kind === 'switch') {
      values[`${item.nodeId}:OUT`] = st?.OUT ?? 0;
    } else {
      values[`${item.nodeId}:${item.pinId}`] = st?.[item.pinId] ?? 'Z';
    }
  }
  return values;
}

/**
 * Executes `halfCycles` sequential clock transitions outside React's render tree,
 * returning one consolidated SimFrameSnapshot + sub-frame transition samples.
 */
export function runBatchedClockHalfCycles(
  config: SimRunnerConfig,
  halfCycles: number,
  baseTimeMs: number,
  halfPeriodMs: number,
): SimFrameSnapshot {
  const tStart = nowPerfMs();
  const count = Math.max(1, halfCycles);
  const subFrameSamples: SubFrameSample[] = [];

  const compiledTopology =
    config.compiledTopology ?? getOrCompileTopology(config.nodes, config.wires);
  const samplePlan = buildSamplePlan(config.nodes);

  const { nodes: workingNodes, result: finalResult } = runBatchedSimulationTicks(
    config.nodes,
    config.wires,
    count,
    {
      requirePower: config.requirePower,
      timingMode: config.timingMode,
      applyFaults: config.applyFaults,
      compiledTopology,
      onCycleSample: (cycleIdx, nodeStates) => {
        subFrameSamples.push({
          tMs: baseTimeMs + (cycleIdx + 1) * halfPeriodMs,
          values: extractSampleValuesFromPlan(
            samplePlan,
            nodeStates,
          ),
        });
      },
    },
  );

  const packedPinStates = packPinStatesToUint32(workingNodes, finalResult.nodeStates);
  const cpuMs = Math.max(0.01, nowPerfMs() - tStart);
  const frameLoadPct = Math.min(100, Math.round((cpuMs / 16.6) * 100));

  return {
    nodes: workingNodes,
    result: finalResult,
    packedPinStates,
    subFrameSamples,
    frameLoadPct,
    effectiveFps: 60,
  };
}

/**
 * Decoupled requestAnimationFrame simulation driver (<= 60 FPS UI commits)
 * capable of sustaining 1 kHz+ clock frequencies without stalling React.
 */
export class SimulationRunner {
  private rafId: number | null = null;
  private running = false;
  private lastFrameMs = 0;
  private accumMs = 0;
  private smoothedFps = 60;
  private startWallMs = 0;
  private firstTickPending = false;
  private readonly sampleListeners = new Set<(samples: SubFrameSample[]) => void>();

  subscribeSamples(listener: (samples: SubFrameSample[]) => void): () => void {
    this.sampleListeners.add(listener);
    return () => {
      this.sampleListeners.delete(listener);
    };
  }

  emitSamples(samples: SubFrameSample[]): void {
    if (samples.length === 0) return;
    for (const listener of this.sampleListeners) {
      listener(samples);
    }
  }

  start(
    getConfig: () => SimRunnerConfig,
    onSnapshot: (snapshot: SimFrameSnapshot) => void,
  ): void {
    this.stop();
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }

    this.running = true;
    this.lastFrameMs = nowPerfMs();
    this.startWallMs = this.lastFrameMs;
    this.accumMs = 0;
    this.firstTickPending = true;

    const frame = () => {
      if (!this.running) return;
      const now = nowPerfMs();
      const dtMs = Math.min(50, Math.max(0, now - this.lastFrameMs));
      this.lastFrameMs = now;

      if (dtMs > 0) {
        const instFps = Math.min(60, Math.round(1000 / Math.max(16.6, dtMs)));
        this.smoothedFps = Math.round(this.smoothedFps * 0.8 + instFps * 0.2);
      }

      const cfg = getConfig();
      const hz = Math.max(0.5, Math.min(1000, cfg.clockHz));
      const halfPeriodMs = 500 / hz;
      this.accumMs += dtMs;

      let halfCyclesDue = Math.floor(this.accumMs / halfPeriodMs);
      if (this.firstTickPending && halfCyclesDue === 0) {
        halfCyclesDue = 1;
      }

      if (halfCyclesDue > 0) {
        const clampedCycles = Math.min(64, halfCyclesDue);
        if (this.firstTickPending && Math.floor(this.accumMs / halfPeriodMs) === 0) {
          this.firstTickPending = false;
        } else {
          this.firstTickPending = false;
          this.accumMs -= halfCyclesDue * halfPeriodMs;
        }

        const snapshot = runBatchedClockHalfCycles(
          cfg,
          clampedCycles,
          now - this.startWallMs,
          halfPeriodMs,
        );
        snapshot.effectiveFps = this.smoothedFps;

        this.emitSamples(snapshot.subFrameSamples);
        onSnapshot(snapshot);

        if (snapshot.result.oscillationDetected) {
          this.stop();
          return;
        }
      }

      if (this.running) {
        this.rafId = window.requestAnimationFrame(frame);
      }
    };

    this.rafId = window.requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}

export const sharedSimRunner = new SimulationRunner();
