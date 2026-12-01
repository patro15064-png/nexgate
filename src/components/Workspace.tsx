import { useEffect } from 'react';
import { useCircuitStore } from '../store/useCircuitStore';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { Instruments } from './Instruments';
import { AgentMenu } from './AgentMenu';

interface WorkspaceProps {
  onBackToLanding: () => void;
}

export function Workspace({ onBackToLanding }: WorkspaceProps) {
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const agentMenuOpen = useCircuitStore((s) => s.agentMenuOpen);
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

  return (
    <div className="h-screen w-screen flex flex-col bg-surface text-on-surface overflow-hidden">
      <Toolbar onBackToLanding={onBackToLanding} />

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <Sidebar />
        <Canvas />
        {rightDockOpen && <Instruments />}
        {agentMenuOpen && <AgentMenu />}
      </div>
    </div>
  );
}
