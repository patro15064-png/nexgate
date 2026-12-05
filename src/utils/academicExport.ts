import type { CircuitNode, CircuitWire, LogicValue } from '../types/circuit.ts';

const LATEX_ESCAPE_MAP: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '^': '\\textasciicircum{}',
  _: '\\_',
  '~': '\\textasciitilde{}',
  '%': '\\%',
};

const VERILOG_KEYWORDS = new Set([
  'always', 'and', 'assign', 'begin', 'buf', 'bufif0', 'bufif1', 'case', 'casex', 'casez',
  'default', 'disable', 'else', 'end', 'endcase', 'endmodule', 'for', 'forever', 'function',
  'if', 'initial', 'inout', 'input', 'integer', 'localparam', 'module', 'nand', 'negedge',
  'nor', 'not', 'or', 'output', 'parameter', 'posedge', 'reg', 'repeat', 'signed', 'supply0',
  'supply1', 'task', 'tri', 'vectored', 'wait', 'while', 'wire', 'xnor', 'xor',
]);

export const IEEE_1364_IDENT_REGEX = /^[a-zA-Z_][a-zA-Z0-9_$]*$/;

/**
 * Escapes all 10 special TeX characters (\, {, }, $, &, #, ^, _, ~, %) in a single pass
 * and neutralizes newlines so untrusted node/circuit labels cannot inject LaTeX commands.
 */
export function escapeLatexText(raw: string): string {
  return String(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/([\\{}$&#^_~%])/g, (ch) => LATEX_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Enforces IEEE-1364 Verilog identifier rules (^[a-zA-Z_][a-zA-Z0-9_$]*$)
 * and guards against Verilog reserved keyword collisions.
 */
export function sanitizeVerilogIdentifier(raw: string, fallback = 'sig'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_$]+/g, '_')
    .replace(/^_+|_+$/g, '');
  let candidate = cleaned || fallback;
  if (!/^[a-zA-Z_]/.test(candidate)) {
    candidate = `u_${candidate}`;
  }
  if (VERILOG_KEYWORDS.has(candidate.toLowerCase())) {
    candidate = `${candidate}_n`;
  }
  if (!IEEE_1364_IDENT_REGEX.test(candidate)) {
    return fallback;
  }
  return candidate;
}

function getPinWorldCoordinates(node: CircuitNode, pinId: string): { x: number; y: number } {
  const pin = node.pins.find((p) => p.id === pinId);
  if (!pin) return { x: node.x, y: node.y };
  const xs = node.pins.map((p) => p.offsetX);
  const ys = node.pins.map((p) => p.offsetY);
  const w = Math.max(40, ...xs);
  const h = Math.max(40, ...ys);
  const cx = w / 2;
  const cy = h / 2;
  const rad = (node.rotation * Math.PI) / 180;
  const dx = pin.offsetX - cx;
  const dy = pin.offsetY - cy;
  const rx = Math.round(cx + dx * Math.cos(rad) - dy * Math.sin(rad));
  const ry = Math.round(cy + dx * Math.sin(rad) + dy * Math.cos(rad));
  return { x: node.x + rx, y: node.y + ry };
}

function circuitikzGateType(type: string): string | null {
  switch (type) {
    case 'AND':
    case 'AND3':
    case 'AND4':
      return 'and port';
    case 'NAND':
    case 'NAND3':
    case 'NAND4':
      return 'nand port';
    case 'OR':
    case 'OR3':
    case 'OR4':
      return 'or port';
    case 'NOR':
    case 'NOR3':
    case 'NOR4':
      return 'nor port';
    case 'XOR':
    case 'XOR3':
      return 'xor port';
    case 'XNOR':
    case 'XNOR3':
      return 'xnor port';
    case 'NOT':
      return 'not port';
    case 'BUFFER':
      return 'buffer port';
    default:
      return null;
  }
}

/**
 * Generates clean, compile-ready IEEE/ACM LaTeX CircuiTikZ code with TeX-escaped user labels.
 */
export function generateCircuitikzExport(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  title = 'NexGate Schematic',
): string {
  const safeTitle = escapeLatexText(title);
  const lines: string[] = [
    `% NexGate EDA — CircuiTikZ Export (${safeTitle})`,
    `% Compile with: \\usepackage[american]{circuitikz}`,
    `\\begin{circuitikz}[scale=0.55, transform shape, every node/.style={font=\\ttfamily\\footnotesize}]`,
  ];

  if (nodes.length === 0) {
    lines.push(`  \\node at (0,0) {Empty Schematic (${safeTitle})};`);
    lines.push(`\\end{circuitikz}`);
    return lines.join('\n');
  }

  const usedNodeIds = new Set<string>();
  const nodeRefMap = new Map<string, string>();
  nodes.forEach((n, idx) => {
    let ref = sanitizeVerilogIdentifier(n.label, `U${idx + 1}`).replace(/_/g, '');
    if (usedNodeIds.has(ref)) ref = `${ref}${idx + 1}`;
    usedNodeIds.add(ref);
    nodeRefMap.set(n.id, ref);
  });

  for (const node of nodes) {
    const tikzPort = circuitikzGateType(node.type);
    const ref = nodeRefMap.get(node.id) ?? 'U';
    const labelTex = escapeLatexText(node.label);
    const centerX = ((node.x + 40) / 40).toFixed(2);
    const centerY = (-(node.y + 40) / 40).toFixed(2);

    if (tikzPort) {
      const rotateOpt = node.rotation !== 0 ? `, rotate=${-node.rotation}` : '';
      lines.push(
        `  \\node[${tikzPort}${rotateOpt}] (${ref}) at (${centerX}, ${centerY}) {${labelTex}};`,
      );
    } else {
      const xs = node.pins.map((p) => p.offsetX);
      const ys = node.pins.map((p) => p.offsetY);
      const xMin = (node.x / 40).toFixed(2);
      const xMax = ((node.x + Math.max(40, ...xs)) / 40).toFixed(2);
      const yTop = (-node.y / 40).toFixed(2);
      const yBot = (-(node.y + Math.max(40, ...ys)) / 40).toFixed(2);
      lines.push(
        `  \\draw (${xMin}, ${yBot}) rectangle (${xMax}, ${yTop}) node[midway] {${labelTex}};`,
      );
      for (const pin of node.pins) {
        const wp = getPinWorldCoordinates(node, pin.id);
        const px = (wp.x / 40).toFixed(2);
        const py = (-wp.y / 40).toFixed(2);
        const pinTex = escapeLatexText(pin.label);
        lines.push(`  \\fill (${px}, ${py}) circle (1.5pt) node[above right] {\\tiny ${pinTex}};`);
      }
    }
  }

  for (const wire of wires) {
    const fromNode = nodes.find((n) => n.id === wire.fromNodeId);
    const toNode = nodes.find((n) => n.id === wire.toNodeId);
    if (!fromNode || !toNode) continue;
    const p1 = getPinWorldCoordinates(fromNode, wire.fromPinId);
    const p2 = getPinWorldCoordinates(toNode, wire.toPinId);
    lines.push(
      `  \\draw (${(p1.x / 40).toFixed(2)}, ${(-p1.y / 40).toFixed(2)}) -| (${(p2.x / 40).toFixed(2)}, ${(-p2.y / 40).toFixed(2)});`,
    );
  }

  lines.push(`\\end{circuitikz}`);
  return lines.join('\n');
}

function buildNetNameByPin(nodes: CircuitNode[], wires: CircuitWire[]): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k);
    if (!p || p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const w of wires) {
    const ka = `${w.fromNodeId}:${w.fromPinId}`;
    const kb = `${w.toNodeId}:${w.toPinId}`;
    if (!parent.has(ka)) parent.set(ka, ka);
    if (!parent.has(kb)) parent.set(kb, kb);
    union(ka, kb);
  }

  const rootToName = new Map<string, string>();
  const pinToNet = new Map<string, string>();
  let netSeq = 1;

  for (const k of parent.keys()) {
    const root = find(k);
    if (!rootToName.has(root)) {
      rootToName.set(root, `n_${netSeq++}`);
    }
    pinToNet.set(k, rootToName.get(root)!);
  }

  // Prefer readable external primary-port signal names on nets driven by SWITCH/CLK
  for (const n of nodes) {
    if (n.type === 'SWITCH' || n.type === 'PUSH_BTN' || n.type === 'CLK') {
      const pId = n.type === 'CLK' ? 'CLK' : 'OUT';
      const k = `${n.id}:${pId}`;
      if (parent.has(k)) {
        const root = find(k);
        rootToName.set(root, sanitizeVerilogIdentifier(n.label, `in_${netSeq}`));
      }
    }
  }

  for (const k of parent.keys()) {
    pinToNet.set(k, rootToName.get(find(k))!);
  }

  return pinToNet;
}

/**
 * Generates synthesizable IEEE-1364 structural Verilog (.v) with strict identifier sanitization.
 */
export function generateStructuralVerilog(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  moduleName = 'nexgate_top',
): string {
  const safeMod = sanitizeVerilogIdentifier(moduleName, 'nexgate_top');
  const pinToNet = buildNetNameByPin(nodes, wires);
  const usedIds = new Set<string>([safeMod]);

  const uniqueIdent = (raw: string, fallback: string): string => {
    const base = sanitizeVerilogIdentifier(raw, fallback);
    let cand = base;
    let i = 1;
    while (usedIds.has(cand)) {
      cand = `${base}_${i++}`;
    }
    usedIds.add(cand);
    return cand;
  };

  const inputs: string[] = [];
  const outputs: string[] = [];
  const portAssignments: string[] = [];

  for (const n of nodes) {
    if (n.type === 'SWITCH' || n.type === 'PUSH_BTN' || n.type === 'CLK') {
      const pId = n.type === 'CLK' ? 'CLK' : 'OUT';
      const sigName = pinToNet.get(`${n.id}:${pId}`) ?? uniqueIdent(n.label, 'in_sig');
      if (!inputs.includes(sigName)) {
        inputs.push(sigName);
        usedIds.add(sigName);
      }
    } else if (n.type === 'DIP_SW4') {
      for (const b of ['D0', 'D1', 'D2', 'D3']) {
        const net = pinToNet.get(`${n.id}:${b}`);
        const sigName = uniqueIdent(`${n.label}_${b}`, `dip_${b}`);
        inputs.push(sigName);
        if (net) portAssignments.push(`  assign ${net} = ${sigName};`);
      }
    } else if (n.type === 'PROBE') {
      const outName = uniqueIdent(n.label, 'out_probe');
      outputs.push(outName);
      const net = pinToNet.get(`${n.id}:IN`);
      portAssignments.push(`  assign ${outName} = ${net ?? "1'bz"};`);
    } else if (n.type === 'LED_BAR4') {
      for (const b of ['L0', 'L1', 'L2', 'L3']) {
        const outName = uniqueIdent(`${n.label}_${b}`, `led_${b}`);
        outputs.push(outName);
        const net = pinToNet.get(`${n.id}:${b}`);
        portAssignments.push(`  assign ${outName} = ${net ?? "1'bz"};`);
      }
    }
  }

  const allPortNames = [...inputs, ...outputs];
  const wireSet = new Set<string>(pinToNet.values());
  const internalWires = Array.from(wireSet).filter((w) => !allPortNames.includes(w));

  const lines: string[] = [
    `// IEEE-1364 Structural Verilog — Generated by NexGate EDA`,
    allPortNames.length > 0
      ? `module ${safeMod} (\n  ${allPortNames.join(',\n  ')}\n);`
      : `module ${safeMod};`,
  ];

  for (const inp of inputs) lines.push(`  input ${inp};`);
  for (const outp of outputs) lines.push(`  output ${outp};`);
  if (internalWires.length > 0) {
    lines.push(`  wire ${internalWires.join(', ')};`);
  }
  lines.push('');

  const netOf = (nodeId: string, pinId: string, dflt = "1'b0"): string =>
    pinToNet.get(`${nodeId}:${pinId}`) ?? dflt;

  for (const node of nodes) {
    const inst = uniqueIdent(node.label, 'inst');
    const primitiveMap: Record<string, string> = {
      AND: 'and',
      AND3: 'and',
      AND4: 'and',
      NAND: 'nand',
      NAND3: 'nand',
      NAND4: 'nand',
      OR: 'or',
      OR3: 'or',
      OR4: 'or',
      NOR: 'nor',
      NOR3: 'nor',
      NOR4: 'nor',
      XOR: 'xor',
      XOR3: 'xor',
      XNOR: 'xnor',
      XNOR3: 'xnor',
      NOT: 'not',
      BUFFER: 'buf',
    };

    const prim = primitiveMap[node.type];
    if (prim) {
      const yNet = pinToNet.get(`${node.id}:Y`);
      if (yNet) {
        const inNets = node.pins
          .filter((p) => p.direction === 'input')
          .map((p) => netOf(node.id, p.id));
        lines.push(`  ${prim} ${inst} (${yNet}, ${inNets.join(', ')});`);
      }
      continue;
    }

    if (node.type === 'TRI_BUF') {
      const yNet = pinToNet.get(`${node.id}:Y`);
      if (yNet) {
        lines.push(
          `  bufif1 ${inst} (${yNet}, ${netOf(node.id, 'A')}, ${netOf(node.id, 'OE')});`,
        );
      }
      continue;
    }

    if (node.type === 'VCC') {
      const vNet = pinToNet.get(`${node.id}:VCC`);
      if (vNet) lines.push(`  assign ${vNet} = 1'b1; // ${inst}`);
      continue;
    }

    if (node.type === 'GND') {
      const gNet = pinToNet.get(`${node.id}:GND`);
      if (gNet) lines.push(`  assign ${gNet} = 1'b0; // ${inst}`);
      continue;
    }

    if (node.type === 'D_FF') {
      const qNet = pinToNet.get(`${node.id}:Q`);
      const qnNet = pinToNet.get(`${node.id}:Qn`);
      const regName = uniqueIdent(`${inst}_q`, 'dff_q');
      lines.push(`  reg ${regName} = 1'b0;`);
      lines.push(
        `  always @(posedge ${netOf(node.id, 'CLK')} or negedge ${netOf(node.id, 'CLRn', "1'b1")}) begin`,
      );
      lines.push(`    if (!${netOf(node.id, 'CLRn', "1'b1")}) ${regName} <= 1'b0;`);
      lines.push(`    else ${regName} <= ${netOf(node.id, 'D')};`);
      lines.push(`  end`);
      if (qNet) lines.push(`  assign ${qNet} = ${regName};`);
      if (qnNet) lines.push(`  assign ${qnNet} = ~${regName};`);
      continue;
    }

    if (node.type === 'ROM_LUT') {
      const cfg = node.romConfig ?? { addressBits: 4, dataBits: 4, table: [] };
      const depth = 1 << cfg.addressBits;
      const addrBits = Array.from({ length: cfg.addressBits }, (_, i) =>
        netOf(node.id, `A${cfg.addressBits - 1 - i}`),
      );
      const wordReg = uniqueIdent(`${inst}_word`, 'rom_word');
      lines.push(`  reg [${cfg.dataBits - 1}:0] ${wordReg};`);
      lines.push(`  always @(*) begin`);
      lines.push(`    case ({${addrBits.join(', ')}})`);
      for (let a = 0; a < depth; a++) {
        const val = (cfg.table[a] ?? 0) & ((1 << cfg.dataBits) - 1);
        if (val !== 0 || a < 16) {
          lines.push(`      ${cfg.addressBits}'d${a}: ${wordReg} = ${cfg.dataBits}'h${val.toString(16)};`);
        }
      }
      lines.push(`      default: ${wordReg} = ${cfg.dataBits}'h0;`);
      lines.push(`    endcase`);
      lines.push(`  end`);
      for (let b = 0; b < cfg.dataBits; b++) {
        const dNet = pinToNet.get(`${node.id}:D${b}`);
        if (dNet) lines.push(`  assign ${dNet} = ${wordReg}[${b}];`);
      }
      continue;
    }

    if (node.type === 'RAM_LUT') {
      const cfg = node.ramConfig ?? { addressBits: 4, dataBits: 4, table: [] };
      const depth = 1 << cfg.addressBits;
      const addrBits = Array.from({ length: cfg.addressBits }, (_, i) =>
        netOf(node.id, `A${cfg.addressBits - 1 - i}`),
      );
      const dataInputs = Array.from({ length: cfg.dataBits }, (_, i) =>
        netOf(node.id, `DI${i}`),
      );
      const dataOutputs = Array.from({ length: cfg.dataBits }, (_, i) =>
        netOf(node.id, `DO${i}`),
      );
      const memName = uniqueIdent(`${inst}_mem`, 'ram_mem');
      const clkNet = netOf(node.id, 'CLK');
      const weNet = netOf(node.id, 'WE');
      lines.push(`  reg [${cfg.dataBits - 1}:0] ${memName} [0:${depth - 1}];`);
      lines.push(`  always @(posedge ${clkNet}) begin`);
      lines.push(`    if (${weNet}) ${memName}[{${addrBits.join(', ')}}] <= {${dataInputs.join(', ')}};`);
      lines.push(`  end`);
      for (let b = 0; b < cfg.dataBits; b++) {
        if (dataOutputs[b]) {
          lines.push(`  assign ${dataOutputs[b]} = ${memName}[{${addrBits.join(', ')}}][${b}];`);
        }
      }
      continue;
    }

    // Behavioral comment stub for multi-gate 74xx DIP packages / custom blocks
    const cleanComment = sanitizeVerilogIdentifier(node.type, 'ic');
    const pinConns = node.pins
      .map((p) => `.${sanitizeVerilogIdentifier(p.id, 'p')}(${pinToNet.get(`${node.id}:${p.id}`) ?? ''})`)
      .join(', ');
    lines.push(`  // ${cleanComment} ${inst} (${pinConns});`);
  }

  if (portAssignments.length > 0) {
    lines.push('');
    lines.push(...portAssignments);
  }

  lines.push('');
  lines.push('endmodule');
  return lines.join('\n');
}

const VHDL_RESERVED_WORDS = new Set([
  'abs', 'access', 'after', 'alias', 'all', 'and', 'architecture', 'array',
  'assert', 'attribute', 'begin', 'block', 'body', 'buffer', 'bus', 'case',
  'component', 'configuration', 'constant', 'disconnect', 'downto', 'else',
  'elsif', 'end', 'entity', 'exit', 'file', 'for', 'function', 'generate',
  'generic', 'group', 'guarded', 'if', 'impure', 'in', 'inertial', 'inout',
  'is', 'label', 'library', 'linkage', 'literal', 'loop', 'map', 'mod',
  'nand', 'new', 'next', 'nor', 'not', 'null', 'of', 'on', 'open', 'or',
  'others', 'out', 'package', 'port', 'postponed', 'procedure', 'process',
  'pure', 'range', 'record', 'register', 'reject', 'rem', 'report', 'return',
  'rol', 'ror', 'select', 'severity', 'signal', 'shared', 'sla', 'sll',
  'sra', 'srl', 'subtype', 'then', 'to', 'transport', 'type', 'unaffected',
  'units', 'until', 'use', 'variable', 'wait', 'when', 'while', 'with',
  'xnor', 'xor',
]);

export const VHDL_IDENT_REGEX = /^[A-Za-z][A-Za-z0-9_]*$/;

export function sanitizeVhdlIdentifier(raw: string, fallback = 'nexgate_sig'): string {
  let candidate = String(raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  if (!candidate) candidate = fallback;
  if (!VHDL_IDENT_REGEX.test(candidate)) candidate = fallback;
  if (VHDL_RESERVED_WORDS.has(candidate) || candidate === 'entity' || candidate === 'architecture') {
    candidate = `${candidate}_n`;
  }
  return candidate;
}

export function generateStructuralVhdl(
  nodes: CircuitNode[],
  wires: CircuitWire[],
  entityName = 'nexgate_top',
): string {
  const safeEntity = sanitizeVhdlIdentifier(entityName, 'nexgate_top');
  const pinToNet = buildNetNameByPin(nodes, wires);
  const usedIds = new Set<string>([safeEntity]);
  const uniqueIdent = (raw: string, fallback: string): string => {
    const base = sanitizeVhdlIdentifier(raw, fallback);
    let candidate = base;
    let index = 1;
    while (usedIds.has(candidate)) candidate = `${base}_${index++}`;
    usedIds.add(candidate);
    return candidate;
  };
  const netIdent = (raw: string, fallback: string): string =>
    sanitizeVhdlIdentifier(raw, fallback);

  const inputs: string[] = [];
  const outputs: string[] = [];
  const assignments: string[] = [];
  const declarations: string[] = [];

  for (const node of nodes) {
    if (node.type === 'SWITCH' || node.type === 'PUSH_BTN' || node.type === 'CLK') {
      const pinId = node.type === 'CLK' ? 'CLK' : 'OUT';
      const net = pinToNet.get(`${node.id}:${pinId}`);
      const name = uniqueIdent(net ?? node.label, `in_${inputs.length + 1}`);
      if (!inputs.includes(name)) inputs.push(name);
      if (net) assignments.push(`  ${netIdent(net, name)} <= ${name};`);
    } else if (node.type === 'DIP_SW4') {
      for (const pinId of ['D0', 'D1', 'D2', 'D3']) {
        const net = pinToNet.get(`${node.id}:${pinId}`);
        const name = uniqueIdent(`${node.label}_${pinId}`, `dip_${pinId.toLowerCase()}`);
        inputs.push(name);
        if (net) assignments.push(`  ${netIdent(net, name)} <= ${name};`);
      }
    } else if (node.type === 'PROBE') {
      const net = pinToNet.get(`${node.id}:IN`);
      const name = uniqueIdent(node.label, 'out_probe');
      outputs.push(name);
      if (net) assignments.push(`  ${name} <= ${netIdent(net, 'probe_sig')};`);
    } else if (node.type === 'LED_BAR4') {
      for (const pinId of ['L0', 'L1', 'L2', 'L3']) {
        const net = pinToNet.get(`${node.id}:${pinId}`);
        const name = uniqueIdent(`${node.label}_${pinId}`, `led_${pinId.toLowerCase()}`);
        outputs.push(name);
        if (net) assignments.push(`  ${name} <= ${netIdent(net, 'led_sig')};`);
      }
    }
  }

  const lines: string[] = [
    `-- NexGate EDA - Structural VHDL-2008 Export`,
    `library ieee;`,
    `use ieee.std_logic_1164.all;`,
    `use ieee.numeric_std.all;`,
    ``,
    `entity ${safeEntity} is`,
  ];

  const ports: string[] = [];
  for (const input of inputs) ports.push(`    ${input} : in std_logic`);
  for (const output of outputs) ports.push(`    ${output} : out std_logic`);
  if (ports.length > 0) {
    lines.push(`  port (`);
    lines.push(ports.join(';\n'));
    lines.push(`  );`);
  }
  lines.push(`end entity ${safeEntity};`);
  lines.push(``);
  lines.push(`architecture rtl of ${safeEntity} is`);

  const netNames = new Set(Array.from(pinToNet.values()).map((net) => netIdent(net, 'net_sig')));
  for (const port of [...inputs, ...outputs]) netNames.delete(port);
  for (const net of netNames) declarations.push(`  signal ${net} : std_logic := '0';`);

  for (const node of nodes) {
    if (node.type === 'D_FF') {
      const q = pinToNet.get(`${node.id}:Q`);
      const qn = pinToNet.get(`${node.id}:Qn`);
      const clk = pinToNet.get(`${node.id}:CLK`);
      const d = pinToNet.get(`${node.id}:D`);
      const clr = pinToNet.get(`${node.id}:CLRn`);
      const regName = uniqueIdent(`${node.label}_q`, 'dff_q');
      declarations.push(`  signal ${regName} : std_logic := '0';`);
      const clkName = clk ? netIdent(pinToNet.get(`${node.id}:CLK`) ?? 'clk', 'clk') : 'clk';
      const dName = d ? netIdent(pinToNet.get(`${node.id}:D`) ?? 'd', 'd') : "'0'";
      const processSens = clr
        ? `  process (${clkName}, ${netIdent(pinToNet.get(`${node.id}:CLRn`) ?? 'clr_n', 'clr_n')})`
        : `  process (${clkName})`;
      assignments.push(processSens, `  begin`);
      if (clr) {
        const clrName = netIdent(pinToNet.get(`${node.id}:CLRn`) ?? 'clr_n', 'clr_n');
        assignments.push(
          `    if ${clrName} = '0' then`,
          `      ${regName} <= '0';`,
          `    elsif rising_edge(${clkName}) then`,
          `      ${regName} <= ${dName};`,
          `    end if;`,
        );
      } else {
        assignments.push(
          `    if rising_edge(${clkName}) then`,
          `      ${regName} <= ${dName};`,
          `    end if;`,
        );
      }
      assignments.push(`  end process;`);
      if (q) assignments.push(`  ${netIdent(q, 'q')} <= ${regName};`);
      if (qn) assignments.push(`  ${netIdent(qn, 'qn')} <= not ${regName};`);
    } else if (node.type === 'RAM_LUT') {
      const cfg = node.ramConfig ?? { addressBits: 4, dataBits: 4, table: [] };
      const memName = uniqueIdent(`${node.label}_ram`, 'ram_mem');
      declarations.push(`  type ${memName}_type is array (0 to ${(1 << cfg.addressBits) - 1}) of std_logic_vector(${cfg.dataBits - 1} downto 0);`);
      declarations.push(`  signal ${memName} : ${memName}_type := (others => (others => '0'));`);
    }
  }

  if (declarations.length > 0) lines.push(...declarations);
  lines.push(`begin`);

  for (const node of nodes) {
    const inst = sanitizeVhdlIdentifier(node.label, 'inst');
    const y = pinToNet.get(`${node.id}:Y`);
    if (!y) continue;
    const yNet = netIdent(y, 'y');
    const inputsByNode = node.pins.filter((pin) => pin.direction === 'input');
    if (['AND', 'AND3', 'AND4'].includes(node.type)) {
      assignments.push(`  ${yNet} <= ${inputsByNode.map((pin) => netIdent(pinToNet.get(`${node.id}:${pin.id}`) ?? '0', 'a') ).join(' and ')}; -- ${inst}`);
    } else if (['NAND', 'NAND3', 'NAND4'].includes(node.type)) {
      assignments.push(`  ${yNet} <= not (${inputsByNode.map((pin) => netIdent(pinToNet.get(`${node.id}:${pin.id}`) ?? '0', 'a')).join(' and ')}); -- ${inst}`);
    } else if (['OR', 'OR3', 'OR4'].includes(node.type)) {
      assignments.push(`  ${yNet} <= ${inputsByNode.map((pin) => netIdent(pinToNet.get(`${node.id}:${pin.id}`) ?? '0', 'a')).join(' or ')}; -- ${inst}`);
    } else if (['NOR', 'NOR3', 'NOR4'].includes(node.type)) {
      assignments.push(`  ${yNet} <= not (${inputsByNode.map((pin) => netIdent(pinToNet.get(`${node.id}:${pin.id}`) ?? '0', 'a')).join(' or ')}); -- ${inst}`);
    } else if (['XOR', 'XOR3'].includes(node.type)) {
      assignments.push(`  ${yNet} <= ${inputsByNode.map((pin) => netIdent(pinToNet.get(`${node.id}:${pin.id}`) ?? '0', 'a')).join(' xor ')}; -- ${inst}`);
    } else if (['XNOR', 'XNOR3'].includes(node.type)) {
      assignments.push(`  ${yNet} <= not (${inputsByNode.map((pin) => netIdent(pinToNet.get(`${node.id}:${pin.id}`) ?? '0', 'a')).join(' xor ')}); -- ${inst}`);
    } else if (node.type === 'NOT') {
      const a = inputsByNode[0];
      assignments.push(`  ${yNet} <= not ${netIdent(pinToNet.get(`${node.id}:${a?.id ?? 'A'}`) ?? '0', 'a')}; -- ${inst}`);
    } else if (node.type === 'BUFFER') {
      const a = inputsByNode[0];
      assignments.push(`  ${yNet} <= ${netIdent(pinToNet.get(`${node.id}:${a?.id ?? 'A'}`) ?? '0', 'a')}; -- ${inst}`);
    }
  }

  for (const node of nodes) {
    if (node.type === 'VCC') {
      const net = pinToNet.get(`${node.id}:VCC`);
      if (net) assignments.push(`  ${netIdent(net, 'vcc')} <= '1';`);
    } else if (node.type === 'GND') {
      const net = pinToNet.get(`${node.id}:GND`);
      if (net) assignments.push(`  ${netIdent(net, 'gnd')} <= '0';`);
    } else if (node.type === 'ROM_LUT') {
      const cfg = node.romConfig ?? { addressBits: 4, dataBits: 4, table: [] };
      const address = Array.from({ length: cfg.addressBits }, (_, i) =>
        netIdent(pinToNet.get(`${node.id}:A${i}`) ?? '0', `a${i}`),
      );
      assignments.push(`  -- ROM ${cfg.addressBits}x${cfg.dataBits}: constant table export omitted from structural bridge`);
      for (let bit = 0; bit < cfg.dataBits; bit++) {
        const net = pinToNet.get(`${node.id}:D${bit}`);
        if (net) {
          const terms = cfg.table.slice(0, 1 << cfg.addressBits).map((_, addressIndex) => {
            return `(${address.map((a, idx) => `${a} = '${((addressIndex >> idx) & 1).toString()}'`).join(' and ')})`;
          });
          assignments.push(`  ${netIdent(net, `rom_d${bit}`)} <= '${((cfg.table[0] ?? 0) >> bit) & 1}' when (${terms.join(' or ')}) else '0';`);
        }
      }
    } else if (node.type === 'RAM_LUT') {
      const clk = pinToNet.get(`${node.id}:CLK`);
      const we = pinToNet.get(`${node.id}:WE`);
      assignments.push(
        `  process (${clk ? netIdent(clk, 'clk') : 'clk'})`,
        `  begin`,
        `    if rising_edge(${clk ? netIdent(clk, 'clk') : 'clk'}) then`,
        `      if ${we ? netIdent(we, 'we') : 'we'} = '1' then`,
        `        -- RAM write bridge: address/data nets require FPGA top-level vector mapping`,
        `        null;`,
        `      end if;`,
        `    end if;`,
        `  end process;`,
      );
    }
  }

  lines.push(...assignments.filter((line) => line.length > 0));
  lines.push(`end architecture rtl;`);
  return lines.join('\n');
}

export interface VcdCapturedFrame {
  tMs: number;
  values: Record<string, LogicValue>;
}

const MAX_VCD_BUFFER = 2000;
const capturedVcdFrames: VcdCapturedFrame[] = [];

export function recordVcdSampleFrame(
  tMs: number,
  values: Record<string, LogicValue>,
): void {
  capturedVcdFrames.push({ tMs, values: { ...values } });
  if (capturedVcdFrames.length > MAX_VCD_BUFFER) {
    capturedVcdFrames.splice(0, capturedVcdFrames.length - MAX_VCD_BUFFER);
  }
}

export function clearVcdSampleBuffer(): void {
  capturedVcdFrames.length = 0;
}

export function getRecordedVcdFrames(): ReadonlyArray<VcdCapturedFrame> {
  return capturedVcdFrames;
}

function vcdValueChar(v: LogicValue | undefined): '0' | '1' | 'z' | 'x' {
  if (v === 1) return '1';
  if (v === 0) return '0';
  if (v === 'X') return 'x';
  return 'z';
}

function encodeVcdCode(index: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const base = alphabet.length;
  let n = index;
  let code = '';
  do {
    code = alphabet[n % base] + code;
    n = Math.floor(n / base) - 1;
  } while (n >= 0);
  return code;
}

/**
 * Generates standard IEEE-1364 Value Change Dump (.vcd) waveforms compatible with GTKWave.
 */
export function generateVcdExport(
  nodes: CircuitNode[],
  frames: ReadonlyArray<VcdCapturedFrame> = capturedVcdFrames,
  title = 'NexGate',
): string {
  const safeModule = sanitizeVerilogIdentifier(title, 'nexgate_top');

  const signals: Array<{ key: string; vcdName: string; code: string }> = [];
  const usedSigNames = new Set<string>();

  for (const node of nodes) {
    for (const pin of node.pins) {
      if (
        node.type === 'PROBE' && pin.id !== 'IN'
      ) continue;
      if (
        node.type === 'SWITCH' ||
        node.type === 'PUSH_BTN' ||
        node.type === 'CLK' ||
        node.type === 'PROBE' ||
        pin.direction === 'output' ||
        pin.direction === 'bidirectional'
      ) {
        const key = `${node.id}:${pin.id}`;
        let name = sanitizeVerilogIdentifier(`${node.label}_${pin.id}`, 'sig');
        let idx = 1;
        while (usedSigNames.has(name)) {
          name = sanitizeVerilogIdentifier(`${node.label}_${pin.id}_${idx++}`, 'sig');
        }
        usedSigNames.add(name);
        signals.push({
          key,
          vcdName: name,
          code: encodeVcdCode(signals.length),
        });
      }
    }
  }

  const lines: string[] = [
    `$date`,
    `  ${new Date().toISOString()}`,
    `$end`,
    `$version`,
    `  NexGate Hardware EDA`,
    `$end`,
    `$timescale 1us $end`,
    `$scope module ${safeModule} $end`,
  ];

  for (const sig of signals) {
    lines.push(`$var wire 1 ${sig.code} ${sig.vcdName} $end`);
  }

  lines.push(`$upscope $end`);
  lines.push(`$enddefinitions $end`);

  if (signals.length === 0) {
    lines.push(`$dumpvars`);
    lines.push(`$end`);
    return lines.join('\n');
  }

  // Use recorded frames if available, otherwise emit initial snapshot at #0
  const effectiveFrames: VcdCapturedFrame[] =
    frames.length > 0
      ? frames.slice()
      : [
          {
            tMs: 0,
            values: Object.fromEntries(
              nodes.flatMap((n) =>
                n.pins.map((p) => [`${n.id}:${p.id}`, n.state?.[p.id] ?? 'Z']),
              ),
            ),
          },
        ];

  const t0 = effectiveFrames[0].tMs;
  const lastValByCode = new Map<string, string>();

  lines.push(`$dumpvars`);
  for (const sig of signals) {
    const ch = vcdValueChar(effectiveFrames[0].values[sig.key]);
    lastValByCode.set(sig.code, ch);
    lines.push(`${ch}${sig.code}`);
  }
  lines.push(`$end`);

  let prevTick = 0;
  for (let i = 1; i < effectiveFrames.length; i++) {
    const frame = effectiveFrames[i];
    const tick = Math.max(prevTick + 1, Math.round((frame.tMs - t0) * 1000));
    const diffs: string[] = [];

    for (const sig of signals) {
      const ch = vcdValueChar(frame.values[sig.key]);
      if (lastValByCode.get(sig.code) !== ch) {
        lastValByCode.set(sig.code, ch);
        diffs.push(`${ch}${sig.code}`);
      }
    }

    if (diffs.length > 0) {
      lines.push(`#${tick}`);
      lines.push(...diffs);
      prevTick = tick;
    }
  }

  return lines.join('\n');
}
