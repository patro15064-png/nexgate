import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FlaskConical,
  FolderOpen,
  Pencil,
  Save,
  Share2,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { hasAnyStoredKey } from '../agent/keyVault';
import { COMPONENT_CATALOG, snapToGrid } from '../data/components';
import { LAB_PRESETS } from '../data/presets';
import { useCircuitStore } from '../store/useCircuitStore';
import type { SavedCircuit } from '../types/circuit';
import {
  buildSavedCircuitSnapshot,
  deleteVaultCircuit,
  downloadCircuitJsonFile,
  importCircuitJsonFile,
  listVaultCircuits,
  renameVaultCircuit,
  saveVaultCircuit,
} from '../utils/vaultStorage';
import { importLogisimCircFile } from '../utils/logisimImport';

export function PartsLibraryView() {
  const viewport = useCircuitStore((s) => s.viewport);
  const workspaceMode = useCircuitStore((s) => s.workspaceMode);
  const addNode = useCircuitStore((s) => s.addNode);

  const [query, setQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    io: true,
    gates: true,
    buffers: false,
    flipflops: false,
    'ttl-74xx': false,
    plexers: false,
    displays: false,
    'analog-sources': false,
    'analog-passive': false,
    'analog-semi': false,
    'analog-meters': false,
    memory: true,
  });

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = COMPONENT_CATALOG.filter(
    (item) =>
      item.name.toLowerCase().includes(normalizedQuery) ||
      item.shortLabel.toLowerCase().includes(normalizedQuery) ||
      item.type.toLowerCase().includes(normalizedQuery) ||
      item.description.toLowerCase().includes(normalizedQuery),
  );

  const categoryGroups = [
    { key: 'io', title: 'I/O, CLOCKS & RAILS', items: filtered.filter((c) => c.category === 'io') },
    { key: 'gates', title: 'LOGIC GATES', items: filtered.filter((c) => c.category === 'gates') },
    { key: 'buffers', title: 'BUFFERS & PULL', items: filtered.filter((c) => c.category === 'buffers') },
    { key: 'flipflops', title: 'FLIP-FLOPS & LATCHES', items: filtered.filter((c) => c.category === 'flipflops') },
    { key: 'ttl-74xx', title: '74XX TTL ICS', items: filtered.filter((c) => c.category === 'ttl-74xx') },
    { key: 'plexers', title: 'PLEXERS (MUX / DEMUX)', items: filtered.filter((c) => c.category === 'plexers') },
    { key: 'displays', title: 'DISPLAYS & 4-BIT BUS', items: filtered.filter((c) => c.category === 'displays') },
    { key: 'analog-sources', title: 'ANALOG SOURCES', items: filtered.filter((c) => c.category === 'analog-sources') },
    { key: 'analog-passive', title: 'PASSIVES, RLC & SWITCHES', items: filtered.filter((c) => c.category === 'analog-passive') },
    { key: 'analog-semi', title: 'DIODES, FETS & OP-AMPS', items: filtered.filter((c) => c.category === 'analog-semi') },
    { key: 'analog-meters', title: 'METERS & SCOPE PROBES', items: filtered.filter((c) => c.category === 'analog-meters') },
    ...(workspaceMode === 'research'
      ? [{ key: 'memory', title: 'RAM / ROM / LUT', items: filtered.filter((c) => c.category === 'memory') }]
      : []),
  ];

  const handleDragStart = (event: DragEvent<HTMLButtonElement>, type: string) => {
    event.dataTransfer.setData('application/x-nexgate-component', type);
    event.dataTransfer.setData('text/plain', type);
    event.dataTransfer.effectAllowed = 'copy';
  };

  const handleQuickPlace = (type: string) => {
    const centerX = snapToGrid((280 - viewport.panX) / viewport.zoom);
    const centerY = snapToGrid((180 - viewport.panY) / viewport.zoom);
    addNode(type, centerX, centerY);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="p-2 border-b border-outline shrink-0">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search gates, 74xx, RLC, op-amp..."
          aria-label="Search components"
          className="w-full px-2 py-1 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
        />
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-outline">
        {categoryGroups.map((group) => {
          if (group.items.length === 0) return null;
          const isOpen = normalizedQuery.length > 0 || Boolean(expandedGroups[group.key]);
          return (
            <div key={group.key}>
              <button
                type="button"
                onClick={() => toggleGroup(group.key)}
                aria-expanded={isOpen}
                className="w-full px-2.5 py-1.5 bg-surface hover:bg-surface-elevated flex items-center justify-between gap-1.5 text-left transition-colors"
              >
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-on-surface-variant uppercase tracking-wider truncate">
                  {isOpen ? (
                    <ChevronDown className="w-3 h-3 text-accent shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 shrink-0" />
                  )}
                  <span className="truncate">{group.title}</span>
                </span>
                <span className="font-mono text-[10px] text-on-surface-variant tabular-nums shrink-0">
                  ({group.items.length})
                </span>
              </button>

              {isOpen && (
                <div className="divide-y divide-outline border-t border-outline">
                  {group.items.map((item) => (
                    <button
                      key={item.type}
                      type="button"
                      draggable
                      onDragStart={(e) => handleDragStart(e, item.type)}
                      onClick={() => handleQuickPlace(item.type)}
                      title={item.description}
                      className="w-full px-2.5 py-1.5 flex items-center justify-between gap-1.5 text-left hover:bg-surface-elevated transition-colors cursor-grab active:cursor-grabbing"
                    >
                      <span className="font-mono text-[11px] text-on-surface truncate">
                        {item.name}
                      </span>
                      <span className="font-mono text-[10px] text-accent shrink-0">
                        {item.packageType ?? item.shortLabel}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="px-2.5 py-1.5 border-t border-outline font-mono text-[10px] text-on-surface-variant shrink-0">
        Drag/click to place. Click pins to wire.
      </div>
    </div>
  );
}

export function LabsPresetsView() {
  const loadCircuit = useCircuitStore((s) => s.loadCircuit);
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-3 py-2 border-b border-outline bg-surface font-mono text-[10px] text-on-surface-variant uppercase tracking-wider shrink-0">
        6 Pre-Wired DLD Lab Circuits (Click to Load)
      </div>
      <div className="flex-1 overflow-y-auto divide-y divide-outline">
        {LAB_PRESETS.map((preset) => (
          <div
            key={preset.id}
            className="p-3 hover:bg-surface-elevated transition-colors flex flex-col gap-1.5"
          >
            <div className="font-mono text-mono-sm text-on-surface font-semibold">
              {preset.title}
            </div>
            <p className="text-[12px] text-on-surface-variant leading-snug">
              {preset.subtitle}
            </p>
            <div className="flex flex-wrap gap-1">
              {preset.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[9px] text-accent"
                >
                  {tag}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => loadCircuit(preset.build())}
              className="mt-1 py-1 bg-surface border border-primary rounded-sm font-mono text-mono-sm text-accent hover:bg-primary hover:text-on-primary transition-colors"
            >
              LOAD PRESET
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function VaultView() {
  const activeCircuitId = useCircuitStore((s) => s.activeCircuitId);
  const activeCreatedAt = useCircuitStore((s) => s.activeCreatedAt);
  const circuitName = useCircuitStore((s) => s.circuitName);
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const setCircuitName = useCircuitStore((s) => s.setCircuitName);
  const setActiveCircuitMeta = useCircuitStore((s) => s.setActiveCircuitMeta);
  const loadCircuit = useCircuitStore((s) => s.loadCircuit);

  const [vaultItems, setVaultItems] = useState<SavedCircuit[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [vaultMessage, setVaultMessage] = useState<{
    kind: 'info' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshVault = async () => {
    const list = await listVaultCircuits();
    setVaultItems(list);
  };

  useEffect(() => {
    void refreshVault();
  }, []);

  const handleSaveToVault = async () => {
    const snapshot = buildSavedCircuitSnapshot(
      circuitName,
      nodes,
      wires,
      activeCircuitId ?? undefined,
      activeCreatedAt ?? undefined,
    );
    await saveVaultCircuit(snapshot);
    setActiveCircuitMeta(snapshot.id, snapshot.createdAt);
    setCircuitName(snapshot.name);
    await refreshVault();
    setVaultMessage({ kind: 'info', text: `Saved "${snapshot.name}" to Vault.` });
  };

  const handleExportJson = () => {
    const snapshot = buildSavedCircuitSnapshot(
      circuitName,
      nodes,
      wires,
      activeCircuitId ?? undefined,
      activeCreatedAt ?? undefined,
    );
    downloadCircuitJsonFile(snapshot);
    setVaultMessage({ kind: 'info', text: 'Exported .nexgate.json file.' });
  };

  const handleImportChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = file.name.toLowerCase().endsWith('.circ')
      ? await importLogisimCircFile(file)
      : await importCircuitJsonFile(file);
    if (!result.ok) {
      setVaultMessage({ kind: 'error', text: result.error });
      return;
    }

    await saveVaultCircuit(result.circuit);
    loadCircuit(result.circuit);
    await refreshVault();
    setVaultMessage({
      kind: 'info',
      text: `Imported "${result.circuit.name}" cleanly.`,
    });
  };

  const handleCommitRename = async (id: string) => {
    const updated = await renameVaultCircuit(id, renameDraft);
    setRenamingId(null);
    if (updated) {
      if (activeCircuitId === id) {
        setCircuitName(updated.name);
      }
      await refreshVault();
      setVaultMessage({ kind: 'info', text: `Renamed to "${updated.name}".` });
    }
  };

  const handleDeleteVaultItem = async (id: string, name: string) => {
    await deleteVaultCircuit(id);
    if (activeCircuitId === id) {
      setActiveCircuitMeta(null, null);
    }
    await refreshVault();
    setVaultMessage({ kind: 'info', text: `Deleted "${name}".` });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="p-2.5 border-b border-outline flex flex-col gap-2 shrink-0">
        <input
          type="text"
          value={circuitName}
          onChange={(e) => setCircuitName(e.target.value)}
          maxLength={80}
          placeholder="Circuit name..."
          aria-label="Circuit name"
          className="w-full px-2.5 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary"
        />
        <button
          type="button"
          onClick={() => void handleSaveToVault()}
          className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-primary text-on-primary rounded-sm font-mono text-mono-sm font-semibold uppercase tracking-wider hover:bg-accent-strong hover:text-on-surface transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          <span>SAVE TO VAULT</span>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
          >
            <Download className="w-3 h-3" />
            <span>EXPORT</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:bg-surface-elevated hover:border-primary transition-colors"
          >
            <Upload className="w-3 h-3" />
            <span>IMPORT</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.nexgate.json,.circ,.xml,application/json,text/xml"
            onChange={(e) => void handleImportChange(e)}
            className="hidden"
          />
        </div>
      </div>

      {vaultMessage && (
        <div
          className={`px-3 py-2 border-b border-outline font-mono text-mono-sm shrink-0 ${
            vaultMessage.kind === 'error'
              ? 'bg-surface-elevated text-amber-400'
              : 'bg-surface text-accent'
          }`}
        >
          {vaultMessage.text}
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-outline">
        {vaultItems.length === 0 ? (
          <div className="p-4 font-mono text-mono-sm text-on-surface-variant text-center">
            No saved circuits yet. Build a schematic and click SAVE TO VAULT.
          </div>
        ) : (
          vaultItems.map((item) => (
            <div
              key={item.id}
              className={`p-2.5 flex flex-col gap-1.5 hover:bg-surface-elevated transition-colors ${
                activeCircuitId === item.id ? 'bg-surface-elevated' : ''
              }`}
            >
              {renamingId === item.id ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleCommitRename(item.id);
                      if (e.key === 'Escape') setRenamingId(null);
                    }}
                    autoFocus
                    className="flex-1 px-2 py-1 bg-surface border border-primary rounded-sm font-mono text-mono-sm text-on-surface focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCommitRename(item.id)}
                    className="px-2 py-1 bg-primary text-on-primary rounded-sm font-mono text-mono-sm font-semibold"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      loadCircuit(item);
                      setVaultMessage({
                        kind: 'info',
                        text: `Loaded "${item.name}".`,
                      });
                    }}
                    className="flex-1 flex items-center gap-1.5 text-left min-w-0 group"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-accent shrink-0" />
                    <span className="font-mono text-mono-sm text-on-surface truncate group-hover:text-accent">
                      {item.name}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title="Rename circuit"
                      onClick={() => {
                        setRenamingId(item.id);
                        setRenameDraft(item.name);
                      }}
                      className="p-1 text-on-surface-variant hover:text-on-surface"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Delete circuit"
                      onClick={() => void handleDeleteVaultItem(item.id, item.name)}
                      className="p-1 text-on-surface-variant hover:text-amber-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}

              <div className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                {item.nodes.length} nodes • {item.wires.length} wires
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

interface SidebarProps {
  drawerWidthClass?: string;
  drawerWidth?: number;
  showAgentRailButton?: boolean;
}

export function Sidebar({
  drawerWidthClass = 'w-56',
  drawerWidth,
  showAgentRailButton = true,
}: SidebarProps) {
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);
  const leftDrawerTab = useCircuitStore((s) => s.leftDrawerTab);
  const setLeftDrawerOpen = useCircuitStore((s) => s.setLeftDrawerOpen);
  const setLeftDrawerTab = useCircuitStore((s) => s.setLeftDrawerTab);
  const rightDockOpen = useCircuitStore((s) => s.rightDockOpen);
  const rightDockTab = useCircuitStore((s) => s.rightDockTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const setRightDockTab = useCircuitStore((s) => s.setRightDockTab);
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);
  const setExportModalOpen = useCircuitStore((s) => s.setExportModalOpen);

  const handleRailDrawerToggle = (tab: 'components' | 'presets' | 'vault') => {
    if (leftDrawerOpen && leftDrawerTab === tab) {
      setLeftDrawerOpen(false);
    } else {
      setLeftDrawerTab(tab);
      setLeftDrawerOpen(true);
    }
  };

  const handleToggleAgentRail = () => {
    if (rightDockOpen && rightDockTab === 'agent') {
      setRightDockOpen(false);
    } else {
      setRightDockTab('agent');
    }
  };

  const agentRailActive = rightDockOpen && rightDockTab === 'agent';
  const keyConnected = hasAnyStoredKey();

  return (
    <aside
      aria-label="Activity Rail and Component Drawer"
      className="flex shrink-0 select-none min-h-0"
    >
      {/* Far-Left 44px Vertical Activity Rail */}
      <nav
        aria-label="Workspace Activity Rail"
        className="w-11 border-r border-outline bg-surface-container flex flex-col items-center py-2 gap-1.5 shrink-0"
      >
        <button
          type="button"
          onClick={() => handleRailDrawerToggle('components')}
          title="Parts Library"
          aria-label="Parts Library"
          aria-pressed={leftDrawerOpen && leftDrawerTab === 'components'}
          className={`w-8 h-8 flex items-center justify-center border rounded-sm transition-colors ${
            leftDrawerOpen && leftDrawerTab === 'components'
              ? 'bg-surface-elevated border-primary text-accent'
              : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          <Cpu className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => handleRailDrawerToggle('presets')}
          title="6 Pre-Wired DLD Labs"
          aria-label="6 Pre-Wired DLD Labs"
          aria-pressed={leftDrawerOpen && leftDrawerTab === 'presets'}
          className={`w-8 h-8 flex items-center justify-center border rounded-sm transition-colors ${
            leftDrawerOpen && leftDrawerTab === 'presets'
              ? 'bg-surface-elevated border-primary text-accent'
              : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          <FlaskConical className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => handleRailDrawerToggle('vault')}
          title="Saved Circuits Vault"
          aria-label="Saved Circuits Vault"
          aria-pressed={leftDrawerOpen && leftDrawerTab === 'vault'}
          className={`w-8 h-8 flex items-center justify-center border rounded-sm transition-colors ${
            leftDrawerOpen && leftDrawerTab === 'vault'
              ? 'bg-surface-elevated border-primary text-accent'
              : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          <Archive className="w-4 h-4" />
        </button>

        <div className="w-6 h-px bg-outline my-0.5" />

        {showAgentRailButton && (
          <button
            type="button"
            onClick={handleToggleAgentRail}
            title="AI Circuit Agent (Ctrl+Shift+K)"
            aria-label="AI Circuit Agent (Ctrl+Shift+K)"
            aria-pressed={agentRailActive}
            className={`relative w-8 h-8 flex items-center justify-center border rounded-sm transition-colors ${
              agentRailActive
                ? 'bg-surface-elevated border-primary text-accent'
                : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
            }`}
          >
            <Terminal className="w-4 h-4" />
            {keyConnected && (
              <span
                className="absolute top-1 right-1 w-1.5 h-1.5 bg-primary rounded-[1px]"
                aria-hidden="true"
              />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setExportModalOpen(!exportModalOpen)}
          title="Export & Interlink Bridge"
          aria-label="Export & Interlink Bridge"
          aria-pressed={exportModalOpen}
          className={`w-8 h-8 flex items-center justify-center border rounded-sm transition-colors ${
            exportModalOpen
              ? 'bg-surface-elevated border-primary text-accent'
              : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface hover:border-outline-strong'
          }`}
        >
          <Share2 className="w-4 h-4" />
        </button>
      </nav>

      {/* Collapsible Workbench Drawer */}
      {leftDrawerOpen && (
        <div
          style={drawerWidth ? { width: drawerWidth } : undefined}
          className={`${drawerWidth ? '' : drawerWidthClass} border-r border-outline bg-surface-container flex flex-col shrink-0 min-h-0`}
        >
          <div className="px-3 py-2 border-b border-outline bg-surface flex items-center justify-between shrink-0">
            <span className="font-mono text-mono-sm text-accent uppercase tracking-wider">
              {leftDrawerTab === 'components'
                ? 'PARTS LIBRARY'
                : leftDrawerTab === 'presets'
                  ? 'LAB PRESETS (6)'
                  : 'CIRCUITS VAULT'}
            </span>
          </div>

          {leftDrawerTab === 'components' ? (
            <PartsLibraryView />
          ) : leftDrawerTab === 'presets' ? (
            <LabsPresetsView />
          ) : (
            <VaultView />
          )}
        </div>
      )}
    </aside>
  );
}
