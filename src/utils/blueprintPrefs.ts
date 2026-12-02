import { z } from 'zod';

/**
 * Zod-validated localStorage persistence for the Top-Bar Workspace Blueprint Switcher
 * (PRD Part 2 Section 5). Invalid or tampered values always fall back safely to 'A'.
 */
export const PREFERRED_BLUEPRINT_STORAGE_KEY = 'nexgate_preferred_blueprint';

export const BlueprintIdSchema = z.enum(['A', 'B']);
export type WorkspaceBlueprint = z.infer<typeof BlueprintIdSchema>;

export function parseBlueprintPreference(raw: unknown): WorkspaceBlueprint {
  const parsed = BlueprintIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : 'A';
}

export function loadPreferredBlueprint(): {
  blueprint: WorkspaceBlueprint;
  pinned: boolean;
} {
  try {
    if (typeof window === 'undefined') {
      return { blueprint: 'A', pinned: false };
    }
    const raw = window.localStorage.getItem(PREFERRED_BLUEPRINT_STORAGE_KEY);
    if (raw === null) {
      return { blueprint: 'A', pinned: false };
    }
    const parsed = BlueprintIdSchema.safeParse(raw);
    if (!parsed.success) {
      return { blueprint: 'A', pinned: false };
    }
    return { blueprint: parsed.data, pinned: true };
  } catch {
    return { blueprint: 'A', pinned: false };
  }
}

export function savePreferredBlueprint(blueprint: WorkspaceBlueprint): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      PREFERRED_BLUEPRINT_STORAGE_KEY,
      parseBlueprintPreference(blueprint),
    );
  } catch {
    // Ignore restricted storage environments
  }
}

export function clearPreferredBlueprint(): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(PREFERRED_BLUEPRINT_STORAGE_KEY);
  } catch {
    // Ignore restricted storage environments
  }
}
