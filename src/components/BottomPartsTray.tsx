import { useState, type DragEvent } from 'react';
import { COMPONENT_CATALOG, snapToGrid } from '../data/components';
import { useCircuitStore } from '../store/useCircuitStore';
import type { ComponentCategory } from '../types/circuit';

const TRAY_TABS: Array<{ id: ComponentCategory; label: string }> = [
  { id: 'io', label: 'I/O' },
  { id: 'gates', label: 'GATES' },
  { id: 'ttl-74xx', label: '74XX ICS' },
  { id: 'plexers', label: 'PLEXERS' },
  { id: 'displays', label: 'DISPLAYS' },
  { id: 'buffers', label: 'BUFFERS' },
  { id: 'flipflops', label: 'FLIP-FLOPS' },
  { id: 'analog-sources', label: 'SOURCES' },
  { id: 'analog-passive', label: 'RLC/SW' },
  { id: 'analog-semi', label: 'SEMI/IC' },
  { id: 'analog-meters', label: 'METERS' },
];

interface BottomPartsTrayProps {
  height?: number;
}

/**
 * Layout 3: Horizontally scrollable resizable bottom component & 74xx IC tray
 * with category filter pills and drag-and-drop / click placement cards.
 */
export function BottomPartsTray({ height }: BottomPartsTrayProps) {
  const workspaceMode = useCircuitStore((s) => s.workspaceMode);
  const viewport = useCircuitStore((s) => s.viewport);
  const addNode = useCircuitStore((s) => s.addNode);

  const [activeCategory, setActiveCategory] = useState<ComponentCategory>('gates');

  const tabs =
    workspaceMode === 'research'
      ? [...TRAY_TABS, { id: 'memory' as const, label: 'ROM / LUT' }]
      : TRAY_TABS;

  const items = COMPONENT_CATALOG.filter((c) => c.category === activeCategory);

  const handleDragStart = (event: DragEvent<HTMLButtonElement>, type: string) => {
    event.dataTransfer.setData('application/x-nexgate-component', type);
    event.dataTransfer.setData('text/plain', type);
    event.dataTransfer.effectAllowed = 'copy';
  };

  const handleQuickPlace = (type: string) => {
    const cx = snapToGrid((340 - viewport.panX) / viewport.zoom);
    const cy = snapToGrid((200 - viewport.panY) / viewport.zoom);
    addNode(type, cx, cy);
  };

  return (
    <section
      aria-label="Bottom Component and IC Tray"
      style={height ? { height } : undefined}
      className={`${height ? '' : 'h-[112px]'} bg-surface-container flex flex-col shrink-0 select-none overflow-hidden`}
    >
      {/* Category Filter Pills */}
      <div className="h-7 px-2.5 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1">
          {tabs.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] uppercase tracking-wider transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-primary border-primary text-on-primary font-semibold'
                    : 'bg-surface-container border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[10px] text-on-surface-variant whitespace-nowrap hidden sm:inline">
          Click or drag cards onto canvas
        </span>
      </div>

      {/* Horizontal Part Cards Strip */}
      <div className="flex-1 px-2.5 py-2 flex items-center gap-2 overflow-x-auto">
        {items.map((item) => (
          <button
            key={item.type}
            type="button"
            draggable
            onDragStart={(e) => handleDragStart(e, item.type)}
            onClick={() => handleQuickPlace(item.type)}
            title={item.description}
            className="h-full min-w-[118px] max-w-[140px] px-2.5 py-1.5 bg-surface hover:bg-surface-elevated border border-outline hover:border-primary rounded-sm flex flex-col items-start justify-between text-left shrink-0 cursor-grab active:cursor-grabbing transition-colors"
          >
            <span className="px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm font-mono text-[9px] text-accent">
              {item.packageType ?? item.shortLabel}
            </span>
            <span className="font-mono text-[11px] text-on-surface font-medium truncate w-full">
              {item.name}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
