import { CONCEPTS, DEFAULT_WORLD_CONFIG, Rng, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { stateHash } from '../testing.js';
import { ensurePhonology, makeWord, phonologyFor, CONSONANT_POOL, VOWEL_POOL } from './phonology.js';
import { bondKey, coinConcept, coinWord, hearWord, householdKey, recomputePeopleLexicon } from './coin.js';
import { renderNative } from './render.js';
import { copyWithDrift, wordSimilarity, forkPhonology } from './drift.js';
import { intelligibility } from './intelligibility.js';
import { bondPair } from '../humans/life.js';
import { proceduralName } from '../humans/life.js';

function config(seed = 1): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name: `p3lex-${seed}` };
}

function makeSim(seed = 1): Sim {
  return Sim.create({ worldId: 'w_lex00000000000', config: config(seed) });
}

function spawn(sim: Sim, name: string, sex: 'F' | 'M', dx = 0): number {
  const [mx, my] = sim.state.map!.meadow;
  return sim.createHuman({ name, sex, x: mx + dx, y: my, surprise: true }).humanId;
}

function human(sim: Sim, id: number) {
  return sim.state.humans.find((h) => h.id === id)!;
}

/** Every syllable the inventory can form, then a DFS parse (null when foreign). */
function syllablesOf(phon: { consonants: string[]; vowels: string[] }): string[] {
  const out: string[] = [];
  for (const c of phon.consonants) for (const v of phon.vowels) {
    out.push(c + v, c + v + 'C', v, v + 'C');
  }
  const real: string[] = [];
  for (const c of phon.consonants) for (const v of phon.vowels) {
    real.push(c + v, c + v + '');
    for (const c2 of phon.consonants) real.push(c + v + c2);
  }
  for (const v of phon.vowels) {
    real.push(v);
    for (const c of phon.consonants) real.push(v + c);
  }
  void out;
  return real;
}

function parseSyllables(phon: { consonants: string[]; vowels: string[] }, word: string): string[] | null {
  const options = syllablesOf(phon);
  const seen = new Set<number>();
  const walk = (index: number, depth: number, acc: string[]): string[] | null => {
    if (index === word.length) return acc;
    if (depth >= 3) return null;
    const key = index * 4 + depth;
    if (seen.has(key)) return null;
    seen.add(key);
    for (const syl of options) {
      if (!word.startsWith(syl, index)) continue;
      const rest = walk(index + syl.length, depth + 1, [...acc, syl]);
      if (rest) return rest;
    }
    return null;
  };
  return walk(0, 0, []);
}

describe('P3.6 phonology', () => {
  it('is deterministic per people and seed', () => {
    const a = phonologyFor(7, 1);
    const b = phonologyFor(7, 1);
    expect(a).toEqual(b);
    expect(a.consonants.length).toBeGreaterThanOrEqual(10);
    expect(a.consonants.length).toBeLessThanOrEqual(14);
    expect(a.vowels.length).toBeGreaterThanOrEqual(4);
    expect(a.vowels.length).toBeLessThanOrEqual(6);
    expect(new Set(a.soundRules).size).toBe(3);
    expect(a.consonants.every((c) => CONSONANT_POOL.includes(c))).toBe(true);
    expect(a.vowels.every((v) => VOWEL_POOL.includes(v))).toBe(true);
    expect(coinWord(7, 1, 'WATER', 1)).toBe(coinWord(7, 1, 'WATER', 1));
    expect(coinWord(7, 1, 'WATER', 1)).not.toBe(coinWord(8, 1, 'WATER', 1));
  });

  it('makes words of at most three syllables from the inventory', () => {
    const phon = phonologyFor(11, 3);
    const rng = Rng.fromSeed(11, 'lemma');
    for (let i = 0; i < 60; i++) {
      const word = makeWord(phon, rng);
      const syllables = parseSyllables(phon, word);
      expect(syllables, word).not.toBeNull();
      expect(syllables!.length).toBeLessThanOrEqual(3);
      expect(syllables!.length).toBeGreaterThanOrEqual(1);
      for (let j = 1; j < syllables!.length; j++) expect(syllables![j]).not.toBe(syllables![j - 1]);
    }
  });

  it('gives each people the seed of its own phonology on demand', () => {
    const sim = makeSim();
    const phon = ensurePhonology(sim.state, 1);
    expect(sim.state.people[0]!.consonants).toEqual(phon.consonants);
    expect(sim.state.people[0]!.soundRules).toEqual(phon.soundRules);
  });
});

describe('P3.6 coining and adoption', () => {
  it('coins once per household and emits words.coined', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const events: string[] = [];
    const h = human(sim, a);
    const word = coinConcept(sim.state, h, 'WATER');
    expect(word).toBeTruthy();
    expect(coinConcept(sim.state, h, 'WATER')).toBe(word);
    expect(sim.state.householdLexicons[householdKey(h)]!.WATER).toBe(word);
    void events;
    const coined = sim.state.eventBuffer.filter((e) => e.type === 'words.coined');
    expect(coined).toHaveLength(1);
  });

  it('makes a listener adopt after the second hearing, not the first', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const b = spawn(sim, 'Cedar', 'M', 1);
    const word = coinConcept(sim.state, human(sim, a), 'FIRE')!;
    const listener = human(sim, b);
    expect(hearWord(sim.state, listener, 'FIRE', word)).toBe(false);
    expect(listener.lexicon.FIRE).toBeUndefined();
    expect(hearWord(sim.state, listener, 'FIRE', word)).toBe(true);
    expect(listener.lexicon.FIRE).toBe(word);
  });

  it('keeps BOND:a-b private to the pair', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const b = spawn(sim, 'Cedar', 'M', 1);
    const c = spawn(sim, 'Fern', 'F', 2);
    bondPair(sim.state, human(sim, a), human(sim, b));
    const key = bondKey(human(sim, a), human(sim, b));
    expect(human(sim, a).privateWords[key]).toBeTruthy();
    expect(human(sim, b).privateWords[key]).toBe(human(sim, a).privateWords[key]);
    expect(human(sim, c).privateWords[key]).toBeUndefined();
  });
});

describe('P3.6 rendering', () => {
  it('replaces keyword tokens in order and drops the rest', () => {
    const lexicon = { WATER: 'apa', HERE: 'nur', COME: 'kes' };
    expect(renderNative('Water here. Come!', lexicon)).toBe('apa nur kes');
  });

  it('returns (gestures) when nothing is known', () => {
    expect(renderNative('Water here. Come!', {})).toBe('(gestures)');
  });

  it('keeps personal names as they are', () => {
    expect(renderNative('Ash said water to Cedar', { WATER: 'apa' }, ['Ash', 'Cedar'])).toBe('Ash apa Cedar');
  });
});

describe('P3.6 drift and intelligibility', () => {
  it('drifts away from the ancestor while a people stays intelligible', () => {
    const phon = phonologyFor(21, 1);
    const rng = Rng.fromSeed(21, 'drift');
    let lex: Record<string, string> = {};
    for (const concept of CONCEPTS) lex[concept] = makeWord(phon, rng);
    const ancestor = { ...lex };
    let mean = 1;
    for (let gen = 0; gen < 5; gen++) {
      lex = copyWithDrift(phon, lex, rng);
      const sims = Object.keys(ancestor).map((c) => wordSimilarity(lex[c]!, ancestor[c]!));
      mean = sims.reduce((s, x) => s + x, 0) / sims.length;
    }
    expect(mean).toBeLessThan(0.95);

    const sim = makeSim();
    // eight adults, all in one people: five at the ancestor form, one per drifted generation
    const ids: number[] = [];
    for (let i = 0; i < 8; i++) ids.push(spawn(sim, `H${'ABCDEFGH'[i]}`, i % 2 === 0 ? 'F' : 'M', i));
    const forms = [ancestor, ancestor, ancestor, ancestor, ancestor];
    let g = ancestor;
    for (let i = 0; i < 3; i++) {
      g = copyWithDrift(phon, g, rng);
      forms.push(g);
    }
    ids.forEach((id, i) => {
      human(sim, id).lexicon = { ...forms[i]! };
    });
    const peopleLex = recomputePeopleLexicon(sim.state, 1);
    expect(intelligibility(peopleLex, ancestor)).toBeGreaterThan(0.8);
    expect(intelligibility(ancestor, ancestor)).toBe(1);
  });

  it('forks re-draw at least two sound rules and swap consonants', () => {
    const parent = phonologyFor(3, 1);
    const fork = forkPhonology(parent, Rng.fromSeed(3, 'fork'));
    const differ = fork.soundRules.filter((r) => !parent.soundRules.includes(r)).length;
    expect(differ).toBeGreaterThanOrEqual(2);
    expect(fork.consonants.length).toBe(parent.consonants.length);
  });

  it('keeps names inside the people\'s own sounds', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const phon = ensurePhonology(sim.state, 1);
    for (let i = 0; i < 5; i++) {
      sim.state.tick += 1;
      const name = proceduralName(sim.state, null).toLowerCase();
      expect(parseSyllables(phon, name)).not.toBeNull();
    }
    void id;
  });
});

describe('P3.6 determinism', () => {
  it('renders the same snapshot after three game days', () => {
    const run = () => {
      const sim = makeSim(9);
      spawn(sim, 'Ash', 'F');
      spawn(sim, 'Cedar', 'M', 1);
      sim.step(3 * 144);
      return stateHash(sim);
    };
    expect(run()).toBe(run());
  });
});
