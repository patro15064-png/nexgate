import type {
  CircuitNode,
  CircuitWire,
  TestbenchRow,
  TestbenchRunReport,
  TimingMode,
} from '../types/circuit';
import { runSimulationTick, type SimulationTickResult } from './simulator';
import { runHeadlessTestbench } from './testbenchRunner';
import type {
  WorkerResponse,
  WorkerTestbenchRequest,
  WorkerTickRequest,
} from './simWorker';

type PendingResolver =
  | {
      kind: 'tick';
      resolve: (res: SimulationTickResult) => void;
      reject: (err: Error) => void;
    }
  | {
      kind: 'testbench';
      resolve: (report: TestbenchRunReport) => void;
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

      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const data = event.data;
        const entry = this.pending.get(data.requestId);
        if (!entry) return;
        this.pending.delete(data.requestId);

        if (data.kind === 'testbench' && entry.kind === 'testbench') {
          entry.resolve(data.report);
        } else if (data.kind === 'tick' && entry.kind === 'tick') {
          entry.resolve(data.result);
        }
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
    applyFaults = false,
  ): Promise<{ requestId: number; result: SimulationTickResult }> {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    this.latestIssuedId = requestId;

    const worker = this.ensureWorker();
    if (!worker) {
      const result = runSimulationTick(nodes, wires, {
        requirePower,
        timingMode,
        applyFaults,
      });
      return { requestId, result };
    }

    try {
      const result = await new Promise<SimulationTickResult>((resolve, reject) => {
        this.pending.set(requestId, { kind: 'tick', resolve, reject });
        const payload: WorkerTickRequest = {
          kind: 'tick',
          requestId,
          nodes,
          wires,
          requirePower,
          timingMode,
          applyFaults,
        };
        worker.postMessage(payload);
      });
      return { requestId, result };
    } catch {
      const result = runSimulationTick(nodes, wires, {
        requirePower,
        timingMode,
        applyFaults,
      });
      return { requestId, result };
    }
  }

  /**
   * Executes batch JSON/CSV test vectors headlessly inside the Web Worker.
   */
  async runTestbench(
    nodes: CircuitNode[],
    wires: CircuitWire[],
    vectors: TestbenchRow[],
    options: { requirePower: boolean; timingMode: TimingMode; applyFaults: boolean },
  ): Promise<TestbenchRunReport> {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    const worker = this.ensureWorker();
    if (!worker) {
      return runHeadlessTestbench(nodes, wires, vectors, options);
    }

    try {
      return await new Promise<TestbenchRunReport>((resolve, reject) => {
        this.pending.set(requestId, { kind: 'testbench', resolve, reject });
        const payload: WorkerTestbenchRequest = {
          kind: 'testbench',
          requestId,
          nodes,
          wires,
          vectors,
          requirePower: options.requirePower,
          timingMode: options.timingMode,
          applyFaults: options.applyFaults,
        };
        worker.postMessage(payload);
      });
    } catch {
      return runHeadlessTestbench(nodes, wires, vectors, options);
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
