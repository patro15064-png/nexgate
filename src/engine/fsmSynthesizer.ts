import { z } from 'zod';
import { sanitizeVerilogIdentifier } from '../utils/academicExport.ts';

export const MAX_FSM_STATES = 16;
export const MAX_FSM_TRANSITIONS = 128;

const FsmTransitionSchema = z.object({
  input: z.string().max(32).default(''),
  from: z.string().min(1).max(32),
  to: z.string().min(1).max(32),
  output: z.string().max(32).optional(),
});

export const FsmDefinitionSchema = z.object({
  name: z.string().min(1).max(64),
  initialState: z.string().min(1).max(32),
  states: z.array(z.string().min(1).max(32)).min(1).max(MAX_FSM_STATES),
  transitions: z.array(FsmTransitionSchema).max(MAX_FSM_TRANSITIONS),
  outputs: z.array(z.string().min(1).max(32)).max(16).optional(),
});

export type FsmTransition = z.infer<typeof FsmTransitionSchema>;
export type FsmDefinition = z.infer<typeof FsmDefinitionSchema>;

export function parseFsmDefinitionJson(raw: string):
  | { ok: true; definition: FsmDefinition }
  | { ok: false; error: string } {
  if (!raw.trim()) return { ok: false, error: 'FSM JSON is empty.' };
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'FSM JSON contains malformed JSON.' };
  }
  const parsed = FsmDefinitionSchema.safeParse(parsedJson);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `FSM rejected (${issue?.path?.join('.') || 'schema'}): ${issue?.message ?? 'invalid FSM'}`,
    };
  }
  const stateSet = new Set(parsed.data.states);
  if (!stateSet.has(parsed.data.initialState)) {
    return { ok: false, error: 'Initial state must be included in states.' };
  }
  if (new Set(parsed.data.states).size !== parsed.data.states.length) {
    return { ok: false, error: 'FSM states must be unique.' };
  }
  for (const transition of parsed.data.transitions) {
    if (!stateSet.has(transition.from) || !stateSet.has(transition.to)) {
      return { ok: false, error: `Transition references unknown state: ${transition.from} -> ${transition.to}` };
    }
  }
  return { ok: true, definition: parsed.data };
}

function stateEncoding(definition: FsmDefinition): Map<string, number> {
  const map = new Map<string, number>();
  definition.states.forEach((state, index) => map.set(state, index));
  return map;
}

export function generateFsmVerilog(definition: FsmDefinition): string {
  const checked = FsmDefinitionSchema.safeParse(definition);
  if (!checked.success) throw new Error('Invalid FSM definition.');
  const fsm = checked.data;
  const moduleName = sanitizeVerilogIdentifier(fsm.name, 'fsm_top');
  const stateWidth = Math.max(1, Math.ceil(Math.log2(fsm.states.length)));
  const encoding = stateEncoding(fsm);
  const lines: string[] = [
    `// NexGate FSM Synth — IEEE-1364 structural bridge`,
    `module ${moduleName} (input wire clk, input wire rst_n, input wire start, output reg active);`,
    `  reg [${stateWidth - 1}:0] state;`,
    `  reg [${stateWidth - 1}:0] next_state;`,
  ];
  fsm.states.forEach((state) => {
    const ident = sanitizeVerilogIdentifier(state, 'state');
    lines.push(`  localparam [${stateWidth - 1}:0] ${ident.toUpperCase()} = ${stateWidth}'d${encoding.get(state)};`);
  });
  lines.push(
    `  always @(posedge clk or negedge rst_n) begin`,
    `    if (!rst_n) begin`,
    `      state <= ${sanitizeVerilogIdentifier(fsm.initialState, 'state').toUpperCase()};`,
    `    end else begin`,
    `      state <= next_state;`,
    `    end`,
    `  end`,
    `  always @(*) begin`,
    `    next_state = state;`,
    `    active = 1'b0;`,
    `    case (state)`,
  );
  for (const state of fsm.states) {
    const stateIdent = sanitizeVerilogIdentifier(state, 'state').toUpperCase();
    lines.push(`      ${stateIdent}: begin`);
    const outgoing = fsm.transitions.filter((transition) => transition.from === state);
    if (outgoing.length === 0) {
      lines.push(`        next_state = ${stateIdent};`);
    } else {
      outgoing.forEach((transition, index) => {
        const condition = transition.input && transition.input !== '*'
          ? `if (start && 1'b1 /* ${transition.input} */)`
          : 'if (1\'b1)';
        const keyword = index === 0 ? '        ' : '        else ';
        lines.push(
          `${keyword}${condition} begin`,
          `          next_state = ${sanitizeVerilogIdentifier(transition.to, 'state').toUpperCase()};`,
          `          if (${transition.output ? `1'b1 /* ${transition.output} */` : `1'b0`}) active = 1'b1;`,
          `        end`,
        );
      });
    }
    lines.push(`      end`);
  }
  lines.push(`      default: next_state = ${sanitizeVerilogIdentifier(fsm.initialState, 'state').toUpperCase()};`, `    endcase`, `  end`, `endmodule`);
  return lines.join('\n');
}

export function generateFsmVhdl(definition: FsmDefinition): string {
  const checked = FsmDefinitionSchema.safeParse(definition);
  if (!checked.success) throw new Error('Invalid FSM definition.');
  const fsm = checked.data;
  const entityName = sanitizeVhdlBridgeIdentifier(fsm.name, 'fsm_top');
  const stateType = sanitizeVhdlBridgeIdentifier(`${fsm.name}_state`, 'fsm_state');
  const states = fsm.states.map((state) => sanitizeVhdlBridgeIdentifier(state, 'state'));
  const lines: string[] = [
    `-- NexGate FSM Synth - VHDL-2008 bridge`,
    `library ieee;`,
    `use ieee.std_logic_1164.all;`,
    ``,
    `entity ${entityName} is`,
    `  port (`,
    `    clk : in std_logic;`,
    `    rst_n : in std_logic;`,
    `    start : in std_logic;`,
    `    active : out std_logic`,
    `  );`,
    `end entity ${entityName};`,
    ``,
    `architecture rtl of ${entityName} is`,
    `  type ${stateType} is (${states.join(', ')});`,
    `  signal state, next_state : ${stateType};`,
    `begin`,
    `  process (clk, rst_n)`,
    `  begin`,
    `    if rst_n = '0' then`,
    `      state <= ${sanitizeVhdlBridgeIdentifier(fsm.initialState, 'state')};`,
    `    elsif rising_edge(clk) then`,
    `      state <= next_state;`,
    `    end if;`,
    `  end process;`,
    ``,
    `  process (state, start)`,
    `  begin`,
    `    next_state <= state;`,
    `    active <= '0';`,
    `    case state is`,
  ];
  for (const state of fsm.states) {
    const stateName = sanitizeVhdlBridgeIdentifier(state, 'state');
    lines.push(`      when ${stateName} =>`);
    const outgoing = fsm.transitions.filter((transition) => transition.from === state);
    if (outgoing.length === 0) {
      lines.push(`        next_state <= ${stateName};`);
      continue;
    }
    outgoing.forEach((transition, index) => {
      const keyword = index === 0 ? 'if' : 'elsif';
      const guard =
        transition.input && transition.input !== '*'
          ? `start = '1' -- ${transition.input}`
          : `start = '1'`;
      lines.push(
        `        ${keyword} ${guard} then`,
        `          next_state <= ${sanitizeVhdlBridgeIdentifier(transition.to, 'state')};`,
        transition.output ? `          active <= '1'; -- ${transition.output}` : '',
      );
    });
    lines.push(`        end if;`);
  }
  lines.push(`    end case;`, `  end process;`, `end architecture rtl;`);
  return lines.join('\n');
}

function sanitizeVhdlBridgeIdentifier(raw: string, fallback: string): string {
  let candidate = String(raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  if (!candidate) candidate = fallback;
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(candidate)) candidate = fallback;
  return candidate;
}
