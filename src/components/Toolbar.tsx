import { ArrowLeft, PanelLeft, PanelRight, Play, Pause, StepForward } from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';

interface ToolbarProps {
  onBackToLanding: () => void;
}

export function Toolbar({ onBackToLanding }: ToolbarProps) {
  const circuitName = useCircuitStore((s) => s.circuitName);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const setLeftDrawerOpen = useCircuitStore((s) => s.setLeftDrawerOpen);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setSimulationStatus = useCircuitStore((s) => s.setSimulationStatus);

  const isRunning = simulationStatus === 'running';

  return (
    <header className="h-12 border-b border-outline bg-surface-container px-3 flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-2">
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

        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-outline">
          <span className="font-mono text-mono-sm text-on-surface">{circuitName}</span>
          <span className="font-mono text-mono-sm text-on-surface-variant border border-outline px-1.5 py-0.5 rounded-sm">
            PHASE 0 SHELL
          </span>
        </div>
      </div>

      {/* Simulation Controls Shell */}
      <div className="flex items-center gap-1.5">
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
          disabled
          title="Single-step simulation activates in Phase 2"
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface-variant opacity-50 cursor-not-allowed"
        >
          <StepForward className="w-3.5 h-3.5" />
          <span className="hidden md:inline">STEP</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <span className="hidden md:inline-block font-mono text-mono-sm text-on-surface-variant tabular-nums">
          SIM: {simulationStatus.toUpperCase()}
        </span>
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
