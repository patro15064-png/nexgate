import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  getComponentSpec,
  getPinExitVector,
  getPinWorldPos,
  GRID_SIZE,
  snapToGrid,
} from '../data/components';
import { useCircuitStore } from '../store/useCircuitStore';
import {
  computeJunctionDots,
  computeOrthogonalRoute,
  getConnectedNetWireIds,
  getWirePoints,
} from '../utils/wireRouter';
import { GateSymbol, type HoveredPinInfo } from './GateSymbol';

interface DragSession {
  startWorldX: number;
  startWorldY: number;
  items: Array<{ id: string; x: number; y: number }>;
}

interface PanSession {
  startClientX: number;
  startClientY: number;
  initialPanX: number;
  initialPanY: number;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export function Canvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const selectedNodeIds = useCircuitStore((s) => s.selectedNodeIds);
  const selectedWireId = useCircuitStore((s) => s.selectedWireId);
  const viewport = useCircuitStore((s) => s.viewport);
  const cursorGridPos = useCircuitStore((s) => s.cursorGridPos);

  const setViewport = useCircuitStore((s) => s.setViewport);
  const resetViewport = useCircuitStore((s) => s.resetViewport);
  const setCursorGridPos = useCircuitStore((s) => s.setCursorGridPos);
  const addNode = useCircuitStore((s) => s.addNode);
  const moveNodes = useCircuitStore((s) => s.moveNodes);
  const rotateSelectedNodes = useCircuitStore((s) => s.rotateSelectedNodes);
  const deleteSelection = useCircuitStore((s) => s.deleteSelection);
  const addWire = useCircuitStore((s) => s.addWire);
  const selectNode = useCircuitStore((s) => s.selectNode);
  const selectWire = useCircuitStore((s) => s.selectWire);
  const clearSelection = useCircuitStore((s) => s.clearSelection);

  const [spacePressed, setSpacePressed] = useState(false);
  const [panSession, setPanSession] = useState<PanSession | null>(null);
  const [dragSession, setDragSession] = useState<DragSession | null>(null);
  const [wireDraft, setWireDraft] = useState<{ nodeId: string; pinId: string } | null>(null);
  const [hoveredPin, setHoveredPin] = useState<HoveredPinInfo | null>(null);

  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const state = useCircuitStore.getState().viewport;
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - state.panX) / state.zoom,
      y: (clientY - rect.top - state.panY) / state.zoom,
    };
  };

  // Non-passive wheel listener for smooth cursor-anchored zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const vp = useCircuitStore.getState().viewport;

      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const worldX = (cursorX - vp.panX) / vp.zoom;
      const worldY = (cursorY - vp.panY) / vp.zoom;

      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = Math.min(3, Math.max(0.25, Number((vp.zoom * factor).toFixed(3))));
      const nextPanX = cursorX - worldX * nextZoom;
      const nextPanY = cursorY - worldY * nextZoom;

      useCircuitStore.getState().setViewport({
        zoom: nextZoom,
        panX: nextPanX,
        panY: nextPanY,
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, []);

  // Keyboard shortcuts: Space (pan), R (rotate), Delete/Backspace (delete), Escape (cancel)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        rotateSelectedNodes();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
        return;
      }

      if (e.key === 'Escape') {
        if (wireDraft) {
          setWireDraft(null);
        } else {
          clearSelection();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    const handleBlur = () => {
      setSpacePressed(false);
      setPanSession(null);
      setDragSession(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [rotateSelectedNodes, deleteSelection, clearSelection, wireDraft]);

  // Global pointer tracking during pan or component drag
  useEffect(() => {
    if (!panSession && !dragSession) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (panSession) {
        setViewport({
          panX: panSession.initialPanX + (e.clientX - panSession.startClientX),
          panY: panSession.initialPanY + (e.clientY - panSession.startClientY),
        });
      }

      if (dragSession) {
        const currWorld = screenToWorld(e.clientX, e.clientY);
        const dx = currWorld.x - dragSession.startWorldX;
        const dy = currWorld.y - dragSession.startWorldY;
        moveNodes(
          dragSession.items.map((item) => ({
            id: item.id,
            x: item.x + dx,
            y: item.y + dy,
          })),
        );
      }
    };

    const handlePointerUp = () => {
      setPanSession(null);
      setDragSession(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [panSession, dragSession, setViewport, moveNodes]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    // Middle mouse OR Space+Left OR Alt+Left starts infinite panning
    if (e.button === 1 || ((spacePressed || e.altKey) && e.button === 0)) {
      e.preventDefault();
      setPanSession({
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialPanX: viewport.panX,
        initialPanY: viewport.panY,
      });
      return;
    }

    if (e.button === 2) {
      e.preventDefault();
      setWireDraft(null);
      return;
    }

    if (e.button === 0) {
      if (wireDraft) {
        setWireDraft(null);
      } else {
        clearSelection();
      }
    }
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    const snappedX = snapToGrid(world.x);
    const snappedY = snapToGrid(world.y);
    if (snappedX !== cursorGridPos.x || snappedY !== cursorGridPos.y) {
      setCursorGridPos({ x: snappedX, y: snappedY });
    }
  };

  const handleNodePointerDown = (
    e: ReactPointerEvent<SVGGElement>,
    nodeId: string,
  ) => {
    if (e.button === 1 || spacePressed || e.altKey) {
      return;
    }
    if (e.button !== 0) return;

    e.stopPropagation();

    const currentlySelected = selectedNodeIds.includes(nodeId);
    if (!currentlySelected && !e.shiftKey) {
      selectNode(nodeId, false);
    } else if (e.shiftKey) {
      selectNode(nodeId, true);
    }

    const activeIds =
      e.shiftKey || currentlySelected
        ? useCircuitStore.getState().selectedNodeIds
        : [nodeId];

    const startWorld = screenToWorld(e.clientX, e.clientY);
    const currentNodes = useCircuitStore.getState().nodes;
    const items = currentNodes
      .filter((n) => activeIds.includes(n.id))
      .map((n) => ({ id: n.id, x: n.x, y: n.y }));

    setDragSession({
      startWorldX: startWorld.x,
      startWorldY: startWorld.y,
      items,
    });
  };

  const handlePinClick = (nodeId: string, pinId: string) => {
    if (!wireDraft) {
      setWireDraft({ nodeId, pinId });
      return;
    }

    if (wireDraft.nodeId === nodeId && wireDraft.pinId === pinId) {
      setWireDraft(null);
      return;
    }

    addWire(wireDraft.nodeId, wireDraft.pinId, nodeId, pinId);
    setWireDraft(null);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-nexgate-component')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const type =
      e.dataTransfer.getData('application/x-nexgate-component') ||
      e.dataTransfer.getData('text/plain');
    if (!type || !getComponentSpec(type)) return;

    const spec = getComponentSpec(type)!;
    const world = screenToWorld(e.clientX, e.clientY);
    addNode(type, world.x - spec.width / 2, world.y - spec.height / 2);
  };

  // Connected electrical net highlighting
  const highlightedNetWireIds = useMemo(
    () => getConnectedNetWireIds(selectedWireId, wires),
    [selectedWireId, wires],
  );

  // Junction dots where 3+ wire branches meet
  const junctionDots = useMemo(
    () => computeJunctionDots(wires, nodes),
    [wires, nodes],
  );

  const junctionScreenSet = useMemo(() => {
    const highlightedPts = new Set<string>();
    for (const wire of wires) {
      if (!highlightedNetWireIds.has(wire.id)) continue;
      const pts = getWirePoints(wire, nodes);
      for (const pt of pts) {
        highlightedPts.add(`${pt.x},${pt.y}`);
      }
    }
    return highlightedPts;
  }, [wires, nodes, highlightedNetWireIds]);

  // Live 90-degree wire preview while drawing
  const draftPreviewPoints = useMemo(() => {
    if (!wireDraft) return null;
    const srcNode = nodes.find((n) => n.id === wireDraft.nodeId);
    if (!srcNode) return null;
    const start = getPinWorldPos(srcNode, wireDraft.pinId);
    if (!start) return null;
    const startDir = getPinExitVector(srcNode, wireDraft.pinId);
    const dx = cursorGridPos.x - start.x;
    const dy = cursorGridPos.y - start.y;
    const endDir =
      Math.abs(dx) >= Math.abs(dy)
        ? { dx: dx >= 0 ? -1 : 1, dy: 0 }
        : { dx: 0, dy: dy >= 0 ? -1 : 1 };
    return computeOrthogonalRoute(start, startDir, cursorGridPos, endDir);
  }, [wireDraft, nodes, cursorGridPos]);

  const gridSpacing = GRID_SIZE * viewport.zoom;
  const halfGrid = gridSpacing / 2;

  return (
    <main
      ref={containerRef}
      aria-label="Schematic Canvas"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onContextMenu={(e) => e.preventDefault()}
      onTouchStart={(e) => {
        if (e.touches.length === 2) {
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
          pinchRef.current = {
            dist,
            midX: (t0.clientX + t1.clientX) / 2,
            midY: (t0.clientY + t1.clientY) / 2,
          };
        }
      }}
      onTouchMove={(e) => {
        if (e.touches.length === 2 && pinchRef.current) {
          const rect = containerRef.current?.getBoundingClientRect();
          if (!rect) return;
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          const nextDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
          const scaleDelta = nextDist / Math.max(1, pinchRef.current.dist);
          const nextZoom = Math.min(
            3,
            Math.max(0.25, Number((viewport.zoom * scaleDelta).toFixed(3))),
          );
          const cursorX = pinchRef.current.midX - rect.left;
          const cursorY = pinchRef.current.midY - rect.top;
          const worldX = (cursorX - viewport.panX) / viewport.zoom;
          const worldY = (cursorY - viewport.panY) / viewport.zoom;
          setViewport({
            zoom: nextZoom,
            panX: cursorX - worldX * nextZoom,
            panY: cursorY - worldY * nextZoom,
          });
          pinchRef.current.dist = nextDist;
        }
      }}
      onTouchEnd={() => {
        pinchRef.current = null;
      }}
      className={`relative flex-1 overflow-hidden bg-canvas select-none ${
        panSession ? 'cursor-grabbing' : spacePressed ? 'cursor-grab' : 'cursor-default'
      }`}
    >
      <svg
        className="w-full h-full block"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
      >
        <defs>
          <pattern
            id="nexgate-infinite-dot-grid"
            width={gridSpacing}
            height={gridSpacing}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${viewport.panX - halfGrid}, ${viewport.panY - halfGrid})`}
          >
            <circle
              cx={halfGrid}
              cy={halfGrid}
              r={Math.max(0.75, Math.min(1.5, viewport.zoom))}
              fill="#1E1B2E"
            />
          </pattern>
        </defs>

        {/* Infinite Background Dot Grid */}
        <rect width="100%" height="100%" fill="url(#nexgate-infinite-dot-grid)" />

        {/* World Space Layer */}
        <g transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}>
          {/* Orthogonal 90-degree Wires */}
          {wires.map((wire) => {
            const pts = getWirePoints(wire, nodes);
            if (pts.length < 2) return null;
            const pointsAttr = pts.map((p) => `${p.x},${p.y}`).join(' ');
            const isHighlighted = highlightedNetWireIds.has(wire.id);

            return (
              <g
                key={wire.id}
                onPointerDown={(e) => {
                  if (e.button !== 0 || spacePressed || e.altKey) return;
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  selectWire(wire.id);
                }}
                className="cursor-pointer"
              >
                {/* Wide invisible hit target for easy net clicking */}
                <polyline
                  points={pointsAttr}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="12"
                  strokeLinejoin="miter"
                />
                <polyline
                  points={pointsAttr}
                  fill="none"
                  stroke={isHighlighted ? '#A78BFA' : '#3B3558'}
                  strokeWidth={isHighlighted ? 2.5 : 1.75}
                  strokeLinejoin="miter"
                />
              </g>
            );
          })}

          {/* In-progress Wire Draft Preview */}
          {draftPreviewPoints && draftPreviewPoints.length >= 2 && (
            <polyline
              points={draftPreviewPoints.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#A78BFA"
              strokeWidth="1.75"
              strokeDasharray="5 4"
              pointerEvents="none"
            />
          )}

          {/* Junction Dots */}
          {junctionDots.map((pt) => {
            const key = `${pt.x},${pt.y}`;
            const isHighlighted = junctionScreenSet.has(key);
            return (
              <rect
                key={key}
                x={pt.x - 3}
                y={pt.y - 3}
                width="6"
                height="6"
                rx="1"
                fill={isHighlighted ? '#A78BFA' : '#8A84A3'}
                pointerEvents="none"
              />
            );
          })}

          {/* Placed Components */}
          {nodes.map((node) => (
            <GateSymbol
              key={node.id}
              node={node}
              selected={selectedNodeIds.includes(node.id)}
              activeWireStart={wireDraft}
              hoveredPinId={hoveredPin?.nodeId === node.id ? hoveredPin.pin.id : null}
              onNodePointerDown={handleNodePointerDown}
              onPinClick={handlePinClick}
              onPinHover={setHoveredPin}
            />
          ))}
        </g>
      </svg>

      {/* Empty Canvas Prompt */}
      {nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-4">
          <div className="border border-outline bg-surface-container px-5 py-4 rounded-sm max-w-md text-center">
            <div className="font-mono text-mono-sm text-accent uppercase tracking-wider mb-1">
              EMPTY SCHEMATIC CANVAS
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Drag or click a gate from the left drawer to place it on the 20px grid. Click any two pins to route a 90° orthogonal trace.
            </p>
          </div>
        </div>
      )}

      {/* Pin Hover Tooltip */}
      {hoveredPin && (
        <div
          style={{
            left: hoveredPin.worldX * viewport.zoom + viewport.panX + 12,
            top: hoveredPin.worldY * viewport.zoom + viewport.panY - 30,
          }}
          className="absolute z-20 pointer-events-none border border-outline-strong bg-surface-container px-2 py-1 rounded-sm font-mono text-mono-sm text-on-surface tabular-nums whitespace-nowrap"
        >
          <span className="text-accent">{hoveredPin.pin.label}</span>
          <span className="text-on-surface-variant">
            {' '}
            • {hoveredPin.pin.direction.toUpperCase()} ({hoveredPin.worldX}, {hoveredPin.worldY})
          </span>
        </div>
      )}

      {/* Active Wire Mode Banner */}
      {wireDraft && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 border border-primary bg-surface-container px-3 py-1 rounded-sm font-mono text-mono-sm text-accent pointer-events-none">
          ROUTING 90° WIRE — CLICK TARGET PIN OR ESC TO CANCEL
        </div>
      )}

      {/* Bottom-left Coordinate & Zoom Bar */}
      <div className="absolute left-3 bottom-3 border border-outline bg-surface-container px-2.5 py-1 rounded-sm flex items-center gap-3 font-mono text-mono-sm text-on-surface-variant tabular-nums">
        <span>X: {cursorGridPos.x}</span>
        <span>Y: {cursorGridPos.y}</span>
        <span>ZOOM: {Math.round(viewport.zoom * 100)}%</span>
        <span className="text-accent">GRID: 20px</span>
        <button
          type="button"
          onClick={resetViewport}
          className="border-l border-outline pl-2.5 text-on-surface-variant hover:text-on-surface transition-colors"
        >
          RESET VIEW
        </button>
      </div>

      {/* Bottom-right Controls Legend */}
      <div className="hidden lg:flex absolute right-3 bottom-3 border border-outline bg-surface-container px-2.5 py-1 rounded-sm items-center gap-3 font-mono text-mono-sm text-on-surface-variant">
        <span>SPACE+DRAG / MID-MOUSE: PAN</span>
        <span>WHEEL: ZOOM</span>
        <span>R: ROTATE</span>
        <span>DEL: DELETE</span>
      </div>
    </main>
  );
}
