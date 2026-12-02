import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';

interface ShortcutGroup {
  title: string;
  items: Array<{ keys: string; action: string }>;
}

const SHORTCUT_GROUPS: ReadonlyArray<ShortcutGroup> = [
  {
    title: 'SCHEMATIC EDITING',
    items: [
      { keys: 'CTRL + Z', action: 'Undo schematic action (50-step history)' },
      { keys: 'CTRL + Y / CTRL+SHIFT+Z', action: 'Redo schematic action' },
      { keys: 'R', action: 'Rotate selected component(s) 90°' },
      { keys: 'DEL / BACKSPACE', action: 'Delete selected components or wire' },
      { keys: 'ESC', action: 'Cancel active wire route or clear selection' },
    ],
  },
  {
    title: 'CANVAS & WIRING',
    items: [
      { keys: 'SPACE + DRAG / MIDDLE', action: 'Pan infinite 20px snap canvas' },
      { keys: 'MOUSE WHEEL / PINCH', action: 'Zoom smoothly at cursor anchor (25%–300%)' },
      { keys: 'LEFT DRAG (EMPTY)', action: 'Marquee multi-select & Pack Sub-Circuit' },
      { keys: 'CLICK PIN -> PIN', action: 'Route 90° orthogonal trace with junction dots' },
    ],
  },
  {
    title: 'SIMULATION & I/O',
    items: [
      { keys: 'A–Z / SPACE (BOUND)', action: 'Toggle bound Switch or hold Push Button' },
      { keys: 'CLICK SWITCH / DIP', action: 'Toggle 0/1 input live during simulation' },
      { keys: 'CLICK 7-SEG BADGE', action: 'Switch Common Cathode (CC) / Anode (CA)' },
    ],
  },
  {
    title: 'WORKBENCH & SECURITY',
    items: [
      { keys: 'CTRL + K', action: 'Open Fuzzy Command & Component Palette' },
      { keys: 'CTRL + SHIFT + K', action: 'Toggle AI Circuit Agent in Right Dock' },
      { keys: '?', action: 'Open / close this Keyboard Shortcuts dialog' },
      { keys: 'ENTER / SHIFT+ENTER', action: 'Send AI prompt / insert newline' },
    ],
  },
];

export function ShortcutsModal() {
  const shortcutsModalOpen = useCircuitStore((s) => s.shortcutsModalOpen);
  const setShortcutsModalOpen = useCircuitStore((s) => s.setShortcutsModalOpen);

  useEffect(() => {
    if (!shortcutsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShortcutsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsModalOpen, setShortcutsModalOpen]);

  if (!shortcutsModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="NexGate Keyboard Shortcuts"
      className="fixed inset-x-0 top-14 z-40 mx-auto w-[min(680px,calc(100vw-24px))] max-h-[calc(100vh-76px)] bg-surface-container border border-outline-strong rounded-sm flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Keyboard className="w-3.5 h-3.5 text-accent" />
          <span className="font-mono text-mono-sm text-on-surface uppercase tracking-wider">
            KEYBOARD SHORTCUTS &amp; WORKBENCH CONTROLS
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShortcutsModalOpen(false)}
          title="Close Shortcuts (Esc)"
          aria-label="Close Shortcuts"
          className="inline-flex items-center justify-center w-6 h-6 bg-surface-container border border-outline rounded-sm text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Shortcut Groups */}
      <div className="flex-1 overflow-y-auto p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3">
        {SHORTCUT_GROUPS.map((group) => (
          <div
            key={group.title}
            className="border border-outline bg-surface rounded-sm flex flex-col overflow-hidden"
          >
            <div className="px-2.5 py-1.5 border-b border-outline bg-surface-container font-mono text-[10px] text-accent uppercase tracking-wider">
              {group.title}
            </div>
            <div className="divide-y divide-outline">
              {group.items.map((item) => (
                <div
                  key={item.keys}
                  className="px-2.5 py-2 flex items-center justify-between gap-2"
                >
                  <span className="text-[12px] text-on-surface-variant leading-snug">
                    {item.action}
                  </span>
                  <kbd className="px-1.5 py-0.5 bg-surface-elevated border border-outline-strong rounded-sm font-mono text-[10px] text-accent whitespace-nowrap shrink-0">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-outline bg-surface flex items-center justify-between font-mono text-[10px] text-on-surface-variant">
        <span>ALL INPUTS VALIDATED LOCALLY • ZERO EVAL • CLIENT-SIDE ONLY</span>
        <span>PRESS ? OR ESC TO CLOSE</span>
      </div>
    </div>
  );
}
