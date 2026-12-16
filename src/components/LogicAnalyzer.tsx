import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { ChevronDown, ChevronUp, Download, Pause, Play, Trash2 } from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import { sharedSimRunner } from '../engine/simRunner';
import type { AnalogSweepPoint, CircuitNode, LogicValue } from '../types/circuit';
import { formatAnalogUnit } from './AnalogSymbols';
import {
  clearVcdSampleBuffer,
  generateVcdExport,
  recordVcdSampleFrame,
} from '../utils/academicExport';
import { triggerFileDownload } from '../utils/export';

const CHANNEL_COLORS = [
  '#A78BFA', // CH1 Violet
  '#38BDF8', // CH2 Cyan
  '#34D399', // CH3 Emerald
  '#FBBF24', // CH4 Amber
  '#F472B6', // CH5 Pink
  '#FB923C', // CH6 Orange
  '#60A5FA', // CH7 Blue
  '#E879F9', // CH8 Magenta
] as const;

interface SignalOption {
  key: string; // `${nodeId}:${pinId}` or `${nodeId}:V` / `${nodeId}:I`
  label: string;
  priority: number;
  kind?: 'digital' | 'voltage' | 'current';
}

interface SampleFrame {
  t: number; // ms since capture start
  values: Record<string, LogicValue>;
  analogVoltages?: Record<string, number>;
  analogCurrents?: Record<string, number>;
}

const MAX_SAMPLES = 1500;

function discoverSignals(nodes: CircuitNode[]): SignalOption[] {
  const options: SignalOption[] = [];

  for (const node of nodes) {
    if (node.type === 'OSC_PROBE') {
      options.push({ key: `${node.id}:V`, label: `${node.label} (V)`, priority: 0, kind: 'voltage' });
      continue;
    }
    if (node.type === 'VOLTMETER' || node.type === 'DIFF_PROBE') {
      options.push({ key: `${node.id}:V`, label: `${node.label} ΔV`, priority: 0, kind: 'voltage' });
      continue;
    }
    if (node.type === 'AMMETER') {
      options.push({ key: `${node.id}:I`, label: `${node.label} (I)`, priority: 0, kind: 'current' });
      continue;
    }
    if (node.type === 'PROBE') {
      options.push({
        key: `${node.id}:IN`,
        label: `${node.label}.IN`,
        priority: 1,
        kind: 'digital',
      });
      continue;
    }
    if (node.type === 'CLK') {
      options.push({
        key: `${node.id}:CLK`,
        label: `${node.label}.CLK`,
        priority: 0,
        kind: 'digital',
      });
      continue;
    }
    if (node.type === 'SWITCH' || node.type === 'PUSH_BTN') {
      options.push({
        key: `${node.id}:OUT`,
        label: `${node.label}.OUT`,
        priority: 3,
        kind: 'digital',
      });
      continue;
    }
    for (const pin of node.pins) {
      if (pin.direction === 'output' || pin.direction === 'bidirectional') {
        const isQ = /^(\d)?Q[A-D]?$/.test(pin.id);
        options.push({
          key: `${node.id}:${pin.id}`,
          label: `${node.label}.${pin.id}`,
          priority: pin.domain === 'analog' ? 2 : isQ ? 1 : 4,
          kind: pin.domain === 'analog' ? 'voltage' : 'digital',
        });
      }
    }
  }

  return options.sort((a, b) => a.priority - b.priority || a.label.localeCompare(b.label));
}

function readNodeSignalValue(node: CircuitNode | undefined, pinId: string): LogicValue {
  if (!node) return 'Z';
  if (node.state && node.state[pinId] !== undefined) return node.state[pinId];
  if ((node.type === 'SWITCH' || node.type === 'PUSH_BTN' || node.type === 'CLK') && pinId === 'OUT') {
    return node.switchValue ?? 0;
  }
  if (node.type === 'CLK' && pinId === 'CLK') {
    return node.switchValue ?? 0;
  }
  return 'Z';
}

interface LogicAnalyzerProps {
  embedded?: boolean;
  heightClass?: string;
  heightPx?: number;
}

export function LogicAnalyzer({
  embedded = false,
  heightClass = 'h-[156px]',
  heightPx,
}: LogicAnalyzerProps) {
  const nodes = useCircuitStore((s) => s.nodes);
  const circuitName = useCircuitStore((s) => s.circuitName);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const bottomAnalyzerOpen = useCircuitStore((s) => s.bottomAnalyzerOpen);
  const setBottomAnalyzerOpen = useCircuitStore((s) => s.setBottomAnalyzerOpen);
  const workspaceMode = useCircuitStore((s) => s.workspaceMode);
  const criticalPathNs = useCircuitStore((s) => s.criticalPathNs);
  const analogAnalysisMode = useCircuitStore((s) => s.analogAnalysisMode);
  const setAnalogAnalysisMode = useCircuitStore((s) => s.setAnalogAnalysisMode);
  const analogResult = useCircuitStore((s) => s.analogResult);
  const bodyOpen = embedded || bottomAnalyzerOpen;

  const [paused, setPaused] = useState(false);
  const [windowMs, setWindowMs] = useState(4000); // visible time window in ms
  const [scrollOffsetMs, setScrollOffsetMs] = useState(0); // 0 = live right edge
  const [channelBindings, setChannelBindings] = useState<Array<string | null>>(
    () => Array(8).fill(null),
  );
  const [cursorA, setCursorA] = useState<number | null>(null);
  const [cursorB, setCursorB] = useState<number | null>(null);
  const [nextCursorSlot, setNextCursorSlot] = useState<'A' | 'B'>('A');
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    timeMs: number;
    values: LogicValue[];
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const samplesRef = useRef<SampleFrame[]>([]);
  const startPerfRef = useRef<number>(performance.now());
  const pausedRef = useRef(paused);
  const windowMsRef = useRef(windowMs);
  const scrollOffsetMsRef = useRef(scrollOffsetMs);
  const bindingsRef = useRef(channelBindings);
  const hoverXRef = useRef<number | null>(null);
  const simStatusRef = useRef(simulationStatus);
  const workspaceModeRef = useRef(workspaceMode);
  const cursorARef = useRef<number | null>(cursorA);
  const cursorBRef = useRef<number | null>(cursorB);
  const analysisModeRef = useRef(analogAnalysisMode);
  const acSweepRef = useRef<AnalogSweepPoint[] | undefined>(analogResult?.acSweep);
  const acLabelRef = useRef<string | undefined>(analogResult?.acProbeLabel);

  useEffect(() => {
    analysisModeRef.current = analogAnalysisMode;
  }, [analogAnalysisMode]);

  useEffect(() => {
    acSweepRef.current = analogResult?.acSweep;
    acLabelRef.current = analogResult?.acProbeLabel;
  }, [analogResult]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    windowMsRef.current = windowMs;
  }, [windowMs]);

  useEffect(() => {
    scrollOffsetMsRef.current = scrollOffsetMs;
  }, [scrollOffsetMs]);

  useEffect(() => {
    bindingsRef.current = channelBindings;
  }, [channelBindings]);

  useEffect(() => {
    simStatusRef.current = simulationStatus;
  }, [simulationStatus]);

  useEffect(() => {
    workspaceModeRef.current = workspaceMode;
    if (workspaceMode === 'lab') {
      setCursorA(null);
      setCursorB(null);
    }
  }, [workspaceMode]);

  useEffect(() => {
    cursorARef.current = cursorA;
  }, [cursorA]);

  useEffect(() => {
    cursorBRef.current = cursorB;
  }, [cursorB]);

  const availableSignals = useMemo(() => discoverSignals(nodes), [nodes]);

  // Auto-bind available high-priority signals into empty CH1..CH8 slots & clear deleted ones
  useEffect(() => {
    const validSet = new Set(availableSignals.map((s) => s.key));
    setChannelBindings((prev) => {
      const next = prev.map((b) => (b && validSet.has(b) ? b : null));
      const alreadyBound = new Set(next.filter((x): x is string => x !== null));

      for (const sig of availableSignals) {
        if (alreadyBound.has(sig.key)) continue;
        const emptyIdx = next.indexOf(null);
        if (emptyIdx === -1) break;
        next[emptyIdx] = sig.key;
        alreadyBound.add(sig.key);
      }

      const changed = next.some((v, i) => v !== prev[i]);
      return changed ? next : prev;
    });
  }, [availableSignals]);

  // Subscribe to sub-frame transition batches from SimulationRunner (captures 1 kHz+ edges cleanly)
  useEffect(() => {
    return sharedSimRunner.subscribeSamples((batch) => {
      if (pausedRef.current) return;
      const buf = samplesRef.current;
      const baseT = buf.length > 0 ? buf[buf.length - 1].t : 0;
      const firstBatchT = batch[0]?.tMs ?? 0;
      for (const item of batch) {
        const t =
          item.tMs >= baseT
            ? item.tMs
            : baseT + Math.max(0.25, item.tMs - firstBatchT + 0.25);
        buf.push({
          t,
          values: item.values,
          analogVoltages: item.analogVoltages,
          analogCurrents: item.analogCurrents,
        });
        recordVcdSampleFrame(t, item.values);
      }
      if (buf.length > MAX_SAMPLES) {
        buf.splice(0, buf.length - MAX_SAMPLES);
      }
    });
  }, []);

  // Capture a sample frame whenever circuit node states update (if not paused)
  useEffect(() => {
    if (pausedRef.current) return;
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const nowMs = performance.now() - startPerfRef.current;

    const values: Record<string, LogicValue> = {};
    const analogVoltages: Record<string, number> = {};
    const analogCurrents: Record<string, number> = {};
    for (const sig of availableSignals) {
      const [nId, pId] = sig.key.split(':');
      const node = nodeMap.get(nId);
      if (pId === 'V' && node?.analogState) {
        const vDiff =
          node.type === 'VOLTMETER' || node.type === 'DIFF_PROBE'
            ? (node.analogState.pinVoltages.P ?? 0) - (node.analogState.pinVoltages.N ?? 0)
            : node.type === 'OSC_PROBE'
              ? (node.analogState.pinVoltages.IN ?? 0) *
                (typeof node.analogParams?.channelGain === 'number'
                  ? node.analogParams.channelGain
                  : 1)
              : (node.analogState.pinVoltages.IN ?? 0);
        analogVoltages[sig.key] = vDiff;
        values[sig.key] = vDiff >= 2.0 ? 1 : 0;
      } else if (pId === 'I' && node?.analogState?.branchCurrents?.main !== undefined) {
        analogCurrents[sig.key] = node.analogState.branchCurrents.main;
        values[sig.key] = Math.abs(analogCurrents[sig.key]) > 0.001 ? 1 : 0;
      } else if (node?.analogState?.pinVoltages?.[pId] !== undefined && sig.kind === 'voltage') {
        analogVoltages[sig.key] = node.analogState.pinVoltages[pId];
        values[sig.key] = readNodeSignalValue(node, pId);
      } else {
        values[sig.key] = readNodeSignalValue(node, pId);
      }
    }

    const buf = samplesRef.current;
    buf.push({ t: nowMs, values, analogVoltages, analogCurrents });
    if (buf.length > MAX_SAMPLES) {
      buf.splice(0, buf.length - MAX_SAMPLES);
    }
    recordVcdSampleFrame(nowMs, values);
  }, [nodes, availableSignals]);

  // 60fps square-wave canvas renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let disposed = false;

    const draw = () => {
      if (disposed) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#09090F';
      ctx.fillRect(0, 0, width, height);

      if (analysisModeRef.current === 'ac') {
        const sweep = acSweepRef.current ?? [];
        ctx.strokeStyle = '#1E1B2E';
        ctx.lineWidth = 1;
        for (let d = 1; d < 6; d++) {
          const gy = Math.round((height * d) / 6) + 0.5;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(width, gy);
          ctx.stroke();
        }
        for (let d = 1; d < 10; d++) {
          const gx = Math.round((width * d) / 10) + 0.5;
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, height);
          ctx.stroke();
        }
        if (sweep.length < 2) {
          ctx.fillStyle = '#8A84A3';
          ctx.font = '500 11px "JetBrains Mono", monospace';
          ctx.fillText(
            'AC BODE SWEEP — ADD AC_FUNC_GEN + PROBE & CLICK RUN/STEP',
            14,
            Math.max(24, height / 2),
          );
          rafId = requestAnimationFrame(draw);
          return;
        }
        const fMinLog = Math.log10(Math.max(1e-3, sweep[0].freqHz));
        const fMaxLog = Math.log10(Math.max(1e-2, sweep[sweep.length - 1].freqHz));
        const fSpanLog = Math.max(0.1, fMaxLog - fMinLog);
        let dbMin = -60;
        let dbMax = 20;
        for (const pt of sweep) {
          dbMin = Math.min(dbMin, Math.floor(pt.magnitudeDb / 10) * 10);
          dbMax = Math.max(dbMax, Math.ceil(pt.magnitudeDb / 10) * 10);
        }
        const dbSpan = Math.max(20, dbMax - dbMin);
        const padT = 14;
        const padB = 18;
        const plotH = Math.max(20, height - padT - padB);

        // 0dB reference line
        const y0Db = padT + ((dbMax - 0) / dbSpan) * plotH;
        ctx.strokeStyle = '#3B3558';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(0, y0Db);
        ctx.lineTo(width, y0Db);
        ctx.stroke();
        ctx.setLineDash([]);

        // Phase curve (deg mapped -180..+180)
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        sweep.forEach((pt, idx) => {
          const x = ((Math.log10(Math.max(1e-3, pt.freqHz)) - fMinLog) / fSpanLog) * width;
          const y = padT + ((180 - Math.max(-180, Math.min(180, pt.phaseDeg))) / 360) * plotH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        // Magnitude curve (dB)
        ctx.strokeStyle = '#A78BFA';
        ctx.lineWidth = 2;
        ctx.beginPath();
        sweep.forEach((pt, idx) => {
          const x = ((Math.log10(Math.max(1e-3, pt.freqHz)) - fMinLog) / fSpanLog) * width;
          const y = padT + ((dbMax - pt.magnitudeDb) / dbSpan) * plotH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        ctx.fillStyle = '#A78BFA';
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.fillText(
          `MAG dB [${dbMin}..+${dbMax}dB] • PROBE: ${acLabelRef.current ?? 'AUTO'}`,
          10,
          11,
        );
        ctx.fillStyle = '#38BDF8';
        ctx.fillText('PHASE DEG [-180°..+180°]', Math.max(240, width - 170), 11);

        rafId = requestAnimationFrame(draw);
        return;
      }

      const rowHeight = height / 8;
      const win = windowMsRef.current;
      const buf = samplesRef.current;

      const latestNow =
        !pausedRef.current && simStatusRef.current === 'running'
          ? performance.now() - startPerfRef.current
          : buf.length > 0
            ? buf[buf.length - 1].t
            : performance.now() - startPerfRef.current;

      const rightTime = Math.max(win, latestNow - scrollOffsetMsRef.current);
      const leftTime = rightTime - win;

      // Vertical time-grid lines (10 divisions)
      ctx.strokeStyle = '#1E1B2E';
      ctx.lineWidth = 1;
      for (let d = 1; d < 10; d++) {
        const gx = Math.round((width * d) / 10) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }

      // Row dividers & 8 square-wave channels
      const bindings = bindingsRef.current;
      for (let ch = 0; ch < 8; ch++) {
        const yTop = ch * rowHeight;
        const yHigh = yTop + 6;
        const yLow = yTop + rowHeight - 6;
        const yMid = (yHigh + yLow) / 2;

        ctx.strokeStyle = '#231F35';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, yTop + rowHeight);
        ctx.lineTo(width, yTop + rowHeight);
        ctx.stroke();

        const key = bindings[ch];
        if (!key || buf.length === 0) continue;

        const color = CHANNEL_COLORS[ch];

        // Find last sample at or before leftTime as starting level
        let startIdx = 0;
        for (let i = 0; i < buf.length; i++) {
          if (buf[i].t <= leftTime) startIdx = i;
          else break;
        }

        const getAnalogSample = (s: SampleFrame): number | undefined => {
          if (s.analogVoltages?.[key] !== undefined) return s.analogVoltages[key];
          if (s.analogCurrents?.[key] !== undefined) return s.analogCurrents[key];
          return undefined;
        };

        let hasAnalogSeries = false;
        let aMin = Infinity;
        let aMax = -Infinity;
        for (let i = startIdx; i < buf.length; i++) {
          if (buf[i].t > rightTime) break;
          const av = getAnalogSample(buf[i]);
          if (av !== undefined && Number.isFinite(av)) {
            hasAnalogSeries = true;
            if (av < aMin) aMin = av;
            if (av > aMax) aMax = av;
          }
        }

        if (hasAnalogSeries) {
          const padSpan = Math.max(0.05, (aMax - aMin) * 0.2 || Math.abs(aMax) * 0.25 || 1);
          const lo = aMin - padSpan;
          const hi = aMax + padSpan;
          const span = Math.max(1e-6, hi - lo);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([]);
          ctx.beginPath();
          let started = false;
          for (let i = startIdx; i < buf.length; i++) {
            const sample = buf[i];
            if (sample.t > rightTime) break;
            const av = getAnalogSample(sample);
            if (av === undefined) continue;
            const x = Math.max(0, ((sample.t - leftTime) / win) * width);
            const norm = (av - lo) / span;
            const y = yLow - norm * (yLow - yHigh);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.font = '500 8px "JetBrains Mono", monospace';
          const unit = key.endsWith(':I') ? 'A' : 'V';
          ctx.fillText(`${formatAnalogUnit(aMax, unit)}`, 4, yTop + 9);
          continue;
        }

        const levelY = (v: LogicValue | undefined) => {
          if (v === 1) return yHigh;
          if (v === 0) return yLow;
          return yMid;
        };

        let prevVal: LogicValue = buf[startIdx].values[key] ?? 'Z';
        let prevX = 0;
        let prevY = levelY(prevVal);

        ctx.strokeStyle = prevVal === 'X' ? '#EF4444' : prevVal === 'Z' ? '#F59E0B' : color;
        ctx.lineWidth = 1.6;

        for (let i = startIdx + 1; i < buf.length; i++) {
          const sample = buf[i];
          if (sample.t > rightTime) break;
          const x = ((sample.t - leftTime) / win) * width;
          const val: LogicValue = sample.values[key] ?? 'Z';
          const y = levelY(val);

          ctx.strokeStyle = prevVal === 'X' ? '#EF4444' : prevVal === 'Z' ? '#F59E0B' : color;
          ctx.setLineDash(prevVal === 'Z' ? [3, 3] : []);
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(x, prevY);
          if (y !== prevY) {
            ctx.lineTo(x, y);
          }
          ctx.stroke();

          prevX = x;
          prevY = y;
          prevVal = val;
        }

        // Extend final level cleanly to right edge
        ctx.strokeStyle = prevVal === 'X' ? '#EF4444' : prevVal === 'Z' ? '#F59E0B' : color;
        ctx.setLineDash(prevVal === 'Z' ? [3, 3] : []);
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(width, prevY);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // RESEARCH Mode Δt Oscilloscope Cursors (T1 Violet & T2 Amber + span)
      if (workspaceModeRef.current === 'research') {
        const cA = cursorARef.current;
        const cB = cursorBRef.current;
        const xA = cA !== null ? ((cA - leftTime) / win) * width : null;
        const xB = cB !== null ? ((cB - leftTime) / win) * width : null;

        if (xA !== null && xB !== null) {
          const minX = Math.max(0, Math.min(xA, xB));
          const maxX = Math.min(width, Math.max(xA, xB));
          if (maxX > minX) {
            ctx.fillStyle = 'rgba(167, 139, 250, 0.1)';
            ctx.fillRect(minX, 0, maxX - minX, height);
          }
        }

        const drawCursorLine = (cx: number | null, color: string, label: string) => {
          if (cx === null || cx < 0 || cx > width) return;
          const x = Math.round(cx) + 0.5;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = color;
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.fillText(label, Math.min(width - 18, x + 3), 10);
        };

        drawCursorLine(xA, '#A78BFA', 'T1');
        drawCursorLine(xB, '#FBBF24', 'T2');
      }

      // Hover cursor crosshair
      if (hoverXRef.current !== null) {
        const hx = Math.round(hoverXRef.current) + 0.5;
        ctx.strokeStyle = '#F0EEF6';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(hx, 0);
        ctx.lineTo(hx, height);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, []);

  const handleCanvasMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    hoverXRef.current = x;

    const buf = samplesRef.current;
    const win = windowMs;
    const latestNow =
      !paused && simulationStatus === 'running'
        ? performance.now() - startPerfRef.current
        : buf.length > 0
          ? buf[buf.length - 1].t
          : performance.now() - startPerfRef.current;
    const rightTime = Math.max(win, latestNow - scrollOffsetMs);
    const leftTime = rightTime - win;
    const targetTime = leftTime + (x / Math.max(1, rect.width)) * win;

    let sample: SampleFrame | undefined = buf[0];
    for (let i = 0; i < buf.length; i++) {
      if (buf[i].t <= targetTime) sample = buf[i];
      else break;
    }

    const values = channelBindings.map((key) =>
      key && sample ? (sample.values[key] ?? 'Z') : 'Z',
    );
    setHoverInfo({
      x,
      timeMs: Math.round(targetTime),
      values,
    });
  };

  const handleCanvasMouseLeave = () => {
    hoverXRef.current = null;
    setHoverInfo(null);
  };

  const handleCanvasClick = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (workspaceMode !== 'research') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const buf = samplesRef.current;
    const win = windowMs;
    const latestNow =
      !paused && simulationStatus === 'running'
        ? performance.now() - startPerfRef.current
        : buf.length > 0
          ? buf[buf.length - 1].t
          : performance.now() - startPerfRef.current;
    const rightTime = Math.max(win, latestNow - scrollOffsetMs);
    const leftTime = rightTime - win;
    const clickedTime = Math.round(leftTime + (x / Math.max(1, rect.width)) * win);

    if (e.shiftKey) {
      setCursorB(clickedTime);
      setNextCursorSlot('A');
      return;
    }

    if (nextCursorSlot === 'A' || cursorA === null) {
      setCursorA(clickedTime);
      setNextCursorSlot('B');
    } else {
      setCursorB(clickedTime);
      setNextCursorSlot('A');
    }
  };

  const handleClear = () => {
    samplesRef.current = [];
    clearVcdSampleBuffer();
    startPerfRef.current = performance.now();
    setScrollOffsetMs(0);
    setCursorA(null);
    setCursorB(null);
    setNextCursorSlot('A');
  };

  const handleExportVcd = () => {
    const vcd = generateVcdExport(nodes, undefined, circuitName);
    const slug =
      circuitName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'nexgate-waveform';
    const blob = new Blob([vcd], { type: 'text/plain;charset=utf-8' });
    triggerFileDownload(blob, `${slug}.vcd`);
  };

  const maxHistorySpan = useMemo(() => {
    const buf = samplesRef.current;
    if (buf.length < 2) return 0;
    return Math.max(0, Math.round(buf[buf.length - 1].t - windowMs));
  }, [nodes, windowMs, paused]);

  return (
    <section
      aria-label="8-Channel Logic Analyzer"
      style={!embedded && bodyOpen && heightPx ? { height: heightPx } : undefined}
      className={`${
        embedded
          ? 'flex-1 min-h-0 bg-surface-container flex flex-col'
          : `${bottomAnalyzerOpen ? (heightPx ? '' : heightClass) : 'h-7'} bg-surface-container flex flex-col shrink-0`
      }`}
    >
      {/* Compact Horizontal Oscilloscope Header */}
      <div className="h-7 px-2.5 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {embedded ? (
            <span className="font-mono text-[10px] text-accent uppercase tracking-wider">
              8-CH MIXED-SIGNAL SCOPE
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setBottomAnalyzerOpen(!bottomAnalyzerOpen)}
              title={bottomAnalyzerOpen ? 'Collapse Oscilloscope & Logic Analyzer' : 'Expand Oscilloscope & Logic Analyzer'}
              aria-expanded={bottomAnalyzerOpen}
              className="inline-flex items-center gap-1 font-mono text-[10px] text-accent uppercase tracking-wider hover:text-on-surface transition-colors"
            >
              {bottomAnalyzerOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
              <span>8-CH MIXED-SIGNAL SCOPE</span>
            </button>
          )}

          <span className="font-mono text-[10px] text-on-surface-variant tabular-nums">
            {availableSignals.length === 0
              ? 'NO SIGNALS'
              : `${availableSignals.length} SIG • 60FPS`}
          </span>

          <div className="inline-flex border border-outline rounded-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setAnalogAnalysisMode('transient')}
              className={`px-1.5 py-0.5 font-mono text-[9px] uppercase transition-colors ${
                analogAnalysisMode === 'transient'
                  ? 'bg-primary text-on-primary font-semibold'
                  : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              TIME
            </button>
            <button
              type="button"
              onClick={() => setAnalogAnalysisMode('ac')}
              className={`px-1.5 py-0.5 font-mono text-[9px] uppercase border-l border-outline transition-colors ${
                analogAnalysisMode === 'ac'
                  ? 'bg-primary text-on-primary font-semibold'
                  : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              AC BODE
            </button>
          </div>

          {workspaceMode === 'research' && (
            <div className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 bg-surface-elevated border border-primary/50 rounded-sm font-mono text-[9px] text-accent tabular-nums">
                {cursorA !== null && cursorB !== null
                  ? `T1=${cursorA}ms T2=${cursorB}ms Δt=${Math.abs(cursorB - cursorA)}ms`
                  : cursorA !== null
                    ? `T1=${cursorA}ms · CLICK T2`
                    : criticalPathNs > 0
                      ? `Δt READY · t_pd=${criticalPathNs}ns`
                      : 'Δt READY'}
              </span>
              {(cursorA !== null || cursorB !== null) && (
                <button
                  type="button"
                  onClick={() => {
                    setCursorA(null);
                    setCursorB(null);
                    setNextCursorSlot('A');
                  }}
                  title="Clear T1/T2 oscilloscope cursors"
                  className="px-1 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[9px] text-on-surface-variant hover:text-on-surface"
                >
                  CLR Δt
                </button>
              )}
            </div>
          )}

          {hoverInfo && bodyOpen && (
            <span className="px-1.5 py-0.5 bg-surface-container border border-outline-strong rounded-sm font-mono text-[10px] text-accent tabular-nums">
              T={hoverInfo.timeMs}ms
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {paused && maxHistorySpan > 0 && bodyOpen && (
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-on-surface-variant tabular-nums">
              <label htmlFor="la-scroll">SCROLL -{Math.round(scrollOffsetMs)}ms</label>
              <input
                id="la-scroll"
                type="range"
                min={0}
                max={maxHistorySpan}
                step={50}
                value={scrollOffsetMs}
                onChange={(e) => setScrollOffsetMs(Number(e.target.value))}
                className="w-20 accent-[#A78BFA] cursor-pointer"
              />
            </div>
          )}

          {bodyOpen && (
            <div className="hidden sm:flex items-center gap-1.5 font-mono text-[10px] text-on-surface-variant tabular-nums">
              <label htmlFor="la-timescale">WINDOW {(windowMs / 1000).toFixed(1)}s</label>
              <input
                id="la-timescale"
                type="range"
                min={500}
                max={10000}
                step={500}
                value={windowMs}
                onChange={(e) => setWindowMs(Number(e.target.value))}
                className="w-20 accent-[#A78BFA] cursor-pointer"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !paused;
              setPaused(next);
              if (!next) setScrollOffsetMs(0);
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 border rounded-sm font-mono text-[10px] uppercase transition-colors ${
              paused
                ? 'bg-surface-elevated border-primary text-accent'
                : 'bg-primary text-on-primary border-primary font-semibold'
            }`}
          >
            {paused ? <Play className="w-2.5 h-2.5" /> : <Pause className="w-2.5 h-2.5" />}
            <span>{paused ? 'RESUME' : 'CAPTURING'}</span>
          </button>

          {workspaceMode === 'research' && (
            <button
              type="button"
              onClick={handleExportVcd}
              title="Export captured signals as IEEE-1364 Value Change Dump (.vcd)"
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container border border-primary/60 rounded-sm font-mono text-[10px] text-accent hover:bg-surface-elevated transition-colors"
            >
              <Download className="w-2.5 h-2.5" />
              <span>EXPORT .VCD</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleClear}
            title="Clear waveform buffer"
            className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface hover:border-outline-strong transition-colors"
          >
            <Trash2 className="w-2.5 h-2.5" />
            <span>CLEAR</span>
          </button>
        </div>
      </div>

      {/* Expanded Body: Compact CH1-CH8 Source Column + Wide Waveform Canvas */}
      {bodyOpen && (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div
            className={`${
              embedded ? 'w-32' : 'w-44'
            } border-r border-outline bg-surface-container flex flex-col divide-y divide-outline shrink-0`}
          >
            {channelBindings.map((binding, idx) => (
              <div
                key={idx}
                className="flex-1 px-1.5 flex items-center gap-1.5 min-h-0"
              >
                <span
                  style={{ color: CHANNEL_COLORS[idx] }}
                  className="font-mono text-[9px] font-semibold w-5 shrink-0 leading-none"
                >
                  CH{idx + 1}
                </span>
                <select
                  aria-label={`Channel ${idx + 1} probe source`}
                  value={binding ?? ''}
                  onChange={(e) => {
                    const val = e.target.value || null;
                    setChannelBindings((prev) => {
                      const next = [...prev];
                      next[idx] = val;
                      return next;
                    });
                  }}
                  className="flex-1 min-w-0 bg-surface border border-outline rounded-sm px-1 py-0 font-mono text-[9px] text-on-surface leading-tight focus:outline-none focus:border-primary"
                >
                  <option value="">-- NONE --</option>
                  {availableSignals.map((sig) => (
                    <option key={sig.key} value={sig.key}>
                      {sig.label}
                    </option>
                  ))}
                </select>
                {hoverInfo && (
                  <span className="font-mono text-[9px] text-on-surface tabular-nums w-2.5 text-right shrink-0">
                    {hoverInfo.values[idx]}
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="relative flex-1 min-w-0 bg-canvas">
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              onMouseMove={handleCanvasMouseMove}
              onMouseLeave={handleCanvasMouseLeave}
              className="w-full h-full block cursor-crosshair"
            />
          </div>
        </div>
      )}
    </section>
  );
}
