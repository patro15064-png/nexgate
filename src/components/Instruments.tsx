import { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { LogicAnalyzer } from './LogicAnalyzer';
import { LogicConverter } from './LogicConverter';

export function Instruments() {
  const [activeTab, setActiveTab] = useState<'analyzer' | 'converter'>('analyzer');
  const [expanded, setExpanded] = useState(false);

  return (
    <aside
      aria-label="Virtual Instruments Dock"
      className={`${
        expanded ? 'w-[440px]' : 'w-80'
      } border-l border-outline bg-surface-container flex flex-col shrink-0 transition-[width] duration-150`}
    >
      <div className="px-3 py-2 border-b border-outline flex items-center justify-between bg-surface">
        <span className="font-mono text-mono-sm text-accent uppercase tracking-wider">
          INSTRUMENTS
        </span>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          title={expanded ? 'Compact Instruments Dock' : 'Expand Instruments Dock'}
          className="inline-flex items-center justify-center w-6 h-6 bg-surface-container border border-outline rounded-sm text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
        >
          {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>

      {/* Instrument Tabs */}
      <div className="grid grid-cols-2 border-b border-outline bg-surface">
        <button
          type="button"
          onClick={() => setActiveTab('analyzer')}
          className={`py-2 font-mono text-mono-sm uppercase tracking-wider border-r border-outline transition-colors ${
            activeTab === 'analyzer'
              ? 'bg-surface-container text-accent font-semibold'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
          }`}
        >
          8-CH ANALYZER
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('converter')}
          className={`py-2 font-mono text-mono-sm uppercase tracking-wider transition-colors ${
            activeTab === 'converter'
              ? 'bg-surface-container text-accent font-semibold'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
          }`}
        >
          LOGIC CONV / KMAP
        </button>
      </div>

      {activeTab === 'analyzer' ? <LogicAnalyzer /> : <LogicConverter />}
    </aside>
  );
}
