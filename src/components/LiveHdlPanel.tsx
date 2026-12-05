import { useMemo, useState } from 'react';
import { Check, Copy, Download, FlaskConical } from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import {
  generateCircuitikzExport,
  generateStructuralVerilog,
  generateStructuralVhdl,
} from '../utils/academicExport';
import { triggerFileDownload } from '../utils/export';

/**
 * Layout 7: Right-docked Live Structural Verilog / CircuiTikZ preview
 * paired with a 1-click Web Worker Testbench Runner tab.
 */
export function LiveHdlPanel() {
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const circuitName = useCircuitStore((s) => s.circuitName);
  const setTestbenchModalOpen = useCircuitStore((s) => s.setTestbenchModalOpen);

  const [tab, setTab] = useState<'verilog' | 'vhdl' | 'tex' | 'testbench'>('verilog');
  const [copied, setCopied] = useState(false);

  const hdlCode = useMemo(() => {
    if (tab === 'verilog') {
      return generateStructuralVerilog(nodes, wires, circuitName);
    }
    if (tab === 'vhdl') {
      return generateStructuralVhdl(nodes, wires, circuitName);
    }
    return generateCircuitikzExport(nodes, wires, circuitName);
  }, [tab, nodes, wires, circuitName]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(hdlCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownload = () => {
    const ext = tab === 'verilog' ? 'v' : tab === 'vhdl' ? 'vhd' : 'tex';
    const slug =
      circuitName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'nexgate-hdl';
    const blob = new Blob([hdlCode], { type: 'text/plain;charset=utf-8' });
    triggerFileDownload(blob, `${slug}.${ext}`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-surface-container">
      {/* Header Tabs */}
      <div className="border-b border-outline bg-surface flex items-stretch justify-between shrink-0">
        <div className="grid grid-cols-4 flex-1">
          <button
            type="button"
            onClick={() => setTab('verilog')}
            className={`py-1.5 px-2 font-mono text-[10px] uppercase border-r border-outline border-b-2 transition-colors ${
              tab === 'verilog'
                ? 'bg-surface-container text-accent font-semibold border-b-primary'
                : 'text-on-surface-variant border-b-transparent hover:text-on-surface'
            }`}
          >
            VERILOG .V
          </button>
          <button
            type="button"
            onClick={() => setTab('vhdl')}
            className={`py-1.5 px-2 font-mono text-[10px] uppercase border-r border-outline border-b-2 transition-colors ${
              tab === 'vhdl'
                ? 'bg-surface-container text-accent font-semibold border-b-primary'
                : 'text-on-surface-variant border-b-transparent hover:text-on-surface'
            }`}
          >
            VHDL .VHD
          </button>
          <button
            type="button"
            onClick={() => setTab('tex')}
            className={`py-1.5 px-2 font-mono text-[10px] uppercase border-r border-outline border-b-2 transition-colors ${
              tab === 'tex'
                ? 'bg-surface-container text-accent font-semibold border-b-primary'
                : 'text-on-surface-variant border-b-transparent hover:text-on-surface'
            }`}
          >
            CIRCUITIKZ
          </button>
          <button
            type="button"
            onClick={() => setTab('testbench')}
            className={`py-1.5 px-2 font-mono text-[10px] uppercase border-r border-outline border-b-2 transition-colors ${
              tab === 'testbench'
                ? 'bg-surface-container text-accent font-semibold border-b-primary'
                : 'text-on-surface-variant border-b-transparent hover:text-on-surface'
            }`}
          >
            TESTBENCH
          </button>
        </div>
      </div>

      {tab === 'testbench' ? (
        <div className="flex-1 p-3 flex flex-col justify-between gap-2 overflow-y-auto">
          <div className="flex flex-col gap-1.5">
            <div className="font-mono text-mono-sm text-accent uppercase">
              Headless Worker Testbench
            </div>
            <p className="font-mono text-[11px] text-on-surface-variant leading-relaxed">
              Launch the deterministic JSON/CSV vector runner (up to 10,000 cycles inside Web Worker) with pass/fail assertions, toggle coverage, and max $t_pd$ stats.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTestbenchModalOpen(true)}
            className="w-full py-2 px-3 bg-primary border border-primary rounded-sm font-mono text-mono-sm text-on-primary font-semibold hover:bg-primary-strong inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>OPEN TESTBENCH RUNNER</span>
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-2.5 py-1.5 border-b border-outline bg-surface-container flex items-center justify-between shrink-0">
            <span className="font-mono text-[9px] text-on-surface-variant">
              LIVE IEEE-1364 / VHDL-2008 / TeX-ESCAPED OUTPUT
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[9px] text-on-surface hover:border-primary"
              >
                {copied ? <Check className="w-2.5 h-2.5 text-accent" /> : <Copy className="w-2.5 h-2.5" />}
                <span>{copied ? 'COPIED' : 'COPY'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[9px] text-accent hover:border-primary"
              >
                <Download className="w-2.5 h-2.5" />
                <span>.{tab === 'verilog' ? 'V' : tab === 'vhdl' ? 'VHD' : 'TEX'}</span>
              </button>
            </div>
          </div>
          <pre className="flex-1 p-2.5 bg-canvas font-mono text-[10px] text-on-surface overflow-auto whitespace-pre tabular-nums">
            {hdlCode}
          </pre>
        </div>
      )}
    </div>
  );
}
