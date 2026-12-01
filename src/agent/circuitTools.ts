import { z } from 'zod';

/**
 * Zod-validated declarative circuit tool schemas stub (Phase 5).
 * Prevents arbitrary JS execution or hallucinated IC/pin mutations.
 */
export const CircuitToolActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('noop'),
    reason: z.string().max(200),
  }),
]);

export type CircuitToolAction = z.infer<typeof CircuitToolActionSchema>;
