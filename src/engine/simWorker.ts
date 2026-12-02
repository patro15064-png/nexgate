import type {
  CircuitNode,
  CircuitWire,
  TestbenchRow,
  TestbenchRunReport,
  TimingMode,
} from '../types/circuit';
import { runSimulationTick, type SimulationTickResult } from './simulator';
import { runHeadlessTestbench } from './testbenchRunner';
import {
  FlatPinBuffer,
  MAX_WORKER_DELTA_EVENTS,
  MinHeapEventQueue,
} from './simWorkerCore';

export interface WorkerTickRequest {
  kind?: 'tick';
  requestId: number;
  nodes: CircuitNode[];
  wires: CircuitWire[];
  requirePower: boolean;
  timingMode: TimingMode;
  applyFaults?: boolean;
}

export interface WorkerTestbenchRequest {
  kind: 'testbench';
  requestId: number;
  nodes: CircuitNode[];
  wires: CircuitWire[];
  vectors: TestbenchRow[];
  requirePower: boolean;
  timingMode: TimingMode;
  applyFaults: boolean;
}

export type WorkerRequest = WorkerTickRequest | WorkerTestbenchRequest;

export interface WorkerTickResponse {
  kind: 'tick';
  requestId: number;
  result: SimulationTickResult;
  pinBufferSize: number;
  eventCount: number;
  durationMs: number;
}

export interface WorkerTestbenchResponse {
  kind: 'testbench';
  requestId: number;
  report: TestbenchRunReport;
}

export type WorkerResponse = WorkerTickResponse | WorkerTestbenchResponse;

/**
 * Dedicated Web Worker simulation & headless testbench runner.
 * Evaluates netlists and batch test vectors off the main UI thread.
 */
self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const data = event.data;

  if (data.kind === 'testbench') {
    const report = runHeadlessTestbench(data.nodes, data.wires, data.vectors, {
      requirePower: data.requirePower,
      timingMode: data.timingMode,
      applyFaults: data.applyFaults,
    });
    const response: WorkerTestbenchResponse = {
      kind: 'testbench',
      requestId: data.requestId,
      report,
    };
    self.postMessage(response);
    return;
  }

  const { requestId, nodes, wires, requirePower, timingMode, applyFaults } = data;
  const start = performance.now();

  const pinBuffer = new FlatPinBuffer(nodes);
  const eventQueue = new MinHeapEventQueue(MAX_WORKER_DELTA_EVENTS);

  const result = runSimulationTick(nodes, wires, {
    requirePower,
    timingMode,
    applyFaults: Boolean(applyFaults),
  });
  pinBuffer.syncFromNodeStates(result.nodeStates);

  for (const wire of wires) {
    const val = result.wireValues[wire.id];
    if (val !== undefined) {
      if (!eventQueue.push(0, wire.toNodeId, wire.toPinId, val)) {
        result.oscillationDetected = true;
        break;
      }
    }
  }

  const response: WorkerTickResponse = {
    kind: 'tick',
    requestId,
    result,
    pinBufferSize: pinBuffer.size,
    eventCount: eventQueue.processedCount,
    durationMs: Number((performance.now() - start).toFixed(2)),
  };

  self.postMessage(response);
};
