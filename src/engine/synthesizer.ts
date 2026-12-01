/**
 * Quine-McCluskey simplifier & ELKjs auto-wire synthesizer stub (Phase 4).
 */
export interface SynthesisSummary {
  sopExpression: string;
  posExpression: string;
}

export function getEmptySynthesisSummary(): SynthesisSummary {
  return {
    sopExpression: '0',
    posExpression: '1',
  };
}
