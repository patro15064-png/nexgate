import { COMPONENT_CATALOG } from '../data/components';
import type { AgentSlashCommand, AiProviderId } from '../types/circuit';
import { redactSecretFromText } from './keyVault';
import { isAirGappedMode } from '../utils/offlineGuard';
import {
  agentKeyRateLimiter,
  ClientRateLimitError,
  type ClientKeyRateLimiter,
} from './rateLimiter';

export interface ProviderMeta {
  id: AiProviderId;
  label: string;
  defaultModel: string;
  endpointHint: string;
}

/**
 * Direct HTTPS fetch adapter definitions for BYOK AI providers (Phase 5).
 */
export const SUPPORTED_AI_PROVIDERS: ReadonlyArray<ProviderMeta> = [
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    endpointHint: 'api.openai.com/v1/chat/completions',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    defaultModel: 'claude-3-5-sonnet-latest',
    endpointHint: 'api.anthropic.com/v1/messages',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    endpointHint: 'generativelanguage.googleapis.com/v1beta',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openai/gpt-4o-mini',
    endpointHint: 'openrouter.ai/api/v1/chat/completions',
  },
];

export const AGENT_SLASH_COMMANDS: ReadonlyArray<{
  command: AgentSlashCommand;
  description: string;
  template: string;
}> = [
  {
    command: '/build',
    description: 'Synthesize and wire analog, semiconductor, gate, or 74xx schematics',
    template: '/build ',
  },
  {
    command: '/debug',
    description: 'Inspect floating nets, V-loops, contention, oscillation, or missing VCC/GND',
    template: '/debug Inspect current schematic for electrical or logic issues',
  },
  {
    command: '/explain',
    description: 'Explain electrical/circuit behavior, operating points, truth tables & signal path',
    template: '/explain Explain how the placed circuit works step by step',
  },
  {
    command: '/optimize',
    description: 'Simplify stage/component count, bias values, or logic depth & propose diff',
    template: '/optimize Minimize stage count while preserving circuit behavior',
  },
];

export function getProviderMeta(provider: AiProviderId): ProviderMeta {
  return (
    SUPPORTED_AI_PROVIDERS.find((p) => p.id === provider) ??
    SUPPORTED_AI_PROVIDERS[0]
  );
}

export function parseSlashCommandInput(raw: string): {
  command: AgentSlashCommand | null;
  promptBody: string;
} {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\/(?:build|debug|explain|optimize))(?:\s+([\s\S]*))?$/i);
  if (!match) {
    return { command: null, promptBody: trimmed };
  }
  const cmd = match[1].toLowerCase() as AgentSlashCommand;
  const body = (match[2] ?? '').trim();
  return { command: cmd, promptBody: body || `Execute ${cmd} on current circuit` };
}

/**
 * Dynamically builds the authoritative component & pinout catalog system prompt
 * directly from NexGate's single-source COMPONENT_CATALOG.
 */
export function buildAgentSystemPrompt(): string {
  const catalogLines = COMPONENT_CATALOG.map((spec) => {
    const pins = spec.pins.map((p) => `${p.id}(${p.direction[0]})`).join(',');
    return `${spec.type}[${spec.width}x${spec.height}]: ${pins}`;
  }).join('\n');

  return [
    'You are the NexGate Universal Analog, Mixed-Signal & Digital Logic Schematic Agent.',
    'Always respond with a SINGLE valid JSON object matching this exact schema (no markdown commentary outside JSON):',
    '{',
    '  "summary": "Short one-line plan summary (max 280 chars)",',
    '  "explanation": "Clear electrical/circuit explanation (KVL/KCL, bias, gain, logic/pin rationale, or debug findings)",',
    '  "actions": [',
    '    { "action": "add_node", "refId": "u1", "type": "COMPONENT_TYPE", "label": "OPTIONAL", "x": 160, "y": 160, "rotation": 0, "analogParams": { "resistance": 1000 } },',
    '    { "action": "connect_wire", "fromRef": "u1", "fromPinId": "PIN", "toRef": "u2", "toPinId": "PIN" },',
    '    { "action": "remove_node", "nodeId": "existing_id" },',
    '    { "action": "remove_wire", "wireId": "existing_id" },',
    '    { "action": "set_switch", "nodeId": "existing_or_ref", "value": 1 },',
    '    { "action": "clear_canvas", "confirm": true },',
    '    { "action": "noop", "reason": "Explanation or read-only query" }',
    '  ]',
    '}',
    '',
    'Rules:',
    '- Coordinates MUST be multiples of 20 (grid snap). Space inputs/sources at x=80..120, passives/semis/gates/ICs at x=280..520, meters/probes/displays at x=680+, with >=120px vertical gap so components never overlap.',
    '- For analog or mixed-signal circuits, always include a GND node referenced to source negative terminals, pass valid optional "analogParams" (e.g. voltage, resistance, capacitance, inductance, bf, vth, aol), and never short two ideal voltage sources directly in parallel.',
    '- NEVER invent component types or pin IDs. Use ONLY exact types and pins below (i=input, o=output, b=bidirectional, p=power):',
    catalogLines,
    '- For /explain or read-only /debug with no fixes needed, set "actions": [{"action":"noop","reason":"analysis only"}].',
    '- For /build or fixes in /debug or /optimize, emit exact add_node/remove_node/connect_wire actions so the user can inspect the diff and click Apply.',
  ].join('\n');
}

export interface SendProviderPromptArgs {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  contextPayload: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  rateLimiter?: ClientKeyRateLimiter;
}

function extractOpenAiContent(data: unknown): string {
  const obj = data as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = obj?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Provider returned no text content.');
  }
  return content;
}

function extractAnthropicContent(data: unknown): string {
  const obj = data as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const parts = obj?.content?.filter((b) => b.type === 'text' && typeof b.text === 'string');
  const joined = parts?.map((p) => p.text).join('\n').trim();
  if (!joined) {
    throw new Error('Anthropic returned no text content.');
  }
  return joined;
}

function extractGeminiContent(data: unknown): string {
  const obj = data as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = obj?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();
  if (!text) {
    throw new Error('Google Gemini returned no candidate text.');
  }
  return text;
}

/**
 * Executes a direct HTTPS request from the browser to the selected AI provider
 * using only the user's BYOK key, redacting secrets from any thrown errors.
 */
export async function sendProviderPrompt({
  provider,
  model,
  apiKey,
  contextPayload,
  signal,
  fetchImpl = fetch,
  rateLimiter = agentKeyRateLimiter,
}: SendProviderPromptArgs): Promise<string> {
  if (isAirGappedMode()) {
    throw new Error('Air-Gapped Institutional Mode is active: outbound AI requests are blocked.');
  }
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('No BYOK API key is connected for the selected provider.');
  }

  const rateCheck = rateLimiter.consume(trimmedKey);
  if (!rateCheck.allowed) {
    throw new ClientRateLimitError(rateCheck.retryAfterSeconds);
  }

  const resolvedModel = model.trim() || getProviderMeta(provider).defaultModel;
  const systemPrompt = buildAgentSystemPrompt();

  try {
    let url = '';
    let headers: Record<string, string> = {};
    let body: unknown = {};

    if (provider === 'openai') {
      url = 'https://api.openai.com/v1/chat/completions';
      headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${trimmedKey}`,
      };
      body = {
        model: resolvedModel,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contextPayload },
        ],
      };
    } else if (provider === 'openrouter') {
      url = 'https://openrouter.ai/api/v1/chat/completions';
      headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${trimmedKey}`,
        'HTTP-Referer':
          typeof window !== 'undefined' ? window.location.origin : 'https://nexgate.local',
        'X-Title': 'NexGate Universal Circuit Simulator',
      };
      body = {
        model: resolvedModel,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contextPayload },
        ],
      };
    } else if (provider === 'anthropic') {
      url = 'https://api.anthropic.com/v1/messages';
      headers = {
        'Content-Type': 'application/json',
        'x-api-key': trimmedKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      };
      body = {
        model: resolvedModel,
        max_tokens: 2048,
        temperature: 0.2,
        system: systemPrompt,
        messages: [{ role: 'user', content: contextPayload }],
      };
    } else {
      // Google Gemini via header key (never placed in URL query parameters)
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent`;
      headers = {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      };
      body = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: contextPayload }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      };
    }

    const res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const rawErr = await res.text().catch(() => '');
      const cleanErr = redactSecretFromText(rawErr, trimmedKey);
      throw new Error(
        `Provider HTTP ${res.status}: ${cleanErr.slice(0, 260) || res.statusText}`,
      );
    }

    const json = await res.json();
    if (provider === 'openai' || provider === 'openrouter') {
      return extractOpenAiContent(json);
    }
    if (provider === 'anthropic') {
      return extractAnthropicContent(json);
    }
    return extractGeminiContent(json);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('AI request cancelled.');
    }
    const msg = err instanceof Error ? err.message : 'Unexpected provider error.';
    throw new Error(redactSecretFromText(msg, trimmedKey));
  }
}
