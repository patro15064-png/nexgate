import { getNodeDimensions } from '../data/components';
import type { CircuitNode, CircuitWire, ViewportState, WirePoint } from '../types/circuit';

export interface WorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const LOD_ZOOM_THRESHOLD = 0.4;
export const DEFAULT_CULL_MARGIN_PX = 160;

/**
 * Computes the active camera bounding box in schematic world coordinates,
 * expanded by a margin so partial boundary nodes/wires stay visible cleanly.
 */
export function computeWorldViewportRect(
  viewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number,
  marginWorldPx = DEFAULT_CULL_MARGIN_PX,
): WorldRect {
  const safeZoom = Math.max(0.1, viewport.zoom);
  const safeW = Math.max(320, canvasWidth);
  const safeH = Math.max(240, canvasHeight);

  const minX = -viewport.panX / safeZoom - marginWorldPx;
  const minY = -viewport.panY / safeZoom - marginWorldPx;
  const maxX = (safeW - viewport.panX) / safeZoom + marginWorldPx;
  const maxY = (safeH - viewport.panY) / safeZoom + marginWorldPx;

  return { minX, minY, maxX, maxY };
}

export function rectsIntersect(a: WorldRect, b: WorldRect): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

export function getNodeWorldBounds(node: CircuitNode): WorldRect {
  const dim = getNodeDimensions(node);
  const rot90 = node.rotation === 90 || node.rotation === 270;
  const w = rot90 ? dim.height : dim.width;
  const h = rot90 ? dim.width : dim.height;
  const cx = node.x + dim.width / 2;
  const cy = node.y + dim.height / 2;

  return {
    minX: cx - w / 2,
    minY: cy - h / 2,
    maxX: cx + w / 2,
    maxY: cy + h / 2 + 22,
  };
}

export function isPointInWorldRect(pt: WirePoint, rect: WorldRect): boolean {
  return (
    pt.x >= rect.minX &&
    pt.x <= rect.maxX &&
    pt.y >= rect.minY &&
    pt.y <= rect.maxY
  );
}

export function doesWireIntersectWorldRect(
  points: WirePoint[],
  rect: WorldRect,
): boolean {
  if (points.length === 0) return false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return rectsIntersect({ minX, minY, maxX, maxY }, rect);
}

export function cullVisibleNodes(
  nodes: CircuitNode[],
  viewRect: WorldRect,
  pinnedNodeIds: ReadonlySet<string>,
): CircuitNode[] {
  return nodes.filter(
    (node) =>
      pinnedNodeIds.has(node.id) ||
      rectsIntersect(getNodeWorldBounds(node), viewRect),
  );
}

export function cullVisibleWires(
  wires: CircuitWire[],
  wirePointsById: ReadonlyMap<string, WirePoint[]>,
  viewRect: WorldRect,
  pinnedWireIds: ReadonlySet<string>,
): CircuitWire[] {
  return wires.filter((wire) => {
    if (pinnedWireIds.has(wire.id)) return true;
    const pts = wirePointsById.get(wire.id);
    if (!pts || pts.length < 2) return false;
    return doesWireIntersectWorldRect(pts, viewRect);
  });
}
