import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { formatTimingSummary } from '../data/timingSpecs';
import {
  getComponentSpec,
  getNodeDimensions,
  getPinExitVector,
  getPinWorldPos,
  GRID_SIZE,
  snapToGrid,
} from '../data/components';
import { sharedSimRunner } from '../engine/simRunner';
import { useCircuitStore } from '../store/useCircuitStore';
import type { LogicValue, PinDefinition, WirePoint } from '../types/circuit';
import {
  computeWorldViewportRect,
  cullVisibleNodes,
  cullVisibleWires,
  isPointInWorldRect,
  LOD_ZOOM_THRESHOLD,
} from '../utils/viewportCulling';
import {
  computeJunctionDots,
  computeOrthogonalRoute,
  getConnectedNetWireIds,
  getWirePoints,
} from '../utils/wireRouter';
import { formatAnalogUnit } from './AnalogSymbols';
import { GateSymbol, type HoveredPinInfo } from './GateSymbol';
import { PinContextMenu } from './PinContextMenu';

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

interface MarqueeSession {
  startWorldX: number;
  startWorldY: number;
  currWorldX: number;
  currWorldY: number;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

function normalizeBindKey(e: KeyboardEvent): string | null {
  if (e.code === 'Space' || e.key === ' ') return 'Space';
  if (/^[a-zA-Z]$/.test(e.key)) return e.key.toUpperCase();
  return null;
}

function resolveWireStroke(
  value: LogicValue | undefined,
  simActive: boolean,
  isHighlighted: boolean,
  voltage?: number,
): { color: string; width: number; dash?: string } {
  if (isHighlighted) {
    return {
      color: simActive ? '#F0EEF6' : '#A78BFA',
      width: 2.75,
    };
  }
  if (!simActive) {
    return { color: '#3B3558', width: 1.75 };
  }
  if (voltage !== undefined && Number.isFinite(voltage)) {
    if (voltage >= 2.0) return { color: '#10B981', width: 2.25 };
    if (voltage <= -0.5) return { color: '#38BDF8', width: 2.25 };
    if (voltage > 0.25) return { color: '#A78BFA', width: 2.1 };
    return { color: '#475569', width: 1.75 };
  }
  if (value === undefined) {
    return { color: '#3B3558', width: 1.75 };
  }
  if (value === 1) {
    return { color: '#10B981', width: 2.25 };
  }
  if (value === 'X') {
    return { color: '#EF4444', width: 2.25 };
  }
  if (value === 'Z') {
    return { color: '#F59E0B', width: 1.5, dash: '4 3' };
  }
  return { color: '#334155', width: 1.75 };
}

export function Canvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const selectedNodeIds = useCircuitStore((s) => s.selectedNodeIds);
  const selectedWireId = useCircuitStore((s) => s.selectedWireId);
  const viewport = useCircuitStore((s) => s.viewport);
  const cursorGridPos = useCircuitStore((s) => s.cursorGridPos);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const clockHz = useCircuitStore((s) => s.clockHz);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const workspaceMode = useCircuitStore((s) => s.workspaceMode);
  const timingMode = useCircuitStore((s) => s.timingMode);
  const ercViolations = useCircuitStore((s) => s.ercViolations);
  const timingViolations = useCircuitStore((s) => s.timingViolations);
  const oscillatingNodeIds = useCircuitStore((s) => s.oscillatingNodeIds);
  const oscillatingWireIds = useCircuitStore((s) => s.oscillatingWireIds);
  const criticalPathNs = useCircuitStore((s) => s.criticalPathNs);

  const setViewport = useCircuitStore((s) => s.setViewport);
  const resetViewport = useCircuitStore((s) => s.resetViewport);
  const setCursorGridPos = useCircuitStore((s) => s.setCursorGridPos);
  const setMemoryEditorNodeId = useCircuitStore((s) => s.setMemoryEditorNodeId);
  const applySimFrameSnapshot = useCircuitStore((s) => s.applySimFrameSnapshot);
  const setPinFault = useCircuitStore((s) => s.setPinFault);
  const addNode = useCircuitStore((s) => s.addNode);
  const moveNodes = useCircuitStore((s) => s.moveNodes);
  const rotateSelectedNodes = useCircuitStore((s) => s.rotateSelectedNodes);
  const deleteSelection = useCircuitStore((s) => s.deleteSelection);
  const addWire = useCircuitStore((s) => s.addWire);
  const selectNode = useCircuitStore((s) => s.selectNode);
  const selectNodes = useCircuitStore((s) => s.selectNodes);
  const selectWire = useCircuitStore((s) => s.selectWire);
  const clearSelection = useCircuitStore((s) => s.clearSelection);
  const packSelectedAsSubCircuit = useCircuitStore((s) => s.packSelectedAsSubCircuit);
  const unpackSelectedSubCircuit = useCircuitStore((s) => s.unpackSelectedSubCircuit);
  const toggleSwitchNode = useCircuitStore((s) => s.toggleSwitchNode);
  const setSwitchNodeValue = useCircuitStore((s) => s.setSwitchNodeValue);
  const toggleDipBit = useCircuitStore((s) => s.toggleDipBit);
  const toggleSevenSegPolarity = useCircuitStore((s) => s.toggleSevenSegPolarity);
  const toggleAnalogSwitchNode = useCircuitStore((s) => s.toggleAnalogSwitchNode);
  const setNodeKeyBind = useCircuitStore((s) => s.setNodeKeyBind);
  const evaluateSimulation = useCircuitStore((s) => s.evaluateSimulation);

  const [spacePressed, setSpacePressed] = useState(false);
  const [panSession, setPanSession] = useState<PanSession | null>(null);
  const [dragSession, setDragSession] = useState<DragSession | null>(null);
  const [marqueeSession, setMarqueeSession] = useState<MarqueeSession | null>(null);
  const [subNameDraft, setSubNameDraft] = useState('SUB1');
  const [subError, setSubError] = useState<string | null>(null);
  const [wireDraft, setWireDraft] = useState<{ nodeId: string; pinId: string } | null>(null);
  const [hoveredPin, setHoveredPin] = useState<HoveredPinInfo | null>(null);
  const [pinContextMenu, setPinContextMenu] = useState<{
    nodeId: string;
    nodeLabel: string;
    pin: PinDefinition;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [awaitingKeyBindNodeId, setAwaitingKeyBindNodeId] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });

  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: rect.width, height: rect.height });
      }
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const simActive = simulationStatus !== 'idle';

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const state = useCircuitStore.getState().viewport;
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - state.panX) / state.zoom,
      y: (clientY - rect.top - state.panY) / state.zoom,
    };
  };

  // Decoupled rAF simulation loop (up to 1 kHz clock batching, <= 60 FPS UI commits)
  useEffect(() => {
    if (simulationStatus !== 'running') {
      sharedSimRunner.stop();
      return;
    }
    sharedSimRunner.start(
      () => {
        const st = useCircuitStore.getState();
        return {
          nodes: st.nodes,
          wires: st.wires,
          clockHz: st.clockHz,
          requirePower: st.requirePower,
          timingMode: st.timingMode,
          applyFaults: st.workspaceMode === 'research',
          integrationMethod: st.integrationMethod,
          thresholdFamily: st.thresholdFamily,
          acSweep: st.analogAnalysisMode === 'ac',
        };
      },
      (snapshot) => {
        applySimFrameSnapshot(snapshot);
      },
    );
    return () => sharedSimRunner.stop();
  }, [simulationStatus, clockHz, applySimFrameSnapshot]);

  // Non-passive wheel listener for cursor-anchored zoom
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

  // Keyboard shortcuts: Undo/Redo, Switch KeyBinds, Space Pan, R Rotate, Delete, Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;

      // Capture key bind if user clicked "BIND KEY"
      if (awaitingKeyBindNodeId) {
        e.preventDefault();
        if (e.key === 'Escape') {
          setAwaitingKeyBindNodeId(null);
          return;
        }
        const bound = normalizeBindKey(e);
        if (bound) {
          setNodeKeyBind(awaitingKeyBindNodeId, bound);
          setAwaitingKeyBindNodeId(null);
        }
        return;
      }

      // Undo / Redo (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z)
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          useCircuitStore.temporal.getState().undo();
          if (useCircuitStore.getState().simulationStatus !== 'idle') {
            evaluateSimulation();
          }
          return;
        }
        if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
          e.preventDefault();
          useCircuitStore.temporal.getState().redo();
          if (useCircuitStore.getState().simulationStatus !== 'idle') {
            evaluateSimulation();
          }
          return;
        }
      }

      // Bound Switch / Push Button keys (A-Z, Space)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const keyToken = normalizeBindKey(e);
        if (keyToken) {
          const matchingSwitches = useCircuitStore
            .getState()
            .nodes.filter(
              (n) =>
                (n.type === 'SWITCH' || n.type === 'PUSH_BTN') &&
                n.keyBind === keyToken,
            );

          if (matchingSwitches.length > 0) {
            e.preventDefault();
            if (!e.repeat) {
              for (const sw of matchingSwitches) {
                if (sw.type === 'SWITCH') {
                  toggleSwitchNode(sw.id);
                } else {
                  setSwitchNodeValue(sw.id, 1);
                }
              }
            }
            return;
          }
        }
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey) {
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
      if (isEditableElement(e.target)) return;

      const keyToken = normalizeBindKey(e);
      if (keyToken) {
        const matchingPushBtns = useCircuitStore
          .getState()
          .nodes.filter(
            (n) => n.type === 'PUSH_BTN' && n.keyBind === keyToken,
          );
        for (const btn of matchingPushBtns) {
          setSwitchNodeValue(btn.id, 0);
        }
      }

      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    const handleBlur = () => {
      setSpacePressed(false);
      setPanSession(null);
      setDragSession(null);
      setAwaitingKeyBindNodeId(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    awaitingKeyBindNodeId,
    setNodeKeyBind,
    evaluateSimulation,
    toggleSwitchNode,
    setSwitchNodeValue,
    rotateSelectedNodes,
    deleteSelection,
    clearSelection,
    wireDraft,
  ]);

  // Global pointer tracking during pan, component drag, or marquee drag-select
  useEffect(() => {
    if (!panSession && !dragSession && !marqueeSession) return;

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

      if (marqueeSession) {
        const currWorld = screenToWorld(e.clientX, e.clientY);
        setMarqueeSession((prev) =>
          prev
            ? {
                ...prev,
                currWorldX: currWorld.x,
                currWorldY: currWorld.y,
              }
            : null,
        );
      }
    };

    const handlePointerUp = () => {
      if (marqueeSession) {
        const minX = Math.min(marqueeSession.startWorldX, marqueeSession.currWorldX);
        const maxX = Math.max(marqueeSession.startWorldX, marqueeSession.currWorldX);
        const minY = Math.min(marqueeSession.startWorldY, marqueeSession.currWorldY);
        const maxY = Math.max(marqueeSession.startWorldY, marqueeSession.currWorldY);

        if (maxX - minX >= 6 || maxY - minY >= 6) {
          const allNodes = useCircuitStore.getState().nodes;
          const hitIds = allNodes
            .filter((n) => {
              const { width, height } = getNodeDimensions(n);
              return !(
                n.x + width < minX ||
                n.x > maxX ||
                n.y + height < minY ||
                n.y > maxY
              );
            })
            .map((n) => n.id);
          selectNodes(hitIds);
        } else {
          clearSelection();
        }
      }
      setPanSession(null);
      setDragSession(null);
      setMarqueeSession(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [panSession, dragSession, marqueeSession, setViewport, moveNodes, selectNodes, clearSelection]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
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
      setAwaitingKeyBindNodeId(null);
      setSubError(null);
      if (wireDraft) {
        setWireDraft(null);
      } else {
        const startWorld = screenToWorld(e.clientX, e.clientY);
        setMarqueeSession({
          startWorldX: startWorld.x,
          startWorldY: startWorld.y,
          currWorldX: startWorld.x,
          currWorldY: startWorld.y,
        });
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
    setAwaitingKeyBindNodeId(null);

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

  const highlightedNetWireIds = useMemo(
    () => getConnectedNetWireIds(selectedWireId, wires),
    [selectedWireId, wires],
  );

  const junctionDots = useMemo(
    () => computeJunctionDots(wires, nodes),
    [wires, nodes],
  );

  const wirePointsById = useMemo(() => {
    const map = new Map<string, WirePoint[]>();
    for (const wire of wires) {
      map.set(wire.id, getWirePoints(wire, nodes));
    }
    return map;
  }, [wires, nodes]);

  const worldViewRect = useMemo(
    () => computeWorldViewportRect(viewport, canvasSize.width, canvasSize.height),
    [viewport, canvasSize.width, canvasSize.height],
  );

  const pinnedNodeIds = useMemo(() => {
    const set = new Set(selectedNodeIds);
    if (wireDraft) set.add(wireDraft.nodeId);
    return set;
  }, [selectedNodeIds, wireDraft]);

  const visibleNodes = useMemo(
    () => cullVisibleNodes(nodes, worldViewRect, pinnedNodeIds),
    [nodes, worldViewRect, pinnedNodeIds],
  );

  const visibleWires = useMemo(
    () => cullVisibleWires(wires, wirePointsById, worldViewRect, highlightedNetWireIds),
    [wires, wirePointsById, worldViewRect, highlightedNetWireIds],
  );

  const visibleJunctionDots = useMemo(
    () => junctionDots.filter((pt) => isPointInWorldRect(pt, worldViewRect)),
    [junctionDots, worldViewRect],
  );

  const lowDetail = viewport.zoom < LOD_ZOOM_THRESHOLD;

  const junctionMetaMap = useMemo(() => {
    const map = new Map<string, { highlighted: boolean; value: LogicValue | undefined }>();
    for (const wire of visibleWires) {
      const isHighlighted = highlightedNetWireIds.has(wire.id);
      const pts = wirePointsById.get(wire.id) ?? [];
      for (const pt of pts) {
        const key = `${pt.x},${pt.y}`;
        const prev = map.get(key);
        map.set(key, {
          highlighted: Boolean(prev?.highlighted || isHighlighted),
          value: wire.value ?? prev?.value,
        });
      }
    }
    return map;
  }, [visibleWires, wirePointsById, highlightedNetWireIds]);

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

  const selectedBindableSwitch = useMemo(() => {
    if (selectedNodeIds.length !== 1) return null;
    const node = nodes.find((n) => n.id === selectedNodeIds[0]);
    if (!node || (node.type !== 'SWITCH' && node.type !== 'PUSH_BTN')) return null;
    return node;
  }, [selectedNodeIds, nodes]);

  const hoveredPinNode = hoveredPin
    ? nodes.find((n) => n.id === hoveredPin.nodeId)
    : undefined;
  const hoveredPinValue = hoveredPin
    ? hoveredPinNode?.state?.[hoveredPin.pin.id]
    : undefined;

  const contendedWireIds = useMemo(() => {
    const set = new Set<string>();
    for (const v of ercViolations) {
      for (const wId of v.wireIds) set.add(wId);
    }
    return set;
  }, [ercViolations]);

  const ercNodeIds = useMemo(() => {
    const set = new Set<string>();
    for (const v of ercViolations) {
      for (const nId of v.nodeIds) set.add(nId);
    }
    return set;
  }, [ercViolations]);

  const oscNodeIdSet = useMemo(() => new Set(oscillatingNodeIds), [oscillatingNodeIds]);
  const oscWireIdSet = useMemo(() => new Set(oscillatingWireIds), [oscillatingWireIds]);

  const timingViolationByNodeId = useMemo(() => {
    const map = new Map<string, (typeof timingViolations)[number]>();
    for (const v of timingViolations) {
      if (!map.has(v.nodeId)) map.set(v.nodeId, v);
    }
    return map;
  }, [timingViolations]);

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

        <rect width="100%" height="100%" fill="url(#nexgate-infinite-dot-grid)" />

        <g transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}>
          {/* Orthogonal 90-degree Wires (Viewport-Culled) */}
          {visibleWires.map((wire) => {
            const pts = wirePointsById.get(wire.id) ?? [];
            if (pts.length < 2) return null;
            const pointsAttr = pts.map((p) => `${p.x},${p.y}`).join(' ');
            const isHighlighted = highlightedNetWireIds.has(wire.id);
            const isContended = contendedWireIds.has(wire.id);
            const isOscillatingWire = oscWireIdSet.has(wire.id);
            const strokeStyle =
              isContended || isOscillatingWire
                ? {
                    color: '#EF4444',
                    width: isHighlighted || isOscillatingWire ? 3 : 2.5,
                    dash: isContended && !isOscillatingWire ? '5 3' : undefined,
                  }
                : resolveWireStroke(wire.value, simActive, isHighlighted, wire.voltage);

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
                  stroke={strokeStyle.color}
                  strokeWidth={wire.busValue ? Math.max(3, strokeStyle.width) : strokeStyle.width}
                  strokeDasharray={strokeStyle.dash}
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

          {/* Junction Dots (Viewport-Culled) */}
          {visibleJunctionDots.map((pt) => {
            const key = `${pt.x},${pt.y}`;
            const meta = junctionMetaMap.get(key);
            const fillColor = meta?.highlighted
              ? '#F0EEF6'
              : simActive && meta?.value === 1
                ? '#10B981'
                : simActive && meta?.value === 'X'
                  ? '#EF4444'
                  : simActive && meta?.value === 'Z'
                    ? '#F59E0B'
                    : '#8A84A3';
            return (
              <rect
                key={key}
                x={pt.x - 3}
                y={pt.y - 3}
                width="6"
                height="6"
                rx="1"
                fill={fillColor}
                pointerEvents="none"
              />
            );
          })}

          {/* Placed Components (Viewport-Culled + <40% Zoom LOD) */}
          {visibleNodes.map((node) => (
            <GateSymbol
              key={node.id}
              node={node}
              selected={selectedNodeIds.includes(node.id)}
              simActive={simActive}
              requirePower={requirePower}
              lowDetail={lowDetail}
              activeWireStart={wireDraft}
              hoveredPinId={hoveredPin?.nodeId === node.id ? hoveredPin.pin.id : null}
              timingViolation={
                workspaceMode === 'research' ? timingViolationByNodeId.get(node.id) : undefined
              }
              hasErcContention={ercNodeIds.has(node.id)}
              isOscillating={oscNodeIdSet.has(node.id)}
              showFaults={workspaceMode === 'research'}
              onNodePointerDown={handleNodePointerDown}
              onNodeDoubleClick={(nId) => {
                if (
                  workspaceMode === 'research' &&
                  (node.type === 'ROM_LUT' || node.type === 'RAM_LUT')
                ) {
                  setMemoryEditorNodeId(nId);
                }
              }}
              onPinClick={handlePinClick}
              onPinContextMenu={(info) => {
                if (workspaceMode !== 'research') return;
                const targetNode = nodes.find((n) => n.id === info.nodeId);
                if (!targetNode) return;
                setPinContextMenu({
                  nodeId: info.nodeId,
                  nodeLabel: targetNode.label,
                  pin: info.pin,
                  clientX: info.clientX,
                  clientY: info.clientY,
                });
              }}
              onPinHover={setHoveredPin}
              onToggleSwitch={toggleSwitchNode}
              onSetSwitchValue={setSwitchNodeValue}
              onToggleDipBit={toggleDipBit}
              onToggleSevenSegPolarity={toggleSevenSegPolarity}
              onToggleAnalogSwitch={toggleAnalogSwitchNode}
            />
          ))}

          {/* Marquee Drag-Select Box */}
          {marqueeSession && (
            <rect
              x={Math.min(marqueeSession.startWorldX, marqueeSession.currWorldX)}
              y={Math.min(marqueeSession.startWorldY, marqueeSession.currWorldY)}
              width={Math.abs(marqueeSession.currWorldX - marqueeSession.startWorldX)}
              height={Math.abs(marqueeSession.currWorldY - marqueeSession.startWorldY)}
              fill="#A78BFA"
              fillOpacity="0.08"
              stroke="#A78BFA"
              strokeWidth="1"
              strokeDasharray="4 3"
              pointerEvents="none"
            />
          )}
        </g>
      </svg>

      {/* Multi-Select Pack / Sub-Circuit Unpack HUD */}
      {selectedNodeIds.length >= 2 && (
        <div className="absolute top-3 left-3 border border-primary bg-surface-container px-2.5 py-1.5 rounded-sm flex flex-wrap items-center gap-2 font-mono text-mono-sm">
          <span className="text-accent font-semibold tabular-nums">
            {selectedNodeIds.length} SELECTED
          </span>
          <input
            type="text"
            value={subNameDraft}
            onChange={(e) => setSubNameDraft(e.target.value)}
            placeholder="SUB1"
            maxLength={24}
            className="w-24 px-1.5 py-0.5 bg-surface border border-outline rounded-sm text-on-surface focus:outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={() => {
              const res = packSelectedAsSubCircuit(subNameDraft);
              if (!res.ok) setSubError(res.error ?? 'Could not pack selection.');
              else {
                setSubError(null);
                setSubNameDraft(`SUB${Math.floor(Math.random() * 90 + 10)}`);
              }
            }}
            className="px-2.5 py-0.5 bg-primary border border-primary rounded-sm text-on-primary font-semibold hover:bg-primary-strong transition-colors"
          >
            PACK SUB-CIRCUIT
          </button>
          {subError && <span className="text-amber-400">{subError}</span>}
        </div>
      )}

      {selectedNodeIds.length === 1 &&
        (() => {
          const single = nodes.find((n) => n.id === selectedNodeIds[0]);
          if (single?.subCircuit) {
            return (
              <div className="absolute top-3 left-3 border border-primary bg-surface-container px-2.5 py-1.5 rounded-sm flex items-center gap-2 font-mono text-mono-sm">
                <span className="text-accent">
                  IC:{single.label} ({single.subCircuit.nodes.length} nodes)
                </span>
                <button
                  type="button"
                  onClick={() => unpackSelectedSubCircuit()}
                  className="px-2 py-0.5 bg-surface border border-outline rounded-sm text-on-surface hover:border-primary transition-colors"
                >
                  UNPACK
                </button>
              </div>
            );
          }
          if (
            workspaceMode === 'research' &&
            (single?.type === 'ROM_LUT' || single?.type === 'RAM_LUT')
          ) {
            const cfg =
              single.type === 'RAM_LUT'
                ? (single.ramConfig ?? { addressBits: 4, dataBits: 4, table: [] })
                : (single.romConfig ?? { addressBits: 4, dataBits: 4, table: [] });
            return (
              <div className="absolute top-3 left-3 border border-primary bg-surface-container px-2.5 py-1.5 rounded-sm flex items-center gap-2 font-mono text-mono-sm">
                <span className="text-accent">
                  {single.label} ({1 << cfg.addressBits}x{cfg.dataBits})
                </span>
                <button
                  type="button"
                  onClick={() => setMemoryEditorNodeId(single.id)}
                  className="px-2 py-0.5 bg-primary border border-primary rounded-sm text-on-primary font-semibold hover:bg-primary-strong transition-colors"
                >
                  EDIT MEMORY TABLE
                </button>
              </div>
            );
          }
          return null;
        })()}

      {/* Empty Canvas Prompt */}
      {nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-4">
          <div className="border border-outline bg-surface-container px-5 py-4 rounded-sm max-w-md text-center">
            <div className="font-mono text-mono-sm text-accent uppercase tracking-wider mb-1">
              EMPTY UNIVERSAL SCHEMATIC CANVAS
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Build any Analog, Semiconductor, Digital, or Mixed-Signal circuit — drag sources, RLC passives, diodes, transistors, op-amps, gates, or 74xx ICs from the left drawer, wire pins at 90°, and hit RUN in the toolbar.
            </p>
          </div>
        </div>
      )}

      {/* Selected Switch Key-Bind Bar */}
      {selectedBindableSwitch && (
        <div className="absolute top-3 right-3 border border-outline-strong bg-surface-container px-3 py-1.5 rounded-sm flex items-center gap-2 font-mono text-mono-sm">
          <span className="text-on-surface-variant">
            {selectedBindableSwitch.label} KEY:
          </span>
          <span className="text-accent font-semibold">
            {awaitingKeyBindNodeId === selectedBindableSwitch.id
              ? 'PRESS A-Z OR SPACE...'
              : selectedBindableSwitch.keyBind ?? 'NONE'}
          </span>
          <button
            type="button"
            onClick={() =>
              setAwaitingKeyBindNodeId(
                awaitingKeyBindNodeId === selectedBindableSwitch.id
                  ? null
                  : selectedBindableSwitch.id,
              )
            }
            className="px-2 py-0.5 bg-surface border border-outline rounded-sm text-on-surface hover:border-primary transition-colors"
          >
            {awaitingKeyBindNodeId === selectedBindableSwitch.id ? 'CANCEL' : 'BIND KEY'}
          </button>
          {selectedBindableSwitch.keyBind && (
            <button
              type="button"
              onClick={() => setNodeKeyBind(selectedBindableSwitch.id, undefined)}
              className="px-1.5 py-0.5 bg-surface border border-outline rounded-sm text-on-surface-variant hover:text-on-surface transition-colors"
            >
              CLEAR
            </button>
          )}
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
            • {hoveredPin.pin.direction.toUpperCase()}
            {simActive && hoveredPinNode?.analogState?.pinVoltages?.[hoveredPin.pin.id] !== undefined
              ? ` • V=${formatAnalogUnit(hoveredPinNode.analogState.pinVoltages[hoveredPin.pin.id], 'V')}`
              : simActive && hoveredPinValue !== undefined
                ? ` • VAL=${hoveredPinValue}`
                : ''}{' '}
            ({hoveredPin.worldX}, {hoveredPin.worldY})
          </span>
          {workspaceMode === 'research' && hoveredPinNode && (
            <span className="text-accent"> • {formatTimingSummary(hoveredPinNode.type)}</span>
          )}
          {hoveredPinNode && ercNodeIds.has(hoveredPinNode.id) && (
            <span className="text-[#EF4444]">
              {' '}
              •{' '}
              {ercViolations.find((v) => v.nodeIds.includes(hoveredPinNode.id))?.kind === 'voltage_loop'
                ? 'VOLTAGE SOURCE LOOP'
                : 'ERC ALERT'}
            </span>
          )}
          {workspaceMode === 'research' &&
            hoveredPinNode &&
            timingViolationByNodeId.get(hoveredPinNode.id) && (
              <span className="text-[#EF4444]">
                {' '}
                • {timingViolationByNodeId.get(hoveredPinNode.id)!.kind.toUpperCase()} MARGIN{' '}
                {timingViolationByNodeId.get(hoveredPinNode.id)!.marginNs}ns
              </span>
            )}
        </div>
      )}

      {/* Active Wire Mode Banner */}
      {wireDraft && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 border border-primary bg-surface-container px-3 py-1 rounded-sm font-mono text-mono-sm text-accent pointer-events-none">
          ROUTING 90° WIRE — CLICK TARGET PIN OR ESC TO CANCEL
        </div>
      )}

      {/* Floating Mini-HUD: Cursor (X,Y) | Selected Net | Grid */}
      <div className="absolute left-3 bottom-3 border border-outline bg-surface-container px-2.5 py-1 rounded-sm flex items-center gap-3 font-mono text-mono-sm text-on-surface-variant tabular-nums">
        <span>X: {cursorGridPos.x}</span>
        <span>Y: {cursorGridPos.y}</span>
        <span>ZOOM: {Math.round(viewport.zoom * 100)}%</span>
        <span className="text-accent">GRID: 20px</span>
        {selectedWireId && (
          <span className="border-l border-outline pl-2.5 text-[#10B981]">
            NET:{' '}
            {(() => {
              const w = wires.find((item) => item.id === selectedWireId);
              if (!w) return '-';
              if (simActive && w.voltage !== undefined && Number.isFinite(w.voltage)) {
                const iPart =
                  w.current !== undefined && Number.isFinite(w.current)
                    ? ` • ${formatAnalogUnit(w.current, 'A')}`
                    : '';
                return `${formatAnalogUnit(w.voltage, 'V')}${iPart}`;
              }
              return simActive && w.value !== undefined ? String(w.value) : 'IDLE';
            })()}
          </span>
        )}
        {workspaceMode === 'research' && (
          <span className="border-l border-outline pl-2.5 text-accent font-semibold">
            RESEARCH
            {timingMode === 'real' && criticalPathNs > 0 ? ` • CRITICAL ${criticalPathNs}ns` : ''}
          </span>
        )}
        <button
          type="button"
          onClick={resetViewport}
          className="border-l border-outline pl-2.5 text-on-surface-variant hover:text-on-surface transition-colors"
        >
          RESET VIEW
        </button>
      </div>

      {/* Controls Legend */}
      <div className="hidden lg:flex absolute right-3 bottom-3 border border-outline bg-surface-container px-2.5 py-1 rounded-sm items-center gap-3 font-mono text-mono-sm text-on-surface-variant">
        <span>CTRL+K: PALETTE</span>
        <span>ALT+1..5: VIEW MODES</span>
        <span>R: ROTATE</span>
        <span>SPACE+DRAG: PAN</span>
      </div>

      {/* RESEARCH Mode Right-Click Pin Fault Injection Menu */}
      {workspaceMode === 'research' && pinContextMenu && (
        <PinContextMenu
          x={pinContextMenu.clientX}
          y={pinContextMenu.clientY}
          nodeLabel={pinContextMenu.nodeLabel}
          pinLabel={pinContextMenu.pin.label}
          currentFault={
            nodes.find((n) => n.id === pinContextMenu.nodeId)?.pinFaults?.[
              pinContextMenu.pin.id
            ]
          }
          onSelectFault={(fault) =>
            setPinFault(pinContextMenu.nodeId, pinContextMenu.pin.id, fault)
          }
          onClose={() => setPinContextMenu(null)}
        />
      )}
    </main>
  );
}
