import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, X } from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import type { SavedCircuit } from '../types/circuit';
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
import { Toolbar } from './Toolbar';
import {
  LabsPresetsView,
  PartsLibraryView,
  Sidebar,
  VaultView,
} from './Sidebar';
import { Canvas } from './Canvas';
import { LogicAnalyzer } from './LogicAnalyzer';
import { LogicConverter } from './LogicConverter';
import { AgentMenu } from './AgentMenu';
import { BottomPartsTray } from './BottomPartsTray';
import { Instruments } from './Instruments';
import { ResizeHandle } from './ResizeHandle';
import { ExportModal } from './ExportModal';
import { ShortcutsModal } from './ShortcutsModal';
import { CommandPalette } from './CommandPalette';
import { MemoryEditor } from './MemoryEditor';
import { TestbenchModal } from './TestbenchModal';
import { ErrorBoundary } from './ErrorBoundary';

interface WorkspaceProps {
  onBackToLanding: () => void;
}

export function Workspace({ onBackToLanding }: WorkspaceProps) {
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);
  const bottomAnalyzerOpen = useCircuitStore((s) => s.bottomAnalyzerOpen);
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);
  const shortcutsModalOpen = useCircuitStore((s) => s.shortcutsModalOpen);
  const workspaceLayout = useCircuitStore((s) => s.workspaceLayout);
  const setRightDockTab = useCircuitStore((s) => s.setRightDockTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setShortcutsModalOpen = useCircuitStore((s) => s.setShortcutsModalOpen);
  const setCommandPaletteOpen = useCircuitStore((s) => s.setCommandPaletteOpen);
  const loadCircuit = useCircuitStore((s) => s.loadCircuit);

  const [quadLeftTab, setQuadLeftTab] = useState<'parts' | 'labs' | 'vault'>('parts');
  const [recoveryCandidate, setRecoveryCandidate] = useState<SavedCircuit | null>(null);
  const [panelSizes, setPanelSizes] = useState<PanelSizes>(() => loadPanelSizes());
  const [benchCollapsed, setBenchCollapsed] = useState(false);

  // Refs for jitter-free delta drag calculations
  const dragStartNumRef = useRef(0);
  const benchSplitContainerRef = useRef<HTMLDivElement | null>(null);
  const benchSplitWidthRef = useRef(800);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const st = useCircuitStore.getState();
        if (e.shiftKey) {
          if (st.rightDockOpen && st.rightDockTab === 'agent') {
            setRightDockOpen(false);
          } else {
            setRightDockTab('agent');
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
  }, [setRightDockTab, setRightDockOpen, setShortcutsModalOpen, setCommandPaletteOpen]);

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

  return (
    <div className="h-screen w-screen flex flex-col bg-surface text-on-surface overflow-hidden">
      <Toolbar onBackToLanding={onBackToLanding} />

      {recoveryCandidate && (
        <div className="px-3 py-1.5 bg-surface-elevated border-b border-primary flex items-center justify-between gap-2 font-mono text-[11px] shrink-0">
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

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* LEFT PANEL BY LAYOUT + DRAG RESIZE HANDLE */}
        {workspaceLayout === '1' && (
          <>
            <Sidebar
              drawerWidth={panelSizes.leftDrawerWidth}
              showAgentRailButton
            />
            {leftDrawerOpen && (
              <ResizeHandle
                orientation="vertical"
                label="Resize Parts Sidebar"
                onDragStart={() => {
                  dragStartNumRef.current = panelSizes.leftDrawerWidth;
                }}
                onDrag={(deltaPx) =>
                  updatePanelSize(
                    'leftDrawerWidth',
                    clampPanelValue(dragStartNumRef.current + deltaPx, 160, 520),
                  )
                }
                onReset={() =>
                  updatePanelSize('leftDrawerWidth', DEFAULT_PANEL_SIZES.leftDrawerWidth)
                }
              />
            )}
          </>
        )}

        {workspaceLayout === '2' && (
          <>
            <aside
              aria-label="AI Co-Pilot Left Studio"
              style={{ width: panelSizes.copilotLeftWidth }}
              className="bg-surface-container flex flex-col shrink-0 min-h-0"
            >
              <div className="h-8 px-3 border-b border-outline bg-surface flex items-center justify-between shrink-0">
                <span className="font-mono text-[10px] text-accent uppercase tracking-wider font-semibold">
                  AI CO-PILOT STUDIO
                </span>
              </div>
              <ErrorBoundary panelName="AI CO-PILOT">
                <AgentMenu />
              </ErrorBoundary>
            </aside>
            <ResizeHandle
              orientation="vertical"
              label="Resize Left AI Co-Pilot Panel"
              onDragStart={() => {
                dragStartNumRef.current = panelSizes.copilotLeftWidth;
              }}
              onDrag={(deltaPx) =>
                updatePanelSize(
                  'copilotLeftWidth',
                  clampPanelValue(dragStartNumRef.current + deltaPx, 220, 580),
                )
              }
              onReset={() =>
                updatePanelSize('copilotLeftWidth', DEFAULT_PANEL_SIZES.copilotLeftWidth)
              }
            />
          </>
        )}

        {workspaceLayout === '4' && (
          <>
            <aside
              aria-label="Quad-Pane Parts and Vault Panel"
              style={{ width: panelSizes.leftDrawerWidth }}
              className="bg-surface-container flex flex-col shrink-0 min-h-0"
            >
              <div className="border-b border-outline bg-surface grid grid-cols-3 shrink-0">
                {(
                  [
                    { id: 'parts', label: 'PARTS' },
                    { id: 'labs', label: 'LABS' },
                    { id: 'vault', label: 'VAULT' },
                  ] as const
                ).map((tab, idx) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setQuadLeftTab(tab.id)}
                    className={`py-2 px-1 font-mono text-[10px] uppercase tracking-wider border-b-2 transition-colors ${
                      idx > 0 ? 'border-l border-outline' : ''
                    } ${
                      quadLeftTab === tab.id
                        ? 'bg-surface-container text-accent font-semibold border-b-primary'
                        : 'text-on-surface-variant border-b-transparent hover:text-on-surface hover:bg-surface-elevated'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <ErrorBoundary panelName="PARTS & VAULT PANEL">
                {quadLeftTab === 'parts' ? (
                  <PartsLibraryView />
                ) : quadLeftTab === 'labs' ? (
                  <LabsPresetsView />
                ) : (
                  <VaultView />
                )}
              </ErrorBoundary>
            </aside>
            <ResizeHandle
              orientation="vertical"
              label="Resize Quad-Pane Left Panel"
              onDragStart={() => {
                dragStartNumRef.current = panelSizes.leftDrawerWidth;
              }}
              onDrag={(deltaPx) =>
                updatePanelSize(
                  'leftDrawerWidth',
                  clampPanelValue(dragStartNumRef.current + deltaPx, 160, 520),
                )
              }
              onReset={() =>
                updatePanelSize('leftDrawerWidth', DEFAULT_PANEL_SIZES.leftDrawerWidth)
              }
            />
          </>
        )}

        {workspaceLayout === '6' && (
          <>
            <aside
              aria-label="Logic-First Truth Table and K-Map Lab"
              style={{ width: panelSizes.logicLeftWidth }}
              className="bg-surface-container flex flex-col shrink-0 min-h-0"
            >
              <ErrorBoundary panelName="LOGIC CONVERTER / K-MAP">
                <LogicConverter />
              </ErrorBoundary>
            </aside>
            <ResizeHandle
              orientation="vertical"
              label="Resize Left Logic Converter"
              onDragStart={() => {
                dragStartNumRef.current = panelSizes.logicLeftWidth;
              }}
              onDrag={(deltaPx) =>
                updatePanelSize(
                  'logicLeftWidth',
                  clampPanelValue(dragStartNumRef.current + deltaPx, 220, 560),
                )
              }
              onReset={() =>
                updatePanelSize('logicLeftWidth', DEFAULT_PANEL_SIZES.logicLeftWidth)
              }
            />
          </>
        )}

        {workspaceLayout === '7' && (
          <>
            <Sidebar
              drawerWidth={panelSizes.leftDrawerWidth}
              showAgentRailButton={false}
            />
            {leftDrawerOpen && (
              <ResizeHandle
                orientation="vertical"
                label="Resize Parts Sidebar"
                onDragStart={() => {
                  dragStartNumRef.current = panelSizes.leftDrawerWidth;
                }}
                onDrag={(deltaPx) =>
                  updatePanelSize(
                    'leftDrawerWidth',
                    clampPanelValue(dragStartNumRef.current + deltaPx, 160, 520),
                  )
                }
                onReset={() =>
                  updatePanelSize('leftDrawerWidth', DEFAULT_PANEL_SIZES.leftDrawerWidth)
                }
              />
            )}
          </>
        )}

        {/* CENTER WORKBENCH BY LAYOUT */}
        {workspaceLayout === '1' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-[160px] flex flex-col min-w-0 overflow-hidden">
              <ErrorBoundary panelName="SCHEMATIC CANVAS">
                <Canvas />
              </ErrorBoundary>
            </div>

            <ResizeHandle
              orientation="horizontal"
              label="Resize Bottom Workbench Split"
              onDragStart={() => {
                if (benchCollapsed) setBenchCollapsed(false);
                dragStartNumRef.current = benchCollapsed
                  ? 110
                  : panelSizes.benchBottomHeight;
              }}
              onDrag={(deltaPx) =>
                updatePanelSize(
                  'benchBottomHeight',
                  clampPanelValue(dragStartNumRef.current - deltaPx, 110, 560),
                )
              }
              onReset={() => {
                setBenchCollapsed(false);
                updatePanelSize('benchBottomHeight', DEFAULT_PANEL_SIZES.benchBottomHeight);
              }}
            />

            <div
              style={{
                height: benchCollapsed ? 26 : panelSizes.benchBottomHeight,
              }}
              className="shrink-0 flex flex-col min-w-0 overflow-hidden bg-surface-container"
            >
              <div className="h-[26px] px-2.5 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0 select-none">
                <span className="font-mono text-[10px] text-on-surface-variant uppercase tracking-wider truncate">
                  INSTRUMENT BENCH &bull;{' '}
                  <span className="text-accent">8-CH ANALYZER | LOGIC CONVERTER</span>
                </span>
                <button
                  type="button"
                  onClick={() => setBenchCollapsed((prev) => !prev)}
                  title={benchCollapsed ? 'Expand Instrument Bench' : 'Minimize Instrument Bench'}
                  aria-expanded={!benchCollapsed}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm font-mono text-[9px] text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
                >
                  {benchCollapsed ? (
                    <>
                      <ChevronUp className="w-3 h-3" />
                      <span>SHOW BENCH</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3 h-3" />
                      <span>MINIMIZE</span>
                    </>
                  )}
                </button>
              </div>

              {!benchCollapsed && (
                <div
                  ref={benchSplitContainerRef}
                  className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-0 overflow-hidden"
                >
                  <div
                    style={{ flexBasis: `${panelSizes.bottomSplitPct}%` }}
                    className="flex flex-col min-w-0 min-h-0 overflow-hidden lg:shrink-0 lg:grow-0"
                  >
                    <ErrorBoundary panelName="8-CH LOGIC ANALYZER">
                      <LogicAnalyzer embedded />
                    </ErrorBoundary>
                  </div>

                  <div className="hidden lg:flex shrink-0">
                    <ResizeHandle
                      orientation="vertical"
                      label="Resize Analyzer / Logic Converter Width"
                      onDragStart={() => {
                        dragStartNumRef.current = panelSizes.bottomSplitPct;
                        benchSplitWidthRef.current =
                          benchSplitContainerRef.current?.clientWidth || 800;
                      }}
                      onDrag={(deltaPx) => {
                        const totalW = Math.max(320, benchSplitWidthRef.current);
                        const deltaPct = (deltaPx / totalW) * 100;
                        updatePanelSize(
                          'bottomSplitPct',
                          clampPanelValue(dragStartNumRef.current + deltaPct, 22, 78),
                        );
                      }}
                      onReset={() =>
                        updatePanelSize('bottomSplitPct', DEFAULT_PANEL_SIZES.bottomSplitPct)
                      }
                    />
                  </div>

                  <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden border-t lg:border-t-0 border-outline">
                    <ErrorBoundary panelName="LOGIC CONVERTER & K-MAP">
                      <LogicConverter />
                    </ErrorBoundary>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {(workspaceLayout === '2' ||
          workspaceLayout === '5' ||
          workspaceLayout === '6') && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <ErrorBoundary panelName="SCHEMATIC CANVAS">
              <Canvas />
            </ErrorBoundary>
          </div>
        )}

        {workspaceLayout === '3' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-[160px] flex flex-col min-w-0 overflow-hidden">
              <ErrorBoundary panelName="SCHEMATIC CANVAS">
                <Canvas />
              </ErrorBoundary>
            </div>
            <ResizeHandle
              orientation="horizontal"
              label="Resize Bottom Component Tray"
              onDragStart={() => {
                dragStartNumRef.current = panelSizes.trayBottomHeight;
              }}
              onDrag={(deltaPx) =>
                updatePanelSize(
                  'trayBottomHeight',
                  clampPanelValue(dragStartNumRef.current - deltaPx, 84, 320),
                )
              }
              onReset={() =>
                updatePanelSize('trayBottomHeight', DEFAULT_PANEL_SIZES.trayBottomHeight)
              }
            />
            <ErrorBoundary panelName="BOTTOM COMPONENT TRAY">
              <BottomPartsTray height={panelSizes.trayBottomHeight} />
            </ErrorBoundary>
          </div>
        )}

        {workspaceLayout === '4' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-[160px] flex flex-col min-w-0 overflow-hidden">
              <ErrorBoundary panelName="SCHEMATIC CANVAS">
                <Canvas />
              </ErrorBoundary>
            </div>
            <ResizeHandle
              orientation="horizontal"
              label="Resize Bottom 8-CH Analyzer"
              onDragStart={() => {
                dragStartNumRef.current = panelSizes.analyzerBottomHeight;
              }}
              onDrag={(deltaPx) =>
                updatePanelSize(
                  'analyzerBottomHeight',
                  clampPanelValue(dragStartNumRef.current - deltaPx, 100, 520),
                )
              }
              onReset={() =>
                updatePanelSize(
                  'analyzerBottomHeight',
                  DEFAULT_PANEL_SIZES.analyzerBottomHeight,
                )
              }
            />
            <div
              style={{ height: panelSizes.analyzerBottomHeight }}
              className="shrink-0 flex flex-col min-w-0 overflow-hidden"
            >
              <ErrorBoundary panelName="8-CH LOGIC ANALYZER">
                <LogicAnalyzer embedded />
              </ErrorBoundary>
            </div>
          </div>
        )}

        {workspaceLayout === '7' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-[160px] flex flex-col min-w-0 overflow-hidden">
              <ErrorBoundary panelName="SCHEMATIC CANVAS">
                <Canvas />
              </ErrorBoundary>
            </div>
            {bottomAnalyzerOpen && (
              <ResizeHandle
                orientation="horizontal"
                label="Resize Bottom 8-CH Analyzer"
                onDragStart={() => {
                  dragStartNumRef.current = panelSizes.analyzerBottomHeight;
                }}
                onDrag={(deltaPx) =>
                  updatePanelSize(
                    'analyzerBottomHeight',
                    clampPanelValue(dragStartNumRef.current - deltaPx, 100, 520),
                  )
                }
                onReset={() =>
                  updatePanelSize(
                    'analyzerBottomHeight',
                    DEFAULT_PANEL_SIZES.analyzerBottomHeight,
                  )
                }
              />
            )}
            <ErrorBoundary panelName="8-CH LOGIC ANALYZER">
              <LogicAnalyzer heightPx={panelSizes.analyzerBottomHeight} />
            </ErrorBoundary>
          </div>
        )}

        {/* RIGHT PANEL / SLIDE-OVER DRAWER BY LAYOUT */}
        {rightDockOpen && (
          <ErrorBoundary
            panelName="RIGHT WORKBENCH DOCK"
            className="shrink-0"
          >
            <Instruments
              widthPx={panelSizes.rightDockWidth}
              onResizeWidth={(nextW) => updatePanelSize('rightDockWidth', nextW)}
              onResetWidth={() =>
                updatePanelSize('rightDockWidth', DEFAULT_PANEL_SIZES.rightDockWidth)
              }
              rightSplitPct={panelSizes.rightSplitPct}
              onResizeSplit={(nextPct) => updatePanelSize('rightSplitPct', nextPct)}
              onResetSplit={() =>
                updatePanelSize('rightSplitPct', DEFAULT_PANEL_SIZES.rightSplitPct)
              }
            />
          </ErrorBoundary>
        )}

        <CommandPalette />
        <MemoryEditor />
        <TestbenchModal />
        {exportModalOpen && <ExportModal />}
        {shortcutsModalOpen && <ShortcutsModal />}
      </div>
    </div>
  );
}
