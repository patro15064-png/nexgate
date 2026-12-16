import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  AgentSlashCommand,
  AnalogAnalysisMode,
  AnalogParamValue,
  AnalogSolveSummary,
  BottomDockTab,
  CircuitNode,
  CircuitWire,
  ErcViolation,
  HazardEvent,
  IntegrationMethod,
  LogicThresholdFamily,
  MemoryArrayConfig,
  PinFaultType,
  LogicValue,
  RightDockTab,
  RightStudioTab,
  RomLutConfig,
  SavedCircuit,
  SimulationStatus,
  TimingMode,
  TimingViolation,
  ViewModeId,
  ViewportState,
  WorkspaceBlueprint,
  WorkspaceLayoutId,
  WorkspaceMode,
  DeltaStepTrace,
} from '../types/circuit';
import type { CompiledAgentPlan } from '../agent/circuitTools';
import {
  getComponentSpec,
  getDefaultAnalogParams,
  getDefaultComponentDomain,
  snapToGrid,
} from '../data/components';
import { createAnalogPersistentState } from '../engine/analogMna';
import { hasAnalogOrMixedSignalContent } from '../engine/mixedSignalBridge';
import { runSimulationTick, type SimulationTickResult } from '../engine/simulator';
import type { SimFrameSnapshot } from '../engine/simRunner';
import { simWorkerClient } from '../engine/simWorkerClient';
import {
  getViewModeMeta,
  loadPreferredViewMode,
  savePreferredViewMode,
} from '../utils/viewModePrefs';
import {
  clearPreferredBlueprint,
  loadPreferredBlueprint,
  savePreferredBlueprint,
} from '../utils/blueprintPrefs';
import {
  clearPreferredLayout,
  loadPreferredLayout,
  savePreferredLayout,
} from '../utils/layoutPrefs';
import {
  packSelectionIntoSubCircuit,
  unpackSubCircuitNode,
} from '../utils/subCircuit';
import { recomputeWireWaypoints } from '../utils/wireRouter';
import { captureDeltaStepTrace, compactDeltaTrace } from '../engine/deltaDebugger';

export interface AgentChatEntry {
  id: string;
  role: 'user' | 'assistant' | 'error';
  createdAt: string;
  command: AgentSlashCommand | null;
  text: string;
  plan?: CompiledAgentPlan;
  proposalState?: 'pending' | 'applied' | 'rejected';
}

export interface CircuitState {
  activeCircuitId: string | null;
  activeCreatedAt: string | null;
  circuitName: string;
  nodes: CircuitNode[];
  wires: CircuitWire[];
  selectedNodeIds: string[];
  selectedWireId: string | null;
  viewport: ViewportState;
  simulationStatus: SimulationStatus;
  clockHz: number;
  requirePower: boolean;
  timingMode: TimingMode;
  ercViolations: ErcViolation[];
  timingViolations: TimingViolation[];
  hazardEvents: HazardEvent[];
  criticalPathNs: number;
  oscillatingNodeIds: string[];
  oscillatingWireIds: string[];
  lastDeltaCount: number;
  deltaStepTrace: DeltaStepTrace[];
  deltaDebugPaused: boolean;
  simLoadPct: number;
  simFps: number;
  packedPinStates: Uint32Array | null;
  analogAnalysisMode: AnalogAnalysisMode;
  integrationMethod: IntegrationMethod;
  thresholdFamily: LogicThresholdFamily;
  analogResult: AnalogSolveSummary | null;
  viewMode: ViewModeId;
  bottomDockTab: BottomDockTab;
  bottomBenchCollapsed: boolean;
  rightStudioTab: RightStudioTab;
  leftDrawerOpen: boolean;
  leftDrawerTab: 'components' | 'presets' | 'vault';
  rightDockOpen: boolean;
  rightDockTab: RightDockTab;
  bottomAnalyzerOpen: boolean;
  workspaceMode: WorkspaceMode;
  workspaceBlueprint: WorkspaceBlueprint;
  pinnedBlueprint: WorkspaceBlueprint | null;
  workspaceLayout: WorkspaceLayoutId;
  pinnedLayout: WorkspaceLayoutId | null;
  commandPaletteOpen: boolean;
  agentMenuOpen: boolean;
  exportModalOpen: boolean;
  shortcutsModalOpen: boolean;
  testbenchModalOpen: boolean;
  memoryEditorNodeId: string | null;
  agentMessages: AgentChatEntry[];
  agentPromptInput: string;
  cursorGridPos: { x: number; y: number };
  nextInstanceIndex: number;
  simEpoch: number;

  setCircuitName: (name: string) => void;
  setActiveCircuitMeta: (id: string | null, createdAt: string | null) => void;
  setViewport: (partial: Partial<ViewportState>) => void;
  resetViewport: () => void;
  setCursorGridPos: (pos: { x: number; y: number }) => void;
  setLeftDrawerOpen: (open: boolean) => void;
  setLeftDrawerTab: (tab: 'components' | 'presets' | 'vault') => void;
  setRightDockOpen: (open: boolean) => void;
  setRightDockTab: (tab: RightDockTab) => void;
  setViewMode: (mode: ViewModeId) => void;
  setBottomDockTab: (tab: BottomDockTab) => void;
  setBottomBenchCollapsed: (collapsed: boolean) => void;
  setRightStudioTab: (tab: RightStudioTab) => void;
  setNodePropDelay: (nodeId: string, propDelayNs: number | undefined) => void;
  applySimFrameSnapshot: (snapshot: SimFrameSnapshot) => void;
  setBottomAnalyzerOpen: (open: boolean) => void;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setWorkspaceBlueprint: (blueprint: WorkspaceBlueprint) => void;
  togglePinBlueprint: () => void;
  setWorkspaceLayout: (layout: WorkspaceLayoutId) => void;
  togglePinLayout: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setAgentMenuOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setTestbenchModalOpen: (open: boolean) => void;
  setMemoryEditorNodeId: (nodeId: string | null) => void;
  setNodeRomConfig: (nodeId: string, config: RomLutConfig) => void;
  setNodeRamConfig: (nodeId: string, config: MemoryArrayConfig) => void;
  setPinFault: (nodeId: string, pinId: string, fault: PinFaultType | null) => void;
  clearAllPinFaults: () => void;
  appendAgentMessage: (entry: AgentChatEntry) => void;
  updateAgentProposalState: (
    entryId: string,
    proposalState: 'pending' | 'applied' | 'rejected',
  ) => void;
  setAgentPromptInput: (input: string) => void;
  setSimulationStatus: (status: SimulationStatus) => void;
  setClockHz: (hz: number) => void;
  setRequirePower: (requirePower: boolean) => void;
  setTimingMode: (mode: TimingMode) => void;
  setAnalogAnalysisMode: (mode: AnalogAnalysisMode) => void;
  setIntegrationMethod: (method: IntegrationMethod) => void;
  setThresholdFamily: (family: LogicThresholdFamily) => void;
  setNodeAnalogParam: (nodeId: string, key: string, value: AnalogParamValue) => void;
  toggleAnalogSwitchNode: (nodeId: string) => void;
  clearDiagnostics: () => void;
  clearDeltaStepTrace: () => void;
  toggleDeltaDebugPause: () => void;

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
  selectNodes: (ids: string[]) => void;
  selectWire: (id: string | null) => void;
  clearSelection: () => void;
  packSelectedAsSubCircuit: (name: string) => { ok: boolean; error?: string };
  unpackSelectedSubCircuit: () => { ok: boolean; error?: string };

  toggleSwitchNode: (nodeId: string) => void;
  setSwitchNodeValue: (nodeId: string, value: 0 | 1) => void;
  toggleDipBit: (nodeId: string, bitIndex: 0 | 1 | 2 | 3) => void;
  toggleSevenSegPolarity: (nodeId: string) => void;
  setNodeKeyBind: (nodeId: string, keyBind: string | undefined) => void;
  pulseClocksAndEvaluate: () => void;
  evaluateSimulation: () => void;
  stepSimulation: () => void;
  appendSynthesizedCircuit: (nodes: CircuitNode[], wires: CircuitWire[]) => void;
  applyAgentCircuitDiff: (nextNodes: CircuitNode[], nextWires: CircuitWire[]) => void;
  loadCircuit: (circuit: SavedCircuit) => void;
  clearCircuit: () => void;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

let persistentAnalogState = createAnalogPersistentState();

function applyTickResultToGraph(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  result: SimulationTickResult,
): {
  nodes: CircuitNode[];
  wires: CircuitWire[];
  oscillationDetected: boolean;
  oscillatingNodeIds: string[];
  oscillatingWireIds: string[];
  deltaCount: number;
  ercViolations: ErcViolation[];
  timingViolations: TimingViolation[];
  hazardEvents: HazardEvent[];
  criticalPathNs: number;
  analogResult: AnalogSolveSummary | null;
} {
  const nextNodes = nodes.map((n) => ({
    ...n,
    state: result.nodeStates[n.id] ?? n.state,
    internalState: result.internalStates[n.id] ?? n.internalState,
    busState: result.busStates[n.id] ?? n.busState,
    analogState: result.analogNodeTelemetry?.[n.id] ?? n.analogState,
  }));
  const nextWires = wires.map((w) => ({
    ...w,
    value: result.wireValues[w.id] ?? 'Z',
    busValue: result.wireBusValues[w.id],
    voltage: result.analogWireVoltages?.[w.id],
    current: result.analogWireCurrents?.[w.id],
  }));
  return {
    nodes: nextNodes,
    wires: nextWires,
    oscillationDetected: result.oscillationDetected,
    oscillatingNodeIds: result.oscillatingNodeIds,
    oscillatingWireIds: result.oscillatingWireIds,
    deltaCount: result.deltaCount,
    ercViolations: result.ercViolations,
    timingViolations: result.timingViolations,
    hazardEvents: result.hazardEvents,
    criticalPathNs: result.criticalPathNs,
    analogResult: result.analogResult ?? null,
  };
}

function applySimulationToGraph(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  requirePower: boolean,
  timingMode: TimingMode = 'ideal',
  applyFaults = false,
  analogOptions?: {
    dtSec?: number;
    integrationMethod?: IntegrationMethod;
    thresholdFamily?: LogicThresholdFamily;
    acSweep?: boolean;
  },
) {
  const hasAnalog = hasAnalogOrMixedSignalContent(nodes, wires);
  const result = runSimulationTick(nodes, wires, {
    requirePower,
    timingMode,
    applyFaults,
    analogPersistentState: hasAnalog ? persistentAnalogState : undefined,
    analogDtSec: analogOptions?.dtSec,
    integrationMethod: analogOptions?.integrationMethod,
    thresholdFamily: analogOptions?.thresholdFamily,
    acSweep: analogOptions?.acSweep,
  });
  return applyTickResultToGraph(nodes, wires, result);
}

function buildSimTelemetryPatch(
  sim: ReturnType<typeof applyTickResultToGraph>,
  previousState?: Pick<CircuitState, 'timingViolations' | 'hazardEvents' | 'criticalPathNs' | 'timingMode'>,
  preservePreviousOnNoNewEvent = false,
) {
  const effectiveTimingMode = previousState?.timingMode ?? 'ideal';
  const oscPatch = {
    oscillatingNodeIds: sim.oscillatingNodeIds,
    oscillatingWireIds: sim.oscillatingWireIds,
    lastDeltaCount: sim.deltaCount,
    analogResult: sim.analogResult,
  };
  if (effectiveTimingMode !== 'real') {
    return {
      ...oscPatch,
      ercViolations: sim.ercViolations,
      timingViolations: [] as TimingViolation[],
      hazardEvents: [] as HazardEvent[],
      criticalPathNs: 0,
    };
  }
  return {
    ...oscPatch,
    ercViolations: sim.ercViolations,
    timingViolations:
      sim.timingViolations.length > 0
        ? sim.timingViolations
        : preservePreviousOnNoNewEvent && previousState
          ? previousState.timingViolations
          : [],
    hazardEvents:
      sim.hazardEvents.length > 0
        ? sim.hazardEvents
        : preservePreviousOnNoNewEvent && previousState
          ? previousState.hazardEvents
          : [],
    criticalPathNs:
      sim.criticalPathNs > 0
        ? sim.criticalPathNs
        : preservePreviousOnNoNewEvent && previousState
          ? previousState.criticalPathNs
          : 0,
  };
}

function clearSimulationFromGraph(
  nodes: CircuitNode[],
  wires: CircuitWire[],
): { nodes: CircuitNode[]; wires: CircuitWire[] } {
  return {
    nodes: nodes.map((n) => ({
      ...n,
      state: undefined,
      busState: undefined,
      analogState: undefined,
      internalState: n.type === 'SEVEN_SEG' ? { polarity: n.internalState?.polarity ?? 0 } : undefined,
    })),
    wires: wires.map((w) => ({
      ...w,
      value: undefined,
      busValue: undefined,
      voltage: undefined,
      current: undefined,
    })),
  };
}

const initialBlueprintPref = loadPreferredBlueprint();
const initialLayoutPref = loadPreferredLayout();
const initialViewMode = loadPreferredViewMode();
const initialViewMeta = getViewModeMeta(initialViewMode);

export const useCircuitStore = create<CircuitState>()(
  temporal(
    (set, get) => ({
      activeCircuitId: null,
      activeCreatedAt: null,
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
      clockHz: 2,
      requirePower: false,
      timingMode: 'ideal',
      ercViolations: [],
      timingViolations: [],
      hazardEvents: [],
      criticalPathNs: 0,
      oscillatingNodeIds: [],
      oscillatingWireIds: [],
      lastDeltaCount: 0,
      deltaStepTrace: [],
      deltaDebugPaused: false,
      simLoadPct: 0,
      simFps: 60,
      packedPinStates: null,
      analogAnalysisMode: 'transient',
      integrationMethod: 'gear2',
      thresholdFamily: 'TTL_5V',
      analogResult: null,
      viewMode: initialViewMode,
      bottomDockTab: initialViewMeta.defaultBottomTab,
      bottomBenchCollapsed: initialViewMeta.defaultBottomCollapsed,
      rightStudioTab: initialViewMeta.defaultRightTab,
      leftDrawerOpen: true,
      leftDrawerTab: 'components',
      rightDockOpen: true,
      rightDockTab: 'converter',
      bottomAnalyzerOpen: !initialViewMeta.defaultBottomCollapsed,
      workspaceMode: 'lab',
      workspaceBlueprint: initialBlueprintPref.blueprint,
      pinnedBlueprint: initialBlueprintPref.pinned
        ? initialBlueprintPref.blueprint
        : null,
      workspaceLayout: initialLayoutPref.layout,
      pinnedLayout: initialLayoutPref.pinned ? initialLayoutPref.layout : null,
      commandPaletteOpen: false,
      agentMenuOpen: false,
      exportModalOpen: false,
      shortcutsModalOpen: false,
      testbenchModalOpen: false,
      memoryEditorNodeId: null,
      agentMessages: [],
      agentPromptInput: '',
      cursorGridPos: { x: 0, y: 0 },
      nextInstanceIndex: 1,
      simEpoch: 1,

      setCircuitName: (circuitName) => set({ circuitName }),
      setActiveCircuitMeta: (activeCircuitId, activeCreatedAt) =>
        set({ activeCircuitId, activeCreatedAt }),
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
      setLeftDrawerTab: (leftDrawerTab) => set({ leftDrawerTab }),
      setRightDockOpen: (rightDockOpen) => set({ rightDockOpen }),
      setRightDockTab: (rightDockTab) =>
        set((state) => ({
          rightDockTab,
          rightDockOpen: true,
          agentMenuOpen: rightDockTab === 'agent',
          rightStudioTab:
            rightDockTab === 'agent'
              ? 'agent'
              : rightDockTab === 'converter'
                ? state.rightStudioTab
                : state.rightStudioTab,
          bottomDockTab:
            rightDockTab === 'converter'
              ? 'converter'
              : rightDockTab === 'analyzer'
                ? 'analyzer'
                : state.bottomDockTab,
          bottomBenchCollapsed:
            rightDockTab === 'converter' || rightDockTab === 'analyzer'
              ? false
              : state.bottomBenchCollapsed,
        })),
      setViewMode: (viewMode) => {
        savePreferredViewMode(viewMode);
        const meta = getViewModeMeta(viewMode);
        set({
          viewMode,
          bottomDockTab: meta.defaultBottomTab,
          bottomBenchCollapsed: meta.defaultBottomCollapsed,
          bottomAnalyzerOpen: !meta.defaultBottomCollapsed,
          rightStudioTab: meta.defaultRightTab,
          rightDockOpen: true,
          agentMenuOpen: meta.defaultRightTab === 'agent',
        });
      },
      setBottomDockTab: (bottomDockTab) =>
        set({
          bottomDockTab,
          bottomBenchCollapsed: false,
          bottomAnalyzerOpen: true,
        }),
      setBottomBenchCollapsed: (bottomBenchCollapsed) =>
        set({
          bottomBenchCollapsed,
          bottomAnalyzerOpen: !bottomBenchCollapsed,
        }),
      setRightStudioTab: (rightStudioTab) =>
        set({
          rightStudioTab,
          rightDockOpen: true,
          agentMenuOpen: rightStudioTab === 'agent',
          rightDockTab: rightStudioTab === 'agent' ? 'agent' : 'converter',
        }),
      setNodePropDelay: (nodeId, propDelayNs) =>
        set((state) => ({
          nodes: state.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  propDelayNs:
                    propDelayNs === undefined || !Number.isFinite(propDelayNs)
                      ? undefined
                      : Math.max(0, Math.min(1000, propDelayNs)),
                }
              : n,
          ),
        })),
      applySimFrameSnapshot: (snapshot) =>
        set((state) => {
          const applied = applyTickResultToGraph(
            snapshot.nodes,
            state.wires,
            snapshot.result,
          );
          return {
            nodes: applied.nodes,
            wires: applied.wires,
            packedPinStates: snapshot.packedPinStates,
            simLoadPct: snapshot.frameLoadPct,
            simFps: snapshot.effectiveFps,
            simulationStatus: applied.oscillationDetected ? 'oscillation' : 'running',
            ...buildSimTelemetryPatch(applied, state, true),
          };
        }),
      setBottomAnalyzerOpen: (bottomAnalyzerOpen) =>
        set({
          bottomAnalyzerOpen,
          bottomBenchCollapsed: !bottomAnalyzerOpen,
        }),
      setWorkspaceMode: (workspaceMode) => {
        const nextTimingMode: TimingMode = workspaceMode === 'research' ? 'real' : 'ideal';
        const nextFaults = workspaceMode === 'research';
        set((state) => {
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              state.nodes,
              state.wires,
              state.requirePower,
              nextTimingMode,
              nextFaults,
            );
            return {
              workspaceMode,
              timingMode: nextTimingMode,
              testbenchModalOpen: nextFaults ? state.testbenchModalOpen : false,
              memoryEditorNodeId: nextFaults ? state.memoryEditorNodeId : null,
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, {
                timingMode: nextTimingMode,
                timingViolations: state.timingViolations,
                hazardEvents: state.hazardEvents,
                criticalPathNs: state.criticalPathNs,
              }),
            };
          }
          return {
            workspaceMode,
            timingMode: nextTimingMode,
            testbenchModalOpen: nextFaults ? state.testbenchModalOpen : false,
            memoryEditorNodeId: nextFaults ? state.memoryEditorNodeId : null,
            timingViolations: nextTimingMode === 'ideal' ? [] : state.timingViolations,
            hazardEvents: nextTimingMode === 'ideal' ? [] : state.hazardEvents,
            criticalPathNs: nextTimingMode === 'ideal' ? 0 : state.criticalPathNs,
          };
        });
      },
      setWorkspaceBlueprint: (workspaceBlueprint) =>
        set((state) => {
          if (workspaceBlueprint === state.workspaceBlueprint) {
            return {};
          }
          if (workspaceBlueprint === 'B') {
            return {
              workspaceBlueprint: 'B',
              leftDrawerOpen: false,
              rightDockOpen: true,
            };
          }
          return {
            workspaceBlueprint: 'A',
            leftDrawerOpen: true,
            rightDockTab:
              state.rightDockTab === 'analyzer' ? 'converter' : state.rightDockTab,
          };
        }),
      togglePinBlueprint: () =>
        set((state) => {
          if (state.pinnedBlueprint === state.workspaceBlueprint) {
            clearPreferredBlueprint();
            return { pinnedBlueprint: null };
          }
          savePreferredBlueprint(state.workspaceBlueprint);
          return { pinnedBlueprint: state.workspaceBlueprint };
        }),
      setWorkspaceLayout: (workspaceLayout) =>
        set((state) => {
          if (workspaceLayout === state.workspaceLayout) {
            return {};
          }
          if (workspaceLayout === '1') {
            return {
              workspaceLayout: '1',
              leftDrawerOpen: true,
              rightDockOpen: false,
              rightDockTab: 'agent',
            };
          }
          if (workspaceLayout === '2') {
            return {
              workspaceLayout: '2',
              rightDockOpen: true,
              rightDockTab:
                state.rightDockTab === 'agent' ? 'parts' : state.rightDockTab,
            };
          }
          if (workspaceLayout === '3') {
            return {
              workspaceLayout: '3',
              rightDockOpen: true,
              rightDockTab:
                state.rightDockTab === 'parts' || state.rightDockTab === 'labs'
                  ? 'analyzer'
                  : state.rightDockTab,
            };
          }
          if (workspaceLayout === '4') {
            return {
              workspaceLayout: '4',
              leftDrawerOpen: true,
              rightDockOpen: true,
            };
          }
          if (workspaceLayout === '5') {
            return {
              workspaceLayout: '5',
              leftDrawerOpen: false,
              rightDockOpen: false,
            };
          }
          if (workspaceLayout === '6') {
            return {
              workspaceLayout: '6',
              rightDockOpen: true,
              rightDockTab:
                state.rightDockTab === 'converter' || state.rightDockTab === 'labs'
                  ? 'parts'
                  : state.rightDockTab,
            };
          }
          return {
            workspaceLayout: '7',
            leftDrawerOpen: true,
            rightDockOpen: true,
          };
        }),
      togglePinLayout: () =>
        set((state) => {
          if (state.pinnedLayout === state.workspaceLayout) {
            clearPreferredLayout();
            return { pinnedLayout: null };
          }
          savePreferredLayout(state.workspaceLayout);
          return { pinnedLayout: state.workspaceLayout };
        }),
      setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
      setAgentMenuOpen: (agentMenuOpen) =>
        set((state) => ({
          agentMenuOpen,
          rightDockOpen: agentMenuOpen ? true : state.rightDockOpen,
          rightDockTab: agentMenuOpen ? 'agent' : state.rightDockTab === 'agent' ? 'converter' : state.rightDockTab,
          exportModalOpen: agentMenuOpen ? false : state.exportModalOpen,
        })),
      setExportModalOpen: (exportModalOpen) =>
        set({ exportModalOpen }),
      setShortcutsModalOpen: (shortcutsModalOpen) =>
        set({ shortcutsModalOpen }),
      setTestbenchModalOpen: (testbenchModalOpen) =>
        set((state) => ({
          testbenchModalOpen,
          bottomDockTab: testbenchModalOpen ? 'testbench' : state.bottomDockTab,
          bottomBenchCollapsed: testbenchModalOpen ? false : state.bottomBenchCollapsed,
        })),
      setMemoryEditorNodeId: (memoryEditorNodeId) =>
        set((state) => ({
          memoryEditorNodeId,
          bottomDockTab: memoryEditorNodeId ? 'memory' : state.bottomDockTab,
          bottomBenchCollapsed: memoryEditorNodeId ? false : state.bottomBenchCollapsed,
        })),
      setNodeRomConfig: (nodeId, config) => {
        set((state) => {
          const depth = 1 << config.addressBits;
          const cleanConfig: RomLutConfig = {
            addressBits: config.addressBits,
            dataBits: config.dataBits,
            table: config.table.slice(0, depth),
          };
          const nextNodes = state.nodes.map((n) =>
            n.id === nodeId ? { ...n, romConfig: cleanConfig } : n,
          );
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },
      setNodeRamConfig: (nodeId, config) => {
        set((state) => {
          const depth = 1 << config.addressBits;
          const cleanConfig: MemoryArrayConfig = {
            addressBits: config.addressBits,
            dataBits: config.dataBits,
            table: config.table.slice(0, depth),
          };
          const nextNodes = state.nodes.map((n) =>
            n.id === nodeId
              ? { ...n, ramConfig: cleanConfig, internalState: undefined }
              : n,
          );
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },
      setPinFault: (nodeId, pinId, fault) => {
        set((state) => {
          const nextNodes = state.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            const prevFaults = { ...(n.pinFaults ?? {}) };
            if (fault === null) {
              delete prevFaults[pinId];
            } else {
              prevFaults[pinId] = fault;
            }
            return {
              ...n,
              pinFaults: Object.keys(prevFaults).length > 0 ? prevFaults : undefined,
            };
          });
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },
      clearAllPinFaults: () => {
        set((state) => {
          const nextNodes = state.nodes.map((n) =>
            n.pinFaults ? { ...n, pinFaults: undefined } : n,
          );
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },
      appendAgentMessage: (entry) =>
        set((state) => ({ agentMessages: [...state.agentMessages, entry] })),
      updateAgentProposalState: (entryId, proposalState) =>
        set((state) => ({
          agentMessages: state.agentMessages.map((m) =>
            m.id === entryId ? { ...m, proposalState } : m,
          ),
        })),
      setAgentPromptInput: (agentPromptInput) => set({ agentPromptInput }),

      setSimulationStatus: (simulationStatus) => {
        if (simulationStatus === 'idle') {
          persistentAnalogState = createAnalogPersistentState();
          const cleared = clearSimulationFromGraph(get().nodes, get().wires);
          set((state) => ({
            simulationStatus: 'idle',
            nodes: cleared.nodes,
            wires: cleared.wires,
            ercViolations: [],
            timingViolations: [],
            hazardEvents: [],
            criticalPathNs: 0,
            oscillatingNodeIds: [],
            oscillatingWireIds: [],
            lastDeltaCount: 0,
            deltaStepTrace: [],
            deltaDebugPaused: false,
            simLoadPct: 0,
            packedPinStates: null,
            analogResult: null,
            simEpoch: state.simEpoch + 1,
          }));
          return;
        }
        if (simulationStatus === 'running') {
          const st = get();
          persistentAnalogState = createAnalogPersistentState();
          const sim = applySimulationToGraph(
            st.nodes,
            st.wires,
            st.requirePower,
            st.timingMode,
            st.workspaceMode === 'research',
            {
              integrationMethod: st.integrationMethod,
              thresholdFamily: st.thresholdFamily,
              acSweep: st.analogAnalysisMode === 'ac',
            },
          );
          set({
            simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
            nodes: sim.nodes,
            wires: sim.wires,
            ...buildSimTelemetryPatch(sim, st, false),
          });
          return;
        }
        set({ simulationStatus });
      },

      setAnalogAnalysisMode: (analogAnalysisMode) => {
        set({ analogAnalysisMode });
        const st = get();
        if (st.simulationStatus === 'running' || st.simulationStatus === 'paused') {
          const sim = applySimulationToGraph(
            st.nodes,
            st.wires,
            st.requirePower,
            st.timingMode,
            st.workspaceMode === 'research',
            {
              integrationMethod: st.integrationMethod,
              thresholdFamily: st.thresholdFamily,
              acSweep: analogAnalysisMode === 'ac',
            },
          );
          set({
            nodes: sim.nodes,
            wires: sim.wires,
            ...buildSimTelemetryPatch(sim, st, false),
          });
        }
      },

      setIntegrationMethod: (integrationMethod) => {
        set({ integrationMethod });
        const st = get();
        if (st.simulationStatus === 'running' || st.simulationStatus === 'paused') {
          const sim = applySimulationToGraph(
            st.nodes,
            st.wires,
            st.requirePower,
            st.timingMode,
            st.workspaceMode === 'research',
            {
              integrationMethod,
              thresholdFamily: st.thresholdFamily,
              acSweep: st.analogAnalysisMode === 'ac',
            },
          );
          set({
            nodes: sim.nodes,
            wires: sim.wires,
            ...buildSimTelemetryPatch(sim, st, false),
          });
        }
      },

      setThresholdFamily: (thresholdFamily) => {
        set({ thresholdFamily });
        const st = get();
        if (st.simulationStatus === 'running' || st.simulationStatus === 'paused') {
          const sim = applySimulationToGraph(
            st.nodes,
            st.wires,
            st.requirePower,
            st.timingMode,
            st.workspaceMode === 'research',
            {
              integrationMethod: st.integrationMethod,
              thresholdFamily,
              acSweep: st.analogAnalysisMode === 'ac',
            },
          );
          set({
            nodes: sim.nodes,
            wires: sim.wires,
            ...buildSimTelemetryPatch(sim, st, false),
          });
        }
      },

      setNodeAnalogParam: (nodeId, key, value) => {
        set((state) => {
          const nextNodes = state.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            const nextParams = { ...(n.analogParams ?? {}), [key]: value };
            return { ...n, analogParams: nextParams };
          });
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
              {
                integrationMethod: state.integrationMethod,
                thresholdFamily: state.thresholdFamily,
                acSweep: state.analogAnalysisMode === 'ac',
              },
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },

      toggleAnalogSwitchNode: (nodeId) => {
        set((state) => {
          const nextNodes = state.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            const nextParams = { ...(n.analogParams ?? {}) };
            if (n.type === 'SPST_SW') {
              nextParams.closed = Number(nextParams.closed ?? 0) === 1 ? 0 : 1;
            } else if (n.type === 'SPDT_SW') {
              nextParams.thrown = Number(nextParams.thrown ?? 0) === 1 ? 0 : 1;
            } else if (n.type === 'FUSE') {
              nextParams.blown = 0;
            }
            return { ...n, analogParams: nextParams };
          });
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
              {
                integrationMethod: state.integrationMethod,
                thresholdFamily: state.thresholdFamily,
                acSweep: state.analogAnalysisMode === 'ac',
              },
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },

      setClockHz: (clockHz) =>
        set({ clockHz: Math.min(1000, Math.max(0.5, clockHz)) }),

      setRequirePower: (requirePower) => {
        set({ requirePower });
        const st = get();
        if (st.simulationStatus === 'running' || st.simulationStatus === 'oscillation') {
          const sim = applySimulationToGraph(
            st.nodes,
            st.wires,
            requirePower,
            st.timingMode,
            st.workspaceMode === 'research',
          );
          set({
            nodes: sim.nodes,
            wires: sim.wires,
            simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
            ...buildSimTelemetryPatch(sim, st, false),
          });
        }
      },

      setTimingMode: (timingMode) => {
        set((state) => {
          const isSimActive =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';
          if (isSimActive) {
            const sim = applySimulationToGraph(
              state.nodes,
              state.wires,
              state.requirePower,
              timingMode,
              state.workspaceMode === 'research',
            );
            return {
              timingMode,
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, {
                timingMode,
                timingViolations: state.timingViolations,
                hazardEvents: state.hazardEvents,
                criticalPathNs: state.criticalPathNs,
              }),
            };
          }
          return {
            timingMode,
            timingViolations: timingMode === 'ideal' ? [] : state.timingViolations,
            hazardEvents: timingMode === 'ideal' ? [] : state.hazardEvents,
            criticalPathNs: timingMode === 'ideal' ? 0 : state.criticalPathNs,
          };
        });
      },

      clearDiagnostics: () =>
        set({
          ercViolations: [],
          timingViolations: [],
          hazardEvents: [],
          criticalPathNs: 0,
        }),

      clearDeltaStepTrace: () => set({ deltaStepTrace: [], lastDeltaCount: 0 }),
      toggleDeltaDebugPause: () =>
        set((state) => ({
          deltaDebugPaused: !state.deltaDebugPaused,
          simulationStatus: state.deltaDebugPaused ? 'running' : 'paused',
        })),

      addNode: (type, x, y) => {
        const spec = getComponentSpec(type);
        if (!spec) return null;

        const index = get().nextInstanceIndex;
        const id = createId('node');
        const label = `${spec.shortLabel}-${index}`;
        const newNode: CircuitNode = {
          id,
          type: spec.type,
          label,
          x: snapToGrid(x),
          y: snapToGrid(y),
          rotation: 0,
          pins: spec.pins.map((pin) => ({ ...pin })),
          domain: getDefaultComponentDomain(spec.type),
          analogParams: getDefaultAnalogParams(spec.type),
          internalState: spec.type === 'SEVEN_SEG' ? { polarity: 0 } : undefined,
          switchValue:
            spec.type === 'SWITCH' || spec.type === 'PUSH_BTN' || spec.type === 'CLK'
              ? 0
              : undefined,
          dipValues: spec.type === 'DIP_SW4' ? [0, 0, 0, 0] : undefined,
          romConfig:
            spec.type === 'ROM_LUT'
              ? { addressBits: 4, dataBits: 4, table: Array(16).fill(0) }
              : undefined,
          ramConfig:
            spec.type === 'RAM_LUT'
              ? { addressBits: 4, dataBits: 4, table: Array(16).fill(0) }
              : undefined,
        };

        set((state) => {
          const nextNodes = [...state.nodes, newNode];
          if (state.simulationStatus === 'running' || state.simulationStatus === 'oscillation') {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
              ...buildSimTelemetryPatch(sim, state, false),
              selectedNodeIds: [id],
              selectedWireId: null,
              nextInstanceIndex: state.nextInstanceIndex + 1,
              simEpoch: state.simEpoch + 1,
            };
          }
          return {
            nodes: nextNodes,
            selectedNodeIds: [id],
            selectedWireId: null,
            nextInstanceIndex: state.nextInstanceIndex + 1,
            simEpoch: state.simEpoch + 1,
          };
        });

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
        set((state) => {
          const nextNodes = state.nodes.filter((n) => !removeSet.has(n.id));
          const nextWires = state.wires.filter(
            (w) =>
              w.id !== selectedWireId &&
              !removeSet.has(w.fromNodeId) &&
              !removeSet.has(w.toNodeId),
          );

          if (state.simulationStatus === 'running' || state.simulationStatus === 'oscillation') {
            const sim = applySimulationToGraph(
              nextNodes,
              nextWires,
              state.requirePower,
              state.timingMode,
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
              ...buildSimTelemetryPatch(sim, state, false),
              selectedNodeIds: [],
              selectedWireId: null,
              simEpoch: state.simEpoch + 1,
            };
          }

          return {
            nodes: nextNodes,
            wires: nextWires,
            ercViolations: [],
            timingViolations: [],
            hazardEvents: [],
            criticalPathNs: 0,
            selectedNodeIds: [],
            selectedWireId: null,
            simEpoch: state.simEpoch + 1,
          };
        });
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

        set((state) => {
          const nextWires = [...state.wires, routedWire];
          if (state.simulationStatus === 'running' || state.simulationStatus === 'oscillation') {
            const sim = applySimulationToGraph(
              state.nodes,
              nextWires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
              ...buildSimTelemetryPatch(sim, state, false),
              selectedWireId: routedWire.id,
              selectedNodeIds: [],
              simEpoch: state.simEpoch + 1,
            };
          }
          return {
            wires: nextWires,
            selectedWireId: routedWire.id,
            selectedNodeIds: [],
            simEpoch: state.simEpoch + 1,
          };
        });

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

      selectNodes: (ids) =>
        set({
          selectedNodeIds: Array.from(new Set(ids)),
          selectedWireId: null,
        }),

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

      packSelectedAsSubCircuit: (name) => {
        const state = get();
        const packed = packSelectionIntoSubCircuit({
          selectedNodeIds: state.selectedNodeIds,
          allNodes: state.nodes,
          allWires: state.wires,
          name,
        });
        if (!packed.ok) return { ok: false, error: packed.error };

        const shouldSim =
          state.simulationStatus === 'running' ||
          state.simulationStatus === 'oscillation' ||
          state.simulationStatus === 'paused';

        if (shouldSim) {
          const sim = applySimulationToGraph(
            packed.nextNodes,
            packed.nextWires,
            state.requirePower,
            state.timingMode,
          );
          set({
            nodes: sim.nodes,
            wires: sim.wires,
            simulationStatus: sim.oscillationDetected
              ? 'oscillation'
              : state.simulationStatus,
            ...buildSimTelemetryPatch(sim, state, false),
            selectedNodeIds: [packed.subNode.id],
            selectedWireId: null,
          });
        } else {
          set({
            nodes: packed.nextNodes,
            wires: packed.nextWires,
            selectedNodeIds: [packed.subNode.id],
            selectedWireId: null,
          });
        }
        return { ok: true };
      },

      unpackSelectedSubCircuit: () => {
        const state = get();
        if (state.selectedNodeIds.length !== 1) {
          return { ok: false, error: 'Select a single Sub-Circuit block to unpack.' };
        }
        const unpacked = unpackSubCircuitNode(
          state.selectedNodeIds[0],
          state.nodes,
          state.wires,
        );
        if (!unpacked.ok) return { ok: false, error: unpacked.error };

        const shouldSim =
          state.simulationStatus === 'running' ||
          state.simulationStatus === 'oscillation' ||
          state.simulationStatus === 'paused';

        if (shouldSim) {
          const sim = applySimulationToGraph(
            unpacked.nextNodes,
            unpacked.nextWires,
            state.requirePower,
            state.timingMode,
          );
          set({
            nodes: sim.nodes,
            wires: sim.wires,
            simulationStatus: sim.oscillationDetected
              ? 'oscillation'
              : state.simulationStatus,
            ...buildSimTelemetryPatch(sim, state, false),
            selectedNodeIds: [],
            selectedWireId: null,
          });
        } else {
          set({
            nodes: unpacked.nextNodes,
            wires: unpacked.nextWires,
            selectedNodeIds: [],
            selectedWireId: null,
          });
        }
        return { ok: true };
      },

      toggleSwitchNode: (nodeId) => {
        set((state) => {
          const nextNodes = state.nodes.map((n) =>
            n.id === nodeId
              ? { ...n, switchValue: (n.switchValue === 1 ? 0 : 1) as 0 | 1 }
              : n,
          );
          if (state.simulationStatus === 'running' || state.simulationStatus === 'oscillation') {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
              ...buildSimTelemetryPatch(sim, state, true),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },

      setSwitchNodeValue: (nodeId, value) => {
        set((state) => {
          const nextNodes = state.nodes.map((n) =>
            n.id === nodeId ? { ...n, switchValue: value } : n,
          );
          if (state.simulationStatus === 'running' || state.simulationStatus === 'oscillation') {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
              ...buildSimTelemetryPatch(sim, state, true),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },

      toggleDipBit: (nodeId, bitIndex) => {
        set((state) => {
          const nextNodes = state.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            const current: [0 | 1, 0 | 1, 0 | 1, 0 | 1] = n.dipValues
              ? [...n.dipValues]
              : [0, 0, 0, 0];
            current[bitIndex] = current[bitIndex] === 1 ? 0 : 1;
            return { ...n, dipValues: current };
          });
          if (state.simulationStatus === 'running' || state.simulationStatus === 'oscillation') {
            const sim = applySimulationToGraph(
              nextNodes,
              state.wires,
              state.requirePower,
              state.timingMode,
              state.workspaceMode === 'research',
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
              ...buildSimTelemetryPatch(sim, state, true),
              simEpoch: state.simEpoch + 1,
            };
          }
          return { nodes: nextNodes, simEpoch: state.simEpoch + 1 };
        });
      },

      toggleSevenSegPolarity: (nodeId) => {
        set((state) => ({
          nodes: state.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            const cur = n.internalState?.polarity ?? 0;
            return {
              ...n,
              internalState: { ...(n.internalState ?? {}), polarity: cur === 0 ? 1 : 0 },
            };
          }),
        }));
      },

      setNodeKeyBind: (nodeId, keyBind) => {
        set((state) => ({
          nodes: state.nodes.map((n) => {
            if (n.id === nodeId) {
              return { ...n, keyBind };
            }
            if (keyBind && n.keyBind === keyBind) {
              return { ...n, keyBind: undefined };
            }
            return n;
          }),
        }));
      },

      pulseClocksAndEvaluate: () => {
        const snapshot = get();
        const hasClock = snapshot.nodes.some((n) => n.type === 'CLK');
        const nextNodes = hasClock
          ? snapshot.nodes.map((n) =>
              n.type === 'CLK'
                ? { ...n, switchValue: (n.switchValue === 1 ? 0 : 1) as 0 | 1 }
                : n,
            )
          : snapshot.nodes;

        // Offload heavier pure-digital circuits (>40 nodes) to the Web Worker so 1,000+ gate
        // schematics never stall the 60fps UI thread. Analog/mixed-signal nets stay synced on persistent MNA state.
        if (
          nextNodes.length > 40 &&
          !hasAnalogOrMixedSignalContent(nextNodes, snapshot.wires) &&
          typeof Worker !== 'undefined'
        ) {
          const epochAtDispatch = snapshot.simEpoch;
          if (hasClock) {
            set({ nodes: nextNodes });
          }
          void simWorkerClient
            .evaluateTick(
              nextNodes,
              snapshot.wires,
              snapshot.requirePower,
              snapshot.timingMode,
              snapshot.workspaceMode === 'research',
            )
            .then(({ requestId, result }) => {
              const latest = get();
              if (
                !simWorkerClient.isLatestRequest(requestId) ||
                latest.simEpoch !== epochAtDispatch ||
                latest.simulationStatus === 'idle'
              ) {
                return;
              }
              const applied = applyTickResultToGraph(
                latest.nodes,
                latest.wires,
                result,
              );
              set({
                nodes: applied.nodes,
                wires: applied.wires,
                simulationStatus: applied.oscillationDetected ? 'oscillation' : 'running',
                ...buildSimTelemetryPatch(applied, latest, true),
              });
            });
          return;
        }

        const sim = applySimulationToGraph(
          nextNodes,
          snapshot.wires,
          snapshot.requirePower,
          snapshot.timingMode,
          snapshot.workspaceMode === 'research',
          {
            dtSec: hasAnalogOrMixedSignalContent(nextNodes, snapshot.wires)
              ? 0.5 / Math.max(0.5, snapshot.clockHz)
              : undefined,
            integrationMethod: snapshot.integrationMethod,
            thresholdFamily: snapshot.thresholdFamily,
            acSweep: snapshot.analogAnalysisMode === 'ac',
          },
        );
        set({
          nodes: sim.nodes,
          wires: sim.wires,
          simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
          ...buildSimTelemetryPatch(sim, snapshot, true),
        });
      },

      evaluateSimulation: () => {
        set((state) => {
          const sim = applySimulationToGraph(
            state.nodes,
            state.wires,
            state.requirePower,
            state.timingMode,
            state.workspaceMode === 'research',
            {
              integrationMethod: state.integrationMethod,
              thresholdFamily: state.thresholdFamily,
              acSweep: state.analogAnalysisMode === 'ac',
            },
          );
          return {
            nodes: sim.nodes,
            wires: sim.wires,
            simulationStatus: sim.oscillationDetected
              ? 'oscillation'
              : state.simulationStatus === 'idle'
                ? 'paused'
                : state.simulationStatus,
            ...buildSimTelemetryPatch(sim, state, false),
            simEpoch: state.simEpoch + 1,
          };
        });
      },

      stepSimulation: () => {
        set((state) => {
          const previousStates = Object.fromEntries(
            state.nodes.map((node) => [node.id, { ...(node.state ?? {}) }]),
          );
          const nextNodes = state.nodes.map((n) =>
            n.type === 'CLK'
              ? { ...n, switchValue: (n.switchValue === 1 ? 0 : 1) as 0 | 1 }
              : n,
          );
          const sim = applySimulationToGraph(
            nextNodes,
            state.wires,
            state.requirePower,
            state.timingMode,
            state.workspaceMode === 'research',
            {
              dtSec: hasAnalogOrMixedSignalContent(nextNodes, state.wires)
                ? Math.max(1e-4, 0.5 / Math.max(0.5, state.clockHz))
                : undefined,
              integrationMethod: state.integrationMethod,
              thresholdFamily: state.thresholdFamily,
              acSweep: state.analogAnalysisMode === 'ac',
            },
          );
          const trace = captureDeltaStepTrace({
            step: state.deltaStepTrace.length + 1,
            deltaCount: sim.deltaCount,
            nodeStates: sim.nodes.reduce<Record<string, Record<string, LogicValue>>>(
              (acc, node) => {
                acc[node.id] = node.state ?? {};
                return acc;
              },
              {},
            ),
            previousStates,
            oscillationDetected: sim.oscillationDetected,
          });
          return {
            nodes: sim.nodes,
            wires: sim.wires,
            simulationStatus: sim.oscillationDetected ? 'oscillation' : 'paused',
            ...buildSimTelemetryPatch(sim, state, true),
            simEpoch: state.simEpoch + 1,
            deltaStepTrace: compactDeltaTrace([...state.deltaStepTrace, trace]),
          };
        });
      },

      appendSynthesizedCircuit: (newNodes, newWires) => {
        set((state) => {
          const combinedNodes = [...state.nodes, ...newNodes];
          const combinedWires = [...state.wires, ...newWires];
          const shouldSim =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';

          if (shouldSim) {
            const sim = applySimulationToGraph(
              combinedNodes,
              combinedWires,
              state.requirePower,
              state.timingMode,
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              selectedNodeIds: newNodes.map((n) => n.id),
              selectedWireId: null,
            };
          }

          return {
            nodes: combinedNodes,
            wires: combinedWires,
            selectedNodeIds: newNodes.map((n) => n.id),
            selectedWireId: null,
          };
        });
      },

      applyAgentCircuitDiff: (nextNodes, nextWires) => {
        set((state) => {
          const routedWires = nextWires.map((w) => recomputeWireWaypoints(w, nextNodes));
          const maxNum = nextNodes.reduce((acc, n) => {
            const match = n.label.match(/(\d+)$/);
            return match ? Math.max(acc, Number(match[1])) : acc;
          }, state.nextInstanceIndex - 1);

          const shouldSim =
            state.simulationStatus === 'running' ||
            state.simulationStatus === 'oscillation' ||
            state.simulationStatus === 'paused';

          if (shouldSim) {
            const sim = applySimulationToGraph(
              nextNodes,
              routedWires,
              state.requirePower,
              state.timingMode,
            );
            return {
              nodes: sim.nodes,
              wires: sim.wires,
              simulationStatus: sim.oscillationDetected
                ? 'oscillation'
                : state.simulationStatus,
              ...buildSimTelemetryPatch(sim, state, false),
              selectedNodeIds: [],
              selectedWireId: null,
              nextInstanceIndex: Math.max(state.nextInstanceIndex, maxNum + 1),
            };
          }

          const cleared = clearSimulationFromGraph(nextNodes, routedWires);
          return {
            nodes: cleared.nodes,
            wires: cleared.wires,
            selectedNodeIds: [],
            selectedWireId: null,
            nextInstanceIndex: Math.max(state.nextInstanceIndex, maxNum + 1),
          };
        });
      },

      loadCircuit: (circuit) => {
        persistentAnalogState = createAnalogPersistentState();
        const routedWires = circuit.wires.map((w) =>
          recomputeWireWaypoints(w, circuit.nodes),
        );
        const maxNum = circuit.nodes.reduce((acc, n) => {
          const match = n.label.match(/(\d+)$/);
          return match ? Math.max(acc, Number(match[1])) : acc;
        }, 0);

        const wasActive =
          get().simulationStatus === 'running' || get().simulationStatus === 'oscillation';

        if (wasActive) {
          const st = get();
          const sim = applySimulationToGraph(
            circuit.nodes,
            routedWires,
            st.requirePower,
            st.timingMode,
            st.workspaceMode === 'research',
          );
          set({
            activeCircuitId: circuit.id,
            activeCreatedAt: circuit.createdAt,
            circuitName: circuit.name,
            nodes: sim.nodes,
            wires: sim.wires,
            simulationStatus: sim.oscillationDetected ? 'oscillation' : 'running',
            ...buildSimTelemetryPatch(sim, st, false),
            selectedNodeIds: [],
            selectedWireId: null,
            nextInstanceIndex: maxNum + 1,
            simEpoch: st.simEpoch + 1,
          });
        } else {
          set({
            activeCircuitId: circuit.id,
            activeCreatedAt: circuit.createdAt,
            circuitName: circuit.name,
            nodes: circuit.nodes,
            wires: routedWires,
            simulationStatus: 'idle',
            ercViolations: [],
            timingViolations: [],
            hazardEvents: [],
            criticalPathNs: 0,
            oscillatingNodeIds: [],
            oscillatingWireIds: [],
            lastDeltaCount: 0,
            deltaStepTrace: [],
            deltaDebugPaused: false,
            simLoadPct: 0,
            packedPinStates: null,
            analogResult: null,
            selectedNodeIds: [],
            selectedWireId: null,
            nextInstanceIndex: maxNum + 1,
            simEpoch: get().simEpoch + 1,
          });
        }

        useCircuitStore.temporal.getState().clear();
      },

      clearCircuit: () => {
        persistentAnalogState = createAnalogPersistentState();
        set((state) => ({
          activeCircuitId: null,
          activeCreatedAt: null,
          circuitName: 'untitled-circuit',
          nodes: [],
          wires: [],
          ercViolations: [],
          timingViolations: [],
          hazardEvents: [],
          criticalPathNs: 0,
          selectedNodeIds: [],
          selectedWireId: null,
          simulationStatus: 'idle',
          oscillatingNodeIds: [],
          oscillatingWireIds: [],
          lastDeltaCount: 0,
          deltaStepTrace: [],
          deltaDebugPaused: false,
          simLoadPct: 0,
          packedPinStates: null,
          analogResult: null,
          nextInstanceIndex: 1,
          simEpoch: state.simEpoch + 1,
        }));
        useCircuitStore.temporal.getState().clear();
      },
    }),
    {
      limit: 50,
      partialize: (state) => ({
        nodes: state.nodes.map((n) => ({
          ...n,
          state: undefined,
          busState: undefined,
          analogState: undefined,
        })),
        wires: state.wires.map((w) => ({
          ...w,
          value: undefined,
          busValue: undefined,
          voltage: undefined,
          current: undefined,
        })),
      }),
    },
  ),
);
