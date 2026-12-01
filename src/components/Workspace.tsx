import { useEffect } from 'react';
import { useCircuitStore } from '../store/useCircuitStore';
import { processBridgeMessageEvent } from '../utils/appBridge';
import { buildSavedCircuitSnapshot } from '../utils/vaultStorage';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { LogicAnalyzer } from './LogicAnalyzer';
import { Instruments } from './Instruments';
import { ExportModal } from './ExportModal';
import { ShortcutsModal } from './ShortcutsModal';

interface WorkspaceProps {
  onBackToLanding: () => void;
}

export function Workspace({ onBackToLanding }: WorkspaceProps) {
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);
  const shortcutsModalOpen = useCircuitStore((s) => s.shortcutsModalOpen);
  const setRightDockTab = useCircuitStore((s) => s.setRightDockTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setShortcutsModalOpen = useCircuitStore((s) => s.setShortcutsModalOpen);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const st = useCircuitStore.getState();
        if (st.rightDockOpen && st.rightDockTab === 'agent') {
          setRightDockOpen(false);
        } else {
          setRightDockTab('agent');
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
  }, [setRightDockTab, setRightDockOpen, setShortcutsModalOpen]);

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

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <Canvas />
          <LogicAnalyzer />
        </div>
        {rightDockOpen && <Instruments />}
        {exportModalOpen && <ExportModal />}
        {shortcutsModalOpen && <ShortcutsModal />}
      </div>
    </div>
  );
}
