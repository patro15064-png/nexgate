/**
 * Lightweight deterministic fuzzy subsequence & prefix scorer for CommandPalette.tsx.
 * Returns null when query does not match target; higher scores rank first.
 */
export function fuzzyMatchScore(query: string, target: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;

  const t = target.toLowerCase();
  if (t === q) return 1000;
  if (t.startsWith(q)) return 800 - t.length;

  const substrIdx = t.indexOf(q);
  if (substrIdx >= 0) {
    return 600 - substrIdx * 2 - t.length;
  }

  let qi = 0;
  let score = 200;
  let lastMatch = -1;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      if (lastMatch === ti - 1) score += 15; // consecutive char bonus
      if (ti === 0 || t[ti - 1] === ' ' || t[ti - 1] === '-' || t[ti - 1] === '/') {
        score += 10; // word boundary bonus
      }
      lastMatch = ti;
      qi += 1;
    }
  }

  if (qi < q.length) return null;
  return score - t.length;
}
