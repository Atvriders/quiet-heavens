import { Rng } from '@qh/contracts';
import type { RecentLines } from './recent.js';
import type { EcoFragment } from './types.js';

/** How well a fragment's `when` conditions match the view (C-ECO step 2). */
export function matches(when: EcoFragment['when'], features: Record<string, string | number | boolean>): boolean {
  for (const key in when) {
    const expected = when[key];
    const actual = features[key];
    if (actual === undefined) return false;
    if (Array.isArray(expected)) {
      const wanted = String(actual);
      let found = false;
      for (let i = 0; i < expected.length; i++) if (String(expected[i]) === wanted) { found = true; break; }
      if (!found) return false;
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

/** C-ECO-R4 §5: x0.1 when someone of the speaker's people used it in the last 30 days. */
export function freshness(fragment: EcoFragment, recent: RecentLines): number {
  return recent.people(fragment.id) ? 0.1 : 1;
}

export function scoreFragment(
  fragment: EcoFragment,
  features: Record<string, string | number | boolean>,
  recent: RecentLines,
  alreadyMatched = false,
): number | null {
  if (!alreadyMatched && !matches(fragment.when, features)) return null;
  return (fragment.weight || 1) * specificity(fragment.when) * freshness(fragment, recent);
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
