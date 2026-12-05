import { z } from 'zod';

export const ShowcaseIdSchema = z.enum([
  'full-adder',
  '4bit-adder',
  'bcd-counter',
  'jk-divider',
  'shift-register',
  'comparator',
]);

export type ShowcaseId = z.infer<typeof ShowcaseIdSchema>;

export interface ShowcaseEntry {
  id: ShowcaseId;
  title: string;
  subtitle: string;
  viewMode: 'design' | 'scope' | 'synth' | 'hdl' | 'lab';
  presetKey: string;
  tags: readonly string[];
}

export const SHOWCASE_SUITE: readonly ShowcaseEntry[] = [
  {
    id: 'full-adder',
    title: 'Full Adder',
    subtitle: 'Combinational 3-input arithmetic lab',
    viewMode: 'design',
    presetKey: 'preset-full-adder',
    tags: ['AND', 'XOR', 'OR', 'PROBE'],
  },
  {
    id: '4bit-adder',
    title: '4-Bit Ripple Adder',
    subtitle: '74LS83 bus and HEX display showcase',
    viewMode: 'scope',
    presetKey: 'preset-4bit-adder',
    tags: ['74LS83', 'BUS4', 'HEX', 'LED'],
  },
  {
    id: 'bcd-counter',
    title: 'BCD Counter',
    subtitle: '74LS90 decade counter with 7-segment output',
    viewMode: 'scope',
    presetKey: 'preset-decade-7seg',
    tags: ['74LS90', '74LS48', 'SEVEN_SEG'],
  },
  {
    id: 'jk-divider',
    title: 'Divide-by-4 Counter',
    subtitle: 'Dual 74LS73N negative-edge flip-flop timing',
    viewMode: 'scope',
    presetKey: 'preset-ripple-div4',
    tags: ['74LS73N', 'CLOCK', 'JK_FF'],
  },
  {
    id: 'shift-register',
    title: '4-Bit Shift Register',
    subtitle: '74LS194 serial/parallel register display',
    viewMode: 'hdl',
    presetKey: 'preset-shift-194',
    tags: ['74LS194', 'LED_BAR4', 'HDL'],
  },
  {
    id: 'comparator',
    title: '4-Bit Comparator',
    subtitle: '74LS85 magnitude comparison bench',
    viewMode: 'lab',
    presetKey: 'preset-comp-7485',
    tags: ['74LS85', 'DIP_SW4', 'PROBE'],
  },
] as const;

export function parseShowcaseId(raw: unknown): ShowcaseId | null {
  const result = ShowcaseIdSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export function getShowcaseEntry(id: ShowcaseId): ShowcaseEntry {
  return SHOWCASE_SUITE.find((entry) => entry.id === id) ?? SHOWCASE_SUITE[0];
}
