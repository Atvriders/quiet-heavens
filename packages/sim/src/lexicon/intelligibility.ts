import { CONCEPTS } from '@qh/contracts';
import { wordSimilarity } from './drift.js';

/**
 * C-LEXICON intelligibility:
 * I(A,B) = (concepts both know with similarity ≥ 0.6) / max(20, both-known count).
 * Identical lexicons score exactly 1 whatever their size.
 */
export function intelligibility(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): number {
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length === keysB.length && keysA.every((k, i) => k === keysB[i] && a[k] === b[k])) return 1;
  let both = 0;
  let close = 0;
  for (const concept of CONCEPTS) {
    const wa = a[concept];
    const wb = b[concept];
    if (wa === undefined || wb === undefined) continue;
    both += 1;
    if (wordSimilarity(wa, wb) >= 0.6) close += 1;
  }
  return close / Math.max(20, both);
}

/** Concepts both people know that are still close enough to be understood. */
export function sharedWords(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): Array<{ concept: string; a: string; b: string }> {
  const out: Array<{ concept: string; a: string; b: string }> = [];
  for (const concept of CONCEPTS) {
    const wa = a[concept];
    const wb = b[concept];
    if (wa === undefined || wb === undefined) continue;
    if (wordSimilarity(wa, wb) >= 0.6) out.push({ concept, a: wa, b: wb });
  }
  return out;
}
