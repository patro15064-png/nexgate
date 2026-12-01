import { useCircuitStore } from '../store/useCircuitStore';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';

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

        {rightDockOpen && (
          <aside
            aria-label="Virtual Instruments Dock"
            className="w-72 border-l border-outline bg-surface-container flex flex-col shrink-0"
          >
            <div className="px-3 py-2.5 border-b border-outline flex items-center justify-between">
              <span className="font-mono text-mono-sm text-accent uppercase tracking-wider">
                INSTRUMENTS
              </span>
              <span className="font-mono text-mono-sm text-on-surface-variant">DOCK</span>
            </div>

            <div className="p-3 flex flex-col gap-3 font-mono text-mono-sm">
              <div className="border border-outline bg-surface p-3 rounded-sm">
                <div className="text-on-surface mb-1">8-CH LOGIC ANALYZER</div>
                <div className="text-on-surface-variant">Unlocks in Phase 4</div>
              </div>
              <div className="border border-outline bg-surface p-3 rounded-sm">
                <div className="text-on-surface mb-1">LOGIC CONVERTER</div>
                <div className="text-on-surface-variant">Unlocks in Phase 4</div>
              </div>
              <div className="border border-outline bg-surface p-3 rounded-sm">
                <div className="text-on-surface mb-1">BYOK AI CIRCUIT AGENT</div>
                <div className="text-on-surface-variant">Unlocks in Phase 5</div>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
