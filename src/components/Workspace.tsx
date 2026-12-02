import { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import type { SavedCircuit } from '../types/circuit';
import { processBridgeMessageEvent } from '../utils/appBridge';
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
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);
  const shortcutsModalOpen = useCircuitStore((s) => s.shortcutsModalOpen);
  const workspaceLayout = useCircuitStore((s) => s.workspaceLayout);
  const [quadLeftTab, setQuadLeftTab] = useState<'parts' | 'labs' | 'vault'>('parts');
  const setRightDockTab = useCircuitStore((s) => s.setRightDockTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setShortcutsModalOpen = useCircuitStore((s) => s.setShortcutsModalOpen);
  const setCommandPaletteOpen = useCircuitStore((s) => s.setCommandPaletteOpen);
  const loadCircuit = useCircuitStore((s) => s.loadCircuit);

  const [recoveryCandidate, setRecoveryCandidate] = useState<SavedCircuit | null>(null);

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
        {/* LEFT PANEL BY LAYOUT */}
        {workspaceLayout === '1' && (
          <Sidebar drawerWidthClass="w-[220px]" showAgentRailButton />
        )}
        {workspaceLayout === '2' && (
          <aside
            aria-label="AI Co-Pilot Left Studio"
            className="w-[340px] border-r border-outline bg-surface-container flex flex-col shrink-0 min-h-0"
          >
            <div className="h-8 px-3 border-b border-outline bg-surface flex items-center justify-between shrink-0">
              <span className="font-mono text-[10px] text-accent uppercase tracking-wider font-semibold">
                AI CO-PILOT STUDIO
              </span>
            </div>
            <ErrorBoundary panelName="AI CO-PILOT" className="flex-1 min-h-0 flex flex-col">
              <AgentMenu />
            </ErrorBoundary>
          </aside>
        )}
        {workspaceLayout === '4' && (
          <aside
            aria-label="Quad-Pane Parts and Vault Panel"
            className="w-[220px] border-r border-outline bg-surface-container flex flex-col shrink-0 min-h-0"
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
            <ErrorBoundary panelName="PARTS & VAULT PANEL" className="flex-1 min-h-0 flex flex-col">
              {quadLeftTab === 'parts' ? (
                <PartsLibraryView />
              ) : quadLeftTab === 'labs' ? (
                <LabsPresetsView />
              ) : (
                <VaultView />
              )}
            </ErrorBoundary>
          </aside>
        )}
        {workspaceLayout === '6' && (
          <aside
            aria-label="Logic-First Truth Table and K-Map Lab"
            className="w-[300px] border-r border-outline bg-surface-container flex flex-col shrink-0 min-h-0"
          >
            <ErrorBoundary panelName="LOGIC CONVERTER / K-MAP" className="flex-1 min-h-0 flex flex-col">
              <LogicConverter />
            </ErrorBoundary>
          </aside>
        )}
        {workspaceLayout === '7' && (
          <Sidebar drawerWidthClass="w-[200px]" showAgentRailButton={false} />
        )}

        {/* CENTER WORKBENCH BY LAYOUT */}
        {workspaceLayout === '1' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <ErrorBoundary panelName="SCHEMATIC CANVAS" className="flex-[3] min-h-[200px] flex flex-col">
              <Canvas />
            </ErrorBoundary>
            <div className="flex-[2] min-h-[180px] border-t border-outline grid grid-cols-1 lg:grid-cols-2 min-w-0 min-h-0 bg-surface-container">
              <ErrorBoundary
                panelName="8-CH LOGIC ANALYZER"
                className="flex flex-col min-w-0 min-h-0 border-b lg:border-b-0 lg:border-r border-outline"
              >
                <LogicAnalyzer embedded />
              </ErrorBoundary>
              <ErrorBoundary panelName="LOGIC CONVERTER & K-MAP" className="flex flex-col min-w-0 min-h-0">
                <LogicConverter />
              </ErrorBoundary>
            </div>
          </div>
        )}

        {(workspaceLayout === '2' ||
          workspaceLayout === '5' ||
          workspaceLayout === '6') && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <ErrorBoundary panelName="SCHEMATIC CANVAS" className="flex-1 min-h-0 flex flex-col">
              <Canvas />
            </ErrorBoundary>
          </div>
        )}

        {workspaceLayout === '3' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <ErrorBoundary panelName="SCHEMATIC CANVAS" className="flex-1 min-h-0 flex flex-col">
              <Canvas />
            </ErrorBoundary>
            <ErrorBoundary panelName="BOTTOM COMPONENT TRAY" className="shrink-0">
              <BottomPartsTray />
            </ErrorBoundary>
          </div>
        )}

        {workspaceLayout === '4' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <ErrorBoundary panelName="SCHEMATIC CANVAS" className="flex-[7] min-h-[200px] flex flex-col">
              <Canvas />
            </ErrorBoundary>
            <ErrorBoundary
              panelName="8-CH LOGIC ANALYZER"
              className="flex-[3] min-h-[160px] border-t border-outline flex flex-col min-h-0"
            >
              <LogicAnalyzer embedded />
            </ErrorBoundary>
          </div>
        )}

        {workspaceLayout === '7' && (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <ErrorBoundary panelName="SCHEMATIC CANVAS" className="flex-1 min-h-0 flex flex-col">
              <Canvas />
            </ErrorBoundary>
            <ErrorBoundary panelName="8-CH LOGIC ANALYZER" className="shrink-0">
              <LogicAnalyzer heightClass="h-[130px]" />
            </ErrorBoundary>
          </div>
        )}

        {/* RIGHT PANEL / SLIDE-OVER DRAWER BY LAYOUT */}
        {rightDockOpen && (
          <ErrorBoundary
            panelName="RIGHT WORKBENCH DOCK"
            className={
              workspaceLayout === '1' || workspaceLayout === '5'
                ? 'contents'
                : 'shrink-0 flex min-h-0'
            }
          >
            <Instruments />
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
