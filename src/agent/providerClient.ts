import type { AiProviderId } from '../types/circuit';

/**
 * Direct HTTPS fetch adapter definitions for BYOK AI providers (Phase 5).
 */
export const SUPPORTED_AI_PROVIDERS: ReadonlyArray<{
  id: AiProviderId;
  label: string;
}> = [
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openrouter', label: 'OpenRouter' },
];
