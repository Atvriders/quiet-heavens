import type { DealAsked, ErrandAsked, Facet, MindRequest, PersonFacts, TalkFacts, TalkLeft, TalkState } from '@qh/contracts';
import { FORETOLD, Rng, TICKS_PER_DAY } from '@qh/contracts';
import type { EcoPartRecord, EcoWorldView } from '../types.js';
import { answersTo, asksIn, type Ask, type EcoAnswer } from '../ask.js';
import { understandIntent } from '../nlu/intent.js';
import { NAMESPACE, indexing, readSentence, sameDays, sentencesOf, tidied, whoIsMeant, type Index } from './read.js';
import { canSay, fits, lineFor, sentencesIn, type Spoken } from './say.js';
import { hurtAfter, stanceAfter, toneIn } from './attitude.js';
import { think, type Knowing } from './think/index.js';
import type { Answered, TalkData, Thought, Understood } from './types.js';

/**
 * C-MATTERS: a whole answer of the Eco engine to the voice. Each sentence is read, thought about and answered, the most
 * important ones first; what the answer was about is left behind, so that the next "Why?" is understood.
 */

/** What the engine lends: the lines written before round 7, for the set questions of C-ASK, and the first surprise. */
export interface Lent {
  answer(a: EcoAnswer): Spoken | null;
  surprise(): Spoken | null;
}

const indexes = new WeakMap<TalkData, Index>();
const begun = new WeakMap<TalkData, Generator<void, Index>>();
/**
 * Reading a sentence needs all ways to ask in order. That takes a moment, longer with every way that is added, so it can be
 * prepared in small steps; whoever needs it before does the rest at once.
 */
export function* prepare(data: TalkData): Generator<void> {
  while (!indexes.has(data)) {
    let steps = begun.get(data);
    if (!steps) begun.set(data, (steps = indexing(data)));
    const step = steps.next();
    if (step.done) { indexes.set(data, step.value); begun.delete(data); }
    yield;
  }
}
export const isPrepared = (data: TalkData): boolean => indexes.has(data);
export const indexFor = (data: TalkData): Index => {
  for (const steps = prepare(data); !indexes.has(data);) steps.next();
  return indexes.get(data)!;
};

/** Set questions that the new way answers better, because it knows the days and the people themselves. */
const NEW_FIRST = new Set<Ask>(['today', 'events', 'can', 'teacher', 'whereabouts', 'kin_where', 'about', 'dead', 'creator_told']);
/** ... and those where one way is as good as the other, so that both have their turn. */
const EITHER = new Set<Ask>(['belief', 'occupation', 'knows', 'fear', 'ambition', 'tomorrow']);

/** Sides of a matter that a set question of C-ASK answers, however it was asked: "Which house is yours?" is "Where do you live?". */
export const SET_QUESTIONS: Readonly<Record<string, Ask>> = {
  'self.name/what': 'name', 'self.age/what': 'age', 'self.age/much': 'age', 'self.mood/feel': 'mood', 'self.mood/what': 'mood', 'self.mood/how': 'mood', 'day.now/what': 'doing', 'day.now/where': 'where',
  'self.home/where': 'home', 'self.home/what': 'home', 'self.work/what': 'occupation', 'self.fear/what': 'fear', 'voice.promised/what': 'promise', 'self.foretold/what': 'prediction',
};

interface Piece {
  spoken: Spoken;
  matter: string;
  facet: Facet;
  state: string;
  who: number[];
  thought: Thought | null;
  thing: string | null;
  polite: boolean;
}

/** What a set question was about, so that somebody can ask on from it. */
function matterOfAsk({ ask, state }: EcoAnswer, k: Knowing, named: readonly number[] = []): Pick<Piece, 'matter' | 'facet' | 'who' | 'thing'> {
  const tie = (t: string): number[] => k.talk.people.filter((p) => p.tie === t).map((p) => p.id);
  const kin = (t: string, none = t): Pick<Piece, 'matter' | 'facet' | 'who' | 'thing'> =>
    ['none', 'young'].includes(state) || tie(t).length === 0 ? { matter: 'person.none', facet: 'what', who: [], thing: none } : { matter: 'person', facet: 'who', who: tie(t).slice(0, 3), thing: null };
  const of = (matter: string, facet: Facet = 'what'): Pick<Piece, 'matter' | 'facet' | 'who' | 'thing'> => ({ matter, facet, who: [], thing: null });
  switch (ask) {
    case 'name': return of('self.name');
    case 'age': return of('self.age');
    case 'doing': return of('day.now');
    case 'where': return of('day.now', 'where');
    case 'home': return of('self.home', 'where');
    case 'partner': return kin('partner');
    case 'children': return kin('child');
    case 'parent': case 'parents': return kin('parent');
    case 'siblings': return kin('sibling');
    case 'family': return of('self.family', 'who');
    case 'friends': return kin('friend');
    case 'rivals': return kin('rival');
    case 'people': return of('village.life');
    case 'count': return of('village.life', 'much');
    case 'food': return of('village.food', 'is');
    case 'knows': case 'can': return of('self.skill');
    case 'today': return { ...of('day.today') };
    case 'tomorrow': return of('day.tomorrow');
    case 'ambition': case 'need': return of('self.wish');
    case 'fear': return of('self.fear');
    case 'events': return of('village.news');
    case 'creator_told': return of('voice.told');
    case 'promise': return of('voice.promised');
    case 'prediction': return of('self.foretold');
    case 'belief': return of('voice.trust', 'feel');
    case 'occupation': return of('self.work');
    case 'dead': return of('event.death');
    case 'teacher': return of('event.taught', 'who');
    case 'about': return { ...of('person'), who: [...named] };
    case 'whereabouts': case 'kin_where': return { ...of('person', 'where'), who: [...named] };
    default: return of('self.mood', 'feel');
  }
}

/** C-FORETOLD §5: when this very message announces something, the two lines they will say later. */
function foretoldWords(k: Knowing): TalkLeft['foretold'] {
  const f = k.talk.voice.foretold[0];
  if (!f || f.tick !== k.talk.tick) return null;
  const form = FORETOLD[f.what];
  const who = f.who?.name ?? 'somebody';
  const event = form.came.replace('{who}', who);
  const rng = Rng.fromSeed(k.view.worldSeed >>> 0, `eco-talk-foretold|${k.me.id}|${k.talk.tick}`);
  const came = lineFor({ matter: 'event.foretold', facet: 'next', state: 'came', slots: { event, thing: form.thing, who } }, k, rng);
  const state = f.what === 'death' ? 'spared' : 'not';
  const not = lineFor({ matter: 'event.foretold', facet: 'next', state, slots: { thing: form.thing, who, event } }, k, rng);
  return came && not ? { came: came.text, not: not.text } : null;
}

/** A request that is agreed to, with the words for when it is done or could not be done. */
function errandFor(t: Thought, k: Knowing, rng: Rng): ErrandAsked | null {
  if (!t.errand) return null;
  const { act, target, later, ask } = t.errand;
  const words = (state: string): string => lineFor({ matter: ask, facet: 'next', state, slots: { ...t.slots, got: '{got}', why: '{why}' } }, k, rng)?.text ?? '';
  const [done, failed, lacking] = [words('done'), words('failed'), words('lacking')];
  const then = t.errand.then ?? (ask === 'ask.makeup' ? 'peace' : null);
  return done && failed ? { act, target, later, then, done, failed, lacking: lacking || failed } : null;
}

const NOTHING = new Set(['none', 'no', 'never', 'cannot', 'unknown', 'nobody', 'alone', 'nothing']);
const WHATS_UP = /^\W*(?:what(?:'s| is| has)? (?:going on|it|wrong|the matter|up|happened|is it)|tell me|are you (?:ok|okay|all ?right|well)|is something (?:wrong|the matter)|why(?: is that)?)(?: (?:with you|to you))?\W*$/i;
const POLITE = new Set(['act.greet', 'act.bye', 'act.thanks', 'act.ok', 'act.laugh', 'act.yes', 'act.wow']);
/** Asked about another place, or about another pair of things, it is another question. */
const ANOTHER_THING = new Set(['world.any', 'world.place', 'village.best', 'person.compare', 'play.choice']);
/** Nobody chats on after these. */
const CLOSED = new Set(['act', 'ask', 'lost', 'any', 'play', 'claim', 'turn', 'you']);
const NO_QUESTION_AFTER = new Set(['act.bye', 'act.threat', 'act.insult', 'act.hurry', 'claim.danger', 'claim.wolf', 'event.death', 'person.died', 'ask.quiet', 'ask.stop']);

export interface Asked {
  req: MindRequest;
  view: EcoWorldView;
  data: TalkData;
  lent: Lent;
}

/** The answer; without words when the message is a statement that the older lines (by its intent) answer better. Null for old requests. */
export function talkTo({ req, view, data, lent }: Asked): Answered | null {
  const me = req.persons[0];
  if (!req.payload.talk || !me) return null;
  const talk = sameDays(req.payload.talk as TalkFacts);
  const index = indexFor(data);
  const message = tidied(String(req.payload.creatorMessage ?? ''), talk, me.name, index);
  const facts = (req.payload.facts as PersonFacts | undefined) ?? null;
  const k: Knowing = { talk, me, facts, view, data, message };
  const rng = Rng.fromSeed(view.worldSeed >>> 0, `eco-talk|${req.id}`);
  const foretold = foretoldWords(k);
  const whole = me.stage === 'adult' || me.stage === 'elder';
  let errand: ErrandAsked | null = null;

  /** the first thought that can be said; a thought about the matter itself is worth a line they used before, a vague one is not */
  const speak = (u: Understood, after: string): Piece | null => {
    let thoughts = think(u, k);
    // It can mean two things, and only one of them is true: that is the one.
    if (thoughts[0] && u.by !== 'order' && NOTHING.has(thoughts[0].state)) {
      for (const o of u.or ?? []) {
        const others = think({ ...u, ...o }, k);
        if (others[0]?.matter === o.matter && !NOTHING.has(others[0].state)) { thoughts = [...others, ...thoughts]; break; }
      }
    }
    const sure = thoughts.filter((t) => !['any', 'lost'].includes(NAMESPACE(t.matter)));
    const say = (t: Thought, freshOnly: boolean): Piece | null => {
      const taken = t.errand ? errandFor(t, k, rng) : null;
      if (t.errand && !taken) return null;
      const spoken = lineFor(t, k, rng, after, freshOnly);
      if (!spoken) return null;
      errand ??= taken;
      return { spoken, matter: t.matter === 'any' ? u.matter : t.matter, facet: t.facet, state: t.state, who: t.who ?? u.who, thought: t, thing: spoken.answer ?? (t.thing === undefined ? u.word : t.thing), polite: POLITE.has(u.matter) };
    };
    for (const t of sure.slice(0, 1)) { const p = say(t, true); if (p) return p; }
    for (const t of sure) { const p = say(t, false); if (p) return p; }
    // "I don't know" is an answer, but it is nothing to add to one.
    if (!after) for (const t of thoughts) { const p = say(t, false); if (p) return p; }
    return null;
  };

  // Every sentence: a set question of C-ASK, or whatever the reader makes of it.
  interface Heard { at: number; rank: number; u: Understood; old: EcoAnswer[] }
  const heard: Heard[] = [];
  let before_: Understood | null = null;
  sentencesOf(message).forEach((sentence, at) => {
    // "You look sad today. What's going on?" is one question.
    if (before_?.matter === 'self.mood' && WHATS_UP.test(sentence)) return;
    const asked = facts ? asksIn(sentence, me.name, facts.about) : { questions: [], rest: sentence };
    const u = readSentence(sentence, whoIsMeant(sentence, talk, me, index.isWord), talk, data, index);
    before_ = u;
    const answers = (q: ReturnType<typeof asksIn>): EcoAnswer[] => (facts ? answersTo(q, me, facts, view.moodBand, Boolean(talk.state?.asked.some((a) => a.about === 'self.name/what'))) : []);
    const all = answers(asked);
    const set = SET_QUESTIONS[`${u.matter}/${u.facet}`];
    if (all.length === 0 && set && !data.matters.get(u.matter)?.cells.has(`${u.facet}/any`)) {
      const same = answers({ questions: [{ ask: set }], rest: '' });
      if (same.length > 0) return void heard.push({ at, u, old: same, rank: 5 });
    }
    // Word for word one of the written ways to ask about something else: the reader knows better than the set question.
    const other = (a: EcoAnswer): boolean => (u.exact || (u.by === 'follow' && /\b(?:in|up|down|out|over|living|live) there\b|\binside\b/i.test(sentence))) && matterOfAsk(a, k).matter !== u.matter;
    // "I don't know of any" is no better than the older answer, which knows something.
    const newer = (a: EcoAnswer): boolean => (NEW_FIRST.has(a.ask) || (a.ask === 'need' && a.state === 'nothing') || (a.ask === 'rivals' && a.state === 'none' && u.matter === 'village.cold') || (EITHER.has(a.ask) && rng.next() < 0.5)) && usable(u, k, NOTHING.has(a.state));
    // "Could you please make a fire?" is no question whether they can.
    const old = u.by === 'order' ? [] : all.filter((a) => !(agrees(a, u, k) && (newer(a) || (other(a) && usable(u, k)))));
    heard.push({ at, u, old, rank: old.length > 0 ? 5 : u.rank });
  });
  heard.sort((a, b) => b.rank - a.rank || a.at - b.at);
  const main = heard[0];
  const matters = heard.map((h) => h.u.matter);
  const tone = toneIn(k, matters);
  const hurt = hurtAfter(k, matters, tone);
  const stance = stanceAfter(k, tone, hurt?.times ?? 0);
  const nothing: Answered = { text: '', parts: [], left: { state: { ...stateOf(talk), hurt }, errand: null, deal: null, foretold, tone }, stance };
  if (!main) return nothing;
  if (main.old.length === 0 && isStatement(main.u) && speaksToIntent(message)) return nothing;

  const pieces: Array<Piece & { at: number }> = [];
  const line = (): string => [...pieces].sort((a, b) => a.at - b.at).map((p) => p.spoken.text).join(' ');
  const add = (p: Piece | null, at: number): boolean => {
    if (!p || pieces.some((q) => q.spoken.text === p.spoken.text) || !fits(`${line()} ${p.spoken.text}`.trim())) return false;
    pieces.push({ ...p, at });
    return true;
  };
  for (const h of heard.slice(0, whole ? 3 : 1)) {
    if (pieces.length > 0 && (POLITE.has(h.u.matter) ? rng.next() < 0.5 : h.u.by === 'lost' || h.u.by === 'tells')) continue;
    if (h.old.length > 0) h.old.forEach((a, i) => {
      const spoken = lent.answer(a);
      if (!spoken) return;
      const asked = matterOfAsk(a, k, h.u.who);
      // "Do you trust me?" and "Why do you not trust me?" are one set question, but not the same one twice.
      add({ spoken, ...asked, facet: asked.matter === h.u.matter ? h.u.facet : asked.facet, state: a.state, thought: null, polite: false }, h.at + i / 10);
    });
    else add(speak(h.u, line()), h.at);
    if (sentencesIn(line()) >= 3) break;
  }
  const first = pieces[0];
  if (!first) return nothing;

  // They were asked the same a moment ago, they hear the voice for the first time, or they have more to say.
  const about = `${first.matter}/${first.facet}${first.who[0] === undefined ? '' : `#${first.who[0]}`}${ANOTHER_THING.has(first.matter) && first.thing ? `~${first.thing}` : ''}`.slice(0, 100);
  const before = talk.state?.asked.find((a) => a.about === about && talk.tick - a.tick < TICKS_PER_DAY / 2);
  const extra = (t: Thought, at: number): boolean => add(asPiece(lineFor(t, k, rng, at < 0 ? '' : line(), true), t), at);
  const main_ = NAMESPACE(first.matter);
  let turn: string | null = null;
  if (whole && talk.voice.times === 0 && !talk.state) { const s = lent.surprise(); if (s) add({ ...first, spoken: s }, -1); }
  else if (before && !CLOSED.has(main_) && main.u.by !== 'follow' && first.matter !== 'person.none') extra({ matter: 'act.again', facet: 'what', state: 'any', slots: {} }, -1);
  else if (whole && !CLOSED.has(main_) && main_ !== 'day' && first.thought && !NOTHING.has(first.state) && first.facet !== 'more' && rng.next() < 0.28) {
    const more = think({ ...main.u, matter: first.matter, facet: 'more', who: first.who }, { ...k, talk: { ...talk, state: stateAfter(k, first, null, null, about) } }).find((t) => t.matter === first.matter && t.facet === 'more');
    if (more) extra(more, 90);
  }
  if (whole && !errand && !NO_QUESTION_AFTER.has(first.matter) && talk.voice.times > 0 && !message.trim().endsWith('?') ? rng.next() < 0.3 : whole && !errand && rng.next() < 0.07) turn = ownQuestion(k, rng);
  if (turn && !extra({ matter: turn, facet: 'what', state: 'any', slots: {} }, 99)) turn = null;

  const text = line();
  const parts: EcoPartRecord[] = [...pieces].sort((a, b) => a.at - b.at).flatMap((p) => p.spoken.parts);
  const kept = pieces.map((p) => p.thought?.keep).find((x) => x) ?? null;
  const deal: DealAsked | null = null;
  const left: TalkLeft = { state: { ...stateAfter(k, first, turn, kept, about), hurt }, errand, deal, foretold, tone };
  return { text, parts, left, stance };
}

const asPiece = (spoken: Spoken | null, t: Thought): Piece | null => (spoken ? { spoken, matter: t.matter, facet: t.facet, state: t.state, who: t.who ?? [], thought: t, thing: null, polite: false } : null);
/** Is there anything of its own to say about it? `even`: even when that is only "none". */
const usable = (u: Understood, k: Knowing, even = true): boolean => {
  if (u.by === 'lost' || u.by === 'tells') return false;
  const best = think(u, k).find((t) => t.matter === u.matter);
  return best !== undefined && (even || !NOTHING.has(best.state)) && canSay(best, k);
};
/** "Can you build a boat?" is not answered by being able to build a hut: the set question knows what exactly was asked. */
const agrees = (a: EcoAnswer, u: Understood, k: Knowing): boolean => a.ask !== 'can' || think(u, k)[0]?.state === (a.state === 'yes' ? 'can' : 'cannot');
/** Something the voice says that the reader only half understood. */
const isStatement = (u: Understood): boolean => u.by === 'lost' || u.by === 'tells' || u.matter === 'claim.other';
/** The older lines answer a prophecy, a rule or a word of comfort by its kind. */
function speaksToIntent(message: string): boolean {
  if (/\?\s*$/.test(message.trim())) return false;
  const intent = understandIntent(message);
  return !['unclear', 'small_talk', 'greeting', 'life_question', 'origin_question'].includes(intent);
}

/** A message can be 600 characters long; what is kept of it is not. */
const clip = <T extends string | null>(text: T, most: number): T => (text === null ? text : (text.slice(0, most) as T));
/** What the conversation stands at now. Thanks and a nod change nothing about it. */
function stateAfter(k: Knowing, p: Piece, turn: string | null, keep: Thought['keep'] | null, about: string): TalkState {
  const old = k.talk.state;
  const stay = p.polite && old;
  const m = p.thought?.moment ?? null;
  const word = keep?.word ? { word: clip(keep.word.word, 40), means: clip(keep.word.means, 200) } : null;
  return {
    tick: k.talk.tick, matter: stay ? old.matter : p.matter, facet: stay ? old.facet : p.facet, state: stay ? old.state : p.state, who: stay ? old.who : p.who.slice(0, 3),
    moment: stay ? old.moment : m ? { kind: m.kind, tick: m.tick } : null, day: stay ? old.day : p.thought?.day ?? null, thing: stay ? old.thing : clip(p.thing, 80),
    waits: turn ? { turn, tick: k.talk.tick, who: null } : null,
    asked: [{ about, tick: k.talk.tick }, ...(turn ? [{ about: turn, tick: k.talk.tick }] : []), ...(old?.asked ?? []).filter((a) => a.about !== about)].slice(0, 12),
    name: keep?.name ?? old?.name ?? null,
    you: keep?.you ? [clip(keep.you, 200), ...(old?.you ?? []).filter((y) => y !== clip(keep.you!, 200))].slice(0, 6) : old?.you ?? [],
    words: word ? [word, ...(old?.words ?? []).filter((w) => w.word !== word.word)].slice(0, 12) : old?.words ?? [],
    hurt: old?.hurt ?? null,
  };
}

/** A question of their own that they have not asked lately. */
function ownQuestion(k: Knowing, rng: Rng): string | null {
  const asked = new Set(k.talk.state?.asked.map((a) => a.about) ?? []);
  // Whoever asks all the time does not listen.
  if (k.talk.state?.asked.slice(0, 4).some((a) => a.about.startsWith('turn.'))) return null;
  const open = [...k.data.matters.values()].filter((m) => NAMESPACE(m.id) === 'turn' && m.id !== 'turn.any' && !m.todo && !asked.has(m.id) && !(m.id === 'turn.name' && k.talk.state?.name) && k.data.count(`${m.id}/what/any`) > 0);
  return open.length ? rng.pick(open).id : null;
}
/** After an answer from the older lines the conversation goes on from where it was. */
function stateOf({ state: old, tick }: TalkFacts): TalkState {
  return old ? { ...old, tick, waits: null } : { tick, matter: 'voice.who', facet: 'what', state: 'any', who: [], moment: null, day: null, thing: null, waits: null, asked: [], name: null, you: [], words: [], hurt: null };
}
