import { Rng } from '@qh/contracts';
import type { Phonology } from './phonology.js';
import { CONSONANT_POOL, makeWord } from './phonology.js';

const VOWEL_CHARS = new Set(['a', 'e', 'i', 'o', 'u']);

function isVowel(ch: string | undefined): boolean {
  return ch !== undefined && VOWEL_CHARS.has(ch);
}

/** Applies one of the six sound-change rules once (best effort, deterministic). */
export function applySoundRule(rule: number, word: string): string {
  switch (rule) {
    case 0: {
      // intervocalic voicing p→b, t→d, k→g
      const map: Record<string, string> = { p: 'b', t: 'd', k: 'g' };
      for (let i = 1; i < word.length - 1; i++) {
        const ch = word[i]!;
        if (map[ch] && isVowel(word[i - 1]) && isVowel(word[i + 1])) {
          return word.slice(0, i) + map[ch] + word.slice(i + 1);
        }
      }
      return word;
    }
    case 1: {
      // final vowel loss
      const last = word[word.length - 1];
      return isVowel(last) && word.length > 1 ? word.slice(0, -1) : word;
    }
    case 2: {
      // a→e
      const i = word.indexOf('a');
      return i < 0 ? word : word.slice(0, i) + 'e' + word.slice(i + 1);
    }
    case 3: {
      // k→ch before i/e
      const i = word.search(/k[ie]/);
      return i < 0 ? word : word.slice(0, i) + 'ch' + word.slice(i + 1);
    }
    case 4: {
      // cluster simplification
      for (const [from, to] of [['sh', 's'], ['ch', 'c'], ['th', 't']] as const) {
        const i = word.indexOf(from);
        if (i >= 0) return word.slice(0, i) + to + word.slice(i + from.length);
      }
      return word;
    }
    case 5: {
      // initial h loss
      return word.startsWith('h') ? word.slice(1) : word;
    }
    default:
      return word;
  }
}

const syllableCache = new Map<string, string[]>();
function syllablesOf(phon: Phonology): string[] {
  const cacheKey = `${phon.consonants.join(',')}|${phon.vowels.join(',')}`;
  let out = syllableCache.get(cacheKey);
  if (out) return out;
  out = [];
  for (const c of phon.consonants) {
    for (const v of phon.vowels) {
      out.push(c + v);
      for (const c2 of phon.consonants) out.push(c + v + c2);
    }
  }
  for (const v of phon.vowels) {
    out.push(v);
    for (const c of phon.consonants) out.push(v + c);
  }
  syllableCache.set(cacheKey, out);
  return out;
}

/** Drift must leave a word writable in the people's phonology (C-LEXICON). */
function parsesPhonology(phon: Phonology, word: string): boolean {
  if (word.length === 0) return false;
  const options = syllablesOf(phon);
  const seen = new Set<number>();
  const walk = (index: number, depth: number): boolean => {
    if (index === word.length) return true;
    if (depth >= 3) return false;
    const key = index * 4 + depth;
    if (seen.has(key)) return false;
    seen.add(key);
    for (const syl of options) {
      if (word.startsWith(syl, index) && walk(index + syl.length, depth + 1)) return true;
    }
    return false;
  };
  return walk(0, 0);
}

/** p .08 one sound rule, p .03 an irregular syllable swap (C-LEXICON drift). */
export function driftWord(phon: Phonology, word: string, rng: Rng): string {
  let out = word;
  if (rng.next() < 0.08) {
    const candidate = applySoundRule(rng.pick(phon.soundRules), out);
    out = parsesPhonology(phon, candidate) ? candidate : makeWord(phon, rng);
  }
  if (rng.next() < 0.03) {
    const sylLen = Math.min(3, Math.max(1, Math.ceil(out.length / 2)));
    const start = rng.int(0, Math.max(0, out.length - sylLen));
    const candidate = out.slice(0, start) + makeWord(phon, rng) + out.slice(start + sylLen);
    out = parsesPhonology(phon, candidate) ? candidate : makeWord(phon, rng);
  }
  return parsesPhonology(phon, out) ? out : makeWord(phon, rng);
}

export function copyWithDrift(
  phon: Phonology,
  lexicon: Readonly<Record<string, string>>,
  rng: Rng,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const concept of Object.keys(lexicon).sort()) out[concept] = driftWord(phon, lexicon[concept]!, rng);
  return out;
}

/** A fork re-draws her rules (at least two differ) and swaps consonants p .2. */
export function forkPhonology(parent: Phonology, rng: Rng): Phonology {
  let soundRules = [0, 1, 2, 3, 4, 5];
  for (let attempt = 0; attempt < 20; attempt++) {
    const drawn = rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3);
    const differ = drawn.filter((r) => !parent.soundRules.includes(r)).length;
    if (differ >= 2) {
      soundRules = drawn;
      break;
    }
  }
  const consonants = parent.consonants.map((c) =>
    rng.next() < 0.2 ? rng.pick(CONSONANT_POOL.filter((x) => x !== c)) : c,
  );
  return { consonants, vowels: [...parent.vowels], soundRules };
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const row = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) row[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return row[n]!;
}

/** 1 − lev / max(len); two empty strings are identical. */
export function wordSimilarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  if (max === 0) return 1;
  return 1 - levenshtein(a, b) / max;
}
