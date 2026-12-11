import { Rng } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ensurePhonology, makeWord } from './phonology.js';
import { copyWithDrift } from './drift.js';

/** The mother's lexicon, copied with drift at age twelve (C-LEXICON). */
export function learnLexiconAtTwelve(state: WorldState, h: Human): void {
  h.lexiconLearned = true;
  const household = state.households.find((hh) => hh.id === h.householdId);
  const sources = state.humans.filter(
    (o) => o.alive && o.id !== h.id && (household ? o.householdId === household.id : o.id === h.carerId),
  );
  const pool = sources.length > 0 ? sources : state.humans.filter((o) => o.alive && o.id !== h.id && o.peopleId === h.peopleId);
  if (pool.length === 0) return;
  // the household's most common form per concept becomes the child's source
  const concepts = new Set<string>();
  for (const o of pool) for (const c of Object.keys(o.lexicon)) concepts.add(c);
  const source: Record<string, string> = {};
  for (const concept of [...concepts].sort()) {
    const counts = new Map<string, number>();
    for (const o of pool) {
      const w = o.lexicon[concept];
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
    if (best) source[concept] = best;
  }
  const rng = Rng.fromSeed(state.worldSeed >>> 0, `lexicon|learn|${h.id}`);
  const phon = ensurePhonology(state, h.peopleId);
  h.lexicon = copyWithDrift(phon, source, rng);
}

/**
 * The procedural name of C-LIFE: a word from the people's own phonology, with
 * the family's name kept (replaces the P2.6 stub).
 */
export function proceduralNameFor(state: WorldState, surnameOf: Human | null): string {
  const peopleId = surnameOf?.peopleId ?? state.people[0]?.id ?? 1;
  const phon = ensurePhonology(state, peopleId);
  const rng = Rng.fromSeed(state.worldSeed >>> 0, `lexicon|name|${state.tick}|${state.counters.human ?? 0}`);
  const word = makeWord(phon, rng);
  const first = word.charAt(0).toUpperCase() + word.slice(1);
  const family = surnameOf ? surnameOf.name.split(' ')[1] : undefined;
  return family ? `${first} ${family}` : first;
}
