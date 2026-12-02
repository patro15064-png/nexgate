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
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { LogicAnalyzer } from './LogicAnalyzer';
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
  const workspaceBlueprint = useCircuitStore((s) => s.workspaceBlueprint);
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
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <ErrorBoundary panelName="SCHEMATIC CANVAS" className="flex-1 min-h-0">
            <Canvas />
          </ErrorBoundary>
          {workspaceBlueprint === 'A' && (
            <ErrorBoundary panelName="8-CH LOGIC ANALYZER" className="h-[156px] shrink-0">
              <LogicAnalyzer />
            </ErrorBoundary>
          )}
        </div>
        {rightDockOpen && (
          <ErrorBoundary panelName="RIGHT WORKBENCH DOCK" className="shrink-0">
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
