import type { CircuitNode, CircuitWire, TimingMode } from '../types/circuit';
import { runSimulationTick, type SimulationTickResult } from './simulator';
import {
  FlatPinBuffer,
  MAX_WORKER_DELTA_EVENTS,
  MinHeapEventQueue,
} from './simWorkerCore';

export interface WorkerTickRequest {
  requestId: number;
  nodes: CircuitNode[];
  wires: CircuitWire[];
  requirePower: boolean;
  timingMode: TimingMode;
}

export interface WorkerTickResponse {
  requestId: number;
  result: SimulationTickResult;
  pinBufferSize: number;
  eventCount: number;
  durationMs: number;
}

/**
 * Dedicated Web Worker simulation runner.
 * Evaluates netlists off the main UI thread using a Uint8Array flat pin buffer
 * and bounded min-heap delta queue (max 50,000 events/tick).
 */
self.onmessage = (event: MessageEvent<WorkerTickRequest>) => {
  const { requestId, nodes, wires, requirePower, timingMode } = event.data;
  const start = performance.now();

  const pinBuffer = new FlatPinBuffer(nodes);
  const eventQueue = new MinHeapEventQueue(MAX_WORKER_DELTA_EVENTS);

  const result = runSimulationTick(nodes, wires, { requirePower, timingMode });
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
    requestId,
    result,
    pinBufferSize: pinBuffer.size,
    eventCount: eventQueue.processedCount,
    durationMs: Number((performance.now() - start).toFixed(2)),
  };

  self.postMessage(response);
};
