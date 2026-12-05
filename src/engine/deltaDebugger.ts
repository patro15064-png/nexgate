import type {
  DeltaStepTrace,
  LogicValue,
} from '../types/circuit.ts';

export interface DeltaSnapshotInput {
  step: number;
  deltaCount: number;
  nodeStates: Record<string, Record<string, LogicValue>>;
  previousStates?: Record<string, Record<string, LogicValue>>;
  oscillationDetected: boolean;
}

function cloneStates(
  states: Record<string, Record<string, LogicValue>>,
): Record<string, Record<string, LogicValue>> {
  return Object.fromEntries(
    Object.entries(states).map(([nodeId, pins]) => [nodeId, { ...pins }]),
  );
}

export function captureDeltaStepTrace(input: DeltaSnapshotInput): DeltaStepTrace {
  const changed = new Set<string>();
  for (const [nodeId, pins] of Object.entries(input.nodeStates)) {
    const previous = input.previousStates?.[nodeId];
    if (!previous) {
      changed.add(nodeId);
      continue;
    }
    for (const [pinId, value] of Object.entries(pins)) {
      if (previous[pinId] !== value) {
        changed.add(nodeId);
        break;
      }
    }
  }
  return {
    step: input.step,
    deltaCount: input.deltaCount,
    nodeStates: cloneStates(input.nodeStates),
    changedNodeIds: Array.from(changed).sort(),
    oscillationDetected: input.oscillationDetected,
  };
}

export function compactDeltaTrace(trace: ReadonlyArray<DeltaStepTrace>, limit = 64):
  DeltaStepTrace[] {
  const capped = Math.max(1, Math.min(64, limit));
  return trace.slice(Math.max(0, trace.length - capped)).map((entry) => ({
    ...entry,
    nodeStates: cloneStates(entry.nodeStates),
    changedNodeIds: [...entry.changedNodeIds],
  }));
}
