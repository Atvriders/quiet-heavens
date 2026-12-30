import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MOMENT_KINDS, TICKS_PER_DAY, type MindRequest, type Moment, type TalkFacts, type TalkLeft, type TalkState } from '@qh/contracts';
import { EcoEngine } from '../engine.js';
import { extractFeatures } from '../features.js';
import { RecentUse } from '../recent.js';
import { ECO_SCHEMAS } from '../../schemas.js';
import { readSentence, whoIsMeant, type Index } from './read.js';
import type { TalkData } from './types.js';

/** For tests only: five people out of real worlds (eco/fixtures/talk-people.jsonl), and a way to talk to them. */
const fixture = (name: string): string => readFileSync(fileURLToPath(new URL(`../../../eco/fixtures/${name}`, import.meta.url)), 'utf8');
export const people = (): MindRequest[] => fixture('talk-people.jsonl').trim().split('\n').map((row) => JSON.parse(row) as MindRequest);
export const factsOf = (req: MindRequest): TalkFacts => req.payload.talk as TalkFacts;

/** The same person after a full life: one moment of every kind, with somebody they know, on the side that is asked for. */
export function withLife(req: MindRequest, part: Moment['part']): MindRequest {
  const out = structuredClone(req);
  const talk = factsOf(out);
  const who = talk.people.filter((p) => p.tie !== 'stranger').map(({ id, name }) => ({ id, name }));
  talk.life = MOMENT_KINDS.map((kind, i) => ({
    kind, part, tick: talk.tick - 200 * i - 20, who: who.length ? [who[i % who.length]!] : [], where: i % 3 === 0 ? null : 'by the river', count: null, weight: 3 + (i % 7),
    thing: { learned: 'FIRE', taught: 'FISHING', taught_me: 'COOKING', built: 'hut', made: 'stone_knife', fished: 'fish', hunted: 'deer', missed: 'deer', cooked: 'fish', wonder: 'rain', climbed: 'the old hill', explored: 'the long shore', traded: 'stone', fed: 'fish', fed_me: 'fish', errand: 'FISH', flood: null }[kind as string] ?? null,
  }));
  return out;
}

/** Talks to one person. What the conversation leaves behind goes into the next question, as the simulation does it. */
export function talkWith(start: MindRequest, seed = 7, engine = new EcoEngine()): {
  say(message: string, minutes?: number): { text: string; left: TalkLeft; ids: string[] };
  req: MindRequest;
  /** how they stand to the voice after the last answer (C-ATTITUDE) */
  stanceOf(): number;
} {
  const req = structuredClone(start);
  const recent = new RecentUse();
  let n = 0;
  let stance = 0;
  return {
    req,
    stanceOf: () => stance,
    say: (message, minutes = 10) => {
      const ticks = Math.max(1, Math.round((minutes / 1440) * TICKS_PER_DAY));
      const talk = factsOf(req);
      Object.assign(req, { id: `${start.id}:${++n}`, createdTick: req.createdTick + ticks });
      talk.tick += ticks;
      req.payload.creatorMessage = message;
      const raw = engine.complete(req, [], extractFeatures(req, [], seed, recent.view(req)));
      const out = ECO_SCHEMAS.REPLY.parse(raw);
      recent.record(req, raw);
      talk.state = structuredClone(out.left!.state);
      talk.voice.times++;
      stance = out.tags.stanceToCreator;
      const { parts } = raw as { parts: Array<{ fragmentId: string }> };
      return { text: out.reply, left: out.left as TalkLeft, ids: parts.map((p) => p.fragmentId) };
    },
  };
}

export interface Heard { text: string; took: string; want: string; ok: boolean; /** something was said before it */ after: boolean }
/** Reads every sentence of eco/fixtures/heard.txt with these ways to ask. */
export function heard(data: TalkData, index: Index): Heard[] {
  const [parent] = people() as [MindRequest];
  const base = factsOf(parent);
  const { id, name } = parent.persons[0]!;
  const living = base.people.filter((p) => p.alive);
  const [friend, partner] = (['friend', 'partner'] as const).map((tie) => living.find((p) => p.tie === tie)!) as [(typeof living)[number], (typeof living)[number]];
  const names: Record<string, string> = { friend: friend.name, partner: partner.name, place: base.world.places[0]?.name ?? 'the hill' };
  return fixture('heard.txt').split('\n').filter((row) => row.trim() && !row.startsWith('#')).map((row) => {
    const m = /^(?:\(([a-z_.]+)\/([a-z]+)\) )?(.+?) => ([^;]+)(?:; word:(.+))?$/.exec(row.trim());
    if (!m) throw new Error(`heard.txt: cannot read "${row}"`);
    const [, matter, facet, typed = '', wanted = '', word] = m;
    const state: TalkState | null = matter
      ? { tick: base.tick - 1, matter, facet: facet as TalkState['facet'], state: 'any', who: matter.startsWith('person') ? [friend.id] : [], moment: null, day: matter.startsWith('day.before') ? 1 : null, thing: matter === 'play.choice' ? 'a bird|a fish' : matter === 'play.strange_word' ? 'car' : null, waits: null, asked: [], name: null, you: [], words: [], hurt: null }
      : null;
    // "Do you want children?" is only a question about nobody when they have none.
    const talk: TalkFacts = { ...base, state, ...(wanted.startsWith('person.none') ? { people: [] } : {}) };
    const text = typed.replace(/\{(\w+)\}/g, (all, key: string) => names[key] ?? all);
    const u = readSentence(text, whoIsMeant(text, talk, { id, name }, index.isWord), talk, data, index);
    const got = [`${u.matter}/${u.facet}`, ...(u.or ?? []).map((o) => `${o.matter}/${o.facet}`)];
    const is = (want: string): boolean => (want.startsWith('!') ? !got.slice(0, 1).some((g) => fits(want.slice(1), g)) : got.some((g) => fits(want, g)));
    return { text: typed, took: got[0]!, want: wanted.trim(), ok: wanted.split(',').some((w) => is(w.trim())) && (!word || u.word === word), after: matter !== undefined };
  });
}
const fits = (want: string, got: string): boolean => (want.endsWith('/*') ? got.startsWith(want.slice(0, -1)) : got === want);
