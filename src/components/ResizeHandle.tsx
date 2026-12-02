import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface ResizeHandleProps {
  orientation: 'vertical' | 'horizontal';
  label: string;
  onDragStart?: () => void;
  onDrag: (deltaPx: number) => void;
  onReset?: () => void;
  className?: string;
}

/**
 * Sharp flat Violet-Obsidian drag splitter for resizing panels & split panes.
 * Uses delta-from-drag-start pointer tracking and double-click reset.
 */
export function ResizeHandle({
  orientation,
  label,
  onDragStart,
  onDrag,
  onReset,
  className = '',
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);
  const startCoordRef = useRef(0);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    startCoordRef.current = orientation === 'vertical' ? e.clientX : e.clientY;
    onDragStart?.();
    setDragging(true);

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor =
      orientation === 'vertical' ? 'col-resize' : 'row-resize';

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const current =
        orientation === 'vertical' ? moveEvent.clientX : moveEvent.clientY;
      onDrag(current - startCoordRef.current);
    };

    const cleanup = () => {
      setDragging(false);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  if (orientation === 'vertical') {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        title={`${label} (drag to resize, double-click to reset)`}
        onPointerDown={handlePointerDown}
        onDoubleClick={onReset}
        className={`relative w-[5px] shrink-0 cursor-col-resize select-none touch-none flex items-center justify-center bg-surface border-x border-outline transition-colors hover:bg-surface-elevated hover:border-primary group ${
          dragging ? 'bg-surface-elevated border-primary' : ''
        } ${className}`}
      >
        <div
          className={`w-[2px] h-7 rounded-[1px] transition-colors ${
            dragging ? 'bg-accent' : 'bg-outline-strong group-hover:bg-accent'
          }`}
        />
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={`${label} (drag to resize, double-click to reset)`}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      className={`relative h-[5px] w-full shrink-0 cursor-row-resize select-none touch-none flex items-center justify-center bg-surface border-y border-outline transition-colors hover:bg-surface-elevated hover:border-primary group ${
        dragging ? 'bg-surface-elevated border-primary' : ''
      } ${className}`}
    >
      <div
        className={`h-[2px] w-9 rounded-[1px] transition-colors ${
          dragging ? 'bg-accent' : 'bg-outline-strong group-hover:bg-accent'
        }`}
      />
    </div>
  );
}
