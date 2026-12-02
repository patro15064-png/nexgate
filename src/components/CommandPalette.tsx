import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  FlaskConical,
  Layout,
  Play,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { AGENT_SLASH_COMMANDS } from '../agent/providerClient';
import { COMPONENT_CATALOG, snapToGrid } from '../data/components';
import { useCircuitStore } from '../store/useCircuitStore';
import { fuzzyMatchScore } from '../utils/fuzzySearch';
import { WORKSPACE_LAYOUTS } from '../utils/layoutPrefs';
import { isAirGappedMode, setAirGappedMode } from '../utils/offlineGuard';

interface PaletteActionItem {
  id: string;
  group: 'COMMAND' | 'AI SLASH' | 'COMPONENT';
  title: string;
  subtitle: string;
  badge: string;
  keywords: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useCircuitStore((s) => s.commandPaletteOpen);
  const setOpen = useCircuitStore((s) => s.setCommandPaletteOpen);

  const workspaceMode = useCircuitStore((s) => s.workspaceMode);
  const workspaceLayout = useCircuitStore((s) => s.workspaceLayout);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const viewport = useCircuitStore((s) => s.viewport);

  const setWorkspaceMode = useCircuitStore((s) => s.setWorkspaceMode);
  const setWorkspaceLayout = useCircuitStore((s) => s.setWorkspaceLayout);
  const togglePinLayout = useCircuitStore((s) => s.togglePinLayout);
  const setSimulationStatus = useCircuitStore((s) => s.setSimulationStatus);
  const stepSimulation = useCircuitStore((s) => s.stepSimulation);
  const setRequirePower = useCircuitStore((s) => s.setRequirePower);
  const setRightDockTab = useCircuitStore((s) => s.setRightDockTab);
  const setLeftDrawerTab = useCircuitStore((s) => s.setLeftDrawerTab);
  const setLeftDrawerOpen = useCircuitStore((s) => s.setLeftDrawerOpen);
  const setBottomAnalyzerOpen = useCircuitStore((s) => s.setBottomAnalyzerOpen);
  const setExportModalOpen = useCircuitStore((s) => s.setExportModalOpen);
  const setShortcutsModalOpen = useCircuitStore((s) => s.setShortcutsModalOpen);
  const setTestbenchModalOpen = useCircuitStore((s) => s.setTestbenchModalOpen);
  const setAgentPromptInput = useCircuitStore((s) => s.setAgentPromptInput);
  const resetViewport = useCircuitStore((s) => s.resetViewport);
  const addNode = useCircuitStore((s) => s.addNode);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const allItems = useMemo<PaletteActionItem[]>(() => {
    const commandItems: PaletteActionItem[] = [
      {
        id: 'cmd-mode-toggle',
        group: 'COMMAND',
        title:
          workspaceMode === 'lab'
            ? 'Switch to RESEARCH Mode'
            : 'Switch to LAB Mode',
        subtitle:
          workspaceMode === 'lab'
            ? 'Unlock PhD timing, fault, memory & academic tools'
            : 'Return to clean student DLD workbench',
        badge: workspaceMode === 'lab' ? 'RESEARCH' : 'LAB',
        keywords: 'mode lab research progressive disclosure toggle',
        run: () =>
          setWorkspaceMode(workspaceMode === 'lab' ? 'research' : 'lab'),
      },
      ...WORKSPACE_LAYOUTS.map((layout) => ({
        id: `cmd-layout-${layout.id}`,
        group: 'COMMAND' as const,
        title: `Switch to ${layout.name}`,
        subtitle: layout.description,
        badge: `VIEW ${layout.id}`,
        keywords: `layout view ${layout.id} ${layout.name} ${layout.shortLabel} workspace blueprint`,
        run: () => setWorkspaceLayout(layout.id),
      })),
      {
        id: 'cmd-pin-view',
        group: 'COMMAND',
        title: `Pin / Unpin Layout ${workspaceLayout} as Default`,
        subtitle: 'Persist preferred layout in localStorage (Zod-validated)',
        badge: 'PIN ★',
        keywords: 'pin star default layout blueprint preference',
        run: () => togglePinLayout(),
      },
      {
        id: 'cmd-sim-run',
        group: 'COMMAND',
        title:
          simulationStatus === 'running'
            ? 'Pause Simulation'
            : 'Run Live Simulation',
        subtitle: 'Start or pause 4-state (0/1/Z/X) clock & logic propagation',
        badge: simulationStatus === 'running' ? 'PAUSE' : 'RUN',
        keywords: 'run pause simulate start clock',
        run: () =>
          setSimulationStatus(
            simulationStatus === 'running' ? 'paused' : 'running',
          ),
      },
      {
        id: 'cmd-sim-step',
        group: 'COMMAND',
        title: 'Step Simulation (1 Clock Tick)',
        subtitle: 'Advance clock edges and evaluate one delta cycle',
        badge: 'STEP',
        keywords: 'step tick clock single',
        run: () => stepSimulation(),
      },
      {
        id: 'cmd-power-mode',
        group: 'COMMAND',
        title: `Toggle VCC/GND Enforcement (${requirePower ? 'STRICT -> AUTO' : 'AUTO -> STRICT'})`,
        subtitle: 'Require explicit +5V & GND wiring on 74xx DIP ICs',
        badge: requirePower ? 'STRICT' : 'AUTO',
        keywords: 'vcc gnd power strict auto 74xx',
        run: () => setRequirePower(!requirePower),
      },
      {
        id: 'cmd-open-agent',
        group: 'COMMAND',
        title: 'Open AI Circuit Agent',
        subtitle: 'Focus OpenCode BYOK AI chat session in Right Dock',
        badge: 'AI AGENT',
        keywords: 'ai agent chat opencode byok prompt',
        run: () => setRightDockTab('agent'),
      },
      {
        id: 'cmd-open-kmap',
        group: 'COMMAND',
        title: 'Open Logic Converter / K-Map Solver',
        subtitle: 'Scan circuit, simplify SOP/POS, and synthesize gates via ELKjs',
        badge: 'K-MAP',
        keywords: 'kmap logic converter truth table boolean synthesize',
        run: () => setRightDockTab('converter'),
      },
      {
        id: 'cmd-open-analyzer',
        group: 'COMMAND',
        title: 'Focus 8-Channel Logic Analyzer',
        subtitle: 'Show 60fps CH1–CH8 waveform oscilloscope',
        badge: 'SCOPE',
        keywords: 'logic analyzer oscilloscope waveform ch1',
        run: () => {
          if (
            workspaceLayout === '2' ||
            workspaceLayout === '3' ||
            workspaceLayout === '5' ||
            workspaceLayout === '6'
          ) {
            setRightDockTab('analyzer');
          } else {
            setBottomAnalyzerOpen(true);
          }
        },
      },
      {
        id: 'cmd-open-presets',
        group: 'COMMAND',
        title: 'Open 6 Pre-Wired DLD Lab Presets',
        subtitle: 'Full Adder, 74LS83, 74LS90+48, 74LS73N, 74LS194, 74LS85',
        badge: 'LABS (6)',
        keywords: 'labs presets examples 74ls83 74ls90',
        run: () => {
          if (workspaceLayout === '1' || workspaceLayout === '7') {
            setLeftDrawerTab('presets');
            setLeftDrawerOpen(true);
          } else if (workspaceLayout === '6') {
            setRightDockTab('parts');
          } else {
            setRightDockTab('vault');
          }
        },
      },
      {
        id: 'cmd-open-vault',
        group: 'COMMAND',
        title: 'Open Saved Circuits Vault',
        subtitle: 'Save, load, rename, or import/export .nexgate.json schematics',
        badge: 'VAULT',
        keywords: 'vault save load import export json',
        run: () => {
          if (workspaceLayout === '1' || workspaceLayout === '7') {
            setLeftDrawerTab('vault');
            setLeftDrawerOpen(true);
          } else if (workspaceLayout === '6') {
            setRightDockTab('parts');
          } else {
            setRightDockTab('vault');
          }
        },
      },
      {
        id: 'cmd-open-export',
        group: 'COMMAND',
        title: 'Open Export & Interlink Bridge Modal',
        subtitle: 'Dark/Print PNG & SVG, Markdown Truth Table & lz-string URL',
        badge: 'EXPORT',
        keywords: 'export png svg markdown share url bridge',
        run: () => setExportModalOpen(true),
      },
      {
        id: 'cmd-open-shortcuts',
        group: 'COMMAND',
        title: 'Open Keyboard Shortcuts Reference (?)',
        subtitle: 'View all schematic, wiring, and workbench hotkeys',
        badge: '?',
        keywords: 'help shortcuts keyboard hotkeys',
        run: () => setShortcutsModalOpen(true),
      },
      ...(workspaceMode === 'research'
        ? [
            {
              id: 'cmd-open-testbench',
              group: 'COMMAND' as const,
              title: 'Open Headless Testbench Runner',
              subtitle: 'Run up to 10,000 JSON/CSV test vectors inside the Web Worker',
              badge: 'BENCH',
              keywords: 'testbench csv json vector simulation coverage worker',
              run: () => setTestbenchModalOpen(true),
            },
          ]
        : []),
      {
        id: 'cmd-reset-view',
        group: 'COMMAND',
        title: 'Reset Canvas Camera (100% Zoom, Origin)',
        subtitle: 'Center pan/zoom back to (0, 0) at 100%',
        badge: 'RESET',
        keywords: 'reset view camera zoom center pan',
        run: () => resetViewport(),
      },
      {
        id: 'cmd-air-gap-toggle',
        group: 'COMMAND',
        title: isAirGappedMode()
          ? 'Disable Air-Gapped Institutional Lock'
          : 'Enable Air-Gapped Institutional Lock',
        subtitle: 'Block all external network, AI API, and cross-origin bridge traffic locally',
        badge: 'AIR-GAP',
        keywords: 'airgap offline pwa lock security institution exam',
        run: () => setAirGappedMode(!isAirGappedMode()),
      },
    ];

    const slashItems: PaletteActionItem[] = AGENT_SLASH_COMMANDS.map((cmd) => ({
      id: `slash-${cmd.command}`,
      group: 'AI SLASH',
      title: `AI ${cmd.command}`,
      subtitle: cmd.description,
      badge: 'AGENT',
      keywords: `ai slash ${cmd.command} ${cmd.description}`,
      run: () => {
        setRightDockTab('agent');
        setAgentPromptInput(cmd.template);
      },
    }));

    const componentItems: PaletteActionItem[] = COMPONENT_CATALOG.filter(
      (spec) => spec.category !== 'memory' || workspaceMode === 'research',
    ).map((spec) => ({
      id: `part-${spec.type}`,
      group: 'COMPONENT',
      title: `Insert ${spec.name}`,
      subtitle: spec.description,
      badge: spec.packageType ?? spec.shortLabel,
      keywords: `${spec.type} ${spec.name} ${spec.shortLabel} ${spec.category} ${spec.description}`,
      run: () => {
        const cx = snapToGrid((360 - viewport.panX) / viewport.zoom - spec.width / 2);
        const cy = snapToGrid((220 - viewport.panY) / viewport.zoom - spec.height / 2);
        addNode(spec.type, cx, cy);
      },
    }));

    return [...commandItems, ...slashItems, ...componentItems];
  }, [
    workspaceMode,
    workspaceLayout,
    simulationStatus,
    requirePower,
    viewport.panX,
    viewport.panY,
    viewport.zoom,
    setWorkspaceMode,
    setWorkspaceLayout,
    togglePinLayout,
    setSimulationStatus,
    stepSimulation,
    setRequirePower,
    setRightDockTab,
    setLeftDrawerTab,
    setLeftDrawerOpen,
    setBottomAnalyzerOpen,
    setExportModalOpen,
    setShortcutsModalOpen,
    setTestbenchModalOpen,
    setAgentPromptInput,
    resetViewport,
    addNode,
  ]);

  const filteredItems = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return allItems.slice(0, 24);
    }

    const scored: Array<{ item: PaletteActionItem; score: number }> = [];
    for (const item of allItems) {
      const titleScore = fuzzyMatchScore(trimmed, item.title);
      const badgeScore = fuzzyMatchScore(trimmed, item.badge);
      const kwScore = fuzzyMatchScore(trimmed, item.keywords);

      const best = Math.max(
        titleScore ?? -Infinity,
        badgeScore !== null ? badgeScore + 120 : -Infinity,
        kwScore !== null ? kwScore - 40 : -Infinity,
      );
      if (Number.isFinite(best)) {
        scored.push({ item, score: best });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 24).map((entry) => entry.item);
  }, [allItems, query]);

  useEffect(() => {
    if (selectedIndex >= filteredItems.length) {
      setSelectedIndex(0);
    }
  }, [filteredItems.length, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length,
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredItems.length === 0
            ? 0
            : (prev - 1 + filteredItems.length) % filteredItems.length,
        );
        return;
      }
      if (e.key === 'Enter' && filteredItems[selectedIndex]) {
        e.preventDefault();
        filteredItems[selectedIndex].run();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filteredItems, selectedIndex, setOpen]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-14 px-3 bg-[#08070C]/80"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-label="Command and Component Palette"
        className="w-[min(640px,100%)] bg-surface-container border border-outline-strong rounded-sm flex flex-col overflow-hidden"
      >
        {/* Search Input Header */}
        <div className="px-3 py-2 border-b border-outline bg-surface flex items-center gap-2">
          <Search className="w-4 h-4 text-accent shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search components (74LS00, AND, MUX), commands, or /build..."
            aria-label="Search components and commands"
            className="flex-1 bg-transparent font-mono text-mono-md text-on-surface placeholder:text-on-surface-variant focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Close Palette (Esc)"
            className="inline-flex items-center justify-center w-6 h-6 bg-surface-container border border-outline rounded-sm text-on-surface-variant hover:text-on-surface hover:border-primary"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Fuzzy Results List */}
        <div className="max-h-[380px] overflow-y-auto divide-y divide-outline">
          {filteredItems.length === 0 ? (
            <div className="px-4 py-6 text-center font-mono text-mono-sm text-on-surface-variant">
              No matching components or commands for &quot;{query}&quot;.
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.run();
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                    active
                      ? 'bg-surface-elevated border-l-2 border-l-primary'
                      : 'hover:bg-surface-elevated'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.group === 'COMPONENT' ? (
                      <Cpu className="w-3.5 h-3.5 text-accent shrink-0" />
                    ) : item.group === 'AI SLASH' ? (
                      <Terminal className="w-3.5 h-3.5 text-accent shrink-0" />
                    ) : item.id.includes('mode') ? (
                      <FlaskConical className="w-3.5 h-3.5 text-accent shrink-0" />
                    ) : item.id.includes('view') || item.id.includes('pin') ? (
                      <Layout className="w-3.5 h-3.5 text-accent shrink-0" />
                    ) : item.id.includes('sim') ? (
                      <Play className="w-3.5 h-3.5 text-accent shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-accent shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-mono text-mono-sm text-on-surface truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-on-surface-variant truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  <span className="px-1.5 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-accent shrink-0">
                    {item.badge}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-3 py-1.5 border-t border-outline bg-surface flex items-center justify-between font-mono text-[10px] text-on-surface-variant">
          <span>↑↓ NAVIGATE • ENTER EXECUTE / PLACE • ESC CLOSE</span>
          <span>CTRL/CMD+K</span>
        </div>
      </div>
    </div>
  );
}
