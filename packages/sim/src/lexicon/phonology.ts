import { Rng, fitsAsName } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/** C-LEXICON phonology: 10–14 consonants, 4–6 vowels, 3 sound-change rules. */
export interface Phonology {
  consonants: string[];
  vowels: string[];
  soundRules: number[];
}

export const CONSONANT_POOL = ['p', 't', 'k', 'b', 'd', 'g', 'm', 'n', 's', 'h', 'l', 'r', 'w', 'y', 'v', 'z', 'sh', 'ch', 'th'];
export const VOWEL_POOL = ['a', 'e', 'i', 'o', 'u', 'ai', 'ou', 'ae'];

/** 0 voicing, 1 final vowel loss, 2 a→e, 3 k→ch before i/e, 4 cluster simplification, 5 initial h loss. */
export const SOUND_RULES = [
  'intervocalic voicing',
  'final vowel loss',
  'a→e',
  'k→ch before i/e',
  'cluster simplification',
  'initial h loss',
] as const;

export function phonologyFor(seed: number, peopleId: number): Phonology {
  const rng = Rng.fromSeed(seed >>> 0, `lexicon|people:${peopleId}`);
  const consonants = rng.shuffle([...CONSONANT_POOL]).slice(0, rng.int(10, 14));
  const vowels = rng.shuffle([...VOWEL_POOL]).slice(0, rng.int(4, 6));
  const rules = rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3);
  return { consonants, vowels, soundRules: rules };
}

/** Fills and caches the people's phonology (seeded by `people:<id>`). */
export function ensurePhonology(state: WorldState, peopleId: number): Phonology {
  const people = state.people.find((p) => p.id === peopleId);
  if (people && people.consonants.length > 0 && people.vowels.length > 0 && people.soundRules.length === 3) {
    return { consonants: people.consonants, vowels: people.vowels, soundRules: people.soundRules };
  }
  const phon = phonologyFor(state.worldSeed, peopleId);
  if (people) {
    people.consonants = phon.consonants;
    people.vowels = phon.vowels;
    people.soundRules = phon.soundRules;
  }
  return phon;
}

const PATTERNS: Array<{ kind: 'CV' | 'CVC' | 'V' | 'VC'; w: number }> = [
  { kind: 'CV', w: 0.5 },
  { kind: 'CVC', w: 0.3 },
  { kind: 'V', w: 0.1 },
  { kind: 'VC', w: 0.1 },
];

function syllable(phon: Phonology, rng: Rng): string {
  const pattern = rng.weighted(PATTERNS, PATTERNS.map((p) => p.w)).kind;
  const c = () => rng.pick(phon.consonants);
  const v = () => rng.pick(phon.vowels);
  switch (pattern) {
    case 'CV':
      return c() + v();
    case 'CVC':
      return c() + v() + c();
    case 'V':
      return v();
    case 'VC':
      return v() + c();
  }
}

/** One word from the people's inventory: 1–3 syllables, no repeated neighbour. */
export function makeWord(phon: Phonology, rng: Rng): string {
  const length = rng.weighted([1, 2, 3], [0.3, 0.5, 0.2]);
  const out: string[] = [];
  for (let i = 0; i < length; i++) {
    let syl = syllable(phon, rng);
    let guard = 0;
    while (i > 0 && syl === out[i - 1] && guard < 8) {
      syl = syllable(phon, rng);
      guard += 1;
    }
    out.push(syl);
  }
  return out.join('');
}

/** A word of theirs that can be a name, with a capital letter. */
export function makeName(phon: Phonology, rng: Rng): string {
  let word = makeWord(phon, rng);
  // Another try takes its numbers from a copy, so that a refused name changes nothing else in the world.
  const again = new Rng([...rng.s] as [number, number, number, number]);
  for (let i = 0; i < 40 && !fitsAsName(word); i++) word = makeWord(phon, again);
  return word.charAt(0).toUpperCase() + word.slice(1);
}
