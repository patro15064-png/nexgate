/**
 * Safe recursive-descent Boolean expression parser stub (Phase 4 / Phase 7).
 * Strictly forbids eval(), new Function(), or dynamic script evaluation.
 * Accepts only strict Boolean tokens: A-Z, 0, 1, +, *, ', !, (, ).
 */

export const ALLOWED_BOOLEAN_PATTERN = /^[A-Za-z01+*'!()\s]+$/;

export function isValidBooleanTokenStream(expression: string): boolean {
  return ALLOWED_BOOLEAN_PATTERN.test(expression.trim());
}
