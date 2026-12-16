import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  FlaskConical,
  Grid,
  RotateCcw,
  X,
} from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import type { BottomDockTab, SavedCircuit } from '../types/circuit';
import { processBridgeMessageEvent } from '../utils/appBridge';
import {
  DEFAULT_PANEL_SIZES,
  clampPanelValue,
  loadPanelSizes,
  savePanelSizes,
  type PanelSizes,
} from '../utils/panelSizePrefs';
import {
  buildSavedCircuitSnapshot,
  clearCrashRecoverySnapshot,
  loadCrashRecoverySnapshot,
  saveCrashRecoverySnapshot,
} from '../utils/vaultStorage';
import { VIEW_MODES } from '../utils/viewModePrefs';
import { Canvas } from './Canvas';
import { CommandPalette } from './CommandPalette';
import { ErrorBoundary } from './ErrorBoundary';
import { ExportModal } from './ExportModal';
import { LiveHdlPanel } from './LiveHdlPanel';
import { LogicAnalyzer } from './LogicAnalyzer';
import { LogicConverter } from './LogicConverter';
import { MemoryEditor } from './MemoryEditor';
import { ResizeHandle } from './ResizeHandle';
import { RightStudioInspector } from './RightStudioInspector';
import { ShortcutsModal } from './ShortcutsModal';
import { Sidebar } from './Sidebar';
import { TestbenchModal } from './TestbenchModal';
import { Toolbar } from './Toolbar';

interface WorkspaceProps {
  onBackToLanding: () => void;
}

const BOTTOM_WORKBENCH_TABS: ReadonlyArray<{
  id: BottomDockTab;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'analyzer', label: '8-CH MIXED-SIGNAL SCOPE', icon: Activity },
  { id: 'converter', label: 'TRUTH TABLE / K-MAP', icon: Grid },
  { id: 'memory', label: 'HEX RAM/ROM', icon: Cpu },
  { id: 'testbench', label: 'TEST VECTORS', icon: FlaskConical },
  { id: 'hdl', label: 'HDL', icon: Code2 },
];

export function Workspace({ onBackToLanding }: WorkspaceProps) {
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);
  const shortcutsModalOpen = useCircuitStore((s) => s.shortcutsModalOpen);
  const bottomDockTab = useCircuitStore((s) => s.bottomDockTab);
  const bottomBenchCollapsed = useCircuitStore((s) => s.bottomBenchCollapsed);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const clockHz = useCircuitStore((s) => s.clockHz);
  const nodes = useCircuitStore((s) => s.nodes);

  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setRightStudioTab = useCircuitStore((s) => s.setRightStudioTab);
  const setShortcutsModalOpen = useCircuitStore((s) => s.setShortcutsModalOpen);
  const setCommandPaletteOpen = useCircuitStore((s) => s.setCommandPaletteOpen);
  const setViewMode = useCircuitStore((s) => s.setViewMode);
  const setBottomDockTab = useCircuitStore((s) => s.setBottomDockTab);
  const setBottomBenchCollapsed = useCircuitStore((s) => s.setBottomBenchCollapsed);
  const loadCircuit = useCircuitStore((s) => s.loadCircuit);

  const [recoveryCandidate, setRecoveryCandidate] = useState<SavedCircuit | null>(null);
  const [panelSizes, setPanelSizes] = useState<PanelSizes>(() => loadPanelSizes());
  const dragStartNumRef = useRef(0);

  const updatePanelSize = useCallback(
    <K extends keyof PanelSizes>(key: K, value: PanelSizes[K]) => {
      setPanelSizes((prev) => {
        if (prev[key] === value) return prev;
        const next = { ...prev, [key]: value };
        savePanelSizes(next);
        return next;
      });
    },
    [],
  );

  // Check for crash-recovery autosave if workspace opens with an empty canvas
  useEffect(() => {
    let active = true;
    void loadCrashRecoverySnapshot().then((snapshot) => {
      if (!active || !snapshot || snapshot.nodes.length === 0) return;
      if (useCircuitStore.getState().nodes.length === 0) {
        setRecoveryCandidate(snapshot);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 15-second IndexedDB crash auto-recovery snapshot loop
  useEffect(() => {
    const timer = window.setInterval(() => {
      const st = useCircuitStore.getState();
      if (st.nodes.length === 0) return;
      const snapshot = buildSavedCircuitSnapshot(
        st.circuitName,
        st.nodes,
        st.wires,
        st.activeCircuitId ?? undefined,
        st.activeCreatedAt ?? undefined,
      );
      void saveCrashRecoverySnapshot(snapshot);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  // Global keyboard shortcuts: Alt+1..5 View Modes, Ctrl/Cmd+K Palette, ? Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const matchedMode = VIEW_MODES.find((m) => m.keyDigit === e.key);
        if (matchedMode) {
          e.preventDefault();
          setViewMode(matchedMode.id);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const st = useCircuitStore.getState();
        if (e.shiftKey) {
          if (st.rightDockOpen && st.rightStudioTab === 'agent') {
            setRightDockOpen(false);
          } else {
            setRightStudioTab('agent');
          }
        } else {
          setCommandPaletteOpen(!st.commandPaletteOpen);
        }
        return;
      }

      const target = e.target;
      const isEditable =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (!isEditable && e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShortcutsModalOpen(!useCircuitStore.getState().shortcutsModalOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    setViewMode,
    setRightStudioTab,
    setRightDockOpen,
    setShortcutsModalOpen,
    setCommandPaletteOpen,
  ]);

  // Origin-checked & Zod-validated postMessage bridge
  useEffect(() => {
    const runtimeOrigins = new Set<string>();
    if (window.location.origin && window.location.origin !== 'null') {
      runtimeOrigins.add(window.location.origin);
    }

    const onMessage = (event: MessageEvent) => {
      const targetSource =
        event.source && typeof (event.source as Window).postMessage === 'function'
          ? (event.source as Window)
          : null;

      processBridgeMessageEvent(
        {
          origin: event.origin,
          data: event.data,
          source: targetSource,
        },
        {
          onLoadCircuit: (circuit) => {
            useCircuitStore.getState().loadCircuit(circuit);
          },
          getCurrentSnapshot: () => {
            const st = useCircuitStore.getState();
            return buildSavedCircuitSnapshot(
              st.circuitName,
              st.nodes,
              st.wires,
              st.activeCircuitId ?? undefined,
              st.activeCreatedAt ?? undefined,
            );
          },
        },
        runtimeOrigins,
      );
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const probeCount = nodes.filter((n) => n.type === 'PROBE' || n.type === 'CLK').length;
  const bottomHeightPx = clampPanelValue(panelSizes.benchBottomHeight, 220, 420);

  return (
    <div className="h-screen w-screen flex flex-col bg-surface text-on-surface overflow-hidden">
      {/* Zone 1: Top Command Bar (40px) */}
      <Toolbar onBackToLanding={onBackToLanding} />

      {recoveryCandidate && (
        <div className="px-3 py-1 bg-surface-elevated border-b border-primary flex items-center justify-between gap-2 font-mono text-[11px] shrink-0">
          <span className="text-on-surface truncate">
            CRASH RECOVERY SNAPSHOT FOUND:{' '}
            <strong className="text-accent">{recoveryCandidate.name}</strong> (
            {recoveryCandidate.nodes.length}N • {recoveryCandidate.wires.length}W)
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                loadCircuit(recoveryCandidate);
                setRecoveryCandidate(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-primary-strong border border-primary rounded-sm text-on-surface font-semibold hover:bg-primary hover:text-on-primary transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>RESTORE</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoveryCandidate(null);
                void clearCrashRecoverySnapshot();
              }}
              title="Dismiss recovery snapshot"
              className="inline-flex items-center justify-center w-6 h-6 bg-surface border border-outline rounded-sm text-on-surface-variant hover:text-on-surface"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Main Single-Screen Cockpit Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Zone 2: Left Vault (Collapsible 240px + 44px Activity Rail) */}
        <Sidebar
          drawerWidth={panelSizes.leftDrawerWidth}
          showAgentRailButton
        />
        {leftDrawerOpen && (
          <ResizeHandle
            orientation="vertical"
            label="Resize Left Vault"
            onDragStart={() => {
              dragStartNumRef.current = panelSizes.leftDrawerWidth;
            }}
            onDrag={(deltaPx) =>
              updatePanelSize(
                'leftDrawerWidth',
                clampPanelValue(dragStartNumRef.current + deltaPx, 180, 420),
              )
            }
            onReset={() =>
              updatePanelSize('leftDrawerWidth', DEFAULT_PANEL_SIZES.leftDrawerWidth)
            }
          />
        )}

        {/* Zone 3 + Zone 4 Center Column: Schematic Canvas + Bottom Workbench Dock */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-[160px] flex flex-col min-w-0 overflow-hidden">
            <ErrorBoundary panelName="SCHEMATIC CANVAS">
              <Canvas />
            </ErrorBoundary>
          </div>

          <ResizeHandle
            orientation="horizontal"
            label="Resize Bottom Workbench Dock"
            onDragStart={() => {
              if (bottomBenchCollapsed) setBottomBenchCollapsed(false);
              dragStartNumRef.current = bottomBenchCollapsed ? 220 : bottomHeightPx;
            }}
            onDrag={(deltaPx) =>
              updatePanelSize(
                'benchBottomHeight',
                clampPanelValue(dragStartNumRef.current - deltaPx, 220, 420),
              )
            }
            onReset={() => {
              setBottomBenchCollapsed(false);
              updatePanelSize('benchBottomHeight', 280);
            }}
          />

          {/* Zone 4: Bottom Workbench Dock (220px-420px or 32px Collapsed Strip) */}
          <section
            aria-label="Bottom Workbench Dock"
            style={{
              height: bottomBenchCollapsed ? 32 : bottomHeightPx,
            }}
            className="shrink-0 flex flex-col min-w-0 overflow-hidden bg-surface-container border-t border-outline transition-[height] duration-150 ease-out"
          >
            {/* 32px Tab Strip & Live Sparkline Telemetry */}
            <div className="h-8 px-2 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
              <div className="flex items-center gap-1 shrink-0">
                {BOTTOM_WORKBENCH_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = !bottomBenchCollapsed && bottomDockTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBottomDockTab(tab.id)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-sm font-mono text-[10px] uppercase tracking-wider transition-colors ${
                        active
                          ? 'bg-surface-elevated border border-primary text-accent font-semibold'
                          : 'border border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden md:inline font-mono text-[10px] text-on-surface-variant tabular-nums">
                  {simulationStatus === 'running'
                    ? `LIVE ${clockHz >= 1000 ? '1 kHz' : `${clockHz} Hz`} • ${probeCount} SIG`
                    : `${probeCount} PROBES READY`}
                </span>
                <button
                  type="button"
                  onClick={() => setBottomBenchCollapsed(!bottomBenchCollapsed)}
                  title={
                    bottomBenchCollapsed
                      ? 'Expand Bottom Workbench'
                      : 'Collapse to 32px Tab Strip'
                  }
                  aria-expanded={!bottomBenchCollapsed}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container border border-outline rounded-sm font-mono text-[9px] text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
                >
                  {bottomBenchCollapsed ? (
                    <>
                      <ChevronUp className="w-3 h-3" />
                      <span>EXPAND</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3 h-3" />
                      <span>COLLAPSE</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {!bottomBenchCollapsed && (
              <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
                {bottomDockTab === 'analyzer' && (
                  <ErrorBoundary panelName="8-CH MIXED-SIGNAL SCOPE">
                    <LogicAnalyzer embedded />
                  </ErrorBoundary>
                )}
                {bottomDockTab === 'converter' && (
                  <ErrorBoundary panelName="TRUTH TABLE / K-MAP">
                    <LogicConverter />
                  </ErrorBoundary>
                )}
                {bottomDockTab === 'memory' && (
                  <ErrorBoundary panelName="HEX RAM/ROM EDITOR">
                    <MemoryEditor embedded />
                  </ErrorBoundary>
                )}
                {bottomDockTab === 'testbench' && (
                  <ErrorBoundary panelName="TEST VECTOR RUNNER">
                    <TestbenchModal embedded />
                  </ErrorBoundary>
                )}
                {bottomDockTab === 'hdl' && (
                  <ErrorBoundary panelName="LIVE HDL PREVIEW">
                    <LiveHdlPanel />
                  </ErrorBoundary>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Zone 5 (Right Rail of 4-Zone Cockpit): Right Studio Inspector (300px, collapsible) */}
        {rightDockOpen && (
          <ErrorBoundary panelName="RIGHT STUDIO INSPECTOR" className="shrink-0">
            <RightStudioInspector
              widthPx={clampPanelValue(panelSizes.rightDockWidth, 240, 520)}
              onResizeWidth={(nextW) => updatePanelSize('rightDockWidth', nextW)}
              onResetWidth={() =>
                updatePanelSize('rightDockWidth', DEFAULT_PANEL_SIZES.rightDockWidth)
              }
            />
          </ErrorBoundary>
        )}

        <CommandPalette />
        {exportModalOpen && <ExportModal />}
        {shortcutsModalOpen && <ShortcutsModal />}
      </div>
    </div>
  );
}
