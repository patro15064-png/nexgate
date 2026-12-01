import { useState, type DragEvent } from 'react';
import { COMPONENT_CATALOG, snapToGrid } from '../data/components';
import { useCircuitStore } from '../store/useCircuitStore';

export function Sidebar() {
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);
  const viewport = useCircuitStore((s) => s.viewport);
  const addNode = useCircuitStore((s) => s.addNode);
  const [query, setQuery] = useState('');

  if (!leftDrawerOpen) {
    return null;
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = COMPONENT_CATALOG.filter(
    (item) =>
      item.name.toLowerCase().includes(normalizedQuery) ||
      item.shortLabel.toLowerCase().includes(normalizedQuery) ||
      item.type.toLowerCase().includes(normalizedQuery),
  );

  const gates = filtered.filter((c) => c.category === 'gates');
  const ioBlocks = filtered.filter((c) => c.category === 'io');

  const handleDragStart = (event: DragEvent<HTMLButtonElement>, type: string) => {
    event.dataTransfer.setData('application/x-nexgate-component', type);
    event.dataTransfer.setData('text/plain', type);
    event.dataTransfer.effectAllowed = 'copy';
  };

  const handleQuickPlace = (type: string) => {
    const centerX = snapToGrid((280 - viewport.panX) / viewport.zoom);
    const centerY = snapToGrid((180 - viewport.panY) / viewport.zoom);
    addNode(type, centerX, centerY);
  };

  return (
    <aside
      aria-label="Component Drawer"
      className="w-60 border-r border-outline bg-surface-container flex flex-col shrink-0 select-none"
    >
      <div className="px-3 py-2.5 border-b border-outline flex items-center justify-between">
        <span className="font-mono text-mono-sm text-accent uppercase tracking-wider">
          COMPONENTS
        </span>
        <span className="font-mono text-mono-sm text-on-surface-variant">DRAG / CLICK</span>
      </div>

      <div className="p-2.5 border-b border-outline">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search gates & I/O..."
          aria-label="Search components"
          className="w-full px-2.5 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
        />
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-outline">
        {/* Logic Gates */}
        <div>
          <div className="px-3 py-2 bg-surface font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider">
            LOGIC GATES ({gates.length})
          </div>
          <div className="divide-y divide-outline">
            {gates.map((item) => (
              <button
                key={item.type}
                type="button"
                draggable
                onDragStart={(e) => handleDragStart(e, item.type)}
                onClick={() => handleQuickPlace(item.type)}
                title={`Drag onto canvas or click to place ${item.name}`}
                className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-surface-elevated transition-colors cursor-grab active:cursor-grabbing"
              >
                <span className="font-mono text-mono-sm text-on-surface">{item.name}</span>
                <span className="font-mono text-mono-sm text-accent">{item.shortLabel}</span>
              </button>
            ))}
          </div>
        </div>

        {/* I/O & Power */}
        <div>
          <div className="px-3 py-2 bg-surface font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider">
            I/O &amp; POWER ({ioBlocks.length})
          </div>
          <div className="divide-y divide-outline">
            {ioBlocks.map((item) => (
              <button
                key={item.type}
                type="button"
                draggable
                onDragStart={(e) => handleDragStart(e, item.type)}
                onClick={() => handleQuickPlace(item.type)}
                title={`Drag onto canvas or click to place ${item.name}`}
                className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-surface-elevated transition-colors cursor-grab active:cursor-grabbing"
              >
                <span className="font-mono text-mono-sm text-on-surface">{item.name}</span>
                <span className="font-mono text-mono-sm text-accent">{item.shortLabel}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Upcoming Phases Preview */}
        <div>
          <div className="px-3 py-2 bg-surface font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider">
            UPCOMING
          </div>
          <div className="px-3 py-2 flex items-center justify-between opacity-60">
            <span className="font-mono text-mono-sm text-on-surface-variant">74XX TTL ICS</span>
            <span className="font-mono text-mono-sm text-on-surface-variant">Phase 3</span>
          </div>
          <div className="px-3 py-2 flex items-center justify-between opacity-60 border-t border-outline">
            <span className="font-mono text-mono-sm text-on-surface-variant">SAVED VAULT</span>
            <span className="font-mono text-mono-sm text-on-surface-variant">Phase 2</span>
          </div>
        </div>
      </div>

      <div className="px-3 py-2 border-t border-outline font-mono text-mono-sm text-on-surface-variant">
        Click pins to route 90° wires.
      </div>
    </aside>
  );
}
