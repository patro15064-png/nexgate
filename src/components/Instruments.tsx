import { useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { hasAnyStoredKey } from '../agent/keyVault';
import { useCircuitStore } from '../store/useCircuitStore';
import type { RightDockTab } from '../types/circuit';
import { clampPanelValue } from '../utils/panelSizePrefs';
import { AgentMenu } from './AgentMenu';
import { LiveHdlPanel } from './LiveHdlPanel';
import { LogicAnalyzer } from './LogicAnalyzer';
import { LogicConverter } from './LogicConverter';
import { ResizeHandle } from './ResizeHandle';
import { LabsPresetsView, PartsLibraryView, VaultView } from './Sidebar';

interface InstrumentsProps {
  widthPx: number;
  onResizeWidth: (nextWidth: number) => void;
  onResetWidth: () => void;
  rightSplitPct: number;
  onResizeSplit: (nextPct: number) => void;
  onResetSplit: () => void;
}

function VaultWithLabsPanel() {
  const [subTab, setSubTab] = useState<'vault' | 'labs'>('vault');
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="border-b border-outline bg-surface grid grid-cols-2 shrink-0">
        <button
          type="button"
          onClick={() => setSubTab('vault')}
          className={`py-1.5 font-mono text-[10px] uppercase tracking-wider border-r border-outline transition-colors ${
            subTab === 'vault'
              ? 'bg-surface-elevated text-accent font-semibold'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          CIRCUITS VAULT
        </button>
        <button
          type="button"
          onClick={() => setSubTab('labs')}
          className={`py-1.5 font-mono text-[10px] uppercase tracking-wider transition-colors ${
            subTab === 'labs'
              ? 'bg-surface-elevated text-accent font-semibold'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          LAB PRESETS (6)
        </button>
      </div>
      {subTab === 'vault' ? <VaultView /> : <LabsPresetsView />}
    </div>
  );
}

function PartsWithLabsVaultPanel() {
  const [subTab, setSubTab] = useState<'parts' | 'labs' | 'vault'>('parts');
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="border-b border-outline bg-surface grid grid-cols-3 shrink-0">
        <button
          type="button"
          onClick={() => setSubTab('parts')}
          className={`py-1.5 font-mono text-[10px] uppercase tracking-wider border-r border-outline transition-colors ${
            subTab === 'parts'
              ? 'bg-surface-elevated text-accent font-semibold'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          PARTS
        </button>
        <button
          type="button"
          onClick={() => setSubTab('labs')}
          className={`py-1.5 font-mono text-[10px] uppercase tracking-wider border-r border-outline transition-colors ${
            subTab === 'labs'
              ? 'bg-surface-elevated text-accent font-semibold'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          LABS (6)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('vault')}
          className={`py-1.5 font-mono text-[10px] uppercase tracking-wider transition-colors ${
            subTab === 'vault'
              ? 'bg-surface-elevated text-accent font-semibold'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          VAULT
        </button>
      </div>
      {subTab === 'parts' ? (
        <PartsLibraryView />
      ) : subTab === 'labs' ? (
        <LabsPresetsView />
      ) : (
        <VaultView />
      )}
    </div>
  );
}

function renderTabBody(tab: RightDockTab, includePartsLabsToggle = false) {
  switch (tab) {
    case 'parts':
      return includePartsLabsToggle ? <PartsWithLabsVaultPanel /> : <PartsLibraryView />;
    case 'labs':
      return <LabsPresetsView />;
    case 'vault':
      return <VaultWithLabsPanel />;
    case 'analyzer':
      return <LogicAnalyzer embedded />;
    case 'converter':
      return <LogicConverter />;
    case 'agent':
      return <AgentMenu />;
  }
}

export function Instruments({
  widthPx,
  onResizeWidth,
  onResetWidth,
  rightSplitPct,
  onResizeSplit,
  onResetSplit,
}: InstrumentsProps) {
  const workspaceLayout = useCircuitStore((s) => s.workspaceLayout);
  const rightDockTab = useCircuitStore((s) => s.rightDockTab);
  const setRightDockTab = useCircuitStore((s) => s.setRightDockTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const hasKey = hasAnyStoredKey();

  const asideRef = useRef<HTMLElement | null>(null);
  const widthDragStartRef = useRef(widthPx);
  const splitDragStartPctRef = useRef(rightSplitPct);
  const splitContainerHeightRef = useRef(400);

  const isExpanded = widthPx >= 430;
  const toggleExpandWidth = () => onResizeWidth(isExpanded ? 340 : 460);

  const widthHandle = (
    <ResizeHandle
      orientation="vertical"
      label="Resize Right Workbench Dock"
      onDragStart={() => {
        widthDragStartRef.current = widthPx;
      }}
      onDrag={(deltaPx) => {
        // Dragging left edge left (negative deltaPx) widens the right dock
        onResizeWidth(clampPanelValue(widthDragStartRef.current - deltaPx, 240, 680));
      }}
      onReset={onResetWidth}
    />
  );

  const splitHandle = (
    <ResizeHandle
      orientation="horizontal"
      label="Resize Top / Bottom Right Split"
      onDragStart={() => {
        splitDragStartPctRef.current = rightSplitPct;
        splitContainerHeightRef.current = asideRef.current?.clientHeight || 400;
      }}
      onDrag={(deltaPx) => {
        const containerH = Math.max(200, splitContainerHeightRef.current);
        const deltaPct = (deltaPx / containerH) * 100;
        onResizeSplit(clampPanelValue(splitDragStartPctRef.current + deltaPct, 22, 78));
      }}
      onReset={onResetSplit}
    />
  );

  // Layout 1: Right slide-over resizable AI Agent drawer
  if (workspaceLayout === '1') {
    return (
      <div className="absolute top-0 right-0 bottom-0 z-30 flex max-w-[95vw] min-h-0">
        {widthHandle}
        <aside
          ref={asideRef}
          aria-label="Slide-over AI Circuit Agent"
          style={{ width: widthPx }}
          className="max-w-[92vw] bg-surface-container flex flex-col min-h-0"
        >
          <div className="h-9 px-3 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-accent font-semibold">
              <span>AI CIRCUIT AGENT</span>
              {hasKey && (
                <span
                  className="w-1.5 h-1.5 bg-primary rounded-[1px]"
                  title="BYOK key connected"
                />
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleExpandWidth}
                title={isExpanded ? 'Compact Drawer (340px)' : 'Expand Drawer (460px)'}
                aria-label={isExpanded ? 'Compact Drawer' : 'Expand Drawer'}
                className="w-6 h-6 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated rounded-sm transition-colors"
              >
                {isExpanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setRightDockOpen(false)}
                title="Close AI Agent Drawer"
                aria-label="Close AI Agent Drawer"
                className="w-6 h-6 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated rounded-sm transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <AgentMenu />
        </aside>
      </div>
    );
  }

  // Layout 4: Quad-Pane Engineering Cockpit — resizable vertical split (K-Map over AI Agent)
  if (workspaceLayout === '4') {
    return (
      <div className="flex shrink-0 min-h-0">
        {widthHandle}
        <aside
          ref={asideRef}
          aria-label="Right Quad-Pane Split Dock"
          style={{ width: widthPx }}
          className="bg-surface-container flex flex-col shrink-0 min-h-0"
        >
          <div className="h-7 px-2.5 border-b border-outline bg-surface flex items-center justify-between shrink-0">
            <span className="font-mono text-[10px] text-accent uppercase tracking-wider font-semibold">
              K-MAP &bull; AI AGENT SPLIT
            </span>
            <button
              type="button"
              onClick={toggleExpandWidth}
              title={isExpanded ? 'Compact Split (340px)' : 'Expand Split (460px)'}
              aria-label={isExpanded ? 'Compact Split' : 'Expand Split'}
              className="w-6 h-6 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated rounded-sm transition-colors"
            >
              {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
          </div>
          <div
            style={{ height: `${rightSplitPct}%` }}
            className="min-h-[120px] flex flex-col overflow-hidden shrink-0"
          >
            <LogicConverter />
          </div>
          {splitHandle}
          <div className="flex-1 min-h-[140px] flex flex-col overflow-hidden">
            <AgentMenu />
          </div>
        </aside>
      </div>
    );
  }

  // Layout 7: Hardware HDL Split Studio — resizable vertical split (HDL/Testbench over AI Agent)
  if (workspaceLayout === '7') {
    return (
      <div className="flex shrink-0 min-h-0">
        {widthHandle}
        <aside
          ref={asideRef}
          aria-label="Hardware HDL and AI Split Dock"
          style={{ width: widthPx }}
          className="bg-surface-container flex flex-col shrink-0 min-h-0"
        >
          <div
            style={{ height: `${rightSplitPct}%` }}
            className="min-h-[120px] flex flex-col overflow-hidden shrink-0"
          >
            <LiveHdlPanel />
          </div>
          {splitHandle}
          <div className="flex-1 min-h-[140px] flex flex-col overflow-hidden">
            <AgentMenu />
          </div>
        </aside>
      </div>
    );
  }

  // Tabbed Right Docks / Drawers for Layouts 2, 3, 5, 6
  const tabs: Array<{ id: RightDockTab; label: string; dot?: boolean }> =
    workspaceLayout === '2'
      ? [
          { id: 'parts', label: 'PARTS' },
          { id: 'analyzer', label: 'ANALYZER' },
          { id: 'converter', label: 'K-MAP' },
          { id: 'vault', label: 'VAULT' },
        ]
      : workspaceLayout === '3'
        ? [
            { id: 'analyzer', label: 'ANALYZER' },
            { id: 'converter', label: 'K-MAP' },
            { id: 'agent', label: 'AI CHAT', dot: hasKey },
            { id: 'vault', label: 'VAULT' },
          ]
        : workspaceLayout === '5'
          ? [
              { id: 'parts', label: 'PARTS' },
              { id: 'analyzer', label: 'ANALYZER' },
              { id: 'converter', label: 'K-MAP' },
              { id: 'vault', label: 'VAULT' },
              { id: 'agent', label: 'AI', dot: hasKey },
            ]
          : [
              { id: 'parts', label: 'PARTS' },
              { id: 'analyzer', label: 'ANALYZER' },
              { id: 'agent', label: 'AI AGENT', dot: hasKey },
            ];

  const resolvedTab = tabs.some((t) => t.id === rightDockTab)
    ? rightDockTab
    : workspaceLayout === '5' && rightDockTab === 'labs'
      ? 'vault'
      : tabs[0].id;

  const isZenOverlay = workspaceLayout === '5';

  return (
    <div
      className={`${
        isZenOverlay ? 'absolute top-0 right-0 bottom-0 z-30 max-w-[95vw]' : 'shrink-0'
      } flex min-h-0`}
    >
      {widthHandle}
      <aside
        ref={asideRef}
        aria-label="Right Workbench Dock"
        style={{ width: widthPx }}
        className={`${
          isZenOverlay ? 'max-w-[92vw]' : ''
        } bg-surface-container flex flex-col min-h-0`}
      >
        <div className="border-b border-outline bg-surface flex items-stretch justify-between shrink-0">
          <div className="flex-1 flex items-stretch min-w-0">
            {tabs.map((tab) => {
              const active = resolvedTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightDockTab(tab.id)}
                  className={`flex-1 py-2 px-1.5 font-mono text-[10px] uppercase tracking-wider border-r border-outline border-b-2 inline-flex items-center justify-center gap-1 transition-colors truncate ${
                    active
                      ? 'bg-surface-container text-accent font-semibold border-b-primary'
                      : 'text-on-surface-variant border-b-transparent hover:text-on-surface hover:bg-surface-elevated'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  {tab.dot && (
                    <span
                      className="w-1.5 h-1.5 bg-primary rounded-[1px] shrink-0"
                      title="BYOK key connected"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={toggleExpandWidth}
            title={isExpanded ? 'Compact Right Dock (340px)' : 'Expand Right Dock (460px)'}
            aria-label={isExpanded ? 'Compact Right Dock' : 'Expand Right Dock'}
            className="w-8 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated transition-colors shrink-0"
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          {isZenOverlay && (
            <button
              type="button"
              onClick={() => setRightDockOpen(false)}
              title="Close Zen Drawer"
              aria-label="Close Zen Drawer"
              className="w-8 border-l border-outline flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {renderTabBody(resolvedTab, workspaceLayout === '6')}
      </aside>
    </div>
  );
}
