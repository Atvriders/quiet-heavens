// LOCKED FILE (Quiet Heavens round 4, written by Claude). Copy it into the repo byte for byte.
// C-NLU-R4: what kind of message did the Creator send? Learned from written examples, offline, no AI.
//
// The old ordered patterns understood 40% of 1,659 varied player messages. This reader learns from
// eco/nlu/intent-examples.yaml and eco/nlu/word-groups.yaml when the server starts (about half a second),
// always in the same order, so the same files always give the same reader.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const INTENTS = [
  'apology', 'ask_prayer_or_tell_others', 'comfort', 'command', 'commandment', 'greeting', 'identity_claim',
  'life_question', 'origin_question', 'other_gods', 'praise_blessing', 'prophecy', 'rebuke_threat', 'revelation',
  'small_talk', 'test_of_faith', 'unclear',
] as const;
export type CreatorIntent = (typeof INTENTS)[number];

export interface IntentExample {
  text: string;
  intent: CreatorIntent;
}
export interface IntentReading {
  intent: CreatorIntent;
  /** 0..1; readings under UNSURE_BELOW are right less than half the time */
  confidence: number;
}
export interface IntentModel {
  read(text: string): IntentReading;
}
export type WordGroups = ReadonlyMap<string, readonly string[]>;

/** Below this confidence the listener does not pretend to have understood (see understandIntent). */
export const UNSURE_BELOW = 0.3;

const TRAINING = { passes: 20, rate: 0.3, decay: 0.001 } as const;

/** Contractions, chat spellings and old forms, so that "dont", "don't" and "do not" are the same words. */
const SPELLINGS: Array<[RegExp, string]> = [
  [/\bcan't\b/g, 'can not'], [/\bcannot\b/g, 'can not'], [/\bcant\b/g, 'can not'],
  [/\bwon't\b/g, 'will not'], [/\bwont\b/g, 'will not'], [/\bshan't\b/g, 'shall not'],
  [/\bain't\b/g, 'is not'], [/\blet's\b/g, 'let us'], [/n't\b/g, ' not'],
  [/\b(do|did|does|is|was|are|would|should|could|have|has)nt\b/g, '$1 not'],
  [/\bim\b/g, 'i am'], [/\bi'm\b/g, 'i am'], [/\bive\b/g, 'i have'],
  [/'re\b/g, ' are'], [/'ll\b/g, ' will'], [/'ve\b/g, ' have'], [/'d\b/g, ' would'],
  [/\b(it|that|there|here|what|who|where|how|he|she)'s\b/g, '$1 is'],
  [/\b(that|there|what|who|where)s\b/g, '$1 is'],
  [/\bur\b/g, 'you are'], [/\bu\b/g, 'you'], [/\br\b/g, 'are'], [/\by'all\b/g, 'you all'],
  [/\bgonna\b/g, 'going to'], [/\bwanna\b/g, 'want to'], [/\bpls\b/g, 'please'], [/\bplz\b/g, 'please'],
  [/\bthou\b/g, 'you'], [/\bthee\b/g, 'you'], [/\bye\b/g, 'you'], [/\bthy\b/g, 'your'],
  [/\bshalt\b/g, 'shall'], [/\bart\b/g, 'are'], [/\bhath\b/g, 'has'],
  [/\bcolor/g, 'colour'], [/\bfavorite\b/g, 'favourite'], [/\bneighbor/g, 'neighbour'],
  [/\bhonor/g, 'honour'], [/\bapologize\b/g, 'apologise'],
];

/** No message is longer than this (MESSAGE_MAX); whatever came after it would not be read. */
const READ_AT_MOST = 2000;

/** A word without the quotation marks around it. */
function bare(word: string): string {
  let from = 0;
  let to = word.length;
  while (from < to && word[from] === "'") from += 1;
  while (to > from && word[to - 1] === "'") to -= 1;
  return word.slice(from, to);
}

export function wordsOf(text: string): { words: string[]; asks: boolean; exclaims: boolean } {
  let t = text.slice(0, READ_AT_MOST).toLowerCase().replace(/[\u2018\u2019]/g, "'");
  for (const [from, to] of SPELLINGS) t = t.replace(from, to);
  const words = t.split(/[^a-z0-9']+/).map(bare).filter(Boolean);
  return { words, asks: t.includes('?'), exclaims: t.includes('!') };
}

export function stemOf(word: string): string {
  if (word.length > 4) return word.replace(/(ings|ing|ed|es|s|ly)$/, '');
  if (word.length > 3) return word.replace(/s$/, '');
  return word;
}

const SPEAKER = new Set(['i', 'my', 'me', 'mine', 'myself']);
const LISTENER = new Set(['you', 'your', 'yours']);

function lengthBand(n: number): string {
  if (n <= 1) return String(n);
  if (n <= 3) return '3';
  if (n <= 8) return '8';
  if (n <= 16) return '16';
  return 'long';
}

/** Everything the reader notices in one message, each at most once. */
export function signsOf(text: string, groups: WordGroups): string[] {
  const { words, asks, exclaims } = wordsOf(text);
  const n = words.length;
  const about = words.map((w) => groups.get(w) ?? groups.get(stemOf(w)) ?? []);
  const signs: string[] = [];
  for (const w of words) signs.push(`w:${w}`, `s:${stemOf(w)}`);
  for (let i = 0; i + 1 < n; i++) signs.push(`b:${words[i]} ${words[i + 1]}`);
  if (n > 0) signs.push(`1:${words[0]}`, `L:${words[n - 1]}`);
  if (n > 1) signs.push(`12:${words[0]} ${words[1]}`);
  signs.push(asks ? 'asks' : 'tells', `len:${lengthBand(n)}`);
  if (exclaims) signs.push('exclaims');
  about.forEach((gs, i) => {
    for (const g of gs) {
      signs.push(`g:${g}`);
      if (i === 0) signs.push(`1g:${g}`);
      if (i > 0) signs.push(`bg:${words[i - 1]} ${g}`);
      if (i + 1 < n) signs.push(`gb:${g} ${words[i + 1]}`);
    }
  });
  const who = (words.some((w) => SPEAKER.has(w)) ? 'I' : '') + (words.some((w) => LISTENER.has(w)) ? 'Y' : '');
  signs.push(`who:${who}`);
  for (const g of new Set(about.flat())) {
    signs.push(`who:${who} ${g}`);
    if (asks) signs.push(`asks:${g}`);
    if (n > 0) signs.push(`1w:${words[0]} ${g}`);
  }
  return [...new Set(signs)];
}

/** Softmax regression over the signs, trained one example at a time in a fixed order. */
export function trainIntentModel(examples: readonly IntentExample[], groups: WordGroups): IntentModel {
  const C = INTENTS.length;
  const index = new Map<string, number>();
  const rows = examples.map((e) =>
    signsOf(e.text, groups).map((s) => {
      let i = index.get(s);
      if (i === undefined) {
        i = index.size;
        index.set(s, i);
      }
      return i;
    }),
  );
  const answers = examples.map((e) => INTENTS.indexOf(e.intent));
  const weight = new Float64Array(index.size * C);
  const seen = new Float64Array(index.size * C).fill(1e-8);
  const bias = new Float64Array(C);
  const biasSeen = new Float64Array(C).fill(1e-8);
  const p = new Float64Array(C);

  const spread = (row: readonly number[]): number => {
    const scale = 1 / Math.sqrt(row.length || 1);
    p.set(bias);
    for (const j of row) for (let c = 0, q = j * C; c < C; c++, q++) p[c]! += weight[q]! * scale;
    let max = -Infinity;
    for (const v of p) if (v > max) max = v;
    let total = 0;
    for (let c = 0; c < C; c++) total += p[c] = Math.exp(p[c]! - max);
    for (let c = 0; c < C; c++) p[c]! /= total;
    return scale;
  };

  const N = rows.length;
  for (let pass = 0; pass < TRAINING.passes; pass++) {
    for (let k = 0; k < N; k++) {
      const i = (k * 7919 + pass * 31) % N;
      const row = rows[i]!;
      const scale = spread(row);
      p[answers[i]!]! -= 1;
      for (let c = 0; c < C; c++) {
        biasSeen[c]! += p[c]! * p[c]!;
        bias[c]! -= (TRAINING.rate * p[c]!) / Math.sqrt(biasSeen[c]!);
        p[c]! *= scale;
      }
      for (const j of row) {
        for (let c = 0, q = j * C; c < C; c++, q++) {
          const g = p[c]! + TRAINING.decay * weight[q]!;
          seen[q]! += g * g;
          weight[q]! -= (TRAINING.rate * g) / Math.sqrt(seen[q]!);
        }
      }
    }
  }

  return {
    read(text) {
      const row = signsOf(text, groups).map((s) => index.get(s)).filter((i): i is number => i !== undefined);
      spread(row);
      let best = 0;
      for (let c = 1; c < C; c++) if (p[c]! > p[best]!) best = c;
      return { intent: INTENTS[best]!, confidence: p[best]! };
    },
  };
}

function dataFile(name: string): string {
  // src/eco/nlu and dist/eco/nlu both sit three folders below the package; the image ships only dist.
  for (const at of [`../../../eco/nlu/${name}`, `./${name}`]) {
    const file = fileURLToPath(new URL(at, import.meta.url));
    if (existsSync(file)) return readFileSync(file, 'utf8');
  }
  throw new Error(`missing ${name} (C-NLU-R4: scripts/copy-corpus.mjs must copy packages/mind/eco/nlu)`);
}

export function loadWordGroups(): WordGroups {
  const groups = new Map<string, string[]>();
  for (const [name, words] of Object.entries(parse(dataFile('word-groups.yaml')) as Record<string, string>)) {
    for (const w of words.split(' ')) {
      const of = groups.get(w) ?? [];
      if (!of.includes(name)) of.push(name);
      groups.set(w, of);
    }
  }
  return groups;
}

export function loadIntentExamples(): IntentExample[] {
  const byIntent = parse(dataFile('intent-examples.yaml')) as Record<CreatorIntent, string[]>;
  // Deal the kinds out one at a time, so no kind is learned in one block.
  const lists = INTENTS.map((intent) => byIntent[intent].map((text) => ({ text, intent })));
  const longest = Math.max(...lists.map((l) => l.length));
  const out: IntentExample[] = [];
  for (let i = 0; i < longest; i++) for (const list of lists) if (list[i]) out.push(list[i]!);
  return out;
}

let cached: IntentModel | null = null;

/** The shipped reader. The first call trains it; the server makes that call while it starts. */
export function intentModel(): IntentModel {
  return (cached ??= trainIntentModel(loadIntentExamples(), loadWordGroups()));
}

/** What the listener takes the message to be. A doubtful reading is `unclear`: better to say so than to answer the wrong thing. */
export function understandIntent(text: string): CreatorIntent {
  if (!/[a-z0-9]/i.test(text)) return 'unclear';
  const { intent, confidence } = intentModel().read(text);
  return confidence < UNSURE_BELOW ? 'unclear' : intent;
}
