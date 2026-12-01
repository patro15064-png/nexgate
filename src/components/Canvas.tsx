import type { MouseEvent } from 'react';
import { useCircuitStore } from '../store/useCircuitStore';

export function Canvas() {
  const viewport = useCircuitStore((s) => s.viewport);
  const cursorGridPos = useCircuitStore((s) => s.cursorGridPos);
  const setCursorGridPos = useCircuitStore((s) => s.setCursorGridPos);

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const rawX = (event.clientX - rect.left - viewport.panX) / viewport.zoom;
    const rawY = (event.clientY - rect.top - viewport.panY) / viewport.zoom;
    const snappedX = Math.round(rawX / 20) * 20;
    const snappedY = Math.round(rawY / 20) * 20;
    setCursorGridPos({ x: snappedX, y: snappedY });
  };

  return (
    <main
      aria-label="Schematic Canvas"
      onMouseMove={handleMouseMove}
      className="relative flex-1 overflow-hidden nx-dot-grid-bg"
    >
      {/* Center Phase 0 Readiness Indicator */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-4">
        <div className="border border-outline bg-surface-container px-5 py-4 rounded-sm max-w-md text-center">
          <div className="font-mono text-mono-sm text-accent uppercase tracking-wider mb-1">
            NEXGATE WORKSPACE READY
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">
            Phase 0 baseline shell initialized on 20px Violet-Obsidian grid. Infinite pan/zoom, component placement, and 90° orthogonal routing arrive in Phase 1.
          </p>
        </div>
      </div>

      {/* Bottom-left Coordinate & Zoom Bar */}
      <div className="absolute left-3 bottom-3 border border-outline bg-surface-container px-2.5 py-1 rounded-sm flex items-center gap-3 font-mono text-mono-sm text-on-surface-variant tabular-nums">
        <span>X: {cursorGridPos.x}</span>
        <span>Y: {cursorGridPos.y}</span>
        <span>ZOOM: {Math.round(viewport.zoom * 100)}%</span>
        <span className="text-accent">GRID: 20px</span>
      </div>
    </main>
  );
}
