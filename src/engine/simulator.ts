import type { CircuitNode, CircuitWire, LogicValue } from '../types/circuit';

export const MAX_PROPAGATION_DEPTH = 64;

export interface SimulationTickResult {
  nodeStates: Record<string, Record<string, LogicValue>>;
  wireValues: Record<string, LogicValue>;
  oscillationDetected: boolean;
  iterations: number;
}

/**
 * Simulation engine stub for Phase 0.
 * Full propagation loop, edge detection, and 64-iteration cycle guard are implemented in Phase 2.
 */
export function runSimulationTick(
  _nodes: CircuitNode[],
  _wires: CircuitWire[],
): SimulationTickResult {
  return {
    nodeStates: {},
    wireValues: {},
    oscillationDetected: false,
    iterations: 0,
  };
}
