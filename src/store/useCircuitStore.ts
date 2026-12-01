import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  CircuitNode,
  CircuitWire,
  SimulationStatus,
  ViewportState,
} from '../types/circuit';

export interface CircuitState {
  circuitName: string;
  nodes: CircuitNode[];
  wires: CircuitWire[];
  selectedNodeIds: string[];
  selectedWireId: string | null;
  viewport: ViewportState;
  simulationStatus: SimulationStatus;
  clockHz: number;
  leftDrawerOpen: boolean;
  rightDockOpen: boolean;
  cursorGridPos: { x: number; y: number };
  setCircuitName: (name: string) => void;
  setViewport: (partial: Partial<ViewportState>) => void;
  setCursorGridPos: (pos: { x: number; y: number }) => void;
  setLeftDrawerOpen: (open: boolean) => void;
  setRightDockOpen: (open: boolean) => void;
  setSimulationStatus: (status: SimulationStatus) => void;
  setClockHz: (hz: number) => void;
}

export const useCircuitStore = create<CircuitState>()(
  temporal(
    (set) => ({
      circuitName: 'untitled-circuit',
      nodes: [],
      wires: [],
      selectedNodeIds: [],
      selectedWireId: null,
      viewport: {
        panX: 0,
        panY: 0,
        zoom: 1,
      },
      simulationStatus: 'idle',
      clockHz: 1,
      leftDrawerOpen: true,
      rightDockOpen: true,
      cursorGridPos: { x: 0, y: 0 },

      setCircuitName: (circuitName) => set({ circuitName }),
      setViewport: (partial) =>
        set((state) => ({
          viewport: { ...state.viewport, ...partial },
        })),
      setCursorGridPos: (cursorGridPos) => set({ cursorGridPos }),
      setLeftDrawerOpen: (leftDrawerOpen) => set({ leftDrawerOpen }),
      setRightDockOpen: (rightDockOpen) => set({ rightDockOpen }),
      setSimulationStatus: (simulationStatus) => set({ simulationStatus }),
      setClockHz: (clockHz) => set({ clockHz }),
    }),
    {
      limit: 50,
      partialize: (state) => ({
        nodes: state.nodes,
        wires: state.wires,
      }),
    },
  ),
);
