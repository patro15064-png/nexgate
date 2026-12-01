import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Printer,
  Redo2,
  RotateCw,
  Save,
  StepForward,
  Terminal,
  Trash2,
  Undo2,
} from 'lucide-react';
import { hasAnyStoredKey } from '../agent/keyVault';
import { useCircuitStore } from '../store/useCircuitStore';
import {
  buildSavedCircuitSnapshot,
  saveVaultCircuit,
} from '../utils/vaultStorage';

interface ToolbarProps {
  onBackToLanding: () => void;
}

export function Toolbar({ onBackToLanding }: ToolbarProps) {
  const activeCircuitId = useCircuitStore((s) => s.activeCircuitId);
  const activeCreatedAt = useCircuitStore((s) => s.activeCreatedAt);
  const circuitName = useCircuitStore((s) => s.circuitName);
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const selectedNodeIds = useCircuitStore((s) => s.selectedNodeIds);
  const selectedWireId = useCircuitStore((s) => s.selectedWireId);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const clockHz = useCircuitStore((s) => s.clockHz);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const agentMenuOpen = useCircuitStore((s) => s.agentMenuOpen);
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);

  const setLeftDrawerOpen = useCircuitStore((s) => s.setLeftDrawerOpen);
  const setLeftDrawerTab = useCircuitStore((s) => s.setLeftDrawerTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setAgentMenuOpen = useCircuitStore((s) => s.setAgentMenuOpen);
  const setExportModalOpen = useCircuitStore((s) => s.setExportModalOpen);
  const setSimulationStatus = useCircuitStore((s) => s.setSimulationStatus);
  const setClockHz = useCircuitStore((s) => s.setClockHz);
  const setRequirePower = useCircuitStore((s) => s.setRequirePower);
  const stepSimulation = useCircuitStore((s) => s.stepSimulation);
  const evaluateSimulation = useCircuitStore((s) => s.evaluateSimulation);
  const rotateSelectedNodes = useCircuitStore((s) => s.rotateSelectedNodes);
  const deleteSelection = useCircuitStore((s) => s.deleteSelection);
  const setActiveCircuitMeta = useCircuitStore((s) => s.setActiveCircuitMeta);

  const [savedFlash, setSavedFlash] = useState(false);

  const isRunning = simulationStatus === 'running';
  const isOscillating = simulationStatus === 'oscillation';
  const hasNodeSelection = selectedNodeIds.length > 0;
  const hasAnySelection = hasNodeSelection || Boolean(selectedWireId);

  const handleUndo = () => {
    useCircuitStore.temporal.getState().undo();
    if (useCircuitStore.getState().simulationStatus !== 'idle') {
      evaluateSimulation();
    }
  };

  const handleRedo = () => {
    useCircuitStore.temporal.getState().redo();
    if (useCircuitStore.getState().simulationStatus !== 'idle') {
      evaluateSimulation();
    }
  };

  const handleQuickSave = async () => {
    const snapshot = buildSavedCircuitSnapshot(
      circuitName,
      nodes,
      wires,
      activeCircuitId ?? undefined,
      activeCreatedAt ?? undefined,
    );
    await saveVaultCircuit(snapshot);
    setActiveCircuitMeta(snapshot.id, snapshot.createdAt);
    setLeftDrawerOpen(true);
    setLeftDrawerTab('vault');
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1200);
  };

  return (
    <header className="h-12 border-b border-outline bg-surface-container px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onBackToLanding}
          title="Return to Landing Page"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-outline-strong transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>NEXGATE</span>
        </button>

        <button
          type="button"
          onClick={() => setLeftDrawerOpen(!leftDrawerOpen)}
          title="Toggle Component Drawer"
          aria-pressed={leftDrawerOpen}
          className="inline-flex items-center justify-center w-7 h-7 bg-surface border border-outline rounded-sm text-on-surface-variant hover:text-on-surface hover:border-outline-strong transition-colors"
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-outline">
          <span className="font-mono text-mono-sm text-on-surface max-w-[140px] truncate">
            {circuitName}
          </span>
          <span className="font-mono text-mono-sm text-accent border border-outline px-1.5 py-0.5 rounded-sm tabular-nums">
            {nodes.length}N • {wires.length}W
          </span>
        </div>
      </div>

      {/* Edit, Simulation & Clock Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleUndo}
          title="Undo (Ctrl+Z)"
          className="inline-flex items-center justify-center w-7 h-7 bg-surface border border-outline rounded-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          title="Redo (Ctrl+Y)"
          className="inline-flex items-center justify-center w-7 h-7 bg-surface border border-outline rounded-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={rotateSelectedNodes}
          disabled={!hasNodeSelection}
          title="Rotate Selected (R)"
          className="inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span className="hidden md:inline">ROTATE</span>
        </button>

        <button
          type="button"
          onClick={deleteSelection}
          disabled={!hasAnySelection}
          title="Delete Selected (Del)"
          className="inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span className="hidden md:inline">DELETE</span>
        </button>

        <div className="w-px h-5 bg-outline mx-1" />

        <button
          type="button"
          onClick={() => setSimulationStatus(isRunning ? 'paused' : 'running')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 border rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-colors ${
            isRunning
              ? 'bg-primary text-on-primary border-primary font-semibold'
              : 'bg-surface text-on-surface border-outline hover:bg-surface-elevated hover:border-primary'
          }`}
        >
          {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isRunning ? 'PAUSE' : 'RUN'}</span>
        </button>

        <button
          type="button"
          onClick={stepSimulation}
          title="Step Simulation (1 Tick)"
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <StepForward className="w-3.5 h-3.5" />
          <span className="hidden md:inline">STEP</span>
        </button>

        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-outline">
          <label
            htmlFor="clock-hz-slider"
            className="font-mono text-mono-sm text-on-surface-variant tabular-nums whitespace-nowrap"
          >
            CLK {clockHz.toFixed(1)}Hz
          </label>
          <input
            id="clock-hz-slider"
            type="range"
            min={0.5}
            max={20}
            step={0.5}
            value={clockHz}
            onChange={(e) => setClockHz(Number(e.target.value))}
            className="w-20 accent-[#A78BFA] cursor-pointer"
          />
        </div>
      </div>

      {/* Vault Quick Save, VCC/GND Enforcement, Oscillation Alert & Instruments Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        {isOscillating && (
          <div className="inline-flex items-center gap-1 px-2 py-1 border border-amber-500 bg-surface rounded-sm font-mono text-mono-sm text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>OSCILLATION DETECTED</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setRequirePower(!requirePower)}
          aria-pressed={requirePower}
          title="Toggle strict VCC (+5V) & GND (0V) power pin enforcement on 74xx DIP ICs"
          className={`hidden md:inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-mono text-mono-sm transition-colors ${
            requirePower
              ? 'bg-surface-elevated border-primary text-accent'
              : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <span>{requirePower ? 'VCC/GND: STRICT' : 'VCC/GND: AUTO'}</span>
        </button>

        <button
          type="button"
          onClick={() => setAgentMenuOpen(!agentMenuOpen)}
          aria-pressed={agentMenuOpen}
          title="OpenCode BYOK AI Circuit Agent (Ctrl+K)"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 border rounded-sm font-mono text-mono-sm transition-colors ${
            agentMenuOpen
              ? 'bg-primary text-on-primary border-primary font-semibold'
              : hasAnyStoredKey()
                ? 'bg-surface-elevated border-primary text-accent hover:bg-surface-container'
                : 'bg-surface border-outline text-on-surface hover:bg-surface-elevated hover:border-primary'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {hasAnyStoredKey() ? 'AI AGENT • READY' : 'AI AGENT'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setExportModalOpen(!exportModalOpen)}
          aria-pressed={exportModalOpen}
          title="Export PNG/SVG, Markdown Truth Table & Share Link"
          className={`inline-flex items-center gap-1 px-2.5 py-1 border rounded-sm font-mono text-mono-sm transition-colors ${
            exportModalOpen
              ? 'bg-primary text-on-primary border-primary font-semibold'
              : 'bg-surface border-outline text-on-surface hover:bg-surface-elevated hover:border-primary'
          }`}
        >
          <Printer className={`w-3.5 h-3.5 ${exportModalOpen ? 'text-on-primary' : 'text-accent'}`} />
          <span className="hidden sm:inline">EXPORT</span>
        </button>

        <button
          type="button"
          onClick={() => void handleQuickSave()}
          title="Save Circuit to Vault"
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Save className="w-3.5 h-3.5 text-accent" />
          <span>{savedFlash ? 'SAVED' : 'SAVE'}</span>
        </button>

        <button
          type="button"
          onClick={() => setRightDockOpen(!rightDockOpen)}
          title="Toggle Instruments Dock"
          aria-pressed={rightDockOpen}
          className="inline-flex items-center justify-center w-7 h-7 bg-surface border border-outline rounded-sm text-on-surface-variant hover:text-on-surface hover:border-outline-strong transition-colors"
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
