import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Image as ImageIcon,
  Link2,
  Printer,
  Table2,
  X,
} from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import {
  ALLOWED_BRIDGE_ORIGINS,
  buildShareableUrl,
} from '../utils/appBridge';
import {
  generateCircuitSvgExport,
  generateMarkdownTruthTable,
  renderSvgToPngBlob,
  triggerFileDownload,
  type ExportTheme,
} from '../utils/export';
import {
  generateCircuitikzExport,
  generateStructuralVerilog,
  generateStructuralVhdl,
  generateVcdExport,
} from '../utils/academicExport';
import { buildSavedCircuitSnapshot } from '../utils/vaultStorage';

function safeFilenameSlug(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'nexgate-circuit'
  );
}

export function ExportModal() {
  const exportModalOpen = useCircuitStore((s) => s.exportModalOpen);
  const setExportModalOpen = useCircuitStore((s) => s.setExportModalOpen);
  const circuitName = useCircuitStore((s) => s.circuitName);
  const activeCircuitId = useCircuitStore((s) => s.activeCircuitId);
  const activeCreatedAt = useCircuitStore((s) => s.activeCreatedAt);
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const simulationStatus = useCircuitStore((s) => s.simulationStatus);
  const requirePower = useCircuitStore((s) => s.requirePower);
  const workspaceMode = useCircuitStore((s) => s.workspaceMode);

  const [theme, setTheme] = useState<ExportTheme>('dark');
  const [busyPng, setBusyPng] = useState(false);
  const [academicFormat, setAcademicFormat] = useState<'tex' | 'verilog' | 'vhdl' | 'vcd'>('tex');
  const [copiedKey, setCopiedKey] = useState<'md' | 'url' | 'academic' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!exportModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setExportModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportModalOpen, setExportModalOpen]);

  const exportResult = useMemo(() => {
    if (!exportModalOpen) return null;
    return generateCircuitSvgExport(nodes, wires, {
      theme,
      title: circuitName,
      simActive: simulationStatus !== 'idle',
    });
  }, [exportModalOpen, nodes, wires, theme, circuitName, simulationStatus]);

  const svgPreviewDataUrl = useMemo(() => {
    if (!exportResult) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(exportResult.svg)}`;
  }, [exportResult]);

  const markdownTruthTable = useMemo(() => {
    if (!exportModalOpen) return '';
    return generateMarkdownTruthTable({
      nodes,
      wires,
      requirePower,
      title: circuitName,
    });
  }, [exportModalOpen, nodes, wires, requirePower, circuitName]);

  const shareUrl = useMemo(() => {
    if (!exportModalOpen) return '';
    const snapshot = buildSavedCircuitSnapshot(
      circuitName,
      nodes,
      wires,
      activeCircuitId ?? undefined,
      activeCreatedAt ?? undefined,
    );
    return buildShareableUrl(snapshot);
  }, [exportModalOpen, circuitName, nodes, wires, activeCircuitId, activeCreatedAt]);

  const academicOutput = useMemo(() => {
    if (!exportModalOpen || workspaceMode !== 'research') return '';
    if (academicFormat === 'tex') {
      return generateCircuitikzExport(nodes, wires, circuitName);
    }
    if (academicFormat === 'verilog') {
      return generateStructuralVerilog(nodes, wires, circuitName);
    }
    if (academicFormat === 'vhdl') {
      return generateStructuralVhdl(nodes, wires, circuitName);
    }
    return generateVcdExport(nodes, undefined, circuitName);
  }, [exportModalOpen, workspaceMode, academicFormat, nodes, wires, circuitName]);

  if (!exportModalOpen || !exportResult) return null;

  const slug = safeFilenameSlug(circuitName);

  const handleDownloadAcademic = () => {
    const ext =
      academicFormat === 'tex'
        ? 'tex'
        : academicFormat === 'verilog'
          ? 'v'
          : academicFormat === 'vhdl'
            ? 'vhd'
            : 'vcd';
    const blob = new Blob([academicOutput], { type: 'text/plain;charset=utf-8' });
    triggerFileDownload(blob, `${slug}.${ext}`);
  };

  const handleDownloadSvg = () => {
    setErrorMsg(null);
    const blob = new Blob([exportResult.svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerFileDownload(blob, `${slug}-${theme}.svg`);
  };

  const handleDownloadPng = async () => {
    setErrorMsg(null);
    setBusyPng(true);
    try {
      const pngBlob = await renderSvgToPngBlob(
        exportResult.svg,
        exportResult.width,
        exportResult.height,
        2,
      );
      triggerFileDownload(pngBlob, `${slug}-${theme}.png`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setBusyPng(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([markdownTruthTable], { type: 'text/markdown;charset=utf-8' });
    triggerFileDownload(blob, `${slug}-truth-table.md`);
  };

  const handleCopyText = async (
    text: string,
    kind: 'md' | 'url' | 'academic',
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      setErrorMsg('Clipboard access denied by browser permissions.');
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Export Schematic, Truth Table and Share Link"
      className="fixed inset-x-0 top-14 z-40 mx-auto w-[min(860px,calc(100vw-24px))] max-h-[calc(100vh-76px)] bg-surface-container border border-outline-strong rounded-sm flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Printer className="w-3.5 h-3.5 text-accent" />
          <span className="font-mono text-mono-sm text-on-surface uppercase tracking-wider">
            EXPORT & INTERLINK BRIDGE — {circuitName}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setExportModalOpen(false)}
          title="Close Export Modal (Esc)"
          className="inline-flex items-center justify-center w-6 h-6 bg-surface-container border border-outline rounded-sm text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3.5">
        {/* Theme Mode & Vector/PNG Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-on-surface-variant uppercase">
                1. AUTO-CROPPED SCHEMATIC ({exportResult.width}×{exportResult.height}px)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] uppercase transition-colors ${
                    theme === 'dark'
                      ? 'bg-primary border-primary text-on-primary font-semibold'
                      : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  DARK STUDIO
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('print')}
                  className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] uppercase transition-colors ${
                    theme === 'print'
                      ? 'bg-primary border-primary text-on-primary font-semibold'
                      : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  CLEAN PRINT
                </button>
              </div>
            </div>

            <div className="h-56 border border-outline rounded-sm bg-surface flex items-center justify-center p-2 overflow-hidden">
              {svgPreviewDataUrl ? (
                <img
                  src={svgPreviewDataUrl}
                  alt={`${circuitName} ${theme} export preview`}
                  className="max-w-full max-h-full object-contain border border-outline-strong rounded-sm"
                />
              ) : (
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  EMPTY SCHEMATIC
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface hover:border-primary hover:bg-surface-elevated transition-colors"
              >
                <FileCode2 className="w-3.5 h-3.5 text-accent" />
                <span>DOWNLOAD SVG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPng()}
                disabled={busyPng}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary border border-primary rounded-sm font-mono text-mono-sm text-on-primary font-semibold hover:bg-primary-strong disabled:opacity-50 transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{busyPng ? 'RENDERING...' : 'DOWNLOAD PNG (2X)'}</span>
              </button>
            </div>
          </div>

          {/* Markdown Truth Table */}
          <div className="lg:col-span-2 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-on-surface-variant uppercase inline-flex items-center gap-1">
                <Table2 className="w-3.5 h-3.5 text-accent" />
                <span>2. MARKDOWN TRUTH TABLE</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleCopyText(markdownTruthTable, 'md')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface hover:border-primary"
                >
                  {copiedKey === 'md' ? <Check className="w-3 h-3 text-accent" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'md' ? 'COPIED' : 'COPY'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface hover:border-primary"
                >
                  <Download className="w-3 h-3" />
                  <span>.MD</span>
                </button>
              </div>
            </div>
            <pre className="h-56 p-2.5 bg-surface border border-outline rounded-sm font-mono text-[11px] text-on-surface overflow-auto whitespace-pre tabular-nums">
              {markdownTruthTable}
            </pre>
          </div>
        </div>

        {/* Shareable URL (lz-string) & Interlinked postMessage Bridge */}
        <div className="p-3 bg-surface border border-outline rounded-sm flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-mono-sm text-accent uppercase inline-flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              <span>3. LZ-STRING SHARE URL & ORIGIN-CHECKED POSTMESSAGE BRIDGE</span>
            </span>
            <span className="font-mono text-[10px] text-on-surface-variant tabular-nums">
              HASH LEN: {shareUrl.length} CHARS • ZERO BYOK KEYS INCLUDED
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              aria-label="Shareable compressed schematic URL"
              className="flex-1 px-2.5 py-1.5 bg-surface-container border border-outline rounded-sm font-mono text-[11px] text-on-surface focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => void handleCopyText(shareUrl, 'url')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary border border-primary rounded-sm font-mono text-mono-sm text-on-primary font-semibold hover:bg-primary-strong shrink-0"
            >
              {copiedKey === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'url' ? 'COPIED URL' : 'COPY SHARE URL'}</span>
            </button>
          </div>

          <div className="font-mono text-[10px] text-on-surface-variant flex flex-wrap items-center gap-1.5">
            <span>BRIDGE ORIGINS:</span>
            {Array.from(ALLOWED_BRIDGE_ORIGINS).map((orig) => (
              <span
                key={orig}
                className="px-1.5 py-0.5 bg-surface-container border border-outline rounded-sm text-on-surface"
              >
                {orig}
              </span>
            ))}
          </div>
        </div>

        {/* Section 4: RESEARCH Mode Academic & HDL Exports (TeX-escaped CircuiTikZ / Verilog / VCD) */}
        {workspaceMode === 'research' && (
          <div className="p-3 bg-surface border border-primary/50 rounded-sm flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-accent uppercase inline-flex items-center gap-1.5">
                <FileCode2 className="w-3.5 h-3.5" />
                <span>4. ACADEMIC & HDL EXPORTS (RESEARCH MODE)</span>
              </span>
              <div className="flex items-center gap-1">
                {(['tex', 'verilog', 'vhdl', 'vcd'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setAcademicFormat(fmt)}
                    className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] uppercase transition-colors ${
                      academicFormat === fmt
                        ? 'bg-primary border-primary text-on-primary font-semibold'
                        : 'bg-surface-container border-outline text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {fmt === 'tex'
                      ? 'CIRCUITIKZ (.TEX)'
                      : fmt === 'verilog'
                        ? 'VERILOG (.V)'
                        : fmt === 'vhdl'
                          ? 'VHDL (.VHD)'
                          : 'WAVEFORM (.VCD)'}
                  </button>
                ))}
              </div>
            </div>

            <pre className="h-44 p-2.5 bg-canvas border border-outline rounded-sm font-mono text-[10.5px] text-on-surface overflow-auto whitespace-pre tabular-nums">
              {academicOutput}
            </pre>

            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-on-surface-variant">
                TeX-escaped labels &amp; IEEE-1364 regex identifiers enforced.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyText(academicOutput, 'academic')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface-container border border-outline rounded-sm font-mono text-[10px] text-on-surface hover:border-primary"
                >
                  {copiedKey === 'academic' ? (
                    <Check className="w-3 h-3 text-accent" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === 'academic' ? 'COPIED' : 'COPY'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAcademic}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary border border-primary rounded-sm font-mono text-[10px] text-on-primary font-semibold hover:bg-primary-strong"
                >
                  <Download className="w-3 h-3" />
                  <span>
                    DOWNLOAD .{academicFormat === 'tex' ? 'TEX' : academicFormat === 'verilog' ? 'V' : 'VCD'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="px-2.5 py-1.5 bg-surface border border-amber-500 rounded-sm font-mono text-mono-sm text-amber-400">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
