import { Rng } from '@qh/contracts';

const RULE = /#([a-z0-9_]+)#/g;

/**
 * Tracery-style expansion of `#rule#` inside a fragment, seeded by the
 * request's own RNG. Rules may reference other rules; a depth guard keeps a
 * bad corpus from looping.
 */
export function expandGrammar(text: string, rules: Record<string, string[]>, rng: Rng, depth = 0): string {
  if (depth > 4 || !text.includes('#')) return text;
  const out = text.replace(RULE, (all, name: string) => {
    const options = rules[name];
    if (!options || options.length === 0) return all;
    return expandGrammar(rng.pick(options), rules, rng, depth + 1);
  });
  return out;
}

/** All slot names a fragment uses, e.g. `{name}` → "name". */
export function slotsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{([a-z_]+)\}/g)) out.push(m[1]!);
  return out;
}

/** Replaces `{slot}`; returns null when a slot is unknown (fragment ineligible). */
export function fillSlots(text: string, slots: Record<string, string>): string | null {
  let missing = false;
  const out = text.replace(/\{([a-z_]+)\}/g, (_all, name: string) => {
    const value = slots[name];
    if (value === undefined || value === '') {
      missing = true;
      return '';
    }
    return value;
  });
  return missing ? null : out;
}
