import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Cpu,
  Layers,
  Package,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { getAnalogParamDefs, getComponentSpec, getDefaultAnalogParams, isAnalogCategory } from '../data/components';
import { getTimingSpec } from '../data/timingSpecs';
import { useCircuitStore } from '../store/useCircuitStore';
import type { LogicThresholdFamily, LogicValue, RightStudioTab } from '../types/circuit';
import { AgentMenu } from './AgentMenu';
import { formatAnalogUnit } from './AnalogSymbols';
import { ErrorBoundary } from './ErrorBoundary';
import { ResizeHandle } from './ResizeHandle';

interface RightStudioInspectorProps {
  widthPx: number;
  onResizeWidth: (nextWidth: number) => void;
  onResetWidth: () => void;
}

function stateBadgeStyle(val: LogicValue | undefined): string {
  if (val === 1) return 'border-[#10B981] text-[#10B981] bg-[#10B981]/10';
  if (val === 0) return 'border-[#334155] text-[#94A3B8] bg-[#334155]/20';
  if (val === 'X') return 'border-[#EF4444] text-[#EF4444] bg-[#EF4444]/10';
  if (val === 'Z') return 'border-[#F59E0B] text-[#F59E0B] bg-[#F59E0B]/10';
  return 'border-outline text-on-surface-variant bg-surface';
}

const STUDIO_TABS: ReadonlyArray<{ id: RightStudioTab; label: string }> = [
  { id: 'props', label: 'PROPS' },
  { id: 'agent', label: 'AI AGENT' },
  { id: 'subcircuits', label: 'SUBCIRCUITS' },
  { id: 'netlist', label: 'NETLIST/DRC' },
];

export function RightStudioInspector({
  widthPx,
  onResizeWidth,
  onResetWidth,
}: RightStudioInspectorProps) {
  const rightStudioTab = useCircuitStore((s) => s.rightStudioTab);
  const setRightStudioTab = useCircuitStore((s) => s.setRightStudioTab);
  const setRightDockOpen = useCircuitStore((s) => s.setRightDockOpen);
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const selectedNodeIds = useCircuitStore((s) => s.selectedNodeIds);
  const selectedWireId = useCircuitStore((s) => s.selectedWireId);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const ercViolations = useCircuitStore((s) => s.ercViolations);
  const timingViolations = useCircuitStore((s) => s.timingViolations);
  const hazardEvents = useCircuitStore((s) => s.hazardEvents);
  const oscillatingNodeIds = useCircuitStore((s) => s.oscillatingNodeIds);
  const oscillatingWireIds = useCircuitStore((s) => s.oscillatingWireIds);
  const lastDeltaCount = useCircuitStore((s) => s.lastDeltaCount);
  const deltaStepTrace = useCircuitStore((s) => s.deltaStepTrace);
  const deltaDebugPaused = useCircuitStore((s) => s.deltaDebugPaused);
  const stepSimulation = useCircuitStore((s) => s.stepSimulation);
  const toggleDeltaDebugPause = useCircuitStore((s) => s.toggleDeltaDebugPause);
  const clearDeltaStepTrace = useCircuitStore((s) => s.clearDeltaStepTrace);
  const criticalPathNs = useCircuitStore((s) => s.criticalPathNs);
  const selectNode = useCircuitStore((s) => s.selectNode);
  const setNodePropDelay = useCircuitStore((s) => s.setNodePropDelay);
  const setNodeAnalogParam = useCircuitStore((s) => s.setNodeAnalogParam);
  const integrationMethod = useCircuitStore((s) => s.integrationMethod);
  const setIntegrationMethod = useCircuitStore((s) => s.setIntegrationMethod);
  const thresholdFamily = useCircuitStore((s) => s.thresholdFamily);
  const setThresholdFamily = useCircuitStore((s) => s.setThresholdFamily);
  const analogResult = useCircuitStore((s) => s.analogResult);
  const setMemoryEditorNodeId = useCircuitStore((s) => s.setMemoryEditorNodeId);
  const packSelectedAsSubCircuit = useCircuitStore((s) => s.packSelectedAsSubCircuit);
  const unpackSelectedSubCircuit = useCircuitStore((s) => s.unpackSelectedSubCircuit);

  const [subName, setSubName] = useState('SUB_IC');
  const [subMsg, setSubMsg] = useState<string | null>(null);
  const [dragStartW, setDragStartW] = useState(widthPx);

  const selectedNode =
    selectedNodeIds.length === 1
      ? nodes.find((n) => n.id === selectedNodeIds[0]) ?? null
      : null;
  const selectedWire = selectedWireId
    ? wires.find((w) => w.id === selectedWireId) ?? null
    : null;

  const drcIssueCount =
    ercViolations.length +
    timingViolations.length +
    (oscillatingNodeIds.length > 0 ? 1 : 0);

  return (
    <div className="flex shrink-0 min-h-0">
      <ResizeHandle
        orientation="vertical"
        label="Resize Right Studio Inspector"
        onDragStart={() => setDragStartW(widthPx)}
        onDrag={(deltaPx) => {
          const next = Math.max(240, Math.min(520, dragStartW - deltaPx));
          onResizeWidth(next);
        }}
        onReset={onResetWidth}
      />

      <aside
        aria-label="Right Studio Inspector"
        style={{ width: widthPx }}
        className="bg-surface-container border-l border-outline flex flex-col shrink-0 min-h-0"
      >
        {/* Studio Header */}
        <div className="h-7 px-2 border-b border-outline bg-surface flex items-center justify-between gap-1 shrink-0">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-accent uppercase tracking-wider font-semibold">
            <Sliders className="w-3 h-3" />
            <span>RIGHT STUDIO</span>
          </div>
          <button
            type="button"
            onClick={() => setRightDockOpen(false)}
            title="Collapse Right Studio"
            className="inline-flex items-center justify-center w-5 h-5 rounded-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        </div>

        {/* Studio Tabs */}
        <div className="grid grid-cols-4 border-b border-outline bg-surface shrink-0">
          {STUDIO_TABS.map((tab, idx) => {
            const active = rightStudioTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRightStudioTab(tab.id)}
                className={`py-1.5 px-1 font-mono text-[9px] uppercase tracking-wider border-b-2 transition-colors truncate ${
                  idx > 0 ? 'border-l border-outline' : ''
                } ${
                  active
                    ? 'bg-surface-container text-accent font-semibold border-b-primary'
                    : 'text-on-surface-variant border-b-transparent hover:text-on-surface hover:bg-surface-elevated'
                }`}
              >
                {tab.id === 'netlist' && drcIssueCount > 0
                  ? `DRC (${drcIssueCount})`
                  : tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {rightStudioTab === 'agent' && (
            <ErrorBoundary panelName="AI AGENT">
              <AgentMenu />
            </ErrorBoundary>
          )}

          {rightStudioTab === 'props' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-3 font-mono text-[11px]">
              {selectedNode ? (
                <>
                  <div className="border border-outline bg-surface p-2 rounded-sm space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-accent font-semibold truncate">
                        {selectedNode.label}
                      </span>
                      <span className="px-1.5 py-0.5 text-[9px] border border-outline bg-surface-elevated text-on-surface-variant rounded-sm">
                        {selectedNode.type}
                      </span>
                    </div>
                    <div className="text-[10px] text-on-surface-variant tabular-nums">
                      POS ({selectedNode.x}, {selectedNode.y}) • ROT {selectedNode.rotation}°
                    </div>
                    {getComponentSpec(selectedNode.type)?.description && (
                      <div className="text-[10px] text-on-surface-variant pt-1 border-t border-outline">
                        {getComponentSpec(selectedNode.type)?.description}
                      </div>
                    )}
                  </div>

                  {(() => {
                    const analogDefs = getAnalogParamDefs(selectedNode.type);
                    const spec = getComponentSpec(selectedNode.type);
                    const isAnalogOnly = spec ? isAnalogCategory(spec.category) : false;
                    const defaultParams = getDefaultAnalogParams(selectedNode.type) ?? {};
                    return (
                      <>
                        {!isAnalogOnly && (
                          <div className="border border-outline bg-surface p-2 rounded-sm space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] text-on-surface-variant uppercase">
                              <span>GATE PROPAGATION DELAY</span>
                              <span className="text-accent tabular-nums">
                                {selectedNode.propDelayNs ??
                                  getTimingSpec(selectedNode.type).tPlhNs}{' '}
                                ns
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={1000}
                                step={1}
                                placeholder={String(getTimingSpec(selectedNode.type).tPlhNs)}
                                value={selectedNode.propDelayNs ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  setNodePropDelay(
                                    selectedNode.id,
                                    raw === '' ? undefined : Number(raw),
                                  );
                                }}
                                className="w-20 px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm text-[11px] text-on-surface tabular-nums focus:outline-none focus:border-primary"
                              />
                              <span className="text-[10px] text-on-surface-variant">
                                ns (empty = {getTimingSpec(selectedNode.type).datasheet ?? 'datasheet'})
                              </span>
                            </div>
                          </div>
                        )}

                        {analogDefs.length > 0 && (
                          <div className="border border-outline bg-surface p-2 rounded-sm space-y-2">
                            <div className="flex items-center justify-between text-[10px] text-accent uppercase font-semibold">
                              <span>ANALOG / SPICE PARAMS</span>
                              {selectedNode.analogState?.operatingRegion && (
                                <span className="px-1 py-0.5 text-[9px] border border-[#10B981] text-[#10B981] rounded-sm">
                                  {selectedNode.analogState.operatingRegion}
                                </span>
                              )}
                            </div>

                            <div className="space-y-1.5">
                              {analogDefs.map((def) => {
                                const rawVal =
                                  selectedNode.analogParams?.[def.key] ?? defaultParams[def.key] ?? '';
                                if (def.kind === 'select' && def.options) {
                                  return (
                                    <label
                                      key={def.key}
                                      className="flex items-center justify-between gap-2 text-[10px]"
                                    >
                                      <span className="text-on-surface-variant uppercase">
                                        {def.label}
                                      </span>
                                      <select
                                        value={String(rawVal)}
                                        onChange={(e) =>
                                          setNodeAnalogParam(selectedNode.id, def.key, e.target.value)
                                        }
                                        className="flex-1 max-w-[148px] px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm text-[10px] text-on-surface focus:outline-none focus:border-primary"
                                      >
                                        {def.options.map((opt) => (
                                          <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  );
                                }
                                if (def.kind === 'boolean') {
                                  const checked =
                                    rawVal === true || rawVal === 1 || rawVal === '1';
                                  return (
                                    <label
                                      key={def.key}
                                      className="flex items-center justify-between gap-2 text-[10px] cursor-pointer"
                                    >
                                      <span className="text-on-surface-variant uppercase">
                                        {def.label}
                                      </span>
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) =>
                                          setNodeAnalogParam(
                                            selectedNode.id,
                                            def.key,
                                            e.target.checked ? 1 : 0,
                                          )
                                        }
                                        className="accent-[#A78BFA]"
                                      />
                                    </label>
                                  );
                                }
                                if (def.kind === 'slider') {
                                  const numVal = Number(rawVal || def.min || 0);
                                  return (
                                    <div key={def.key} className="space-y-1">
                                      <div className="flex items-center justify-between text-[10px]">
                                        <span className="text-on-surface-variant uppercase">
                                          {def.label}
                                        </span>
                                        <span className="text-accent tabular-nums">
                                          {Math.round(numVal * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        type="range"
                                        min={def.min ?? 0}
                                        max={def.max ?? 1}
                                        step={def.step ?? 0.01}
                                        value={numVal}
                                        onChange={(e) =>
                                          setNodeAnalogParam(
                                            selectedNode.id,
                                            def.key,
                                            Number(e.target.value),
                                          )
                                        }
                                        className="w-full accent-[#A78BFA] cursor-pointer"
                                      />
                                    </div>
                                  );
                                }
                                if (def.kind === 'text') {
                                  return (
                                    <label key={def.key} className="block space-y-1 text-[10px]">
                                      <span className="text-on-surface-variant uppercase">
                                        {def.label}
                                      </span>
                                      <input
                                        type="text"
                                        value={String(rawVal)}
                                        onChange={(e) =>
                                          setNodeAnalogParam(selectedNode.id, def.key, e.target.value)
                                        }
                                        className="w-full px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm text-[10px] text-on-surface focus:outline-none focus:border-primary"
                                      />
                                    </label>
                                  );
                                }
                                return (
                                  <label
                                    key={def.key}
                                    className="flex items-center justify-between gap-2 text-[10px]"
                                  >
                                    <span className="text-on-surface-variant uppercase">
                                      {def.label}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={def.min}
                                        max={def.max}
                                        step={def.step ?? 'any'}
                                        value={typeof rawVal === 'number' ? rawVal : Number(rawVal || 0)}
                                        onChange={(e) => {
                                          const num = Number(e.target.value);
                                          if (Number.isFinite(num)) {
                                            setNodeAnalogParam(selectedNode.id, def.key, num);
                                          }
                                        }}
                                        className="w-24 px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm text-[11px] text-on-surface tabular-nums focus:outline-none focus:border-primary"
                                      />
                                      {def.unit && (
                                        <span className="text-[9px] text-on-surface-variant w-5">
                                          {def.unit}
                                        </span>
                                      )}
                                    </div>
                                  </label>
                                );
                              })}
                            </div>

                            {simulationStatus !== 'idle' && selectedNode.analogState && (
                              <div className="pt-1.5 border-t border-outline grid grid-cols-2 gap-1.5 text-[10px] tabular-nums">
                                {selectedNode.analogState.branchCurrents.main !== undefined && (
                                  <div className="p-1 bg-surface-container border border-outline rounded-sm">
                                    <div className="text-[9px] text-on-surface-variant">CURRENT</div>
                                    <div className="text-[#38BDF8] font-semibold">
                                      {formatAnalogUnit(selectedNode.analogState.branchCurrents.main, 'A')}
                                    </div>
                                  </div>
                                )}
                                {selectedNode.analogState.powerWatts !== undefined && (
                                  <div className="p-1 bg-surface-container border border-outline rounded-sm">
                                    <div className="text-[9px] text-on-surface-variant">POWER</div>
                                    <div className="text-[#F59E0B] font-semibold">
                                      {formatAnalogUnit(selectedNode.analogState.powerWatts, 'W')}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {(selectedNode.type === 'ROM_LUT' || selectedNode.type === 'RAM_LUT') && (
                    <button
                      type="button"
                      onClick={() => setMemoryEditorNodeId(selectedNode.id)}
                      className="w-full py-1.5 px-2 bg-primary-strong border border-primary rounded-sm text-[10px] text-on-surface font-semibold uppercase hover:bg-primary hover:text-on-primary transition-colors"
                    >
                      OPEN {selectedNode.type === 'RAM_LUT' ? 'RAM' : 'ROM / LUT'} IN BOTTOM HEX EDITOR
                    </button>
                  )}

                  {/* Pinout & Live 4-State Inspector */}
                  <div className="border border-outline bg-surface rounded-sm overflow-hidden">
                    <div className="px-2 py-1 border-b border-outline bg-surface-elevated text-[10px] text-on-surface-variant uppercase flex items-center justify-between">
                      <span>PINOUT &amp; LIVE TELEMETRY</span>
                      <span className="tabular-nums">{selectedNode.pins.length} PINS</span>
                    </div>
                    <div className="divide-y divide-outline">
                      {selectedNode.pins.map((pin) => {
                        const val = selectedNode.state?.[pin.id];
                        const fault = selectedNode.pinFaults?.[pin.id];
                        return (
                          <div
                            key={pin.id}
                            className="px-2 py-1 flex items-center justify-between gap-2 text-[10px]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {pin.pinNumber !== undefined && (
                                <span className="text-on-surface-variant tabular-nums w-4">
                                  #{pin.pinNumber}
                                </span>
                              )}
                              <span className="text-on-surface font-medium truncate">
                                {pin.label}
                              </span>
                              <span className="text-[9px] text-on-surface-variant uppercase">
                                {pin.direction.slice(0, 3)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {fault && (
                                <span className="px-1 py-0.5 text-[9px] border border-[#EF4444] text-[#EF4444] rounded-sm">
                                  {fault}
                                </span>
                              )}
                              {simulationStatus !== 'idle' &&
                                selectedNode.analogState?.pinVoltages?.[pin.id] !== undefined && (
                                  <span className="px-1 py-0.5 text-[9px] border border-[#38BDF8]/60 text-[#38BDF8] bg-[#38BDF8]/10 rounded-sm tabular-nums">
                                    {formatAnalogUnit(selectedNode.analogState.pinVoltages[pin.id], 'V')}
                                  </span>
                                )}
                              <span
                                className={`px-1.5 py-0.5 text-[9px] border rounded-sm tabular-nums ${stateBadgeStyle(val)}`}
                              >
                                {simulationStatus === 'idle' || val === undefined
                                  ? '-'
                                  : String(val)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : selectedWire ? (
                <div className="border border-outline bg-surface p-2.5 rounded-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-accent font-semibold">SELECTED WIRE</span>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] border rounded-sm tabular-nums ${stateBadgeStyle(selectedWire.value)}`}
                    >
                      {simulationStatus === 'idle' || selectedWire.value === undefined
                        ? 'IDLE'
                        : String(selectedWire.value)}
                    </span>
                  </div>
                  <div className="text-[10px] text-on-surface-variant space-y-1">
                    <div>
                      FROM:{' '}
                      <span className="text-on-surface">
                        {nodes.find((n) => n.id === selectedWire.fromNodeId)?.label ??
                          selectedWire.fromNodeId}
                        .{selectedWire.fromPinId}
                      </span>
                    </div>
                    <div>
                      TO:{' '}
                      <span className="text-on-surface">
                        {nodes.find((n) => n.id === selectedWire.toNodeId)?.label ??
                          selectedWire.toNodeId}
                        .{selectedWire.toPinId}
                      </span>
                    </div>
                    {simulationStatus !== 'idle' && selectedWire.voltage !== undefined && (
                      <div className="pt-1 border-t border-outline flex items-center justify-between text-[#10B981] tabular-nums">
                        <span>NODE VOLTAGE</span>
                        <span className="font-semibold">
                          {formatAnalogUnit(selectedWire.voltage, 'V')}
                        </span>
                      </div>
                    )}
                    {simulationStatus !== 'idle' && selectedWire.current !== undefined && (
                      <div className="flex items-center justify-between text-[#38BDF8] tabular-nums">
                        <span>BRANCH CURRENT</span>
                        <span className="font-semibold">
                          {formatAnalogUnit(selectedWire.current, 'A')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="border border-outline bg-surface p-2.5 rounded-sm space-y-1.5">
                    <div className="flex items-center gap-1.5 text-accent font-semibold text-[10px] uppercase">
                      <Cpu className="w-3.5 h-3.5" />
                      <span>SHEET TELEMETRY</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[10px] tabular-nums pt-1">
                      <div className="p-1.5 bg-surface-container border border-outline rounded-sm">
                        <div className="text-on-surface-variant">NODES</div>
                        <div className="text-on-surface font-semibold">{nodes.length}</div>
                      </div>
                      <div className="p-1.5 bg-surface-container border border-outline rounded-sm">
                        <div className="text-on-surface-variant">WIRES</div>
                        <div className="text-on-surface font-semibold">{wires.length}</div>
                      </div>
                      <div className="p-1.5 bg-surface-container border border-outline rounded-sm">
                        <div className="text-on-surface-variant">DELTA STEPS</div>
                        <div className="text-on-surface font-semibold">{lastDeltaCount}</div>
                      </div>
                      <div className="p-1.5 bg-surface-container border border-outline rounded-sm">
                        <div className="text-on-surface-variant">CRIT PATH</div>
                        <div className="text-on-surface font-semibold">{criticalPathNs} ns</div>
                      </div>
                    </div>
                  </div>

                  <div className="border border-outline bg-surface p-2.5 rounded-sm text-[10px] text-on-surface-variant space-y-1">
                    <div className="text-on-surface font-semibold uppercase">
                      SIGNAL &amp; VOLTAGE LEGEND
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Logic HIGH (1) / V ≥ +2.0V</span>
                      <span className="text-[#10B981]">#10B981</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Analog Mid (+0.25V..+2.0V)</span>
                      <span className="text-[#A78BFA]">#A78BFA</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Negative Rail (V ≤ -0.5V)</span>
                      <span className="text-[#38BDF8]">#38BDF8</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Logic LOW (0) / 0V Ref</span>
                      <span className="text-[#94A3B8]">#334155</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Contention / Unknown (X)</span>
                      <span className="text-[#EF4444]">#EF4444</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>High-Impedance (Z)</span>
                      <span className="text-[#F59E0B]">#F59E0B</span>
                    </div>
                  </div>

                  <p className="text-[10px] text-on-surface-variant leading-relaxed">
                    Click any source, RLC passive, transistor, op-amp, gate, 74xx IC, or wire on the
                    canvas to inspect live voltages, currents, SPICE params, or logic states.
                  </p>
                </div>
              )}
            </div>
          )}

          {rightStudioTab === 'subcircuits' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-3 font-mono text-[11px]">
              <div className="border border-outline bg-surface p-2.5 rounded-sm space-y-2">
                <div className="flex items-center gap-1.5 text-accent font-semibold text-[10px] uppercase">
                  <Package className="w-3.5 h-3.5" />
                  <span>PACK SELECTION AS IC</span>
                </div>
                <div className="text-[10px] text-on-surface-variant">
                  Selected nodes: <span className="text-on-surface">{selectedNodeIds.length}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    maxLength={24}
                    placeholder="SUB_IC"
                    className="flex-1 px-2 py-1 bg-surface-container border border-outline rounded-sm text-[11px] text-on-surface focus:outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    disabled={selectedNodeIds.length < 2}
                    onClick={() => {
                      const res = packSelectedAsSubCircuit(subName || 'SUB_IC');
                      setSubMsg(res.ok ? `Packed ${subName || 'SUB_IC'}.` : res.error ?? 'Failed.');
                    }}
                    className="px-2.5 py-1 bg-primary-strong border border-primary rounded-sm text-[10px] text-on-surface font-semibold uppercase disabled:opacity-40 hover:bg-primary hover:text-on-primary transition-colors"
                  >
                    PACK
                  </button>
                </div>
                {selectedNode?.type === 'SUB_CIRCUIT' && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = unpackSelectedSubCircuit();
                      setSubMsg(res.ok ? 'Unpacked subcircuit.' : res.error ?? 'Failed.');
                    }}
                    className="w-full py-1 px-2 bg-surface-elevated border border-outline rounded-sm text-[10px] text-on-surface hover:border-primary transition-colors"
                  >
                    UNPACK SELECTED SUBCIRCUIT
                  </button>
                )}
                {subMsg && <div className="text-[10px] text-accent">{subMsg}</div>}
              </div>

              <div className="border border-outline bg-surface rounded-sm overflow-hidden">
                <div className="px-2 py-1 border-b border-outline bg-surface-elevated text-[10px] text-on-surface-variant uppercase flex items-center gap-1.5">
                  <Layers className="w-3 h-3 text-accent" />
                  <span>PLACED SUBCIRCUITS</span>
                </div>
                <div className="divide-y divide-outline">
                  {nodes.filter((n) => n.type === 'SUB_CIRCUIT' || Boolean(n.subCircuit)).length ===
                  0 ? (
                    <div className="p-2.5 text-[10px] text-on-surface-variant">
                      No subcircuit blocks on sheet. Select 2+ components and click PACK.
                    </div>
                  ) : (
                    nodes
                      .filter((n) => n.type === 'SUB_CIRCUIT' || Boolean(n.subCircuit))
                      .map((subNode) => (
                        <button
                          key={subNode.id}
                          type="button"
                          onClick={() => selectNode(subNode.id)}
                          className="w-full px-2 py-1.5 text-left hover:bg-surface-elevated flex items-center justify-between text-[10px]"
                        >
                          <span className="text-on-surface font-semibold truncate">
                            {subNode.subCircuit?.name ?? subNode.label}
                          </span>
                          <span className="text-on-surface-variant tabular-nums">
                            {subNode.pins.length}P
                          </span>
                        </button>
                      ))
                  )}
                </div>
              </div>
            </div>
          )}

          {rightStudioTab === 'netlist' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 font-mono text-[11px]">
              <div className="border border-outline bg-surface p-2 rounded-sm space-y-2">
                <div className="flex items-center justify-between text-[10px] text-accent font-semibold uppercase">
                  <span>MNA SOLVER &amp; LOGIC BRIDGE</span>
                  {analogResult?.active && (
                    <span className={analogResult.converged ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                      {analogResult.converged ? `${analogResult.iterations} NR` : 'RETRY'}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(['gear2', 'trapezoidal'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setIntegrationMethod(method)}
                      className={`px-1.5 py-1 border rounded-sm text-[9px] uppercase ${
                        integrationMethod === method
                          ? 'bg-primary border-primary text-on-primary font-semibold'
                          : 'bg-surface-container border-outline text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {method === 'gear2' ? 'GEAR-2' : 'TRAPEZOID'}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'TTL_5V', label: '5V TTL' },
                      { id: 'CMOS_3V3', label: '3.3V CMOS' },
                      { id: 'SCHMITT_5V', label: 'SCHMITT' },
                    ] as ReadonlyArray<{ id: LogicThresholdFamily; label: string }>
                  ).map((fam) => (
                    <button
                      key={fam.id}
                      type="button"
                      onClick={() => setThresholdFamily(fam.id)}
                      className={`px-1 py-0.5 border rounded-sm text-[8.5px] uppercase ${
                        thresholdFamily === fam.id
                          ? 'bg-surface-elevated border-primary text-accent font-semibold'
                          : 'bg-surface-container border-outline text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {fam.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-outline bg-surface p-2 rounded-sm space-y-2">
                <div className="flex items-center justify-between text-[10px] text-accent font-semibold uppercase">
                  <span>DELTA STEP DEBUGGER</span>
                  <span className={deltaDebugPaused ? 'text-amber-400' : 'text-on-surface-variant'}>
                    {deltaDebugPaused ? 'PAUSED' : 'LIVE'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={stepSimulation}
                    className="px-2 py-1 bg-primary border border-primary rounded-sm text-on-primary text-[9px] font-semibold"
                  >
                    STEP Δ
                  </button>
                  <button
                    type="button"
                    onClick={toggleDeltaDebugPause}
                    className="px-2 py-1 bg-surface-container border border-outline rounded-sm text-on-surface text-[9px]"
                  >
                    {deltaDebugPaused ? 'RESUME' : 'PAUSE'}
                  </button>
                  <button
                    type="button"
                    onClick={clearDeltaStepTrace}
                    className="px-2 py-1 bg-surface-container border border-outline rounded-sm text-on-surface-variant text-[9px]"
                  >
                    CLEAR
                  </button>
                </div>
                {deltaStepTrace.length > 0 ? (
                  <div className="max-h-32 overflow-y-auto border border-outline rounded-sm divide-y divide-outline">
                    {deltaStepTrace.slice(-12).reverse().map((trace) => (
                      <div key={trace.step} className="px-2 py-1.5 flex items-center justify-between gap-2 text-[9px]">
                        <span className="text-on-surface tabular-nums">Δ#{trace.step}</span>
                        <span className="text-on-surface-variant truncate">
                          {trace.changedNodeIds.length} nodes · {trace.deltaCount} events
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[9px] text-on-surface-variant">
                    No delta trace. Click STEP Δ to capture one simulation tick.
                  </div>
                )}
              </div>
              {oscillatingNodeIds.length > 0 && (
                <div className="border border-[#F59E0B] bg-[#F59E0B]/10 p-2 rounded-sm space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#F59E0B] font-semibold text-[10px]">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>RUNAWAY OSCILLATION HALTED</span>
                  </div>
                  <div className="text-[10px] text-on-surface">
                    Exceeded 64 propagation steps ({lastDeltaCount} events). Highlighted{' '}
                    {oscillatingNodeIds.length} nodes &amp; {oscillatingWireIds.length} wires in
                    crimson.
                  </div>
                  <button
                    type="button"
                    onClick={() => selectNode(oscillatingNodeIds[0] ?? null)}
                    className="px-2 py-0.5 bg-[#F59E0B] text-[#09090F] rounded-sm text-[9px] font-semibold uppercase"
                  >
                    FOCUS LOOP
                  </button>
                </div>
              )}

              {ercViolations.length > 0 && (
                <div className="border border-[#EF4444] bg-surface p-2 rounded-sm space-y-1.5">
                  <div className="text-[#EF4444] font-semibold text-[10px] uppercase">
                    ERC &amp; TOPOLOGY ALERTS ({ercViolations.length})
                  </div>
                  {ercViolations.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => selectNode(v.nodeIds[0] ?? null)}
                      className="w-full text-left p-1.5 bg-surface-container border border-outline hover:border-[#EF4444] rounded-sm text-[10px] text-on-surface"
                    >
                      {v.message}
                    </button>
                  ))}
                </div>
              )}

              {timingViolations.length > 0 && (
                <div className="border border-[#EF4444] bg-surface p-2 rounded-sm space-y-1.5">
                  <div className="text-[#EF4444] font-semibold text-[10px] uppercase">
                    SETUP / HOLD VIOLATIONS ({timingViolations.length})
                  </div>
                  {timingViolations.map((tv) => (
                    <button
                      key={tv.id}
                      type="button"
                      onClick={() => selectNode(tv.nodeId)}
                      className="w-full text-left p-1.5 bg-surface-container border border-outline hover:border-[#EF4444] rounded-sm text-[10px] text-on-surface"
                    >
                      {tv.message}
                    </button>
                  ))}
                </div>
              )}

              {hazardEvents.length > 0 && (
                <div className="border border-[#F59E0B] bg-surface p-2 rounded-sm space-y-1.5">
                  <div className="text-[#F59E0B] font-semibold text-[10px] uppercase">
                    STATIC HAZARDS ({hazardEvents.length})
                  </div>
                  {hazardEvents.map((hz, i) => (
                    <button
                      key={`${hz.nodeId}-${hz.pinId}-${i}`}
                      type="button"
                      onClick={() => selectNode(hz.nodeId)}
                      className="w-full text-left p-1.5 bg-surface-container border border-outline hover:border-[#F59E0B] rounded-sm text-[10px] text-on-surface"
                    >
                      {hz.pinId}: {hz.kind} ({hz.startNs}ns → {hz.endNs}ns)
                    </button>
                  ))}
                </div>
              )}

              {drcIssueCount === 0 && hazardEvents.length === 0 && (
                <div className="border border-outline bg-surface p-2.5 rounded-sm space-y-1">
                  <div className="flex items-center gap-1.5 text-[#10B981] font-semibold text-[10px] uppercase">
                    <Activity className="w-3.5 h-3.5" />
                    <span>DRC CLEAN • NO CONTENTION</span>
                  </div>
                  <div className="text-[10px] text-on-surface-variant">
                    {nodes.length} components, {wires.length} orthogonal nets verified.
                  </div>
                </div>
              )}

              <div className="border border-outline bg-surface rounded-sm overflow-hidden">
                <div className="px-2 py-1 border-b border-outline bg-surface-elevated text-[10px] text-on-surface-variant uppercase flex items-center gap-1.5">
                  <Box className="w-3 h-3 text-accent" />
                  <span>ACTIVE NETLIST ({wires.length})</span>
                </div>
                <div className="divide-y divide-outline max-h-60 overflow-y-auto">
                  {wires.slice(0, 60).map((w) => {
                    const fromNode = nodes.find((n) => n.id === w.fromNodeId);
                    const toNode = nodes.find((n) => n.id === w.toNodeId);
                    return (
                      <div
                        key={w.id}
                        className="px-2 py-1 flex items-center justify-between gap-2 text-[10px]"
                      >
                        <span className="truncate text-on-surface-variant">
                          {fromNode?.label ?? w.fromNodeId}.{w.fromPinId} →{' '}
                          {toNode?.label ?? w.toNodeId}.{w.toPinId}
                        </span>
                        <span
                          className={`px-1 py-0.5 text-[9px] border rounded-sm tabular-nums shrink-0 ${stateBadgeStyle(w.value)}`}
                        >
                          {simulationStatus === 'idle' || w.value === undefined
                            ? '-'
                            : String(w.value)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {rightStudioTab !== 'agent' && (
          <div className="px-2.5 py-1.5 border-t border-outline bg-surface flex items-center justify-between shrink-0">
            <span className="font-mono text-[9px] text-on-surface-variant uppercase">
              BYOK AI DEBUGGER
            </span>
            <button
              type="button"
              onClick={() => setRightStudioTab('agent')}
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-elevated border border-outline hover:border-primary rounded-sm font-mono text-[9px] text-accent transition-colors"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>OPEN AGENT</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
