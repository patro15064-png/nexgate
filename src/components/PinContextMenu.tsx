import { useEffect, useRef } from 'react';
import { ShieldAlert, Zap, ZapOff, RotateCcw } from 'lucide-react';
import type { PinFaultType } from '../types/circuit';

interface PinContextMenuProps {
  x: number;
  y: number;
  nodeLabel: string;
  pinLabel: string;
  currentFault: PinFaultType | undefined;
  onSelectFault: (fault: PinFaultType | null) => void;
  onClose: () => void;
}

export function PinContextMenu({
  x,
  y,
  nodeLabel,
  pinLabel,
  currentFault,
  onSelectFault,
  onClose,
}: PinContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const clampedLeft = Math.min(x, Math.max(8, window.innerWidth - 228));
  const clampedTop = Math.min(y, Math.max(8, window.innerHeight - 196));

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Fault Injection for ${nodeLabel}.${pinLabel}`}
      style={{ left: clampedLeft, top: clampedTop }}
      className="fixed z-50 w-56 bg-surface-container border border-outline-strong rounded-sm divide-y divide-outline select-none"
    >
      <div className="px-2.5 py-1.5 bg-surface flex items-center justify-between font-mono text-[10px]">
        <span className="text-accent font-semibold truncate">
          FAULT: {nodeLabel}.{pinLabel}
        </span>
        {currentFault && (
          <span className="px-1 py-0.5 border border-[#EF4444] rounded-sm text-[#EF4444] text-[9px]">
            {currentFault}
          </span>
        )}
      </div>

      <div className="py-1 flex flex-col">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onSelectFault('SA0');
            onClose();
          }}
          className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-left font-mono text-[11px] hover:bg-surface-elevated transition-colors ${
            currentFault === 'SA0' ? 'text-[#EF4444] font-semibold' : 'text-on-surface'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <ZapOff className="w-3.5 h-3.5 text-amber-400" />
            <span>Force Stuck-At-0</span>
          </span>
          <span className="text-[10px] text-on-surface-variant">S-A-0</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onSelectFault('SA1');
            onClose();
          }}
          className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-left font-mono text-[11px] hover:bg-surface-elevated transition-colors ${
            currentFault === 'SA1' ? 'text-[#EF4444] font-semibold' : 'text-on-surface'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-accent" />
            <span>Force Stuck-At-1</span>
          </span>
          <span className="text-[10px] text-on-surface-variant">S-A-1</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onSelectFault('OPEN');
            onClose();
          }}
          className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-left font-mono text-[11px] hover:bg-surface-elevated transition-colors ${
            currentFault === 'OPEN' ? 'text-amber-400 font-semibold' : 'text-on-surface'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            <span>Force Open (High-Z)</span>
          </span>
          <span className="text-[10px] text-on-surface-variant">OPEN</span>
        </button>
      </div>

      {currentFault && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onSelectFault(null);
            onClose();
          }}
          className="w-full px-2.5 py-1.5 flex items-center gap-1.5 font-mono text-[11px] text-accent hover:bg-surface-elevated transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Clear Pin Fault</span>
        </button>
      )}
    </div>
  );
}
