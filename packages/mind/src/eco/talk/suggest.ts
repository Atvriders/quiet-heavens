import { Rng, TICKS_PER_DAY, type ActionKind, type NamedId, type TalkFacts } from '@qh/contracts';
import { NAMESPACE, readSentence, sameDays, whoIsMeant } from './read.js';
import { indexFor } from './talk.js';
import type { TalkData } from './types.js';

/**
 * C-TALK-PAGE: a few things worth saying to this person now. They are written ways to ask, chosen by what happened to them and
 * by what was said last, and each of them is read back before it is shown: nobody is offered a question that is not understood.
 */

/** Short questions about what was just said. */
const FOLLOW = [['why', 'Why?', /./], ['who', 'Who was with you?', /^(?:day|event)\./], ['where', 'Where was that?', /^(?:day|event)\./], ['more', 'Tell me more.', /./]] as const;
/** What goes on talking about itself; after a greeting or a joke there is nothing to ask further. */
const TALKED_OF = new Set(['self', 'fav', 'day', 'work', 'person', 'village', 'event', 'world', 'voice', 'big']);
/** While they are busy for the voice, it can take that back (C-ERRAND §6). */
const TAKE_BACK = "You don't have to do that any more.";
const ERRANDS: Readonly<Record<string, string>> = { FISHING: 'ask.fish', HUNTING: 'ask.hunt', FORAGING: 'ask.food', BUILDING: 'ask.build', COOKING: 'ask.cook', CRAFTING: 'ask.craft' };
/** How much a kind of question is worth, when there is one. */
const WORTH: Readonly<Record<string, number>> = { life: 3, people: 2.6, day: 2.2, ask: 2, self: 2, village: 1.6, voice: 1.3, play: 1.1, world: 1, big: 1 };
/** As somebody writes who takes care: the short ones, without chat spelling. */
const PLAIN = /^(?=.{5,46}$)[A-Z][^.!?…]*[.!?]$/;
/** ... and by itself: "they" and "you two" need somebody who was named before. */
const NOT_ALONE = /\b(?:they|them|their|two)\b/i;
const CHAT = /\b(?:u|ur|r|im|ive|dont|didnt|cant|wont|isnt|doesnt|cuz|wanna|gonna|gotta|pls|plz|whats|whos|hows|wheres|thats|lol|ok|hey|yo|bro)\b/i;

const byCell = new WeakMap<TalkData, Map<string, string[]>>();
function plainWays(data: TalkData): Map<string, string[]> {
  let map = byCell.get(data);
  if (!map) {
    byCell.set(data, (map = new Map()));
    for (const w of data.ways) if (PLAIN.test(w.text) && !CHAT.test(w.text) && !NOT_ALONE.test(w.text)) map.set(w.cell, [...(map.get(w.cell) ?? []), w.text]);
  }
  return map;
}

interface Idea {
  cell: string;
  who?: NamedId;
}

function ideasFor(talk: TalkFacts, has: (cell: string) => boolean, acts: (matter: string) => ActionKind | null): Record<string, Idea[]> {
  const some = (...cells: string[]): Idea[] => cells.filter(has).map((cell) => ({ cell }));
  const sides = (matter: string, ...facets: string[]): Idea[] => some(...facets.map((f) => `${matter}/${f}`));
  const near = talk.people.filter((p) => p.alive && ['partner', 'friend', 'child', 'parent', 'sibling', 'rival'].includes(p.tie)).slice(0, 6);
  return {
    life: talk.life.filter((m) => talk.tick - m.tick < 20 * TICKS_PER_DAY).slice(0, 4).flatMap((m) => sides(`event.${m.kind}`, 'what', 'how', 'why', 'feel')),
    people: near.flatMap((p) => ['person/what', 'person/feel', 'person.met/how', ...(p.quarrel ? ['person.quarrel/why'] : [])].filter(has).map((cell) => ({ cell, who: { id: p.id, name: p.name } }))),
    day: some('day.before/what', 'day.today/what', 'day.tomorrow/what', 'day.now/why'),
    // Nothing that they would have to say no to.
    ask: talk.errand ? [] : talk.skills.filter((s) => s.level >= 5 && ERRANDS[s.skill] && !talk.lacks.some((l) => l.act === acts(ERRANDS[s.skill]!))).flatMap((s) => sides(ERRANDS[s.skill]!, 'what')),
    self: some('self.wish/what', 'self.fear/what', 'self.proud/what', 'self.regret/what', 'self.best_day/what', 'self.nature/what', 'self.habit/what', 'self.secret/what', 'self.childhood/what', 'fav.food/what', 'fav.place/what'),
    village: some('village.news/what', 'village.best/who', 'village.leader/who', 'village.trouble/what', 'village.life/what', 'village.others/what'),
    voice: [...some('voice.who/what', 'voice.trust/is', 'voice.want/what'), ...(talk.voice.told.length ? some('voice.told/what') : []), ...(talk.voice.wonders.length ? some('voice.wonders/what') : [])],
    play: some('play.joke/what', 'play.riddle/what', 'play.story/what', 'play.song/what'),
    world: talk.world.around.slice(0, 12).flatMap((a) => sides(`world.${a.thing}`, 'feel', 'where')),
    big: some('big.god/what', 'big.love/what', 'big.death/what', 'big.happiness/what', 'big.meaning/what', 'big.soul/what', 'big.time/what'),
  };
}

/** `seed` changes with every message, so that the offer does, too. */
export function suggestionsFor(now: TalkFacts, me: NamedId, data: TalkData, seed: number, most = 5): string[] {
  const talk = sameDays(now);
  const index = indexFor(data);
  const ways = plainWays(data);
  const rng = Rng.fromSeed(seed >>> 0, `suggest|${me.id}`);
  const reads = (text: string, matter: string): boolean => readSentence(text, whoIsMeant(text, talk, me, index.isWord), talk, data, index).matter === matter;
  const asked = new Set(talk.state?.asked.map((a) => a.about.split('~')[0]) ?? []);
  const out: string[] = [];
  const last = talk.state && talk.tick - talk.state.tick < TICKS_PER_DAY && TALKED_OF.has(NAMESPACE(talk.state.matter)) ? talk.state : null;
  if (last) {
    const there = new Set([...data.cells.values()].filter((c) => c.matter === last.matter).map((c) => c.facet));
    for (const [facet, text, fits] of FOLLOW) if (out.length < 2 && facet !== last.facet && there.has(facet) && fits.test(last.matter) && !asked.has(`${last.matter}/${facet}`) && reads(text, last.matter)) out.push(text);
  }
  const ideas = ideasFor(talk, (cell) => ways.has(cell) && !asked.has(cell) && !data.matters.get(cell.split('/')[0]!)?.todo, (matter) => data.matters.get(matter)?.act?.kind ?? null);
  const kinds = Object.keys(ideas).filter((k) => ideas[k]!.length > 0).map((k) => ({ k, at: rng.next() ** (1 / WORTH[k]!) })).sort((a, b) => b.at - a.at);
  const room = talk.errand ? most - 1 : most;
  for (const { k } of kinds) {
    if (out.length >= room) break;
    for (let tries = 0; tries < 4; tries++) {
      const idea = rng.pick(ideas[k]!);
      const text = rng.pick(ways.get(idea.cell)!).replaceAll('<x>', idea.who?.name ?? '').replaceAll('<place>', talk.world.places[0]?.name ?? 'the hill');
      if (/\s{2}|\s[?.!]/.test(text) || out.includes(text) || !reads(text, idea.cell.split('/')[0]!)) continue;
      out.push(text);
      break;
    }
  }
  return talk.errand ? [...out, TAKE_BACK] : out;
}
