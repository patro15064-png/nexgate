import { escapeXml } from './security';

/**
 * Export utilities stub (Phase 6/7):
 * Bounding-box cropped PNG/SVG exporter & Markdown Truth Table generator.
 */
export function sanitizeSvgText(text: string): string {
  return escapeXml(text);
}
