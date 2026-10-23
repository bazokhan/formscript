/**
 * Suggestion helpers for `E-REF-01` (suggestions) and `E-PROP-01` (near misses),
 * as required by Spec-14.2.
 */

/** Levenshtein distance, capped for early exit. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let current = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    let best = current[0] ?? 0;

    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (current[j - 1] ?? 0) + 1,
        (previous[j] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      current[j] = value;
      if (value < best) best = value;
    }

    if (best > max) return max + 1;
    [previous, current] = [current, previous];
  }

  return previous[b.length] ?? max + 1;
}

export interface SuggestionOptions {
  /** Maximum edit distance to consider a candidate. */
  readonly maxDistance?: number;
  /** Maximum number of suggestions to return. */
  readonly limit?: number;
}

/**
 * Returns the candidates closest to `name`, nearest first.
 * Candidates at the same distance are returned in their original order.
 */
export function suggest(name: string, candidates: readonly string[], options: SuggestionOptions = {}): string[] {
  const maxDistance = options.maxDistance ?? 3;
  const limit = options.limit ?? 3;

  const scored = candidates
    .map((candidate, index) => ({
      candidate,
      index,
      distance: editDistance(name, candidate, maxDistance),
    }))
    .filter((entry) => entry.distance <= maxDistance)
    .sort((a, b) => a.distance - b.distance || a.index - b.index);

  return scored.slice(0, limit).map((entry) => entry.candidate);
}

/**
 * Near misses are candidates that share a prefix or a substring with the name,
 * which catches typos that edit distance alone misses (`repeet` vs `repeat`).
 */
export function nearMisses(name: string, candidates: readonly string[], limit = 5): string[] {
  const lower = name.toLowerCase();
  return candidates
    .filter((candidate) => {
      const other = candidate.toLowerCase();
      return other.startsWith(lower.slice(0, 3)) || lower.startsWith(other.slice(0, 3));
    })
    .slice(0, limit);
}
