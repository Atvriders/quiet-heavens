import type { Rng } from '@qh/contracts';

/**
 * P5.9 Eco retelling (C-STORY): deterministic truncation plus a light
 * paraphrase that swaps *function words only*. Every swap has both sides in
 * STOPWORDS, so the content-word set — and therefore fidelity — is untouched:
 * fidelity falls only through truncation.
 */

/** The exact C-STORY STOPWORDS list (mirrors the sim's fidelity()). */
export const STOPWORDS: ReadonlySet<string> = new Set(
  'a an the and or but if then of to in on at by for with from as is are was were be been am i you he she it we they me him her us them my your his its our their this that these those there here not no yes do does did so very just will would can could shall should'.split(
    ' ',
  ),
);

/** Same content() as C-STORY: lowercase alnum words, stopwords out, one trim. */
export function contentWords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (!raw || STOPWORDS.has(raw)) continue;
    let word = raw;
    if (word.length > 4) {
      if (word.endsWith('ing')) word = word.slice(0, -3);
      else if (word.endsWith('ed')) word = word.slice(0, -2);
      else if (word.endsWith('s')) word = word.slice(0, -1);
    }
    if (word) out.add(word);
  }
  return out;
}

export interface RetellSwap {
  from: string;
  to: string;
}

/** Deterministic truncation: remove the word at floor(len * 0.618) until the budget. */
export function truncateToBudget(told: string, budget: number): string {
  const words = told.trim().split(/\s+/).filter(Boolean);
  while (words.length > budget) words.splice(Math.floor(words.length * 0.618), 1);
  return words.join(' ');
}

/**
 * Light paraphrase: each function-word occurrence is swapped, with probability
 * `chance`, for a synonym that is also a stopword. Word count and punctuation
 * are preserved; no content word is ever added or changed.
 */
export function paraphrase(text: string, swaps: readonly RetellSwap[], rng: Rng, chance = 0.4): string {
  if (swaps.length === 0) return text;
  const byFrom = new Map<string, string[]>();
  for (const s of swaps) {
    const from = s.from.toLowerCase();
    const to = s.to.toLowerCase();
    if (!STOPWORDS.has(from) || !STOPWORDS.has(to)) continue;
    const list = byFrom.get(from) ?? [];
    list.push(to);
    byFrom.set(from, list);
  }
  if (byFrom.size === 0) return text;
  const parts = text.split(/(\s+)/);
  for (let i = 0; i < parts.length; i += 2) {
    const token = parts[i]!;
    const m = token.match(/^([^A-Za-z0-9]*)([A-Za-z]+)([^A-Za-z0-9]*)$/);
    if (!m) continue;
    const [, pre, word, post] = m;
    const lower = word!.toLowerCase();
    const options = byFrom.get(lower);
    if (!options || options.length === 0) continue;
    if (rng.next() >= chance) continue;
    const to = rng.pick(options);
    const cased = word![0] === word![0]!.toUpperCase() && word === word!.toUpperCase() ? to.toUpperCase() : to;
    parts[i] = `${pre ?? ''}${cased}${post ?? ''}`;
  }
  return parts.join('');
}

/** Truncate to budget, then light paraphrase — fidelity falls only through truncation. */
export function retellText(told: string, budget: number, swaps: readonly RetellSwap[], rng: Rng): string {
  return paraphrase(truncateToBudget(told, budget), swaps, rng);
}
