import { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { hasAnyStoredKey } from '../agent/keyVault';
import { useCircuitStore } from '../store/useCircuitStore';
import { AgentMenu } from './AgentMenu';
import { LogicAnalyzer } from './LogicAnalyzer';
import { LogicConverter } from './LogicConverter';

export function Instruments() {
  const rightDockTab = useCircuitStore((s) => s.rightDockTab);
  const setRightDockTab = useCircuitStore((s) => s.setRightDockTab);
  const workspaceBlueprint = useCircuitStore((s) => s.workspaceBlueprint);
  const [expanded, setExpanded] = useState(false);
  const hasKey = hasAnyStoredKey();
  const isBlueprintB = workspaceBlueprint === 'B';
  const activeTab = !isBlueprintB && rightDockTab === 'analyzer' ? 'converter' : rightDockTab;

  return (
    <aside
      aria-label="Right Workbench Dock"
      className={`${
        expanded ? 'w-[440px]' : 'w-80'
      } border-l border-outline bg-surface-container flex flex-col shrink-0 transition-[width] duration-150 min-h-0`}
    >
      {/* Top-Level Dock Tabs + Compact/Expand Toggle */}
      <div className="border-b border-outline bg-surface flex items-stretch justify-between shrink-0">
        <div className={`flex-1 grid ${isBlueprintB ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {isBlueprintB && (
            <button
              type="button"
              onClick={() => setRightDockTab('analyzer')}
              className={`py-2 px-1.5 font-mono text-[10px] uppercase tracking-wider border-r border-outline border-b-2 transition-colors truncate ${
                activeTab === 'analyzer'
                  ? 'bg-surface-container text-accent font-semibold border-b-primary'
                  : 'text-on-surface-variant border-b-transparent hover:text-on-surface hover:bg-surface-elevated'
              }`}
            >
              8-CH ANALYZER
            </button>
          )}
          <button
            type="button"
            onClick={() => setRightDockTab('converter')}
            className={`py-2 px-2 font-mono text-[10px] uppercase tracking-wider border-r border-outline border-b-2 transition-colors truncate ${
              activeTab === 'converter'
                ? 'bg-surface-container text-accent font-semibold border-b-primary'
                : 'text-on-surface-variant border-b-transparent hover:text-on-surface hover:bg-surface-elevated'
            }`}
          >
            {isBlueprintB ? 'K-MAP / CONV' : 'LOGIC CONV / KMAP'}
          </button>
          <button
            type="button"
            onClick={() => setRightDockTab('agent')}
            className={`py-2 px-2 font-mono text-[10px] uppercase tracking-wider border-r border-outline border-b-2 inline-flex items-center justify-center gap-1.5 transition-colors truncate ${
              activeTab === 'agent'
                ? 'bg-surface-container text-accent font-semibold border-b-primary'
                : 'text-on-surface-variant border-b-transparent hover:text-on-surface hover:bg-surface-elevated'
            }`}
          >
            <span>{isBlueprintB ? 'AI CHAT' : 'AI AGENT'}</span>
            {hasKey && (
              <span
                className="w-1.5 h-1.5 bg-primary rounded-[1px] shrink-0"
                title="BYOK key connected"
              />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          title={expanded ? 'Compact Right Dock (320px)' : 'Expand Right Dock (440px)'}
          aria-label={expanded ? 'Compact Right Dock' : 'Expand Right Dock'}
          className="w-8 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated transition-colors shrink-0"
        >
          {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {activeTab === 'analyzer' ? (
        <LogicAnalyzer embedded />
      ) : activeTab === 'converter' ? (
        <LogicConverter />
      ) : (
        <AgentMenu />
      )}
    </aside>
  );
}
