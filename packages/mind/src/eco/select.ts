import { Rng } from '@qh/contracts';
import type { EcoFragment } from './types.js';

/** How well a fragment's `when` conditions match the view (C-ECO step 2). */
export function matches(when: EcoFragment['when'], features: Record<string, string | number | boolean>): boolean {
  for (const [key, expected] of Object.entries(when)) {
    const actual = features[key];
    if (actual === undefined) return false;
    if (Array.isArray(expected)) {
      if (!expected.some((v) => String(v) === String(actual))) return false;
    } else if (String(expected) !== String(actual)) {
      return false;
    }
  }
  return true;
}

export function specificity(when: EcoFragment['when']): number {
  const conditions = Object.keys(when).length;
  return Math.pow(1.5, Math.max(0, conditions - 1));
}

/** C-ECO-R3 §5b: ×0.1 if this person OR anyone of their people used it in the last 30 days. */
export function freshness(fragment: EcoFragment, recentFragments: readonly string[]): number {
  const recent = new Set(recentFragments);
  if (recent.has(`p:${fragment.id}`)) return 0.1;
  if (recent.has(`people:${fragment.id}`)) return 0.1;
  return 1;
}

export function scoreFragment(
  fragment: EcoFragment,
  features: Record<string, string | number | boolean>,
  recentFragments: readonly string[],
): number | null {
  if (!matches(fragment.when, features)) return null;
  return (fragment.weight || 1) * specificity(fragment.when) * freshness(fragment, recentFragments);
}

/** A weighted pick among eligible candidates, on the request's own RNG. */
export function select<T>(
  candidates: T[],
  weightOf: (c: T) => number,
  rng: Rng,
): T | null {
  if (candidates.length === 0) return null;
  const weights = candidates.map((c) => Math.max(0.0001, weightOf(c)));
  return rng.weighted(candidates, weights);
}
