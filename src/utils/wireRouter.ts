import type { CircuitNode, CircuitWire, WirePoint } from '../types/circuit.ts';
import {
  getPinExitVector,
  getPinWorldPos,
  GRID_SIZE,
  snapToGrid,
} from '../data/components.ts';

function deduplicateCollinearPoints(points: WirePoint[]): WirePoint[] {
  if (points.length <= 2) return points;

  const deduped: WirePoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = points[i];
    if (prev.x === curr.x && prev.y === curr.y) continue;
    deduped.push(curr);
  }

  if (deduped.length <= 2) return deduped;

  const simplified: WirePoint[] = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i++) {
    const a = simplified[simplified.length - 1];
    const b = deduped[i];
    const c = deduped[i + 1];
    const sameX = a.x === b.x && b.x === c.x;
    const sameY = a.y === b.y && b.y === c.y;
    if (!sameX && !sameY) {
      simplified.push(b);
    }
  }
  simplified.push(deduped[deduped.length - 1]);
  return simplified;
}

/**
 * Computes an orthogonal 90-degree route between two world points snapped to the 20px grid.
 */
export function computeOrthogonalRoute(
  start: WirePoint,
  startDir: { dx: number; dy: number },
  end: WirePoint,
  endDir: { dx: number; dy: number },
): WirePoint[] {
  const sx = snapToGrid(start.x);
  const sy = snapToGrid(start.y);
  const ex = snapToGrid(end.x);
  const ey = snapToGrid(end.y);

  if (sx === ex && sy === ey) {
    return [{ x: sx, y: sy }];
  }

  // Straight horizontal or vertical alignment
  if (sx === ex || sy === ey) {
    return [
      { x: sx, y: sy },
      { x: ex, y: ey },
    ];
  }

  const startHorizontal = Math.abs(startDir.dx) >= Math.abs(startDir.dy);
  const endHorizontal = Math.abs(endDir.dx) >= Math.abs(endDir.dy);

  // Both pins face horizontally -> H-V-H Z-route
  if (startHorizontal && endHorizontal) {
    const stubStart = { x: sx + startDir.dx * GRID_SIZE, y: sy };
    const stubEnd = { x: ex + endDir.dx * GRID_SIZE, y: ey };

    const movingForward =
      (startDir.dx > 0 && ex >= sx + GRID_SIZE) ||
      (startDir.dx < 0 && ex <= sx - GRID_SIZE);

    if (movingForward && startDir.dx === -endDir.dx) {
      const midX = snapToGrid((sx + ex) / 2);
      return deduplicateCollinearPoints([
        { x: sx, y: sy },
        { x: midX, y: sy },
        { x: midX, y: ey },
        { x: ex, y: ey },
      ]);
    }

    const midY = snapToGrid((sy + ey) / 2);
    return deduplicateCollinearPoints([
      { x: sx, y: sy },
      stubStart,
      { x: stubStart.x, y: midY },
      { x: stubEnd.x, y: midY },
      stubEnd,
      { x: ex, y: ey },
    ]);
  }

  // Both pins face vertically -> V-H-V Z-route
  if (!startHorizontal && !endHorizontal) {
    const stubStart = { x: sx, y: sy + startDir.dy * GRID_SIZE };
    const stubEnd = { x: ex, y: ey + endDir.dy * GRID_SIZE };

    const movingForward =
      (startDir.dy > 0 && ey >= sy + GRID_SIZE) ||
      (startDir.dy < 0 && ey <= sy - GRID_SIZE);

    if (movingForward && startDir.dy === -endDir.dy) {
      const midY = snapToGrid((sy + ey) / 2);
      return deduplicateCollinearPoints([
        { x: sx, y: sy },
        { x: sx, y: midY },
        { x: ex, y: midY },
        { x: ex, y: ey },
      ]);
    }

    const midX = snapToGrid((sx + ex) / 2);
    return deduplicateCollinearPoints([
      { x: sx, y: sy },
      stubStart,
      { x: midX, y: stubStart.y },
      { x: midX, y: stubEnd.y },
      stubEnd,
      { x: ex, y: ey },
    ]);
  }

  // Perpendicular pins -> clean 90-degree L-corner matching exit direction
  if (startHorizontal) {
    return deduplicateCollinearPoints([
      { x: sx, y: sy },
      { x: ex, y: sy },
      { x: ex, y: ey },
    ]);
  }

  return deduplicateCollinearPoints([
    { x: sx, y: sy },
    { x: sx, y: ey },
    { x: ex, y: ey },
  ]);
}

export function getWirePoints(wire: CircuitWire, nodes: CircuitNode[]): WirePoint[] {
  if (wire.waypoints && wire.waypoints.length >= 2) {
    return wire.waypoints;
  }

  const fromNode = nodes.find((n) => n.id === wire.fromNodeId);
  const toNode = nodes.find((n) => n.id === wire.toNodeId);
  if (!fromNode || !toNode) return [];

  const start = getPinWorldPos(fromNode, wire.fromPinId);
  const end = getPinWorldPos(toNode, wire.toPinId);
  if (!start || !end) return [];

  const startDir = getPinExitVector(fromNode, wire.fromPinId);
  const endDir = getPinExitVector(toNode, wire.toPinId);
  return computeOrthogonalRoute(start, startDir, end, endDir);
}

export function recomputeWireWaypoints(
  wire: CircuitWire,
  nodes: CircuitNode[],
): CircuitWire {
  const fromNode = nodes.find((n) => n.id === wire.fromNodeId);
  const toNode = nodes.find((n) => n.id === wire.toNodeId);
  if (!fromNode || !toNode) return wire;

  const start = getPinWorldPos(fromNode, wire.fromPinId);
  const end = getPinWorldPos(toNode, wire.toPinId);
  if (!start || !end) return wire;

  const startDir = getPinExitVector(fromNode, wire.fromPinId);
  const endDir = getPinExitVector(toNode, wire.toPinId);
  return {
    ...wire,
    waypoints: computeOrthogonalRoute(start, startDir, end, endDir),
  };
}

function pointOnOrthogonalSegment(
  p: WirePoint,
  a: WirePoint,
  b: WirePoint,
): 'endpoint' | 'interior' | null {
  if ((p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y)) {
    return 'endpoint';
  }
  if (a.x === b.x && p.x === a.x) {
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    if (p.y > minY && p.y < maxY) return 'interior';
  }
  if (a.y === b.y && p.y === a.y) {
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    if (p.x > minX && p.x < maxX) return 'interior';
  }
  return null;
}

/**
 * Computes junction dots where 3 or more wire branches/segments meet on the schematic.
 */
export function computeJunctionDots(
  wires: CircuitWire[],
  nodes: CircuitNode[],
): WirePoint[] {
  const degreeByKey = new Map<string, { point: WirePoint; count: number }>();
  const allPolylines = wires.map((w) => getWirePoints(w, nodes));

  const addIncident = (pt: WirePoint, delta: number) => {
    const key = `${pt.x},${pt.y}`;
    const entry = degreeByKey.get(key);
    if (entry) {
      entry.count += delta;
    } else {
      degreeByKey.set(key, { point: pt, count: delta });
    }
  };

  for (const pts of allPolylines) {
    if (pts.length < 2) continue;
    // Start and end points have degree 1 along this wire; internal corners have degree 2
    addIncident(pts[0], 1);
    addIncident(pts[pts.length - 1], 1);
    for (let i = 1; i < pts.length - 1; i++) {
      addIncident(pts[i], 2);
    }
  }

  // Detect T-junctions where any vertex of one wire touches the interior of another wire's segment
  for (const pts of allPolylines) {
    if (pts.length < 2) continue;
    for (const pt of pts) {
      for (const otherPts of allPolylines) {
        if (otherPts === pts || otherPts.length < 2) continue;
        for (let i = 0; i < otherPts.length - 1; i++) {
          if (pointOnOrthogonalSegment(pt, otherPts[i], otherPts[i + 1]) === 'interior') {
            addIncident(pt, 2);
          }
        }
      }
    }
  }

  const junctions: WirePoint[] = [];
  for (const { point, count } of degreeByKey.values()) {
    if (count >= 3) {
      junctions.push(point);
    }
  }
  return junctions;
}

/**
 * Finds all wires belonging to the same connected electrical net as `startWireId`.
 */
export function getConnectedNetWireIds(
  startWireId: string | null,
  wires: CircuitWire[],
): Set<string> {
  const net = new Set<string>();
  if (!startWireId) return net;

  const startWire = wires.find((w) => w.id === startWireId);
  if (!startWire) return net;

  const wiresByPin = new Map<string, CircuitWire[]>();
  const registerPin = (nodeId: string, pinId: string, wire: CircuitWire) => {
    const key = `${nodeId}:${pinId}`;
    const list = wiresByPin.get(key);
    if (list) list.push(wire);
    else wiresByPin.set(key, [wire]);
  };

  for (const w of wires) {
    registerPin(w.fromNodeId, w.fromPinId, w);
    registerPin(w.toNodeId, w.toPinId, w);
  }

  const queue: CircuitWire[] = [startWire];
  net.add(startWire.id);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const endpoints = [
      `${current.fromNodeId}:${current.fromPinId}`,
      `${current.toNodeId}:${current.toPinId}`,
    ];

    for (const pinKey of endpoints) {
      const neighbors = wiresByPin.get(pinKey) ?? [];
      for (const neighbor of neighbors) {
        if (!net.has(neighbor.id)) {
          net.add(neighbor.id);
          queue.push(neighbor);
        }
      }
    }
  }

  return net;
}
