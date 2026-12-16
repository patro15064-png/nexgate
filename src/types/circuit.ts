export type LogicValue = 0 | 1 | 'Z' | 'X';
export type Bus4 = [LogicValue, LogicValue, LogicValue, LogicValue];
export type SignalDomain = 'digital' | 'analog' | 'hybrid';
export type AnalogParamValue = number | string | boolean;
export type LogicThresholdFamily = 'TTL_5V' | 'CMOS_3V3' | 'SCHMITT_5V';
export type IntegrationMethod = 'trapezoidal' | 'gear2';
export type AnalogAnalysisMode = 'transient' | 'ac';

export const MAX_SUBCIRCUIT_DEPTH = 8;
export const MAX_SUBCIRCUIT_NODES = 200;
export const MAX_SUBCIRCUIT_WIRES = 500;
export const MAX_SUBCIRCUIT_PORTS = 40;

export type PinDirection = 'input' | 'output' | 'bidirectional' | 'power';

export type ComponentCategory =
  | 'gates'
  | 'buffers'
  | 'io'
  | 'flipflops'
  | 'ttl-74xx'
  | 'plexers'
  | 'displays'
  | 'memory'
  | 'subcircuits'
  | 'analog-sources'
  | 'analog-passive'
  | 'analog-semi'
  | 'analog-meters';

export interface PinDefinition {
  id: string;
  label: string;
  direction: PinDirection;
  domain?: SignalDomain;
  busWidth?: 4;
  pinNumber?: number;
  offsetX: number;
  offsetY: number;
}

export interface AnalogNodeTelemetry {
  pinVoltages: Record<string, number>;
  branchCurrents: Record<string, number>;
  powerWatts?: number;
  operatingRegion?: string;
  blown?: boolean;
}

export interface AnalogSweepPoint {
  freqHz: number;
  magnitudeDb: number;
  phaseDeg: number;
}

export interface AnalogTraceSample {
  tMs: number;
  voltages: Record<string, number>;
  currents: Record<string, number>;
}

export interface AnalogSolveSummary {
  active: boolean;
  converged: boolean;
  simTimeS: number;
  integrationMethod: IntegrationMethod;
  iterations: number;
  autoGrounded: boolean;
  nodeVoltages: Record<string, number>;
  pinVoltages: Record<string, number>;
  branchCurrents: Record<string, number>;
  acSweep?: AnalogSweepPoint[];
  acProbeLabel?: string;
}

export interface SubCircuitPortMapping {
  pinId: string;
  label: string;
  direction: 'input' | 'output';
  busWidth?: 4;
  internalNodeId: string;
  internalPinId: string;
  extraTargets?: Array<{ nodeId: string; pinId: string }>;
}

export interface SubCircuitDefinition {
  name: string;
  nodes: CircuitNode[];
  wires: CircuitWire[];
  ports: SubCircuitPortMapping[];
}

export type PinFaultType = 'SA0' | 'SA1' | 'OPEN';

export type RomAddressWidth = 4 | 5 | 6 | 8;
export type RomDataWidth = 4 | 8;

export interface MemoryArrayConfig {
  addressBits: RomAddressWidth;
  dataBits: RomDataWidth;
  table: number[];
}

export type RomLutConfig = MemoryArrayConfig;

export interface CircuitNode {
  id: string;
  type: string;
  label: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  pins: PinDefinition[];
  domain?: SignalDomain;
  propDelayNs?: number;
  analogParams?: Record<string, AnalogParamValue>;
  analogState?: AnalogNodeTelemetry;
  state?: Record<string, LogicValue>;
  internalState?: Record<string, number>;
  busState?: Record<string, Bus4>;
  switchValue?: 0 | 1;
  dipValues?: [0 | 1, 0 | 1, 0 | 1, 0 | 1];
  keyBind?: string;
  romConfig?: RomLutConfig;
  ramConfig?: MemoryArrayConfig;
  pinFaults?: Record<string, PinFaultType>;
  subCircuit?: SubCircuitDefinition;
}

export function getPinBusWidth(nodeType: string, pin: PinDefinition): 4 | undefined {
  if (pin.busWidth === 4) return 4;
  return pin.id === 'BUS' &&
    (nodeType === 'BUS_COMBINE4' || nodeType === 'BUS_SPLIT4' || nodeType === 'HEX_DISP4')
    ? 4
    : undefined;
}

export interface WirePoint {
  x: number;
  y: number;
}

export interface CircuitWire {
  id: string;
  fromNodeId: string;
  fromPinId: string;
  toNodeId: string;
  toPinId: string;
  domain?: SignalDomain;
  waypoints?: WirePoint[];
  value?: LogicValue;
  busValue?: Bus4;
  voltage?: number;
  current?: number;
}

export interface SavedCircuit {
  id: string;
  name: string;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  nodes: CircuitNode[];
  wires: CircuitWire[];
}

export type AiProviderId = 'openai' | 'anthropic' | 'gemini' | 'openrouter';

export type KeyStorageMode = 'session' | 'local';

export type AgentSlashCommand = '/build' | '/debug' | '/explain' | '/optimize';

export interface AgentProposal {
  id: string;
  summary: string;
  createdAt: string;
  applied: boolean;
}

export type ViewportState = {
  panX: number;
  panY: number;
  zoom: number;
};

export type SimulationStatus = 'idle' | 'running' | 'paused' | 'oscillation';

export type WorkspaceMode = 'lab' | 'research';

export type WorkspaceBlueprint = 'A' | 'B';

export type WorkspaceLayoutId = '1' | '2' | '3' | '4' | '5' | '6' | '7';

export type ViewModeId = 'design' | 'scope' | 'synth' | 'hdl' | 'lab';

export type BottomDockTab =
  | 'analyzer'
  | 'converter'
  | 'memory'
  | 'testbench'
  | 'hdl';

export type RightStudioTab =
  | 'props'
  | 'agent'
  | 'subcircuits'
  | 'netlist';

export type RightDockTab =
  | 'converter'
  | 'agent'
  | 'analyzer'
  | 'parts'
  | 'vault'
  | 'labs';

export type TimingMode = 'ideal' | 'real';

export type ErcViolationKind =
  | 'bus_contention'
  | 'voltage_loop'
  | 'current_cutset'
  | 'floating_subcircuit'
  | 'missing_ground'
  | 'convergence_warning';

export interface ErcViolation {
  id: string;
  netIndex: number;
  kind: ErcViolationKind;
  nodeIds: string[];
  wireIds: string[];
  message: string;
}

export interface TimingViolation {
  id: string;
  nodeId: string;
  nodeLabel: string;
  pinId: string;
  clockPinId: string;
  kind: 'setup' | 'hold';
  requiredNs: number;
  actualDeltaNs: number;
  marginNs: number;
  message: string;
}

export interface HazardEvent {
  nodeId: string;
  pinId: string;
  kind: 'static-0' | 'static-1';
  startNs: number;
  endNs: number;
}

export interface DeltaStepTrace {
  step: number;
  deltaCount: number;
  nodeStates: Record<string, Record<string, LogicValue>>;
  changedNodeIds: string[];
  oscillationDetected: boolean;
}

export interface TestbenchRow {
  cycle: number;
  inputs: Record<string, 0 | 1>;
  expected: Record<string, LogicValue>;
}

export interface TestbenchMismatch {
  cycle: number;
  pinKey: string;
  expected: LogicValue;
  actual: LogicValue;
}

export interface TestbenchRunReport {
  totalVectors: number;
  passedVectors: number;
  failedVectors: number;
  durationMs: number;
  coveragePct: number;
  toggledSignals: number;
  totalSignals: number;
  criticalPathNs: number;
  mismatches: TestbenchMismatch[];
}

export interface TestbenchGrade {
  scorePct: number;
  passed: boolean;
  passingScorePct: number;
  correctVectors: number;
  totalVectors: number;
  coveragePct: number;
}
