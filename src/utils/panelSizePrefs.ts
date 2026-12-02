import { z } from 'zod';

export const PANEL_SIZES_STORAGE_KEY = 'nexgate_panel_sizes';

export const PanelSizesSchema = z.object({
  leftDrawerWidth: z.number().min(160).max(520).default(220),
  copilotLeftWidth: z.number().min(220).max(580).default(340),
  logicLeftWidth: z.number().min(220).max(560).default(300),
  rightDockWidth: z.number().min(240).max(680).default(340),
  benchBottomHeight: z.number().min(110).max(560).default(240),
  trayBottomHeight: z.number().min(84).max(320).default(112),
  analyzerBottomHeight: z.number().min(100).max(520).default(170),
  bottomSplitPct: z.number().min(22).max(78).default(50),
  rightSplitPct: z.number().min(22).max(78).default(48),
});

export type PanelSizes = z.infer<typeof PanelSizesSchema>;

export const DEFAULT_PANEL_SIZES: PanelSizes = PanelSizesSchema.parse({});

export function clampPanelValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function parsePanelSizes(raw: unknown): PanelSizes {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PANEL_SIZES };
  }
  const source = raw as Record<string, unknown>;
  const safeNum = (key: keyof PanelSizes, min: number, max: number, fallback: number) => {
    const val = source[key];
    return typeof val === 'number' && Number.isFinite(val)
      ? clampPanelValue(val, min, max)
      : fallback;
  };
  return {
    leftDrawerWidth: safeNum('leftDrawerWidth', 160, 520, DEFAULT_PANEL_SIZES.leftDrawerWidth),
    copilotLeftWidth: safeNum('copilotLeftWidth', 220, 580, DEFAULT_PANEL_SIZES.copilotLeftWidth),
    logicLeftWidth: safeNum('logicLeftWidth', 220, 560, DEFAULT_PANEL_SIZES.logicLeftWidth),
    rightDockWidth: safeNum('rightDockWidth', 240, 680, DEFAULT_PANEL_SIZES.rightDockWidth),
    benchBottomHeight: safeNum('benchBottomHeight', 110, 560, DEFAULT_PANEL_SIZES.benchBottomHeight),
    trayBottomHeight: safeNum('trayBottomHeight', 84, 320, DEFAULT_PANEL_SIZES.trayBottomHeight),
    analyzerBottomHeight: safeNum('analyzerBottomHeight', 100, 520, DEFAULT_PANEL_SIZES.analyzerBottomHeight),
    bottomSplitPct: safeNum('bottomSplitPct', 22, 78, DEFAULT_PANEL_SIZES.bottomSplitPct),
    rightSplitPct: safeNum('rightSplitPct', 22, 78, DEFAULT_PANEL_SIZES.rightSplitPct),
  };
}

export function loadPanelSizes(): PanelSizes {
  try {
    if (typeof window === 'undefined') {
      return { ...DEFAULT_PANEL_SIZES };
    }
    const raw = window.localStorage.getItem(PANEL_SIZES_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PANEL_SIZES };
    }
    return parsePanelSizes(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PANEL_SIZES };
  }
}

export function savePanelSizes(sizes: PanelSizes): void {
  try {
    if (typeof window === 'undefined') return;
    const valid = parsePanelSizes(sizes);
    window.localStorage.setItem(PANEL_SIZES_STORAGE_KEY, JSON.stringify(valid));
  } catch {
    // Ignore storage quota / private browsing errors
  }
}
