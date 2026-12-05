import { useEffect, useState } from 'react';
import { Cpu, Upload, X } from 'lucide-react';
import { useCircuitStore } from '../store/useCircuitStore';
import type { MemoryArrayConfig, RomAddressWidth, RomDataWidth } from '../types/circuit';

const ROM_PRESETS: Array<{ label: string; addr: RomAddressWidth; data: RomDataWidth }> = [
  { label: '16 x 4', addr: 4, data: 4 },
  { label: '32 x 4', addr: 5, data: 4 },
  { label: '64 x 8', addr: 6, data: 8 },
  { label: '256 x 8', addr: 8, data: 8 },
];

const SEVEN_SEG_BCD_TABLE = [
  0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07,
  0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71,
];

function clampWord(val: number, dataBits: RomDataWidth): number {
  const mask = dataBits === 4 ? 0xf : 0xff;
  return Number.isFinite(val) ? Math.max(0, Math.floor(val)) & mask : 0;
}

export function MemoryEditor({ embedded = false }: { embedded?: boolean }) {
  const nodeId = useCircuitStore((s) => s.memoryEditorNodeId);
  const setMemoryEditorNodeId = useCircuitStore((s) => s.setMemoryEditorNodeId);
  const nodes = useCircuitStore((s) => s.nodes);
  const addNode = useCircuitStore((s) => s.addNode);
  const memoryNodes = nodes.filter((n) => n.type === 'ROM_LUT' || n.type === 'RAM_LUT');
  const node =
    (nodeId ? memoryNodes.find((n) => n.id === nodeId) : undefined) ??
    (embedded ? memoryNodes[0] : undefined);
  const setNodeRomConfig = useCircuitStore((s) => s.setNodeRomConfig);
  const setNodeRamConfig = useCircuitStore((s) => s.setNodeRamConfig);
  const memoryConfig =
    node?.type === 'RAM_LUT' ? node.ramConfig : node?.romConfig;

  const [addressBits, setAddressBits] = useState<RomAddressWidth>(4);
  const [dataBits, setDataBits] = useState<RomDataWidth>(4);
  const [table, setTable] = useState<number[]>(() => Array(16).fill(0));
  const [radix, setRadix] = useState<'hex' | 'bin'>('hex');
  const [csvDraft, setCsvDraft] = useState('');
  const [csvOpen, setCsvOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!node) return;
    const cfg = memoryConfig ?? {
      addressBits: 4 as RomAddressWidth,
      dataBits: 4 as RomDataWidth,
      table: Array(16).fill(0),
    };
    const depth = 1 << cfg.addressBits;
    const next = Array.from({ length: depth }, (_, i) => clampWord(cfg.table[i] ?? 0, cfg.dataBits));
    setAddressBits(cfg.addressBits);
    setDataBits(cfg.dataBits);
    setTable(next);
    setErrorMsg(null);
    setCsvOpen(false);
  }, [node?.id, memoryConfig]);

  if (
    !embedded &&
    (!nodeId || !node || (node.type !== 'ROM_LUT' && node.type !== 'RAM_LUT'))
  ) {
    return null;
  }

  if (embedded && !node) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 bg-surface-container font-mono text-[11px] text-on-surface-variant">
        <div className="border border-outline bg-surface p-3 rounded-sm flex flex-wrap items-center gap-3">
          <span>No ROM / LUT memory block on the schematic canvas yet.</span>
          <button
            type="button"
            onClick={() => {
              const id = addNode('ROM_LUT', 260, 180);
              if (id) setMemoryEditorNodeId(id);
            }}
            className="px-2.5 py-1 bg-primary-strong border border-primary rounded-sm text-[10px] text-on-surface font-semibold uppercase hover:bg-primary hover:text-on-primary transition-colors"
          >
            + PLACE 16x4 ROM_LUT
          </button>
          <button
            type="button"
            onClick={() => {
              const id = addNode('RAM_LUT', 260, 180);
              if (id) setMemoryEditorNodeId(id);
            }}
            className="px-2.5 py-1 bg-primary-strong border border-primary rounded-sm text-[10px] text-on-surface font-semibold uppercase hover:bg-primary hover:text-on-primary transition-colors"
          >
            + PLACE 16x4 RAM
          </button>
        </div>
      </div>
    );
  }
  if (!node) return null;

  const depth = 1 << addressBits;
  const hexDigits = dataBits === 4 ? 1 : 2;

  const handleResize = (nextAddr: RomAddressWidth, nextData: RomDataWidth) => {
    const nextDepth = 1 << nextAddr;
    const nextTable = Array.from({ length: nextDepth }, (_, i) => clampWord(table[i] ?? 0, nextData));
    setAddressBits(nextAddr);
    setDataBits(nextData);
    setTable(nextTable);
  };

  const handleCellChange = (idx: number, raw: string) => {
    const trimmed = raw.trim();
    const lower = trimmed.toLowerCase();
    const cellRadix = lower.startsWith('0b') ? 2 : lower.startsWith('0x') ? 16 : radix === 'bin' ? 2 : 16;
    const clean =
      lower.startsWith('0x') || lower.startsWith('0b') ? trimmed.slice(2) : trimmed;
    if (clean === '') {
      setErrorMsg('Memory cells must contain a complete hex or binary word.');
      return;
    }
    const valid = cellRadix === 16 ? /^[0-9a-f]+$/i.test(clean) : /^[01]+$/.test(clean);
    const parsed = valid ? Number.parseInt(clean, cellRadix) : NaN;
    if (!Number.isInteger(parsed) || parsed > (dataBits === 4 ? 0xf : 0xff)) {
      setErrorMsg(`Enter a value that fits in ${dataBits} bits.`);
      return;
    }
    setTable((prev) => {
      const next = [...prev];
      next[idx] = parsed;
      return next;
    });
    setErrorMsg(null);
  };

  const handleImportCsv = () => {
    const tokens = csvDraft
      .split(/\r?\n/)
      .flatMap((line) => (line.trim().startsWith('#') ? [] : line.split(/[,\s;]+/)))
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    if (tokens.length === 0) {
      setErrorMsg('Enter comma/space-separated hex (0xA or A) or binary values.');
      return;
    }
    if (tokens.length > depth) {
      setErrorMsg(`Import has ${tokens.length} words; this memory holds ${depth}.`);
      return;
    }
    const next = [...table];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const lower = tok.toLowerCase();
      const tokenRadix =
        lower.startsWith('0b') ? 2 : lower.startsWith('0x') ? 16 : radix === 'bin' ? 2 : 16;
      const digits =
        (tokenRadix === 2 && lower.startsWith('0b')) ||
        (tokenRadix === 16 && lower.startsWith('0x'))
          ? tok.slice(2)
          : tok;
      const valid = tokenRadix === 2 ? /^[01]+$/.test(digits) : /^[0-9a-f]+$/i.test(digits);
      const val = valid ? Number.parseInt(digits, tokenRadix) : NaN;
      if (!Number.isInteger(val) || val > (dataBits === 4 ? 0xf : 0xff)) {
        setErrorMsg(`Invalid token "${tok}" at index ${i}.`);
        return;
      }
      next[i] = val;
    }
    setTable(next);
    setCsvOpen(false);
    setErrorMsg(null);
  };

  const handleApply = () => {
    const config: MemoryArrayConfig = {
      addressBits,
      dataBits,
      table: table.slice(0, depth),
    };
    if (node.type === 'RAM_LUT') setNodeRamConfig(node.id, config);
    else setNodeRomConfig(node.id, config);
    if (!embedded) {
      setMemoryEditorNodeId(null);
    }
  };

  return (
    <div
      role={embedded ? 'region' : 'dialog'}
      aria-label={`ROM/LUT Memory Editor for ${node.label}`}
      className={
        embedded
          ? 'flex-1 flex flex-col min-h-0 bg-surface-container overflow-hidden'
          : 'fixed inset-x-0 top-14 z-50 mx-auto w-[min(780px,calc(100vw-24px))] max-h-[calc(100vh-76px)] bg-surface-container border border-outline-strong rounded-sm flex flex-col overflow-hidden'
      }
    >
      {/* Header */}
      {!embedded && (
        <div className="px-3 py-2 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Cpu className="w-3.5 h-3.5 text-accent shrink-0" />
            <span className="font-mono text-mono-sm text-accent uppercase tracking-wider truncate">
              {node.type === 'RAM_LUT' ? 'RAM' : 'ROM / LUT'} EDITOR — {node.label} ({depth}x{dataBits})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMemoryEditorNodeId(null)}
            aria-label="Close Memory Editor"
            className="w-6 h-6 inline-flex items-center justify-center bg-surface-container border border-outline rounded-sm text-on-surface-variant hover:text-on-surface"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Controls */}
      <div className="px-3 py-2 border-b border-outline bg-surface-container flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {ROM_PRESETS.map((p) => {
            const active = p.addr === addressBits && p.data === dataBits;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => handleResize(p.addr, p.data)}
                className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] transition-colors ${
                  active
                    ? 'bg-primary border-primary text-on-primary font-semibold'
                    : 'bg-surface border-outline text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {p.label}
              </button>
            );
          })}

          <div className="w-px h-4 bg-outline mx-1" />

          <button
            type="button"
            onClick={() => setRadix((r) => (r === 'hex' ? 'bin' : 'hex'))}
            className="px-2 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-accent hover:border-primary"
          >
            MODE: {radix.toUpperCase()}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTable(Array(depth).fill(0))}
            className="px-2 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface"
          >
            ZERO
          </button>
          <button
            type="button"
            onClick={() => setTable(Array.from({ length: depth }, (_, i) => clampWord(i, dataBits)))}
            className="px-2 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface"
          >
            IDENTITY
          </button>
          <button
            type="button"
            onClick={() =>
              setTable(
                Array.from({ length: depth }, (_, i) =>
                  clampWord(SEVEN_SEG_BCD_TABLE[i] ?? 0, dataBits),
                ),
              )
            }
            className="px-2 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface"
          >
            7-SEG LUT
          </button>
          <button
            type="button"
            onClick={() => setCsvOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface border border-outline rounded-sm font-mono text-[10px] text-accent hover:border-primary"
          >
            <Upload className="w-3 h-3" />
            <span>CSV IMPORT</span>
          </button>
        </div>
      </div>

      {csvOpen && (
        <div className="p-2.5 border-b border-outline bg-surface flex flex-col gap-2 shrink-0">
          <textarea
            value={csvDraft}
            onChange={(e) => setCsvDraft(e.target.value)}
            rows={2}
            placeholder="0x1, 0x2, 0x4, 0x8, 0xF ..."
            className="w-full px-2 py-1 bg-canvas border border-outline rounded-sm font-mono text-[11px] text-on-surface focus:outline-none focus:border-primary"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-on-surface-variant">
              Accepts hex (0x3F / 3F), binary (0b0101), and # comments.
            </span>
            <button
              type="button"
              onClick={handleImportCsv}
              className="px-2.5 py-0.5 bg-primary border border-primary rounded-sm font-mono text-[10px] text-on-primary font-semibold"
            >
              LOAD VALUES
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="px-3 py-1 border-b border-outline font-mono text-[10px] text-[#EF4444]">
          {errorMsg}
        </div>
      )}

      {/* Hex / Binary Word Table */}
      <div className="flex-1 overflow-y-auto p-3 grid grid-cols-4 sm:grid-cols-8 gap-1.5">
        {table.slice(0, depth).map((word, addr) => {
          const display =
            radix === 'hex'
              ? word.toString(16).toUpperCase().padStart(hexDigits, '0')
              : word.toString(2).padStart(dataBits, '0');
          return (
            <label
              key={addr}
              className="border border-outline bg-surface px-1.5 py-1 rounded-sm flex items-center justify-between gap-1 font-mono text-[10px]"
            >
              <span className="text-on-surface-variant tabular-nums">
                {addr.toString(16).toUpperCase().padStart(2, '0')}
              </span>
              <input
                type="text"
                aria-label={`ROM address ${addr.toString(16).toUpperCase()}`}
                value={display}
                onChange={(e) => handleCellChange(addr, e.target.value)}
                maxLength={dataBits + 2}
                className="w-12 text-right bg-canvas border border-outline rounded-sm px-1 py-0.5 text-accent tabular-nums focus:outline-none focus:border-primary"
              />
            </label>
          );
        })}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-outline bg-surface flex items-center justify-between shrink-0">
        <span className="font-mono text-[10px] text-on-surface-variant">
          A0..A{addressBits - 1} address inputs ·{' '}
          {node.type === 'RAM_LUT'
            ? `DI0..DI${dataBits - 1} inputs / DO0..DO${dataBits - 1} outputs`
            : `D0..D${dataBits - 1} outputs`}{' '}
          ({depth} words)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMemoryEditorNodeId(null)}
            className="px-3 py-1 bg-surface-container border border-outline rounded-sm font-mono text-[10px] text-on-surface-variant hover:text-on-surface"
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-3 py-1 bg-primary border border-primary rounded-sm font-mono text-[10px] text-on-primary font-semibold hover:bg-primary-strong transition-colors"
          >
            APPLY TO {node.type === 'RAM_LUT' ? 'RAM' : 'ROM'}
          </button>
        </div>
      </div>
    </div>
  );
}
