import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  CircuitNode,
  CircuitWire,
  SimulationStatus,
  ViewportState,
} from '../types/circuit';
import { getComponentSpec, snapToGrid } from '../data/components';
import { recomputeWireWaypoints } from '../utils/wireRouter';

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
  nextInstanceIndex: number;

  setCircuitName: (name: string) => void;
  setViewport: (partial: Partial<ViewportState>) => void;
  resetViewport: () => void;
  setCursorGridPos: (pos: { x: number; y: number }) => void;
  setLeftDrawerOpen: (open: boolean) => void;
  setRightDockOpen: (open: boolean) => void;
  setSimulationStatus: (status: SimulationStatus) => void;
  setClockHz: (hz: number) => void;

  addNode: (type: string, x: number, y: number) => string | null;
  moveNodes: (updates: Array<{ id: string; x: number; y: number }>) => void;
  rotateSelectedNodes: () => void;
  deleteSelection: () => void;
  addWire: (
    fromNodeId: string,
    fromPinId: string,
    toNodeId: string,
    toPinId: string,
  ) => string | null;
  selectNode: (id: string | null, additive?: boolean) => void;
  selectWire: (id: string | null) => void;
  clearSelection: () => void;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export const useCircuitStore = create<CircuitState>()(
  temporal(
    (set, get) => ({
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
      nextInstanceIndex: 1,

      setCircuitName: (circuitName) => set({ circuitName }),
      setViewport: (partial) =>
        set((state) => ({
          viewport: { ...state.viewport, ...partial },
        })),
      resetViewport: () =>
        set({
          viewport: { panX: 0, panY: 0, zoom: 1 },
        }),
      setCursorGridPos: (cursorGridPos) => set({ cursorGridPos }),
      setLeftDrawerOpen: (leftDrawerOpen) => set({ leftDrawerOpen }),
      setRightDockOpen: (rightDockOpen) => set({ rightDockOpen }),
      setSimulationStatus: (simulationStatus) => set({ simulationStatus }),
      setClockHz: (clockHz) => set({ clockHz }),

      addNode: (type, x, y) => {
        const spec = getComponentSpec(type);
        if (!spec) return null;

        const index = get().nextInstanceIndex;
        const id = createId('node');
        const label = `${spec.shortLabel}${index}`;
        const newNode: CircuitNode = {
          id,
          type: spec.type,
          label,
          x: snapToGrid(x),
          y: snapToGrid(y),
          rotation: 0,
          pins: spec.pins.map((pin) => ({ ...pin })),
        };

        set((state) => ({
          nodes: [...state.nodes, newNode],
          selectedNodeIds: [id],
          selectedWireId: null,
          nextInstanceIndex: state.nextInstanceIndex + 1,
        }));

        return id;
      },

      moveNodes: (updates) => {
        if (updates.length === 0) return;
        const updateMap = new Map(
          updates.map((u) => [u.id, { x: snapToGrid(u.x), y: snapToGrid(u.y) }]),
        );

        set((state) => {
          const nextNodes = state.nodes.map((node) => {
            const nextPos = updateMap.get(node.id);
            if (!nextPos) return node;
            return { ...node, x: nextPos.x, y: nextPos.y };
          });

          const nextWires = state.wires.map((wire) => {
            if (updateMap.has(wire.fromNodeId) || updateMap.has(wire.toNodeId)) {
              return recomputeWireWaypoints(wire, nextNodes);
            }
            return wire;
          });

          return { nodes: nextNodes, wires: nextWires };
        });
      },

      rotateSelectedNodes: () => {
        const selected = new Set(get().selectedNodeIds);
        if (selected.size === 0) return;

        set((state) => {
          const nextNodes = state.nodes.map((node) => {
            if (!selected.has(node.id)) return node;
            const nextRotation = ((node.rotation + 90) % 360) as 0 | 90 | 180 | 270;
            return { ...node, rotation: nextRotation };
          });

          const nextWires = state.wires.map((wire) => {
            if (selected.has(wire.fromNodeId) || selected.has(wire.toNodeId)) {
              return recomputeWireWaypoints(wire, nextNodes);
            }
            return wire;
          });

          return { nodes: nextNodes, wires: nextWires };
        });
      },

      deleteSelection: () => {
        const { selectedNodeIds, selectedWireId } = get();
        if (selectedNodeIds.length === 0 && !selectedWireId) return;

        const removeSet = new Set(selectedNodeIds);
        set((state) => ({
          nodes: state.nodes.filter((n) => !removeSet.has(n.id)),
          wires: state.wires.filter(
            (w) =>
              w.id !== selectedWireId &&
              !removeSet.has(w.fromNodeId) &&
              !removeSet.has(w.toNodeId),
          ),
          selectedNodeIds: [],
          selectedWireId: null,
        }));
      },

      addWire: (fromNodeId, fromPinId, toNodeId, toPinId) => {
        if (fromNodeId === toNodeId && fromPinId === toPinId) return null;

        const { nodes, wires } = get();
        const duplicate = wires.some(
          (w) =>
            (w.fromNodeId === fromNodeId &&
              w.fromPinId === fromPinId &&
              w.toNodeId === toNodeId &&
              w.toPinId === toPinId) ||
            (w.fromNodeId === toNodeId &&
              w.fromPinId === toPinId &&
              w.toNodeId === fromNodeId &&
              w.toPinId === fromPinId),
        );
        if (duplicate) return null;

        const baseWire: CircuitWire = {
          id: createId('wire'),
          fromNodeId,
          fromPinId,
          toNodeId,
          toPinId,
        };
        const routedWire = recomputeWireWaypoints(baseWire, nodes);

        set((state) => ({
          wires: [...state.wires, routedWire],
          selectedWireId: routedWire.id,
          selectedNodeIds: [],
        }));

        return routedWire.id;
      },

      selectNode: (id, additive = false) => {
        if (!id) {
          set({ selectedNodeIds: [], selectedWireId: null });
          return;
        }
        set((state) => {
          if (!additive) {
            return { selectedNodeIds: [id], selectedWireId: null };
          }
          const exists = state.selectedNodeIds.includes(id);
          return {
            selectedNodeIds: exists
              ? state.selectedNodeIds.filter((x) => x !== id)
              : [...state.selectedNodeIds, id],
            selectedWireId: null,
          };
        });
      },

      selectWire: (id) =>
        set({
          selectedWireId: id,
          selectedNodeIds: [],
        }),

      clearSelection: () =>
        set({
          selectedNodeIds: [],
          selectedWireId: null,
        }),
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
