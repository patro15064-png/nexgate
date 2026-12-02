import { z } from 'zod';

/**
 * Zod-validated persistence for the 7 Hot-Swappable Workspace Layouts
 * (nexgate_layout_id -> z.enum(['1'..'7']), failing safely to '1').
 */
export const PREFERRED_LAYOUT_STORAGE_KEY = 'nexgate_layout_id';

export const WorkspaceLayoutSchema = z.enum(['1', '2', '3', '4', '5', '6', '7']);
export type WorkspaceLayoutId = z.infer<typeof WorkspaceLayoutSchema>;

export interface WorkspaceLayoutMeta {
  id: WorkspaceLayoutId;
  name: string;
  shortLabel: string;
  description: string;
}

export const WORKSPACE_LAYOUTS: ReadonlyArray<WorkspaceLayoutMeta> = [
  {
    id: '1',
    name: 'Layout 1: Oscilloscope Bench Split',
    shortLabel: '1 • BENCH',
    description: 'Left 44px rail + 60/40 Canvas over Analyzer & K-Map + slide-over AI Chat',
  },
  {
    id: '2',
    name: 'Layout 2: AI Co-Pilot Left-Rail',
    shortLabel: '2 • COPILOT',
    description: 'Permanent 340px left AI Chat + Center Canvas + 4-tab Right Inspector',
  },
  {
    id: '3',
    name: 'Layout 3: Bottom Component Tray',
    shortLabel: '3 • TRAY',
    description: 'Wide Canvas over 112px bottom card tray + collapsible Right Drawer',
  },
  {
    id: '4',
    name: 'Layout 4: Quad-Pane Cockpit',
    shortLabel: '4 • QUAD',
    description: 'All 4 panes visible at once: Parts, Canvas/Scope 70/30, K-Map/AI 45/55',
  },
  {
    id: '5',
    name: 'Layout 5: Zen Canvas + Ctrl+K',
    shortLabel: '5 • ZEN',
    description: 'Full edge-to-edge Canvas + Ctrl+K bar + bottom-right on-demand triggers',
  },
  {
    id: '6',
    name: 'Layout 6: Logic-First Split Lab',
    shortLabel: '6 • LOGIC',
    description: 'Permanent 300px left K-Map/Truth Table + Center Canvas + Right Tabs',
  },
  {
    id: '7',
    name: 'Layout 7: Hardware HDL Split Studio',
    shortLabel: '7 • HDL',
    description: 'Left Parts/ROM + Canvas/130px Scope + Right 360px Verilog/TeX & AI Chat',
  },
];

export function parseWorkspaceLayout(raw: unknown): WorkspaceLayoutId {
  const parsed = WorkspaceLayoutSchema.safeParse(raw);
  return parsed.success ? parsed.data : '1';
}

export function loadPreferredLayout(): {
  layout: WorkspaceLayoutId;
  pinned: boolean;
} {
  try {
    if (typeof window === 'undefined') {
      return { layout: '1', pinned: false };
    }
    const raw = window.localStorage.getItem(PREFERRED_LAYOUT_STORAGE_KEY);
    if (raw === null) {
      return { layout: '1', pinned: false };
    }
    const parsed = WorkspaceLayoutSchema.safeParse(raw);
    if (!parsed.success) {
      return { layout: '1', pinned: false };
    }
    return { layout: parsed.data, pinned: true };
  } catch {
    return { layout: '1', pinned: false };
  }
}

export function savePreferredLayout(layout: WorkspaceLayoutId): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      PREFERRED_LAYOUT_STORAGE_KEY,
      parseWorkspaceLayout(layout),
    );
  } catch {
    // Ignore restricted storage environments
  }
}

export function clearPreferredLayout(): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(PREFERRED_LAYOUT_STORAGE_KEY);
  } catch {
    // Ignore restricted storage environments
  }
}
