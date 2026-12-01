import { useCircuitStore } from '../store/useCircuitStore';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { Instruments } from './Instruments';

interface WorkspaceProps {
  onBackToLanding: () => void;
}

export function Workspace({ onBackToLanding }: WorkspaceProps) {
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);

  return (
    <div className="h-screen w-screen flex flex-col bg-surface text-on-surface overflow-hidden">
      <Toolbar onBackToLanding={onBackToLanding} />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar />
        <Canvas />
        {rightDockOpen && <Instruments />}
      </div>
    </div>
  );
}
