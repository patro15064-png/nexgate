import type { ComponentCategory } from '../types/circuit';

export interface ComponentCatalogItem {
  type: string;
  name: string;
  category: ComponentCategory;
  description: string;
  pinCount?: number;
}

/**
 * Component catalog placeholder for Phase 0.
 * Full IEEE gate specs, 74xx DIP pinouts, and 6 DLD lab presets arrive in Phases 2, 3, and 6.
 */
export const COMPONENT_CATALOG: ComponentCatalogItem[] = [];
