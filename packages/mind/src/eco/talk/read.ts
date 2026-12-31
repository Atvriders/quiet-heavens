import type { Facet, PersonKnown, TalkFacts, TalkState } from '@qh/contracts';
import { TICKS_PER_DAY, namesIn, turnedRound } from '@qh/contracts';
import { base, facetOf, shapeOf, tokensOf, type Form, type Shaped } from './tokens.js';
import { wordsOf } from '../nlu/intent.js';
import { tidy, type Spelling } from './tidy.js';
import type { TalkData, Understood, Way } from './types.js';
import { choiceIn, comparativeIn, superlativeIn } from './picks.js';
import { introduced, moodIn, nameIn, sumIn, traitIn } from './words.js';

/**
 * C-MATTERS: what the voice means. A sentence is compared with the ways to ask that are written down (ways/*.txt), and it
 * is taken apart: which matter do its words point to, and which side of it does its form ask for. A short "Why?" asks for
 * another side of what they talked about last.
 */

/** Words that carry no matter of their own: a sentence of nothing else is about what was said before. */
const LIGHT = new Set(
  (`a an the this that these those it its he she they them him her his their we us you your i me my mine who whom whose what which where when why how come
  do be have can could will would shall should may might must not no yes and or but so if then there here to of in on at for from with by about into out up down off over
  some any all much many more most few little lot very really too also just still even ever never always again else other one two thing time way kind sort long ago
  happen feel like love enjoy say tell think know mean go get make let want see seem really good bad nice fun hard easy sure true right wrong okay ok well now today
  together alone same part name <x> as than because after before since until while exactly please people anything something nothing everything everyone anyone someone happy sad afraid`)
    .split(/\s+/).map(base),
);
/** Words of orders, as people give them. */
const VERBS = new Set(
  (`go come build make bring get give take tell say talk speak ask help stop start try look watch listen wait stay leave move run walk climb swim jump dance sing play pray worship
  sacrifice offer kneel bow follow obey fight kill attack steal burn break destroy hunt fish gather collect pick chop cook eat drink sleep rest plant sow harvest write read draw carve teach learn
  show hide count remember forget marry kiss hug forgive protect defend heal feed share find search explore dig cut light clean smile laugh be do warm repair mend fix catch fetch keep put visit
  spread preach thank apologise apologize comfort call name choose hold lead bury mourn celebrate relax calm hurry care look_after check save prepare store cross travel return`)
    .split(/\s+/).map(base),
);
const NO_VERB = /^(?:what|who|where|when|why|how|which|i|you|we|it|he|she|they|the|an?|this|that|if|and|so|no|not|all|more|my|your)$/;
const POLITE = /^(?:(?:please|now|then|just|always|never|(?:i (?:want|need|command|order|ask|beg|tell|would like|wish)(?: for)? you to)|you (?:should|must|have to|need to|ought to|could|can|shall|will)|(?:can|could|would|will) you(?: please)?|try to|go and|go(?= (?:get|find|fetch|look|catch|gather|collect|bring|build|make|help|see|talk|tell|sleep|eat|drink|hunt|fish|pick|cut|pray|play|visit|check|ask|feed|dig|plant|explore|climb|swim|rest|sit)\b)|let us|do not|stop) )+/;

export const NAMESPACE = (matter: string): string => matter.split('.')[0]!;
/** What a sentence is likelier to be about, by whom it speaks of. */
const LIKELY: Record<Shaped['subject'], Record<string, number>> = {
  you: { self: 1.2, day: 1.2, work: 1.15, event: 1.1, voice: 0.8, person: 0.5, you: 0.3, claim: 0.6 },
  '': { world: 1.2, big: 1.15, village: 1.15, event: 1.05, self: 0.8, voice: 0.7, person: 0.4, you: 0.3 },
  i: { voice: 1.25, you: 1.25, self: 0.6, world: 0.9, person: 0.4 },
  x: { person: 1.35, event: 1.1, claim: 1.1, self: 0.6, village: 0.8, voice: 0.6, you: 0.3 },
};

interface Known {
  way: Way;
  /** how much its words, its pairs of words and its form weigh together */
  weight: number;
  form: Form;
  subject: Shaped['subject'];
  time: Shaped['time'];
  asks: boolean;
}
export interface Index {
  ways: Known[];
  /** a word or a pair of words -> the ways that have it */
  by: Map<string, number[]>;
  /** what a word or a pair of words tells about a sentence: the rarer, the more */
  weigh(feature: string): number;
  /** a word -> the matters it points to, and how strongly */
  words: Map<string, Array<{ matter: string; weight: number }>>;
  /** phrases of two words and more, longest first */
  phrases: Array<{ tokens: string[]; matter: string; weight: number }>;
  /** the first words of everything they can be asked to do */
  verbs: Set<string>;
  /** a word that players use when they ask something, so that it is only a name when it is written like one */
  isWord(word: string): boolean;
  spelling: Spelling;
}

/** Found by leaving each written way out and reading it from the others (see tools/reader.mjs in the kit). */
const FORM_WEIGHT = 2;
const SUBJECT_WEIGHT = 1.5;
const TIME_WEIGHT = 0.8;
const PAIR_WEIGHT = 0.26;
const LIGHT_WEIGHT = 0.3;
const NAMED_WEIGHT = 3;
/** The second and third way of the same matter count, too, and so do the words that point to it. */
const NEXT_WAY = 0.25;
const POINTED = 0.26;
const POINTED_MOST = 1.65;
const FORM_FACET = 0.16;
/** People stay with what they talk about: the village after the village. */
const THREAD = 0.07;
/** As good as the written way itself; near enough to be sure; and so near to each other that either can be meant. */
const EXACT = 0.86;
const SURE = 0.6;
const TIE = 0.04;
/** "how much is it" and "what is it" are nearer to each other than "why is it" to either. */
const NEAR_FORMS: ReadonlyArray<ReadonlySet<Form>> = [new Set<Form>(['what', 'about', 'more']), new Set<Form>(['yesno', 'about', 'if']), new Set<Form>(['tells', 'order']), new Set<Form>(['how', 'much'])];

const tokensFor = (line: string, data: TalkData): string[] => tokensOf(line.replaceAll('<x>', 'xperson').replaceAll('<place>', 'xplace'), data.same).map((t) => (t === 'xperson' ? '<x>' : t));
/** The words of a sentence and each pair of neighbours: "you think of people" is not "people think of you". */
function featuresOf(tokens: readonly string[]): string[] {
  const row = ['^', ...tokens, '$'];
  return [...new Set([...tokens, ...row.slice(1).map((t, i) => `${row[i]}_${t}`)])];
}

/** A written way as the reader sees it: its form, whom it is about, and its words with each pair of neighbours. */
export interface Seen extends Pick<Shaped, 'form' | 'subject' | 'time' | 'asks'> {
  words: string[];
  features: string[];
}
export function seen(way: string, data: TalkData): Seen {
  const { words, form, subject, time, asks } = shapeOf(relatives(way).replaceAll('<place>', 'xplace'));
  return { words, form, subject, time, asks, features: featuresOf(tokensFor(words.join(' '), data)) };
}

/** Reads all written ways, one with each step, so that the server can do other things in between. */
export function* indexing(data: TalkData): Generator<void, Index> {
  const ways: Known[] = [];
  /** the matters whose ways have a word: one that belongs to a single matter tells most */
  const matters = new Map<string, Set<string>>();
  const verbs = new Set(VERBS);
  const everyday = new Map<string, number>();
  const by = new Map<string, number[]>();
  for (const way of data.ways) {
    for (const w of way.text.toLowerCase().match(/[a-z']+/g) ?? []) everyday.set(w, (everyday.get(w) ?? 0) + 1);
    const m = data.matters.get(way.matter);
    if (!m || m.todo) continue;
    const { features, words, form, subject, time, asks } = seen(way.text, data);
    for (const f of features) {
      const list = by.get(f);
      if (list) list.push(ways.length); else by.set(f, [ways.length]);
      const its = matters.get(f);
      if (its) its.add(way.matter); else matters.set(f, new Set([way.matter]));
    }
    ways.push({ way, weight: FORM_WEIGHT + SUBJECT_WEIGHT + TIME_WEIGHT, form, subject, time, asks });
    if (NAMESPACE(way.matter) === 'ask' && !asks) {
      const first = words.join(' ').replace(POLITE, '').split(' ')[0];
      if (first && first !== '<x>' && !NO_VERB.test(first)) verbs.add(base(first));
    }
    yield;
  }
  const n = new Set(ways.map((w) => w.way.matter)).size || 1;
  const weigh = (f: string): number => {
    if (f === '<x>') return NAMED_WEIGHT;
    const rare = Math.log(1 + n / (matters.get(f)?.size ?? 0.6));
    return f.length > 1 && f.includes('_') ? rare * PAIR_WEIGHT : LIGHT.has(f) ? rare * LIGHT_WEIGHT : rare;
  };
  let done = 0;
  for (const [f, list] of by) {
    const v = weigh(f);
    for (const i of list) ways[i]!.weight += v;
    if (++done % 500 === 0) yield;
  }
  const words: Index['words'] = new Map();
  const phrases: Index['phrases'] = [];
  for (const m of data.matters.values()) {
    if (m.todo) continue;
    for (const [list, weight] of [[m.words, 1], [m.weak, 0.45]] as const) {
      for (const w of list) {
        const tokens = tokensOf(w.replaceAll('_', ' '), data.same);
        if (tokens.length > 1) phrases.push({ tokens, matter: m.id, weight: weight + 0.35 * (tokens.length - 1) });
        else if (tokens[0]) words.set(tokens[0], [...(words.get(tokens[0]) ?? []), { matter: m.id, weight }]);
      }
    }
  }
  phrases.sort((a, b) => b.tokens.length - a.tokens.length);
  const strange = (w: string): boolean => data.strange.has(w) || data.strange.has(w.replace(/s$/, ''));
  return { ways, by, weigh, words, phrases, verbs, isWord: (w) => everyday.has(w), spelling: { words: everyday, known: (w) => data.known.has(w) || strange(w) || data.same.has(w) } };
}
export function indexOf(data: TalkData): Index {
  const steps = indexing(data);
  for (;;) { const step = steps.next(); if (step.done) return step.value; }
}

/** A message as it would be written with care; whatever has a name of its own is left as it is. */
export function tidied(message: string, talk: TalkFacts, own: string, index: Index): string {
  const names = new Set([own, ...talk.people.map((p) => p.name), ...talk.world.places.map((p) => p.name), talk.state?.name ?? ''].flatMap((n) => n.toLowerCase().split(/[^\p{L}]+/u)).filter(Boolean));
  return tidy(message, index.spelling, names);
}

/** A matter a sentence can be about. */
export interface Guess {
  matter: string;
  facet: Facet;
  /** how near the nearest written way is, 0 to 1 */
  near: number;
  /** how strongly its words point to it */
  pointed: number;
  /** all of it together */
  score: number;
}

export interface Rules {
  way(w: Pick<Known, 'way' | 'asks'>): boolean;
  matter(id: string): boolean;
}

/** Which matters the words of a sentence point to, the best first. */
export function byWords(shaped: Shaped, tokens: readonly string[], index: Index, allowed: (matter: string) => boolean): Array<{ matter: string; weight: number }> {
  const found = new Map<string, number>();
  const add = (matter: string, weight: number): void => {
    if (allowed(matter)) found.set(matter, (found.get(matter) ?? 0) + weight * (LIKELY[shaped.subject][NAMESPACE(matter)] ?? 1));
  };
  const line = ` ${tokens.join(' ')} `;
  for (const p of index.phrases) if (line.includes(` ${p.tokens.join(' ')} `)) add(p.matter, p.weight);
  for (const t of new Set(tokens)) {
    const list = index.words.get(t) ?? [];
    for (const { matter, weight } of list) add(matter, weight / Math.sqrt(list.length));
  }
  return [...found].map(([matter, weight]) => ({ matter, weight })).sort((a, b) => b.weight - a.weight || a.matter.localeCompare(b.matter));
}

/** With tens of thousands of ways, only those that share one of the rarer words or pairs are worth a closer look. */
const LOOK_AT = 4000;
const ENOUGH = 200;
/** What a sentence has in common with each way that comes near it, by the weight of the words. */
function waysNear(mine: ReadonlyMap<string, number>, index: Index): Map<number, number> {
  const lists = [...mine].map(([f, v]) => ({ v, ways: index.by.get(f) ?? [] })).sort((a, b) => a.ways.length - b.ways.length);
  const shared = new Map<number, number>();
  for (const { v, ways } of lists) {
    const open = shared.size < ENOUGH || shared.size + ways.length <= LOOK_AT;
    for (const i of ways) {
      const sum = shared.get(i);
      if (sum !== undefined || open) shared.set(i, (sum ?? 0) + v);
    }
  }
  return shared;
}

/** How near a sentence is to a written way, 0 to 1: the words they share (`v`), their form, whom they are about, and when. */
function nearness(w: Known, v: number, is: Pick<Shaped, 'form' | 'subject' | 'time'>, total: number): number {
  const form = w.form === is.form ? FORM_WEIGHT : NEAR_FORMS.some((s) => s.has(w.form) && s.has(is.form)) ? FORM_WEIGHT * 0.45 : 0;
  return (2 * (v + form + (w.subject === is.subject ? SUBJECT_WEIGHT : 0) + (w.time === is.time ? TIME_WEIGHT : 0))) / (total + w.weight);
}

/** The written ways that come nearest to a new one, for whoever writes them. */
export function nearestWays(is: Seen, index: Index, limit = 8): Array<{ way: Way; sim: number }> {
  const mine = new Map(is.features.map((f) => [f, index.weigh(f)]));
  const total = [...mine.values()].reduce((s, v) => s + v, FORM_WEIGHT + SUBJECT_WEIGHT + TIME_WEIGHT);
  return [...waysNear(mine, index)].map(([i, v]) => ({ way: index.ways[i]!.way, sim: nearness(index.ways[i]!, v, is, total) })).sort((a, b) => b.sim - a.sim).slice(0, limit);
}
/** Puts one more way into the index while it is in use; its weights are those of when the index was made. */
export function addWay(way: Way, is: Seen, index: Index): void {
  const at = index.ways.length;
  const { form, subject, time, asks } = is;
  index.ways.push({ way, weight: is.features.reduce((s, f) => s + index.weigh(f), FORM_WEIGHT + SUBJECT_WEIGHT + TIME_WEIGHT), form, subject, time, asks });
  for (const f of is.features) { const list = index.by.get(f); if (list) list.push(at); else index.by.set(f, [at]); }
}

/** Everything a sentence can be about, the likeliest first: the written ways that come near it, and the words that point somewhere. */
export function guess(shaped: Shaped, tokens: readonly string[], facet: Facet, index: Index, rules: Rules, limit = 5, thread: string | null = null): Guess[] {
  const mine = new Map(featuresOf(tokens).map((f) => [f, index.weigh(f)]));
  const total = [...mine.values()].reduce((s, v) => s + v, FORM_WEIGHT + SUBJECT_WEIGHT + TIME_WEIGHT);
  const shared = waysNear(mine, index);
  const near = new Map<string, Array<{ sim: number; facet: Facet }>>();
  for (const [i, v] of shared) {
    const w = index.ways[i]!;
    if (!rules.way(w)) continue;
    const sim = nearness(w, v, shaped, total);
    const list = near.get(w.way.matter);
    if (list) list.push({ sim, facet: w.way.facet }); else near.set(w.way.matter, [{ sim, facet: w.way.facet }]);
  }
  const words = new Map(byWords(shaped, tokens, index, rules.matter).map((p) => [p.matter, p.weight]));
  const out: Guess[] = [];
  for (const matter of new Set([...near.keys(), ...words.keys()])) {
    const list = (near.get(matter) ?? []).sort((a, b) => b.sim - a.sim);
    const pointed = words.get(matter) ?? 0;
    const score = list.slice(0, 4).reduce((s, { sim }, i) => s + sim * NEXT_WAY ** i, 0) + POINTED * Math.min(POINTED_MOST, pointed) + (thread !== null && matter !== thread && NAMESPACE(matter) === NAMESPACE(thread) || matter === thread ? THREAD : 0);
    const sides = new Map<Facet, number>([[facet, FORM_FACET]]);
    const best = new Map<Facet, number>();
    for (const { sim, facet: f } of list) best.set(f, Math.max(best.get(f) ?? 0, sim));
    for (const [f, v] of best) sides.set(f, (sides.get(f) ?? 0) + v);
    const [side] = [...sides].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]!;
    // The written way itself, word for word, needs no more proof.
    const same = list[0] && list[0].sim >= EXACT ? list[0] : null;
    out.push({ matter, facet: same?.facet ?? side, near: list[0]?.sim ?? 0, pointed, score: same ? score + same.sim : score });
  }
  return out.sort((a, b) => b.score - a.score || a.matter.localeCompare(b.matter)).slice(0, limit);
}

// ---- who is meant ---------------------------------------------------------------------------------------------------

const RELATIONS: ReadonlyArray<readonly [RegExp, string, (p: PersonKnown) => boolean]> = [
  [/\byour (?:mother|mom|mum|mama|mommy|mummy)\b/i, 'mother', (p) => p.tie === 'parent' && p.sex === 'F'],
  [/\byour (?:father|dad|papa|daddy)\b/i, 'father', (p) => p.tie === 'parent' && p.sex === 'M'],
  [/\byour (?:parents?)\b/i, 'parent', (p) => p.tie === 'parent'],
  [/\byour (?:partner|wife|husband|spouse|mate|lover|beloved|better half)\b/i, 'partner', (p) => p.tie === 'partner'],
  [/\byour (?:oldest |youngest |little |only )?son\b/i, 'child', (p) => p.tie === 'child' && p.sex === 'M'],
  [/\byour (?:oldest |youngest |little |only )?daughter\b/i, 'child', (p) => p.tie === 'child' && p.sex === 'F'],
  [/\byour (?:oldest |youngest |little |only )?(?:child|children|kids?|baby)\b/i, 'child', (p) => p.tie === 'child'],
  [/\byour (?:big |little |older |younger )?brothers?\b/i, 'sibling', (p) => p.tie === 'sibling' && p.sex === 'M'],
  [/\byour (?:big |little |older |younger )?sisters?\b/i, 'sibling', (p) => p.tie === 'sibling' && p.sex === 'F'],
  [/\byour (?:siblings?)\b/i, 'sibling', (p) => p.tie === 'sibling'],
  [/\byour (?:best |closest |dearest |good )?friends?\b/i, 'friend', (p) => p.tie === 'friend'],
  [/\byour (?:worst |greatest )?(?:enem(?:y|ies)|rivals?)\b/i, 'rival', (p) => p.tie === 'rival'],
];

/** The same without looking anybody up: "What does your mother do?" asks about <x>. */
const relatives = (text: string): string => /^(?:is|are|was) <x> your\b/i.test(text) ? text : RELATIONS.reduce((t, [re]) => t.replace(re, '<x>'), text.replace(/[\u2018\u2019]/g, "'"));

/** Relatives they are asked about in general: "Are you married?", "Why do you have no children?" */
const KIN: ReadonlyArray<readonly [RegExp, string, PersonKnown['tie']]> = [
  [/\b(?:mother|mom|mum|father|dad|parents?)\b/, 'parent', 'parent'],
  [/\b(?:partner|wife|husband|spouse|married|marry|single)\b/, 'partner', 'partner'],
  [/\b(?:children|child|kids?|sons?|daughters?|baby)\b/, 'child', 'child'],
  [/\b(?:brothers?|sisters?|siblings?)\b/, 'sibling', 'sibling'],
  [/\bfriends?\b/, 'friend', 'friend'],
  [/\b(?:kiss(?:ed)?|dating|girlfriend|boyfriend|engaged)\b/, 'partner', 'partner'],
];
const OWNING = /^(?:why )?(?:do|did|have|are|were|will|would|can) you\b.*\b(?:have|had|got|married|marry|single|find|want|get|without|like|miss|kiss(?:ed)?|dating|engaged)\b/;

export interface Named {
  /** the message with <x> for everybody it names */
  text: string;
  who: number[];
  /** a relative they were asked about and do not have */
  none: string | null;
  /** a place with a name of its own */
  place?: string | null;
}

const TOGETHER = /\b(?:you two|the two of you|both of you|you both)\b/i;
const EACH_OTHER = /\b(?:each other|one another)\b/i;
/** "How old is the youngest?" after a talk about several of them */
const WHICH = /\b(?:the|your) (youngest|oldest|eldest|other|other one|first|first one|second|second one|last one)(?= |[?.!,]|$)(?! (?:day|time|thing|people|place|village|side|way|person|man|woman))/i;
const PRONOUN = /\b(?:she|he|they|him|them|her|hers|his)\b/i;
const PRONOUNS = new RegExp(PRONOUN.source, 'gi');
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const placeWords = (name: string): RegExp => new RegExp(`\\b(?:the )?${escaped(name.replace(/^the /i, ''))}\\b`, 'i');
/** "Who is Rowan?", asked of Rowan: here their own name is part of the question; elsewhere it only calls them. */
const OF_THEM = /\b(?:is|are|was|were|about|of|with|to|for|than|like|love|know|trust|hate|meet|and|or) $/i;
/** Whom a sentence names: by name, as "your mother", or as "she" when they have just been talked about. */
export function whoIsMeant(text: string, talk: TalkFacts, own: { id: number; name: string }, isWord?: (word: string) => boolean): Named {
  let out = text.replace(/[\u2018\u2019]/g, "'");
  const who: number[] = [];
  let none: string | null = null;
  const place = [...talk.world.places].sort((a, b) => b.name.length - a.name.length).find((p) => placeWords(p.name).test(out))?.name ?? null;
  if (place) out = out.replace(placeWords(place), 'xplace');
  for (const hit of namesIn(out, [own, ...talk.people], isWord).reverse()) {
    const before = out.slice(0, hit.from);
    out = `${before}${hit.id !== own.id ? '<x>' : OF_THEM.test(before) ? 'you' : ''}${out.slice(hit.to)}`;
    if (hit.id !== own.id && !who.includes(hit.id)) who.unshift(hit.id);
  }
  // "Is Bay your friend?" asks what Bay is to them, not about a friend.
  const compares = /^(?:\W*\w+ )?(?:is|are|was|were) <x> your\b|<x> (?:is|was) your\b/i.test(out);
  for (const [re, tie, fits] of RELATIONS) {
    if (compares || !re.test(out)) continue;
    const them = talk.people.filter(fits).sort((a, b) => Number(b.alive) - Number(a.alive));
    out = out.replace(re, '<x>');
    if (them.length === 0) none ??= tie;
    else who.push(...them.slice(0, 3).map((p) => p.id).filter((id) => !who.includes(id)));
  }
  const { state } = talk;
  if (who.length === 0 && !none && state && state.who.length > 0) {
    const last = state.who.flatMap((id) => talk.people.find((p) => p.id === id) ?? []);
    // "you two" is the one they talk to and the one they talk about
    if (TOGETHER.test(out) && last[0]) return { text: out.replace(TOGETHER, 'you and <x>'), who: [last[0].id], none, place };
    if (EACH_OTHER.test(out) && last[0]) return { text: out.replace(EACH_OTHER, '<x>'), who: [last[0].id], none, place };
    const which = WHICH.exec(out)?.[1]?.toLowerCase();
    if (which && last.length > 1) {
      const byAge = [...last].sort((a, b) => a.age - b.age);
      const one = which.startsWith('young') ? byAge[0] : /^(?:old|eld)/.test(which) ? byAge.at(-1) : /^first/.test(which) ? last[0] : /^last/.test(which) ? last.at(-1) : last[1];
      return { text: out.replace(WHICH, '<x>'), who: [one!.id], none, place };
    }
    if (which && last[0] && /^(?:young|old|eld)/.test(which)) return { text: out.replace(WHICH, '<x>'), who: [last[0].id], none, place };
    const pick = /\b(?:she|her|hers)\b/i.test(out) ? last.filter((p) => p.sex === 'F') : /\b(?:he|him|his)\b/i.test(out) ? last.filter((p) => p.sex === 'M') : /\b(?:they|them|their)\b/i.test(out) ? last : [];
    // The voice need not know whether it is a woman or a man.
    if (pick.length === 0 && PRONOUN.test(out)) pick.push(...last.slice(0, 1));
    if (pick.length > 0) {
      out = out.replace(/\b(?:she|he|they|him|them|hers)\b/gi, '<x>').replace(/\b(?:her|his|their)(?= \w)/gi, "<x>'s").replace(/\bher\b/gi, '<x>');
      who.push(...pick.map((p) => p.id));
    }
  }
  // "How long have you two been together?" out of the blue means the partner, or else the best friend.
  const pair = TOGETHER.exec(out) ?? EACH_OTHER.exec(out);
  if (who.length === 0 && !none && pair) {
    const them = talk.people.find((p) => p.tie === 'partner' && p.alive) ?? talk.people.filter((p) => p.tie === 'friend' && p.alive).sort((a, b) => b.liking - a.liking)[0];
    if (them) return { text: out.replace(pair[0], TOGETHER.test(pair[0]) ? 'you and <x>' : '<x>'), who: [them.id], none, place };
  }
  // "Do you miss her?" after "I never knew my mother."
  if (who.length === 0 && !none && state?.matter === 'person.none' && (PRONOUN.test(out) || WHICH.test(out))) return { text: out.replace(WHICH, '<x>').replace(PRONOUNS, '<x>'), who, none: state.thing ?? 'any', place };
  return { text: out, who, none, place };
}

// ---- one sentence ---------------------------------------------------------------------------------------------------

const YES = /^(?:yes|yeah|yep|yup|sure|of course|certainly|indeed|i (?:do|am|did|will|can|have)|always|definitely|absolutely|very much|a lot|ok|okay|maybe|perhaps|i think so|i guess|true|right|exactly)\b/;
const NO = /^(?:no|nope|nah|never|not (?:really|at all|yet|now)|i (?:do|am|did|will|can|have) not|i do not think so|hardly|nobody|nothing)\b/;
/** What happened between two people, when the talk is already about the other one. */
const BETWEEN: Readonly<Record<string, string>> = { 'event.argued': 'person.quarrel', 'event.fought': 'person.quarrel', 'event.friends': 'person.met', 'event.bond': 'person.met', 'event.fed': 'person.gift', 'event.taught': 'person.taught' };
const GUESSES = /^(?:(?:is it|it is|are you|you are|is that|was it|could it be|maybe|perhaps) )?(?:an?|the|your|my) [a-z' -]{2,40}$/;
const BACK = /\b(?:it|that|this|there|those|these)\b/;
const GIVES_UP = /\b(?:do not know|no idea|no clue|give up|tell me|what (?:is|was) (?:it|that|the answer)|the answer|solution|am stuck|can not guess|too hard)\b/;
/** What somebody asks who sent them off to do something. */
const WENT = /^(?:(?:and )?how (?:did|was) (?:it|that)(?: go| work out)?|what happened|did (?:it|that) work(?: out)?|(?:is|was) it (?:done|good|hard)|and did you|any luck|did you (?:do|manage|make|finish) (?:it|that)|have you done (?:it|that)|are you done|did you (?:catch|find|get|bring|see|meet|bring back|bring home) (?:anything|something|anyone|anybody|any|some|one)|were you lucky|what did you (?:find|catch|see|bring|get)|how was it)$/;
/** "Is it dangerous?", "How long does it take?", "Have you killed one?", "Do you like living there?" */
const POINTS_BACK = /\b(?:it|that|this|those|these|them|they|one|ones)\b|\b(?:in|to|go|gone|been|be|live|living|from|over|up|down|out|like|was|were) there\b|\binside$/;
const IT_IS = /^(?:(?:what|why|where|when|how|who)(?: \w+)? )?(?:is|was|are|were|does|did|do|will|would|can|could|has|have|had) (?:it|that|this|they|those|these)\b/;
/** "Is it raining?" is about nothing that was said before. */
const SKY_AND_CLOCK = /\b(?:rain|snow|storm|cloud|sunny|dark|night|day|morning|evening|noon|late|early|winter|summer|spring|autumn|warm|cold|hot|wind|weather|time|season|year)\w*\b/;
/** "You look tired.", "You must be hungry." */
const LOOKS = /^you (?:look|seem|sound|appear|must be|must feel|are looking)(?: to be| to me| so| very| a bit| a little| really| quite| pretty| rather| kind of| like you are| as if you are)* ([a-z]+)(?: (?:today|now|to me|again|lately|this morning|tonight|over there))*$/;
/** "I love the rain." says something about the rain, and wants to hear what they think of it. */
const OWN_TASTE = /^i (?:also |really |do |just |always |still )*(?:love|like|enjoy|adore|prefer|hate|dislike|do not like|can not stand|fear|miss|am afraid of|am scared of|am tired of) (?:to |the |a |an |your |my |this |these |those |all )*(.+)$/;
const HARSH = '(?:kill|punish|destroy|drown|burn|smite|hurt|crush|strike|end|curse|starve|hunt|flood|take|leave|abandon|be angry|make you|send|break|haunt|eat|come for)';
/** "Obey me or I will ...", "If you do not pray, I will ..." */
const THREAT = new RegExp(`\\bor else\\b|\\bor (?:i (?:will|shall|am going to) ${HARSH}|you (?:will|shall) (?:all )?(?:die|suffer|regret|pay|be sorry))\\b|^if you (?:do not|will not|ever|refuse|keep|dare)\\b.*\\bi (?:will|shall|am going to) ${HARSH}\\b|^i (?:will|shall|am going to|could|can) (?:kill|punish|destroy|drown|burn|smite|hurt|crush|strike|end|curse|starve) (?:you|your|all|them|everyone|everybody|this|the)\\b`);
/** "Be careful with the wolves.", "Do not go into the forest." */
const WARNING = /^(?:be careful\b.+|be careful|watch out\b.*|look out\b.*|beware\b.*|(?:stay|keep) (?:away|out|off|clear|back)\b.*|do not (?:go|walk|swim|climb|run|enter|sail|step|drink|eat|touch|wander|play|sleep)\b.*\b(?:in|into|near|to|on|under|up|out|alone|the|that|there|outside)\b.*)$/;
/** "And the worst?" after the best day: the same question about the other side of it. */
const COUNTERPART: ReadonlyArray<readonly [RegExp, Readonly<Record<string, string>>]> = [
  [/\b(?:worst|saddest|bad|hardest)\b/, { 'self.best_day': 'self.worst_day', 'self.proud': 'self.regret' }], [/\b(?:best|happiest|good|nicest)\b/, { 'self.worst_day': 'self.best_day', 'self.regret': 'self.proud' }],
  [/\b(?:hate|dislike|bad)\b/, { 'person.love': 'person.quarrel' }], [/\byesterday\b/, { 'day.today': 'day.before', 'day.now': 'day.before', 'day.meal': 'day.before' }], [/\btomorrow\b/, { 'day.today': 'day.tomorrow', 'day.now': 'day.tomorrow', 'day.before': 'day.tomorrow' }],
  [/\btoday\b/, { 'day.before': 'day.today', 'day.tomorrow': 'day.today' }],
];
const NODS = new Set(['act.yes', 'act.no', 'act.ok', 'act.agree', 'act.disagree', 'act.silence', 'act.repeat']);
const DAY_WORDS: ReadonlyArray<readonly [RegExp, number]> = [[/\b(?:day before yesterday|two days ago)\b/, 2], [/\b(?:yesterday|last night|last evening)\b/, 1], [/\bthree days ago\b/, 3], [/\bfour days ago\b/, 4], [/\bfive days ago\b/, 5], [/\b(?:today|this (?:morning|afternoon|evening))\b/, 0]];

export function dayIn(text: string): number | null {
  const t = text.toLowerCase();
  return DAY_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
}

/** Midnights that have passed since then. */
export const daysBetween = (tick: number, now: number): number => Math.floor((now + 36) / TICKS_PER_DAY) - Math.floor((tick + 36) / TICKS_PER_DAY);
/** Whoever goes on after midnight still means the day they were talking about. It is one further back now, and "today" is a day before. */
export function sameDays(talk: TalkFacts): TalkFacts {
  const { state } = talk;
  const passed = state ? daysBetween(state.tick, talk.tick) : 0;
  if (!state || passed <= 0) return talk;
  const today = state.matter === 'day.today';
  return { ...talk, state: { ...state, matter: today ? 'day.before' : state.matter, day: today ? passed : state.day === null ? null : state.day + passed } };
}
/** "And the day before?" names another day than the one that was talked about. */
const ANOTHER_DAY = /\b(?:before|yesterday|ago|last|other|earlier|previous)\b/;

const RANK: Record<Understood['by'], number> = { waits: 6, order: 5, ask: 5, way: 4, words: 4, follow: 4, claim: 3, tells: 2, lost: 1 };
/** Greetings and thanks are heard, but whatever else is said comes first. */
const POLITENESS = new Set(['act.greet', 'act.bye', 'act.thanks', 'act.ok', 'act.laugh', 'act.yes', 'act.wow', 'act.silence']);

export function understood(by: Understood['by'], matter: string, facet: Facet, sure: number, text: string, more: Partial<Understood> = {}): Understood {
  return { by, matter, facet, sure, who: [], word: null, said: null, day: null, text, rank: (POLITENESS.has(matter) ? 1.5 : RANK[by]) + sure, ...more };
}

/** "Love me" asks for it, "told me", "for me" and "about them" do not. */
const NOT_ASKED = /^(?:for|to|with|about|from|of|like|and|but|or|than|at|on|in|is|was|are|were|did|does|has|had|will|would|told|gave|made|said|got|saw|took|because|not|just|only|even|poor|dear|let|between|without|\w+ed)$/;
const isOrder = (words: readonly string[], asks: boolean, verbs: ReadonlySet<string>): boolean => {
  const line = words.join(' ');
  const rest = line.replace(POLITE, '');
  const polite = rest !== line;
  const [one = '', two = ''] = rest.split(' ');
  if (one === 'thank' || one === 'bless' || one === 'damn' || one === 'curse') return false;
  // "Entertain me": whatever they are asked to do to somebody is asked of them, also when nobody has thought of it yet.
  const toSomebody = !asks && /^[a-z]{3,} (?:me|us|him|them|<x>)(?: |$)/.test(rest) && !NO_VERB.test(one) && !NOT_ASKED.test(one);
  if (!verbs.has(base(one)) && !toSomebody) return false;
  // "Love is hard" and "Fear was all I had" say something, "Love each other" asks for it.
  if (/^(?:is|are|was|were|can|will|does|has|had|makes?|and)$/.test(two)) return false;
  if (/^(?:do|be|have|can) (?:you|i|we|they|he|she|<x>|it|the)\b/.test(rest)) return false;
  if (/^(?:tell|show) me\b(?! (?:that|to))/.test(rest)) return false;
  // "Can you fish?" asks what somebody can do, "Can you fish for me, please?" asks for it.
  if (asks && polite && /^(?:can|could) you\b/.test(line)) return /\b(?:please|for me|now|today|tomorrow|tonight|again|me)\b|<x>/.test(line);
  return !asks;
};

/** A word nobody on the island knows: "airplane". */
function strangeIn(words: readonly string[], data: TalkData): string | null {
  return words.find((w) => data.strange.has(w) || data.strange.has(w.replace(/s$/, ''))) ?? null;
}

/** Forms of "to be" and "to have" in front of a word for somebody's nature: "Are you brave?", "Is Bay a kind person?" */
const NATURE_QUESTION = /^(?:are|is|was|were|do|does) (?:you|<x>)(?: (?:always|really|very|so|a|an|usually|often|sometimes|ever|think|you|are|yourself|feel|quite|still|more|of a|kind of|rather))* ([a-z'-]+)(?: (?:[a-z'-]+))?(?: (?:person|man|woman|one|boy|girl|child|people|somebody|someone))?$/;

/** "Who do you like more, Bay or Ash?" */
const LIKES_MORE = /\b(?:like|love|trust|prefer|miss|respect|need|want|choose|pick)\b.*\b(?:more|better|most|best|or)\b|^<x> or <x>$/;
/** Several of those who were just talked about: "Which of them is older?" */
const OF_THOSE = /\b(?:of (?:you|them|the two|those two|you two)|the two|you two|which one)\b/;
const COMPARED = new Set(['village.best', 'person.compare', 'play.choice']);
/** "Who is the bravest?", "Which of you is the strongest?", "Are you the best hunter?" */
const WHO_OF_ALL = /^(?:who|which (?:of|one|person|man|woman|villager)|(?:are|is|was|were) (?:you|<x>)|do you think (?:you|<x>) (?:are|is))\b/;

export function readSentence(raw: string, named: Named, talk: TalkFacts, data: TalkData, index: Index): Understood {
  const state: TalkState | null = talk.state;
  const shaped = shapeOf(named.text);
  const line = shaped.words.join(' ');
  const tokens = tokensOf(line.replaceAll('<x>', 'xperson'), data.same).map((t) => (t === 'xperson' ? '<x>' : t));
  const day = dayIn(raw);
  const facet = facetOf(shaped);
  const more = { who: named.who, day, ...(named.place ? { place: named.place } : {}) };
  const answerable = (matter: string): boolean => { const m = data.matters.get(matter); return m !== undefined && !m.todo; };
  if (/^good ?night$/.test(line)) return understood('words', 'act.bye', 'what', 0.95, raw, more);
  // Short questions often arrive without punctuation. Resolve the verb before
  // "have" is read as possession, or "got" as a request for an object.
  if (/^(?:(?:have you )?got |have you |heard )?any news$/.test(line)) {
    return understood('words', 'village.news', 'what', 0.95, raw, more);
  }
  const conflict = /^(?:have you (?:ever )?(fought|argued|quarrelled|quarreled)|did you (fight|argue|quarrel))(?: (?:with )?(?:anyone|anybody|someone|somebody))?$/.exec(line);
  if (conflict) {
    const fight = /^(?:fight|fought)$/.test(conflict[1] ?? conflict[2]!);
    return understood('words', fight ? 'event.fought' : 'event.argued', 'what', 0.95, raw, more);
  }
  // Distinguish an offer of help from a question about the voice's own wishes.
  if (/^(?:(?:how )?can i help(?: you)?|what do (?:u|you) need|what (?:would you like|do you want) me to do(?: for you)?|what (?:should|can) i do for you)$/.test(line)) {
    return understood('words', 'self.wish', 'what', 0.95, raw, more);
  }
  // P15.8: a nod is no question, and what was talked about stays.
  if (/^(?:hm+|hmm+|mm+|i see|i understand|really|is that so|ah+|oh+|ok|okay|alright|fine|got it|cool|nice|interesting|never mind|nevermind|forget it)[\s.!?]*$/i.test(raw.trim())) {
    return understood('words', 'act.ok', 'what', 0.95, raw, more);
  }
  if (/^because\b/i.test(raw.trim())) return understood('words', 'act.reason', 'what', 0.85, raw, { ...more, said: turnedRound(raw) });
  if (/^(?:i (?:have|had|got) no|i (?:do not|don't) have)\b/i.test(raw.trim()) && /\b(?:children|child|kids?|sons?|daughters?|friend)\b/i.test(raw)) {
    const kin = KIN.find(([re]) => re.test(raw));
    if (kin) return understood('words', 'person.none', 'what', 0.9, raw, { ...more, word: kin[1] });
  }
  if (/\b(?:do|would|can|could) you (?:trust|believe) (?:you|yourself)\b/i.test(named.text)) {
    return understood('words', 'self.trust', 'what', 0.9, raw, more);
  }
  if ((named.none === 'child' || talk.state?.matter === 'person.none') && /\bproud\b/i.test(named.text)) {
    return understood('words', 'self.proud', 'what', 0.9, raw, more);
  }
  if (/^what do you talk about\??$/i.test(line) && named.who.length === 0) return understood('words', 'person.talk', 'what', 0.9, raw, more);
  if (/^(?:and\s+)?if i (?:do not|don't|did not|didn't)\b/i.test(named.text.trim())) return understood('words', 'deal', 'what', 0.9, raw, more);
  const plain = raw.trim().toLowerCase().replace(/[.!?…]+$/, '');
  if (plain === 'alone' || plain === 'all alone' || plain === 'were you alone') {
    const m = state?.matter;
    if (m === 'self.gone' || m === 'ask.leave') return understood('follow', 'self.gone', 'who', 0.9, raw, { ...more, day: null });
    if (m === 'event.errand' || m === 'event.explored' || m === 'event.moved') return understood('follow', 'day.today', 'who', 0.9, raw, { ...more, day: 0 });
    if (m?.startsWith('day.')) return understood('follow', m, 'who', 0.9, raw, { ...more, day: state?.day ?? null });
  }
  const heavy = tokens.filter((t) => !LIGHT.has(t));
  const recent = state !== null && talk.tick - state.tick < 3 * TICKS_PER_DAY;
  const speaks = shaped.form === 'tells';

  const order = isOrder(shaped.words, shaped.asks, index.verbs);
  const kin = named.who.length === 0 && !named.none && OWNING.test(line) ? KIN.find(([re]) => re.test(line)) : undefined;
  const none = named.none ?? kin?.[1] ?? null;
  const offers = named.who.length === 0 && shaped.asks ? choiceIn(raw) : null;
  const rules: Rules = {
    way: ({ way, asks }) => {
      const ns = NAMESPACE(way.matter);
      if (!answerable(way.matter) || ns === 'any' || ns === 'lost' || ns === 'turn') return false;
      if (way.matter === 'play.choice') return offers !== null || state?.matter === 'play.choice';
      if (ns === 'person') return named.who.length > 0 || none !== null || way.matter === 'person.talk';
      // A request, a claim and news about the voice are statements; "Can we be friends?" is a question about it all the same.
      if (ns === 'ask' && !asks) return order;
      return !['ask', 'deal', 'claim', 'you'].includes(ns) || asks === shaped.asks;
    },
    matter: (id) => {
      const ns = NAMESPACE(id);
      if (!answerable(id) || ns === 'any' || ns === 'lost' || ns === 'turn') return false;
      return ns === 'person' ? named.who.length > 0 || none !== null || id === 'person.talk' : ns === 'ask' || ns === 'deal' ? order : ns === 'claim' || ns === 'you' ? speaks && !order : true;
    },
  };
  // Greetings and thanks are nothing that a "Why?" could be about.
  const thread = recent && !POLITENESS.has(state.matter) && !NODS.has(state.matter) ? state.matter : null;
  const guesses = guess(shaped, tokens, facet, index, rules, 5, thread);
  // "Who was with you?" after "What did you do today?" is about today.
  if (thread === 'day.today' && day === null && !ANOTHER_DAY.test(line)) guesses.forEach((g, i) => { if (g.matter === 'day.before') guesses[i] = { ...g, matter: 'day.today' }; });
  if (recent && state.who.length > 0 && named.who.length === 0 && ['person', 'claim'].includes(NAMESPACE(state.matter)) && guesses[0] && BETWEEN[guesses[0].matter] && !shaped.words.includes('anyone') && !shaped.words.includes('anybody') && !shaped.words.includes('somebody')) {
    named = { ...named, who: state.who.slice(0, 1) };
    guesses[0] = { ...guesses[0], matter: BETWEEN[guesses[0].matter]! };
    more.who = named.who;
  }
  const top = guesses[0];
  const exact = top !== undefined && top.near >= 0.95;
  const said = turnedRound(raw);
  // "What do you think about death?" is no yes-or-no question, however near "Do you think about death?" comes.
  const side = (g: Guess): Facet => (g.facet === 'is' && shaped.form === 'what' && g.near < 0.95 ? 'what' : g.facet);
  const as = (by: Understood['by'], g: Guess, extra: Partial<Understood> = {}): Understood =>
    understood(by, g.matter, side(g), Math.min(1, g.score), raw, { ...more, said, exact: g.near >= 0.95, or: guesses.filter((o) => o !== g && o.score >= g.score - TIE).map(({ matter, facet: f }) => ({ matter, facet: f })), ...extra });

  // 0. What is clear from its form, whatever they asked themselves.
  const explains = strangeIn(shaped.words, data);
  if (explains && speaks && !exact) {
    const told = new RegExp(`^(?:an? |the )?${explains}s? (?:is|are|means?) (.{3,80})$`).exec(line)?.[1] ?? null;
    if (told) return understood('claim', 'play.strange_word', 'more', 0.9, raw, { ...more, word: explains, said: told });
  }
  if (!exact && sumIn(raw) !== null && (shaped.asks || heavy.length <= 4) && answerable('play.sum')) return understood('words', 'play.sum', 'what', 0.9, raw, more);
  if (!exact && THREAT.test(line) && !shaped.asks) return understood('words', 'act.threat', 'what', 0.85, raw, more);
  if (!exact && WARNING.test(line) && !shaped.asks) return understood('words', 'claim.danger', 'what', 0.8, raw, more);
  const called = speaks ? nameIn(raw) ?? introduced(raw, (w) => index.isWord(w) || moodIn(w) !== null || traitIn([w]) !== null) : null;
  if (called) return understood('words', 'you.name', 'what', 0.95, raw, { ...more, word: called });
  const looks = speaks ? LOOKS.exec(line)?.[1] : undefined;
  if (looks && moodIn(looks)) return understood('words', 'self.mood', 'why', 0.85, raw, more);

  // 1. An answer to a question of their own.
  if (recent && state.waits && !shaped.asks && !/^because\b/i.test(line) && talk.tick - state.waits.tick < TICKS_PER_DAY) {
    // "I am tired" answers "Do you ever sleep?"; "My name is Luma" is something else, whatever they asked.
    const own = top !== undefined && !NODS.has(top.matter) && top.near >= ({ you: 0.85, act: 0.5, claim: 0.55 }[NAMESPACE(top.matter)] ?? 0.62);
    const plain = wordsOf(named.text).words.join(' ');
    const nod = YES.test(plain) ? 'yes' : NO.test(plain) ? 'no' : null;
    const answer = order ? null : nod && !(own && top.near >= 0.9) ? nod : own ? null : speaks && !order && tokens.length <= 14 && tokens.length > 0 ? 'other' : null;
    if (answer) return understood('waits', state.waits.turn, 'more', 0.9, raw, { ...more, word: answer, said: turnedRound(raw) });
  }
  if (tokens.length === 0) return understood('lost', /^\s*\?+\s*$/.test(raw) && state ? 'act.repeat' : 'act.silence', 'what', 0.6, raw, more);

  // 1b. A guess at their riddle.
  if (recent && state.matter === 'play.riddle' && state.thing && state.facet !== 'next') {
    const words = new Set(tokens);
    const right = state.thing.split(',').some((a) => { const key = tokensOf(a, data.same).filter((t) => !LIGHT.has(t)); return key.length > 0 && key.every((t) => words.has(t)); });
    if (right) return understood('waits', 'play.riddle', 'is', 0.9, raw, { ...more, word: 'right' });
    if (GIVES_UP.test(line)) return understood('waits', 'play.riddle', 'next', 0.9, raw, more);
    if (!order && (GUESSES.test(line) || (tokens.length <= 5 && (heavy.length > 0 || NO.test(line)) && !(top && top.near >= 0.7)))) return understood('waits', 'play.riddle', 'is', 0.8, raw, { ...more, word: 'wrong' });
  }

  // 2. A word nobody here knows.
  const strange = explains;
  if (strange && !exact) {
    if (answerable('play.strange_word')) return understood('words', 'play.strange_word', speaks ? 'feel' : shaped.form === 'yesno' ? 'is' : 'what', 0.85, raw, { ...more, word: strange });
  }
  if (recent && speaks && state.matter === 'play.strange_word' && state.thing) {
    const told = /^(?:it|that|they|this) (?:is|are|means?|was) (.{3,80})$/.exec(line)?.[1] ?? null;
    if (told) return understood('claim', 'play.strange_word', 'more', 0.9, raw, { ...more, word: state.thing, said: told });
  }

  // 3. "Are you brave?"
  const nature = shaped.form === 'yesno' ? NATURE_QUESTION.exec(line) : null;
  if (nature && !exact && traitIn(line.split(' ').slice(2))) return understood('words', named.who.length > 0 ? 'person' : 'self.nature', 'is', 0.9, raw, more);

  // 3b. Two people side by side, the first of them all, this or that.
  if (shaped.asks && (!exact || COMPARED.has(top.matter))) {
    const two = named.who.length > 0 ? named.who : recent && state && state.who.length > 0 && OF_THOSE.test(line) ? state.who : [];
    const grade = two.length > 0 && (shaped.form === 'who' || /\b(?:than|or|of you|of them|the two)\b/.test(line)) && !/\bthan (?:me|i|god)\b/.test(line) ? comparativeIn(raw) : null;
    if (grade && answerable('person.compare') && !(two.length > 1 && LIKES_MORE.test(line))) return understood('words', 'person.compare', 'who', 0.9, raw, { ...more, who: two.slice(0, 2) });
    if (two.length > 1 && LIKES_MORE.test(line) && answerable('person.compare')) return understood('words', 'person.compare', 'feel', 0.9, raw, { ...more, who: two.slice(0, 2) });
    const first = WHO_OF_ALL.test(line) ? superlativeIn(raw) : null;
    if (first && first.what === '-age' && shaped.form === 'who') return understood('words', 'village.children', 'who', 0.85, raw, more);
    if (first && first.what === 'age') return understood('words', 'village.oldest', shaped.form === 'who' ? 'who' : 'is', 0.85, raw, more);
    if (first && first.what !== '-age' && answerable('village.best')) return understood('words', 'village.best', shaped.form === 'yesno' ? 'is' : 'who', 0.9, raw, more);
    if (offers && answerable('play.choice')) {
      const about = (id: string): boolean => ['world', 'work', 'big'].includes(NAMESPACE(id)) && answerable(id);
      const pair = offers.map((text) => ({ text, matter: byWords({ ...shaped, subject: '' }, tokensOf(text, data.same), index, about).find((p) => p.weight >= 0.8)?.matter ?? null }));
      // "Good or bad?" after "How was your day?" asks for something that was said before.
      if (pair.some((p) => p.matter !== null || tokensOf(p.text, data.same).some((t) => !LIGHT.has(t)))) return understood('words', 'play.choice', 'what', 0.88, raw, { ...more, pair });
    }
  }

  // "Why a bird?" after "Would you rather be a bird or a fish?"
  if (recent && state.matter === 'play.choice' && state.thing && shaped.form === 'why' && !exact) {
    const those = new Set(tokensOf(state.thing.replaceAll('|', ' '), data.same).filter((t) => !LIGHT.has(t)));
    if (heavy.every((t) => those.has(t))) return understood('follow', 'play.choice', 'why', 0.85, raw, more);
  }

  // "How did it go?" after "Go fishing."
  if (recent && state && (NAMESPACE(state.matter) === 'ask' || state.matter === 'event.errand') && WENT.test(line)) return understood('follow', 'event.errand', 'is', 0.8, raw, more);
  // "Did you tell them?" after "Tell them that …"
  if (recent && NAMESPACE(state.matter) === 'ask' && shaped.form === 'yesno' && shaped.time === 'past' && /^(?:did|have|were|had) you\b/.test(line) && !exact) return understood('follow', 'event.errand', 'is', 0.75, raw, more);

  // 4. "Why?" — another side of what was said last.
  const light = heavy.length === 0;
  const short = shaped.words.length <= 6;
  // "And the worst?"
  if (thread && short && !order && !exact) {
    const turned = COUNTERPART.find(([re, pairs]) => re.test(line) && pairs[thread])?.[1][thread];
    if (turned && (shaped.form === 'about' || light)) return understood('follow', turned, shaped.form === 'about' && ['what', 'feel', 'why', 'who', 'where'].includes(state!.facet) ? state!.facet : facet, 0.8, raw, { ...more, day: day ?? (turned === 'day.before' ? 1 : null) });
  }
  // "Do you like it?" is about whatever "it" was, however well another question fits.
  const back = BACK.test(line) && !(top && (['act', 'you', 'claim'].includes(NAMESPACE(top.matter)) || top.matter === 'event.errand'));
  const itself = top !== undefined && top.near >= 0.8 && top.matter === thread;
  if (light && thread && state && !order && !speaks && (back || itself || !(top && (top.near >= EXACT || (top.near >= 0.7 && top.pointed >= 1))))) {
    const aboutThem = named.who.length > 0 && shaped.form === 'about';
    const matter = aboutThem && NAMESPACE(state.matter) !== 'person' ? 'person' : state.matter;
    return understood('follow', matter, itself && matter === thread ? top.facet : aboutThem ? (matter === state.matter ? state.facet : 'what') : shaped.form === 'why' || /\bmean\b/.test(line) ? 'why' : facet, 0.8, raw, {
      who: named.who.length > 0 ? named.who : state.who, day: day ?? state.day, word: state.thing,
    });
  }

  // "Do you ever fight?" after a talk about Bay: with Bay.
  if (thread && state && state.who.length > 0 && named.who.length === 0 && !none && shaped.asks && !exact && ['person', 'event', 'claim', 'fav'].includes(NAMESPACE(thread)) && shaped.subject === 'you') {
    const withThem = { way: ({ way }: Pick<Known, 'way'>) => NAMESPACE(way.matter) === 'person' && answerable(way.matter), matter: (id: string) => NAMESPACE(id) === 'person' && answerable(id) };
    const best = [' with <x>', ' about <x>', ' <x>'].flatMap((tail) => guess({ ...shaped, subject: 'x' }, tokensOf(`${line}${tail.replace('<x>', 'xperson')}`, data.same).map((t) => (t === 'xperson' ? '<x>' : t)), facet, index, withThem, 1, thread)).sort((a, b) => b.near - a.near)[0];
    if (best && best.near >= 0.74 && best.near > (top?.near ?? 0) + 0.04) return as('follow', best, { who: state.who.slice(0, 1) });
  }

  // "Is it dangerous?" after a talk about the sea: the same question with the sea in it.
  if (thread && state && !order && !speaks && !light && POINTS_BACK.test(line) && !(top && top.near >= EXACT) && !(SKY_AND_CLOCK.test(line) && !/\b(?:there|inside)\b/.test(line))) {
    const topic = (state.matter === 'world.place' ? 'xplace' : data.matters.get(thread)?.words[0]?.replaceAll('_', ' ')) ?? null;
    const about = topic ? guess(shaped, tokensOf(line.replace(POINTS_BACK, topic).replaceAll('<x>', 'xperson'), data.same).map((t) => (t === 'xperson' ? '<x>' : t)), facet, index, rules, 5, thread) : [];
    const same = about.find((g) => g.matter === thread);
    const strong = top !== undefined && (IT_IS.test(line) ? top.near >= 0.78 && top.pointed >= 0.9 : top.near >= 0.7);
    if (about[0] && about[0] !== same && about[0].near >= 0.72 && about[0].score > (top?.score ?? 0) + 0.05 && about[0].score > (same?.score ?? 0) + 0.1) return as('follow', about[0]);
    if (!strong && (IT_IS.test(line) || (same && same.score >= 0.5) || !top || top.score < SURE)) {
      return understood('follow', thread, same && same.near >= 0.6 ? same.facet : facet, 0.75, raw, { who: named.who.length > 0 ? named.who : state.who, day: day ?? state.day, word: state.thing });
    }
  }

  // 5. Something they are asked to do.
  if (order && !(top && NAMESPACE(top.matter) !== 'ask' && top.near >= EXACT)) {
    const asked = guesses.find((g) => NAMESPACE(g.matter) === 'ask');
    if (asked && (asked.near >= 0.55 || asked.pointed >= 0.4)) return as('order', { ...asked, facet: asked.near < EXACT && /^(?:do not|never|stop)\b/.test(line) ? 'is' : asked.facet });
    if (answerable('ask.other')) return understood('order', 'ask.other', 'what', 0.5, raw, { ...more, word: line.replace(POLITE, '') });
  }

  // 6. A relative they do not have, or do have after all.
  if (none && top && (NAMESPACE(top.matter) === 'person' || top.score < SURE)) {
    const them = kin ? talk.people.filter((p) => p.tie === kin[2]).map((p) => p.id).slice(0, 3) : [];
    if (them.length > 0) return understood('words', 'person', 'who', 0.7, raw, { ...more, who: them });
    return understood('words', 'person.none', top.matter === 'person.none' ? top.facet : ['why', 'feel', 'next'].includes(facet) ? facet : 'what', 0.7, raw, { ...more, word: none });
  }

  // "Because they are poisonous."
  if (/^because\b/.test(line) && speaks) return understood('claim', 'act.reason', 'what', 0.8, raw, more);

  // "I love the rain."
  const loved = speaks && !(top && top.near >= 0.9) ? OWN_TASTE.exec(line)?.[1] : undefined;
  if (loved) {
    const it = byWords({ ...shaped, subject: '' }, tokensOf(loved, data.same), index, (id) => ['world', 'work', 'big'].includes(NAMESPACE(id)) && answerable(id))[0];
    if (it && it.weight >= 0.95) return understood('claim', it.matter, 'feel', 0.75, raw, { ...more, said });
  }

  // 7. Whatever comes nearest, when it is near enough.
  if (top && top.score >= SURE) {
    const ns = NAMESPACE(top.matter);
    if (!speaks || ['claim', 'you', 'act', 'play'].includes(ns)) return as(top.near >= 0.55 ? 'way' : 'words', top);
    // Something said about the world gets an opinion; something the voice says about itself is heard as that.
    if (!said || top.near >= 0.7) return as('claim', { ...top, facet: top.near >= 0.6 ? top.facet : 'feel' });
  }
  if (named.who.length > 0) return understood('words', 'person', speaks ? 'feel' : facet, 0.55, raw, more);
  if (thread && state && !speaks && heavy.length <= 1) return understood('follow', state.matter, facet, 0.45, raw, { who: state.who, day: day ?? state.day, word: state.thing });
  return understood(said ? 'tells' : 'lost', said ? 'you.other' : 'lost', 'what', 0.3, raw, { ...more, said });
}

/** The sentences of a message, at most six. */
export function sentencesOf(message: string): string[] {
  const found = (message.slice(0, 600).match(/[^.!?\n…]+[.!?\n…]*/g) ?? []).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s)).slice(0, 6);
  return found.length > 0 ? found : [message.trim()];
}
