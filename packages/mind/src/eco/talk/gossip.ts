// P15.7 C-GOSSIP: the lines two neighbours say to each other about news.
import { Rng, type MomentKind, type NewsKnown, type PersonContext, type TalkFacts } from '@qh/contracts';
import type { EcoWorldView } from '../types.js';
import type { TalkData } from './types.js';
import { lineFor, type Spoken } from './say.js';
import type { Knowing } from './think/core.js';
import { momentText, whenText } from './words.js';

const GOOD = new Set<MomentKind>([
  'birth', 'bond', 'made_up', 'friends', 'fed', 'fed_me', 'taught', 'taught_me', 'learned',
  'built', 'made', 'wrote', 'fished', 'hunted', 'cooked', 'courted', 'cared', 'cared_for_me',
  'traded', 'climbed', 'explored', 'crossed', 'well_again', 'aboard', 'voice', 'wonder',
  'answered', 'kept', 'came_true', 'sign', 'rescued', 'story', 'visitor', 'errand',
]);
const BAD = new Set<MomentKind>([
  'death', 'argued', 'fought', 'rivals', 'missed', 'buried', 'moved', 'lost_home', 'ill',
  'hunger', 'cold', 'storm', 'drought', 'flood', 'turned_away', 'broken', 'mob', 'split',
]);

export type NewsTone = 'good' | 'bad' | null;
export const newsTone = (kind: MomentKind): NewsTone => (BAD.has(kind) ? 'bad' : GOOD.has(kind) ? 'good' : null);

/** A small Knowing for a scene, where only the lines of gossip are asked for. */
export function gossipKnowing(
  req: { createdTick: number },
  view: EcoWorldView,
  person: PersonContext,
  data: TalkData,
): Knowing {
  const talk = {
    tick: req.createdTick,
    nature: [],
    origin: 'made',
    things: [],
    skills: {},
    builder: null,
    standing: 0,
    errand: null,
    lacks: [],
    deal: null,
    doubts: [],
    days: [],
    night: { slept: true, dream: null },
    plans: [],
    life: [],
    people: [],
    village: { people: person.peopleName, village: null },
    world: { season: view.season, timeOfDay: view.timeOfDay },
    state: null,
    voice: { times: 1, firstTick: null, lastTick: null, told: [], prayers: [], wonders: [], promises: [], foretold: [] },
  } as unknown as TalkFacts;
  return { talk, me: person, facts: null, view, data, message: '' };
}

export function gossipTell(k: Knowing, news: NewsKnown, rng: Rng): Spoken | null {
  const m = news.moment;
  return lineFor({
    matter: 'gossip.tell',
    facet: 'what',
    state: m.part === 'saw' ? 'saw' : 'own',
    slots: { event: momentText(m, k.me.name, 'neighbour'), when: whenText(k.talk.tick, m.tick) },
  }, k, rng);
}

/** C-GOSSIP §3: the reaction follows from what it is and whom the listener likes. */
export function gossipReaction(news: NewsKnown, rng: Rng): string {
  if (news.known) return 'knew';
  const tone = newsTone(news.moment.kind);
  const like = news.liking;
  if (like !== null && like >= 20) {
    if (tone === 'good') return 'glad';
    if (tone === 'bad') return 'sorry';
  }
  if (like !== null && like <= -10) return 'spite';
  if (like === null || tone === null) return 'plain';
  if (tone === 'good') return rng.next() < 0.25 ? 'envy' : 'plain';
  return 'plain';
}

export function gossipReact(
  k: Knowing,
  news: NewsKnown,
  rng: Rng,
  subjectName: string,
  him: string,
): Spoken | null {
  const state = gossipReaction(news, rng);
  const he = him === 'her' ? 'she' : him === 'him' ? 'he' : 'they';
  const his = him === 'her' ? 'her' : him === 'him' ? 'his' : 'their';
  return lineFor({
    matter: 'gossip.react',
    facet: 'what',
    state,
    slots: { who: subjectName, him, he, his },
  }, k, rng);
}

export function gossipMore(
  k: Knowing,
  _news: NewsKnown,
  rng: Rng,
  subjectName: string,
  him: string,
): Spoken | null {
  const state = rng.next() < 0.5 ? 'ask' : 'guess';
  const he = him === 'her' ? 'she' : him === 'him' ? 'he' : 'they';
  const his = him === 'her' ? 'her' : him === 'him' ? 'his' : 'their';
  return lineFor({
    matter: 'gossip.more',
    facet: 'what',
    state,
    slots: { who: subjectName, him, he, his },
  }, k, rng);
}

export function gossipEnd(k: Knowing, rng: Rng): Spoken | null {
  return lineFor({ matter: 'gossip.end', facet: 'what', state: 'any', slots: {} }, k, rng);
}
