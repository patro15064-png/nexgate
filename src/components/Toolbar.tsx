import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  HelpCircle,
  Lock,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Redo2,
  RotateCw,
  Save,
  Share2,
  Sparkles,
  StepForward,
  Trash2,
  Undo2,
  WifiOff,
  Users,
} from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import { encodeCircuitToShareHash } from '../utils/appBridge';
import { VIEW_MODES } from '../utils/viewModePrefs';
import {
  isAirGappedMode,
  setAirGappedMode,
  subscribeAirGappedMode,
} from '../utils/offlineGuard';
import {
  buildSavedCircuitSnapshot,
  saveVaultCircuit,
} from '../utils/vaultStorage';
import { NexGateCollaboration, sanitizeRoomId } from '../utils/collaboration';

interface ToolbarProps {
  onBackToLanding: () => void;
}

export function Toolbar({ onBackToLanding }: ToolbarProps) {
  const activeCircuitId = useCircuitStore((s) => s.activeCircuitId);
  const activeCreatedAt = useCircuitStore((s) => s.activeCreatedAt);
  const circuitName = useCircuitStore((s) => s.circuitName);
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const selectedNodeIds = useCircuitStore((s) => s.selectedNodeIds);
  const selectedWireId = useCircuitStore((s) => s.selectedWireId);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const clockHz = useCircuitStore((s) => s.clockHz);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const shortcutsModalOpen = useCircuitStore((s) => s.shortcutsModalOpen);
  const workspaceMode = useCircuitStore((s) => s.workspaceMode);
  const viewMode = useCircuitStore((s) => s.viewMode);
  const timingMode = useCircuitStore((s) => s.timingMode);
  const ercViolations = useCircuitStore((s) => s.ercViolations);
  const timingViolations = useCircuitStore((s) => s.timingViolations);
  const hazardEvents = useCircuitStore((s) => s.hazardEvents);
  const oscillatingNodeIds = useCircuitStore((s) => s.oscillatingNodeIds);
  const simLoadPct = useCircuitStore((s) => s.simLoadPct);
  const simFps = useCircuitStore((s) => s.simFps);

  const setCircuitName = useCircuitStore((s) => s.setCircuitName);
  const setLeftDrawerOpen = useCircuitStore((s) => s.setLeftDrawerOpen);
  const setLeftDrawerTab = useCircuitStore((s) => s.setLeftDrawerTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setRightStudioTab = useCircuitStore((s) => s.setRightStudioTab);
  const setShortcutsModalOpen = useCircuitStore((s) => s.setShortcutsModalOpen);
  const setExportModalOpen = useCircuitStore((s) => s.setExportModalOpen);
  const setWorkspaceMode = useCircuitStore((s) => s.setWorkspaceMode);
  const setViewMode = useCircuitStore((s) => s.setViewMode);
  const setTimingMode = useCircuitStore((s) => s.setTimingMode);
  const selectNode = useCircuitStore((s) => s.selectNode);
  const clearAllPinFaults = useCircuitStore((s) => s.clearAllPinFaults);

  const activeFaultCount = nodes.reduce(
    (sum, n) => sum + (n.pinFaults ? Object.keys(n.pinFaults).length : 0),
    0,
  );
  const setSimulationStatus = useCircuitStore((s) => s.setSimulationStatus);
  const setClockHz = useCircuitStore((s) => s.setClockHz);
  const setRequirePower = useCircuitStore((s) => s.setRequirePower);
  const stepSimulation = useCircuitStore((s) => s.stepSimulation);
  const evaluateSimulation = useCircuitStore((s) => s.evaluateSimulation);
  const rotateSelectedNodes = useCircuitStore((s) => s.rotateSelectedNodes);
  const deleteSelection = useCircuitStore((s) => s.deleteSelection);
  const setActiveCircuitMeta = useCircuitStore((s) => s.setActiveCircuitMeta);
  const loadCircuit = useCircuitStore((s) => s.loadCircuit);
  const setCommandPaletteOpen = useCircuitStore((s) => s.setCommandPaletteOpen);

  const [savedFlash, setSavedFlash] = useState(false);
  const [shareFlash, setShareFlash] = useState(false);
  const [airGapped, setAirGapped] = useState(() => isAirGappedMode());
  const collabRef = useRef<NexGateCollaboration | null>(null);
  const [collabRoom, setCollabRoom] = useState('');
  const [collabPeers, setCollabPeers] = useState(0);

  useEffect(() => {
    return subscribeAirGappedMode(() => setAirGapped(isAirGappedMode()));
  }, []);

  useEffect(() => {
    if (!collabRef.current) return;
    const snapshot = buildSavedCircuitSnapshot(
      circuitName,
      nodes,
      wires,
      activeCircuitId ?? undefined,
      activeCreatedAt ?? undefined,
    );
    collabRef.current.publish(snapshot);
  }, [nodes, wires, circuitName, activeCircuitId, activeCreatedAt]);

  useEffect(() => () => collabRef.current?.close(), []);

  const isRunning = simulationStatus === 'running';
  const isOscillating = simulationStatus === 'oscillation';
  const hasNodeSelection = selectedNodeIds.length > 0;
  const hasAnySelection = hasNodeSelection || Boolean(selectedWireId);

  const handleUndo = () => {
    useCircuitStore.temporal.getState().undo();
    if (useCircuitStore.getState().simulationStatus !== 'idle') {
      evaluateSimulation();
    }
  };

  const handleRedo = () => {
    useCircuitStore.temporal.getState().redo();
    if (useCircuitStore.getState().simulationStatus !== 'idle') {
      evaluateSimulation();
    }
  };

  const handleQuickSave = async () => {
    const snapshot = buildSavedCircuitSnapshot(
      circuitName,
      nodes,
      wires,
      activeCircuitId ?? undefined,
      activeCreatedAt ?? undefined,
    );
    await saveVaultCircuit(snapshot);
    setActiveCircuitMeta(snapshot.id, snapshot.createdAt);
    setLeftDrawerOpen(true);
    setLeftDrawerTab('vault');
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1200);
  };

  const handleShare = async () => {
    try {
      const snapshot = buildSavedCircuitSnapshot(
        circuitName,
        nodes,
        wires,
        activeCircuitId ?? undefined,
        activeCreatedAt ?? undefined,
      );
      const hash = encodeCircuitToShareHash(snapshot);
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      await navigator.clipboard.writeText(url);
      setShareFlash(true);
      window.setTimeout(() => setShareFlash(false), 1200);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCollaboration = () => {
    if (collabRef.current) {
      collabRef.current.close();
      collabRef.current = null;
      setCollabRoom('');
      setCollabPeers(0);
      return;
    }
    const room = sanitizeRoomId(window.prompt('Collaboration room ID', 'nexgate-room') ?? '');
    if (!room) return;
    const client = new NexGateCollaboration(room, circuitName);
    const joined = client.join((message) => {
      if (message.type === 'presence') {
        setCollabPeers(client.getPeers().length + 1);
        return;
      }
      loadCircuit(message.circuit);
      setCircuitName(message.circuit.name);
    });
    if (!joined) return;
    collabRef.current = client;
    setCollabRoom(room);
    setCollabPeers(1);
  };

  return (
    <header className="h-10 border-b border-outline bg-surface-container px-2.5 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
      {/* Left: Back, Drawer Toggle, Editable Circuit Name & Entity Count */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onBackToLanding}
          title="Return to Landing Page"
          className="inline-flex items-center gap-1.5 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-outline-strong transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>NEXGATE</span>
        </button>

        <button
          type="button"
          onClick={() => setLeftDrawerOpen(!leftDrawerOpen)}
          title="Toggle Left Drawer"
          aria-pressed={leftDrawerOpen}
          className={`inline-flex items-center justify-center w-7 h-7 bg-surface border rounded-sm transition-colors ${
            leftDrawerOpen
              ? 'border-primary text-accent'
              : 'border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        <div className="hidden md:flex items-center gap-1.5 pl-2 border-l border-outline">
          <input
            type="text"
            value={circuitName}
            onChange={(e) => setCircuitName(e.target.value)}
            maxLength={80}
            aria-label="Circuit name"
            className="w-36 px-1.5 py-0.5 bg-transparent hover:bg-surface focus:bg-surface border border-transparent hover:border-outline focus:border-primary rounded-sm font-mono text-mono-sm text-on-surface focus:outline-none truncate"
          />
          <span className="font-mono text-mono-sm text-accent border border-outline bg-surface px-1.5 py-0.5 rounded-sm tabular-nums whitespace-nowrap">
            {nodes.length}N • {wires.length}W
          </span>
          <span className="hidden lg:inline font-mono text-[10px] text-on-surface-variant border border-outline bg-surface px-1.5 py-0.5 rounded-sm uppercase">
            {viewMode}
          </span>
        </div>
      </div>

      {/* Edit, Simulation & Clock Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleUndo}
          title="Undo (Ctrl+Z)"
          className="inline-flex items-center justify-center w-7 h-7 bg-surface border border-outline rounded-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          title="Redo (Ctrl+Y)"
          className="inline-flex items-center justify-center w-7 h-7 bg-surface border border-outline rounded-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={rotateSelectedNodes}
          disabled={!hasNodeSelection}
          title="Rotate Selected (R)"
          className="inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span className="hidden md:inline">ROTATE</span>
        </button>

        <button
          type="button"
          onClick={deleteSelection}
          disabled={!hasAnySelection}
          title="Delete Selected (Del)"
          className="inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span className="hidden md:inline">DELETE</span>
        </button>

        <div className="w-px h-5 bg-outline mx-1" />

        <button
          type="button"
          onClick={() => setSimulationStatus(isRunning ? 'paused' : 'running')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 border rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-colors ${
            isRunning
              ? 'bg-primary text-on-primary border-primary font-semibold'
              : 'bg-surface text-on-surface border-outline hover:bg-surface-elevated hover:border-primary'
          }`}
        >
          {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isRunning ? 'PAUSE' : 'RUN'}</span>
        </button>

        <button
          type="button"
          onClick={stepSimulation}
          title="Step Simulation (1 Tick)"
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <StepForward className="w-3.5 h-3.5" />
          <span className="hidden md:inline">STEP</span>
        </button>

        <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-outline">
          <label
            htmlFor="clock-hz-select"
            className="font-mono text-[10px] text-on-surface-variant tabular-nums whitespace-nowrap"
          >
            FREQ
          </label>
          <select
            id="clock-hz-select"
            value={clockHz}
            onChange={(e) => setClockHz(Number(e.target.value))}
            aria-label="Clock frequency"
            className="px-1.5 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-accent tabular-nums focus:outline-none focus:border-primary cursor-pointer"
          >
            <option value={1}>1 Hz</option>
            <option value={2}>2 Hz</option>
            <option value={5}>5 Hz</option>
            <option value={10}>10 Hz</option>
            <option value={20}>20 Hz</option>
            <option value={100}>100 Hz</option>
            <option value={500}>500 Hz</option>
            <option value={1000}>1 kHz</option>
          </select>
          <span className="hidden xl:inline font-mono text-[10px] text-on-surface-variant tabular-nums whitespace-nowrap">
            LOAD: {isRunning ? `${simLoadPct}% (${simFps} FPS)` : 'IDLE'}
          </span>
        </div>
      </div>

      {/* Mode Switcher (Alt+1..5), Diagnostics, Oscillation Banner, Save/Share/Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        {isOscillating && (
          <button
            type="button"
            onClick={() => {
              if (oscillatingNodeIds[0]) selectNode(oscillatingNodeIds[0]);
              setRightStudioTab('netlist');
            }}
            title="Runaway feedback loop halted (64 propagation steps). Click to focus oscillating loop."
            className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#F59E0B] bg-[#F59E0B]/10 rounded-sm font-mono text-[10px] text-[#F59E0B] font-semibold hover:bg-[#F59E0B]/20 transition-colors"
          >
            <AlertTriangle className="w-3 h-3" />
            <span>OSCILLATION DETECTED</span>
          </button>
        )}

        {ercViolations.length > 0 && (
          <button
            type="button"
            onClick={() => {
              selectNode(ercViolations[0].nodeIds[0] ?? null);
              setRightStudioTab('netlist');
            }}
            title={ercViolations[0].message}
            className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#EF4444] bg-surface rounded-sm font-mono text-[10px] text-[#EF4444] hover:bg-surface-elevated transition-colors"
          >
            <AlertTriangle className="w-3 h-3" />
            <span>ERC: {ercViolations.length}</span>
          </button>
        )}

        {workspaceMode === 'research' && timingViolations.length > 0 && (
          <button
            type="button"
            onClick={() => {
              selectNode(timingViolations[0].nodeId);
              setRightStudioTab('netlist');
            }}
            title={timingViolations[0].message}
            className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#EF4444] bg-surface rounded-sm font-mono text-[10px] text-[#EF4444] hover:bg-surface-elevated transition-colors"
          >
            <AlertTriangle className="w-3 h-3" />
            <span>SETUP/HOLD</span>
          </button>
        )}

        {workspaceMode === 'research' &&
          timingViolations.length === 0 &&
          hazardEvents.length > 0 && (
            <button
              type="button"
              onClick={() => {
                selectNode(hazardEvents[0].nodeId);
                setRightStudioTab('netlist');
              }}
              title={`Logic glitch on ${hazardEvents[0].pinId}: ${hazardEvents[0].kind} (${hazardEvents[0].startNs}ns–${hazardEvents[0].endNs}ns)`}
              className="inline-flex items-center gap-1 px-2 py-0.5 border border-amber-500 bg-surface rounded-sm font-mono text-[10px] text-amber-400 hover:bg-surface-elevated transition-colors"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>GLITCH</span>
            </button>
          )}

        {/* [Design | Scope | Synth | HDL | Lab] Single-Screen View Mode Switcher (Alt+1..5) */}
        <div
          role="group"
          aria-label="Single-screen view modes"
          className="hidden sm:inline-flex items-center border border-outline bg-surface rounded-sm overflow-hidden shrink-0"
        >
          {VIEW_MODES.map((m, idx) => {
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                aria-pressed={active}
                title={`${m.label} (${m.shortcut}) — ${m.description}`}
                className={`px-2 py-1 font-mono text-[10px] transition-colors ${
                  idx > 0 ? 'border-l border-outline' : ''
                } ${
                  active
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
                }`}
              >
                {m.shortLabel}
              </button>
            );
          })}
        </div>

        {workspaceMode === 'research' && (
          <button
            type="button"
            onClick={() => setTimingMode(timingMode === 'real' ? 'ideal' : 'real')}
            aria-pressed={timingMode === 'real'}
            title="Toggle nanosecond datasheet t_pd physics vs zero-delay ideal evaluation"
            className={`inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-mono text-[10px] transition-colors ${
              timingMode === 'real'
                ? 'bg-surface-elevated border-primary text-accent'
                : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span>{timingMode === 'real' ? 'NS: REAL' : 'NS: IDEAL'}</span>
          </button>
        )}

        {workspaceMode === 'research' && activeFaultCount > 0 && (
          <button
            type="button"
            onClick={clearAllPinFaults}
            title="Clear all Stuck-At / Open pin faults across the schematic"
            className="inline-flex items-center gap-1 px-2 py-1 border border-[#EF4444] bg-surface rounded-sm font-mono text-[10px] text-[#EF4444] hover:bg-surface-elevated transition-colors"
          >
            <span>FAULTS: {activeFaultCount}</span>
          </button>
        )}

        {/* [ LAB | RESEARCH ] Progressive-Disclosure Mode Switch */}
        <div
          role="group"
          aria-label="Workspace mode"
          className="inline-flex items-center border border-outline bg-surface rounded-sm overflow-hidden shrink-0"
        >
          <button
            type="button"
            onClick={() => setWorkspaceMode('lab')}
            aria-pressed={workspaceMode === 'lab'}
            title="Standard Lab Workbench"
            className={`px-2 py-1 font-mono text-[10px] uppercase tracking-wider transition-colors ${
              workspaceMode === 'lab'
                ? 'bg-surface-elevated text-accent font-semibold'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
            }`}
          >
            LAB
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('research')}
            aria-pressed={workspaceMode === 'research'}
            title="Research Mode (exposes ns timing, fault injection & diagnostics)"
            className={`px-2 py-1 font-mono text-[10px] uppercase tracking-wider border-l border-outline transition-colors ${
              workspaceMode === 'research'
                ? 'bg-surface-elevated text-accent font-semibold'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
            }`}
          >
            RES
          </button>
        </div>

        <button
          type="button"
          onClick={() => setRequirePower(!requirePower)}
          aria-pressed={requirePower}
          title="Toggle strict explicit VCC (+5V) & GND (0V) power pin enforcement on IC packages"
          className={`hidden xl:inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-mono text-[10px] transition-colors ${
            requirePower
              ? 'bg-surface-elevated border-primary text-accent'
              : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <span>{requirePower ? 'PWR: STRICT' : 'PWR: AUTO'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleQuickSave()}
          title="Save Circuit to Vault"
          className="inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Save className="w-3 h-3 text-accent" />
          <span>{savedFlash ? 'SAVED' : 'SAVE'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleShare()}
          title="Copy Shareable Circuit URL"
          className="hidden md:inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Share2 className="w-3 h-3 text-accent" />
          <span>{shareFlash ? 'COPIED' : 'SHARE'}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="Open Showcase Suite and Command Palette (Ctrl/Cmd+K)"
          className="inline-flex items-center gap-1 px-2 py-1 bg-surface text-on-surface border border-outline rounded-sm font-mono text-[10px] hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5 text-accent" />
          <span>SHOWCASE</span>
        </button>

        <button
          type="button"
          onClick={handleCollaboration}
          aria-pressed={Boolean(collabRoom)}
          title={collabRoom ? `Leave collaboration room ${collabRoom}` : 'Join same-browser multiplayer room'}
          className={`hidden md:inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-mono text-[10px] transition-colors ${
            collabRoom
              ? 'bg-primary text-on-primary border-primary font-semibold'
              : 'bg-surface text-on-surface border-outline hover:bg-surface-elevated hover:border-primary'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>{collabRoom ? `${collabPeers} PEERS` : 'COLLAB'}</span>
        </button>

        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          title="Export PNG / SVG / Verilog / CircuiTikZ"
          className="hidden md:inline-flex items-center gap-1 px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
        >
          <Download className="w-3 h-3 text-accent" />
          <span>EXPORT</span>
        </button>

        <button
          type="button"
          onClick={() => setAirGappedMode(!airGapped)}
          aria-pressed={airGapped}
          title={
            airGapped
              ? 'Air-Gapped Institutional Lock ACTIVE (click to unlock outbound requests)'
              : 'Enable Air-Gapped Local Lock (blocks all external network/AI/bridge calls)'
          }
          className={`inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-mono text-[10px] transition-colors ${
            airGapped
              ? 'bg-surface-elevated border-amber-500 text-amber-400 font-semibold'
              : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          {airGapped ? <WifiOff className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
          <span className="hidden xl:inline">{airGapped ? 'AIR-GAP: ON' : 'AIR-GAP'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShortcutsModalOpen(!shortcutsModalOpen)}
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
          aria-pressed={shortcutsModalOpen}
          className={`inline-flex items-center justify-center w-7 h-7 bg-surface border rounded-sm transition-colors ${
            shortcutsModalOpen
              ? 'border-primary text-accent'
              : 'border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setRightDockOpen(!rightDockOpen)}
          title="Toggle Right Dock"
          aria-pressed={rightDockOpen}
          className={`inline-flex items-center justify-center w-7 h-7 bg-surface border rounded-sm transition-colors ${
            rightDockOpen
              ? 'border-primary text-accent'
              : 'border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
