import { Rng, type Concept } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human } from '../humans/model.js';
import { ensurePhonology, makeWord, phonologyFor } from './phonology.js';

/** The lexicon key a speaker coins into: their household, or a personal one. */
export function householdKey(h: Human): string {
  return h.householdId !== null ? `h:${h.householdId}` : `p:${h.id}`;
}

/** Deterministic from (peopleId, concept, coinIndex), C-LEXICON. */
export function coinWord(worldSeed: number, peopleId: number, key: string, coinIndex: number): string {
  const phon = phonologyFor(worldSeed, peopleId);
  const rng = Rng.fromSeed(worldSeed >>> 0, `lexicon|${peopleId}|${key}|${coinIndex}`);
  return makeWord(phon, rng);
}

/** Three words of a people, for whoever has to find a name in their sounds. */
export function sampleWords(state: WorldState, peopleId: number, key: string): string[] {
  return [1, 2, 3].map((i) => coinWord(state.worldSeed, peopleId, `sample:${key}:${i}`, 1));
}

/**
 * The words a person can say: the household's shared lexicon, their own forms
 * (which drift at twelve), and any private (bond) words.
 */
export function lexOf(state: WorldState, h: Human): Record<string, string> {
  return {
    ...(state.householdLexicons[householdKey(h)] ?? {}),
    ...h.lexicon,
    ...h.privateWords,
  };
}

/**
 * Coins a concept into the speaker's household lexicon (C-LEXICON). Returns the
 * word, or the existing one when the household already has the concept.
 */
export function coinConcept(state: WorldState, h: Human, concept: string): string | null {
  const key = householdKey(h);
  const household = (state.householdLexicons[key] ??= {});
  const existing = household[concept] ?? h.lexicon[concept];
  if (existing) return existing;
  const index = (state.counters.coin = (state.counters.coin ?? 0) + 1);
  const word = coinWord(state.worldSeed, h.peopleId, concept, index);
  household[concept] = word;
  h.lexicon[concept] = word;
  emit(state, 'words.coined', { peopleId: h.peopleId, humanId: h.id, concept, word });
  return word;
}

/** A listener adopts a heard word after the second hearing, not the first. */
export function hearWord(state: WorldState, h: Human, concept: string, word: string): boolean {
  if (h.lexicon[concept] === word) return false;
  const rec = h.heardWords[concept];
  if (!rec || rec.word !== word) {
    h.heardWords[concept] = { word, count: 1 };
    return false;
  }
  rec.count += 1;
  if (rec.count < 2) return false;
  delete h.heardWords[concept];
  h.lexicon[concept] = word;
  const household = (state.householdLexicons[householdKey(h)] ??= {});
  household[concept] = word;
  return true;
}

/** The private word of a bond: coined on BOND, used only by the pair. */
export function coinBondWord(state: WorldState, a: Human, b: Human): string {
  const key = `BOND:${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`;
  const word = coinWord(state.worldSeed, a.peopleId, key, 1);
  a.privateWords[key] = word;
  b.privateWords[key] = word;
  return word;
}

export function bondKey(a: Human, b: Human): string {
  return `BOND:${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`;
}

/** Adults' most common form per concept becomes the people's lexicon (yearly). */
export function recomputePeopleLexicon(state: WorldState, peopleId: number): Record<string, string> {
  const adults = state.humans.filter((h) => h.alive && h.peopleId === peopleId && ageAdult(state, h));
  const pool = adults.length > 0 ? adults : state.humans.filter((h) => h.alive && h.peopleId === peopleId);
  const out: Record<string, string> = {};
  const concepts = new Set<string>();
  for (const h of pool) for (const c of Object.keys(h.lexicon)) concepts.add(c);
  for (const concept of [...concepts].sort()) {
    const counts = new Map<string, number>();
    for (const h of pool) {
      const w = h.lexicon[concept];
      if (w) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    let best: string | null = null;
    let bestCount = 0;
    for (const [word, count] of counts) {
      if (count > bestCount || (count === bestCount && best !== null && word < best)) {
        best = word;
        bestCount = count;
      }
    }
    if (best) out[concept] = best;
  }
  const people = state.people.find((p) => p.id === peopleId);
  if (people) people.lexicon = out;
  return out;
}

function ageAdult(state: WorldState, h: Human): boolean {
  return (state.tick - h.birthTick) / 17280 >= 16;
}

export { ensurePhonology };

/** P-TEMPLATES: the Eco scene coining priority. */
export const ECO_COIN_PRIORITY: readonly Concept[] = [
  'WATER', 'FOOD', 'HERE', 'FIRE', 'SUN', 'RAIN', 'TREE', 'RIVER', 'STONE', 'NIGHT',
  'DAY', 'COME', 'GO', 'GOOD', 'NO', 'YES', 'NAME', 'CHILD', 'MOTHER', 'FATHER',
];
