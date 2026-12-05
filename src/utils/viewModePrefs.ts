import { z } from 'zod';
import type { BottomDockTab, RightStudioTab, ViewModeId } from '../types/circuit.ts';

export const PREFERRED_VIEW_MODE_STORAGE_KEY = 'nexgate_view_mode';

export const ViewModeSchema = z.enum(['design', 'scope', 'synth', 'hdl', 'lab']);

export interface ViewModeMeta {
  id: ViewModeId;
  shortcut: string;
  keyDigit: '1' | '2' | '3' | '4' | '5';
  label: string;
  shortLabel: string;
  description: string;
  defaultBottomTab: BottomDockTab;
  defaultBottomCollapsed: boolean;
  defaultBottomHeight: number;
  defaultRightTab: RightStudioTab;
}

export const VIEW_MODES: ReadonlyArray<ViewModeMeta> = [
  {
    id: 'design',
    shortcut: 'Alt+1',
    keyDigit: '1',
    label: 'Schematic & Build',
    shortLabel: 'Design',
    description: 'Maximized canvas with 32px live sparkline dock and Properties inspector',
    defaultBottomTab: 'analyzer',
    defaultBottomCollapsed: true,
    defaultBottomHeight: 260,
    defaultRightTab: 'props',
  },
  {
    id: 'scope',
    shortcut: 'Alt+2',
    keyDigit: '2',
    label: 'Timing & Scope',
    shortLabel: 'Scope',
    description: 'Expanded 8-channel Logic Analyzer and Netlist & Timing Monitor',
    defaultBottomTab: 'analyzer',
    defaultBottomCollapsed: false,
    defaultBottomHeight: 320,
    defaultRightTab: 'netlist',
  },
  {
    id: 'synth',
    shortcut: 'Alt+3',
    keyDigit: '3',
    label: 'Synthesis & FSM',
    shortLabel: 'Synth',
    description: 'Truth Table / Quine-McCluskey K-Map synthesizer docked below canvas',
    defaultBottomTab: 'converter',
    defaultBottomCollapsed: false,
    defaultBottomHeight: 300,
    defaultRightTab: 'props',
  },
  {
    id: 'hdl',
    shortcut: 'Alt+4',
    keyDigit: '4',
    label: 'Memory & HDL',
    shortLabel: 'HDL',
    description: 'Interactive Hex/Bin ROM-RAM Editor & Structural Verilog / CircuiTikZ preview',
    defaultBottomTab: 'memory',
    defaultBottomCollapsed: false,
    defaultBottomHeight: 300,
    defaultRightTab: 'subcircuits',
  },
  {
    id: 'lab',
    shortcut: 'Alt+5',
    keyDigit: '5',
    label: 'Lab & Verify',
    shortLabel: 'Lab',
    description: 'Headless Test Vector Runner and BYOK AI Debugger studio',
    defaultBottomTab: 'testbench',
    defaultBottomCollapsed: false,
    defaultBottomHeight: 300,
    defaultRightTab: 'agent',
  },
];

export function getViewModeMeta(id: ViewModeId): ViewModeMeta {
  return VIEW_MODES.find((m) => m.id === id) ?? VIEW_MODES[0];
}

export function parseViewMode(raw: unknown): ViewModeId {
  const parsed = ViewModeSchema.safeParse(raw);
  return parsed.success ? parsed.data : 'design';
}

export function loadPreferredViewMode(): ViewModeId {
  try {
    if (typeof window === 'undefined') return 'design';
    return parseViewMode(window.localStorage.getItem(PREFERRED_VIEW_MODE_STORAGE_KEY));
  } catch {
    return 'design';
  }
}

export function savePreferredViewMode(mode: ViewModeId): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PREFERRED_VIEW_MODE_STORAGE_KEY, parseViewMode(mode));
  } catch {
    // Ignore restricted storage environments
  }
}
