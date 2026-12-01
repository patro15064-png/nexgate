import { useEffect } from 'react';
import { useCircuitStore } from '../store/useCircuitStore';
import { processBridgeMessageEvent } from '../utils/appBridge';
import { buildSavedCircuitSnapshot } from '../utils/vaultStorage';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { Instruments } from './Instruments';
import { AgentMenu } from './AgentMenu';
import { ExportModal } from './ExportModal';

interface WorkspaceProps {
  onBackToLanding: () => void;
}

export function Workspace({ onBackToLanding }: WorkspaceProps) {
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const agentMenuOpen = useCircuitStore((s) => s.agentMenuOpen);
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);
  const setAgentMenuOpen = useCircuitStore((s) => s.setAgentMenuOpen);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAgentMenuOpen(!useCircuitStore.getState().agentMenuOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setAgentMenuOpen]);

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
        <Canvas />
        {rightDockOpen && <Instruments />}
        {agentMenuOpen && <AgentMenu />}
        {exportModalOpen && <ExportModal />}
      </div>
    </div>
  );
}
