import type { CircuitNode, CircuitWire, TimingMode } from '../types/circuit';
import { runSimulationTick, type SimulationTickResult } from './simulator';
import type { WorkerTickRequest, WorkerTickResponse } from './simWorker';

type PendingResolver = {
  resolve: (res: SimulationTickResult) => void;
  reject: (err: Error) => void;
};

class SimulationWorkerClient {
  private worker: Worker | null = null;
  private workerBroken = false;
  private nextRequestId = 1;
  private latestIssuedId = 0;
  private readonly pending = new Map<number, PendingResolver>();

  private ensureWorker(): Worker | null {
    if (this.workerBroken || typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(new URL('./simWorker.ts', import.meta.url), {
        type: 'module',
      });

      worker.onmessage = (event: MessageEvent<WorkerTickResponse>) => {
        const { requestId, result } = event.data;
        const entry = this.pending.get(requestId);
        if (!entry) return;
        this.pending.delete(requestId);
        entry.resolve(result);
      };

      worker.onerror = () => {
        this.workerBroken = true;
        this.worker = null;
        for (const [id, entry] of this.pending.entries()) {
          this.pending.delete(id);
          entry.reject(new Error('Simulation worker encountered an error; falling back to main thread.'));
        }
      };

      this.worker = worker;
      return worker;
    } catch {
      this.workerBroken = true;
      return null;
    }
  }

  /**
   * Runs a simulation tick asynchronously inside the Web Worker when available,
   * automatically falling back to synchronous evaluation if Workers are unavailable.
   */
  async evaluateTick(
    nodes: CircuitNode[],
    wires: CircuitWire[],
    requirePower: boolean,
    timingMode: TimingMode = 'ideal',
  ): Promise<{ requestId: number; result: SimulationTickResult }> {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    this.latestIssuedId = requestId;

    const worker = this.ensureWorker();
    if (!worker) {
      const result = runSimulationTick(nodes, wires, { requirePower, timingMode });
      return { requestId, result };
    }

    try {
      const result = await new Promise<SimulationTickResult>((resolve, reject) => {
        this.pending.set(requestId, { resolve, reject });
        const payload: WorkerTickRequest = {
          requestId,
          nodes,
          wires,
          requirePower,
          timingMode,
        };
        worker.postMessage(payload);
      });
      return { requestId, result };
    } catch {
      const result = runSimulationTick(nodes, wires, { requirePower, timingMode });
      return { requestId, result };
    }
  }

  isLatestRequest(requestId: number): boolean {
    return requestId === this.latestIssuedId;
  }

  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }
}

export const simWorkerClient = new SimulationWorkerClient();
