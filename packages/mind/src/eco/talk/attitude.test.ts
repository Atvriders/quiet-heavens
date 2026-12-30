// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-ATTITUDE: what they think of the voice after it has spoken.
import { describe, expect, it } from 'vitest';
import { CRUEL, TICKS_PER_DAY, type MindRequest, type Moment } from '@qh/contracts';
import { SCHEMAS } from '../../schemas.js';
import { EcoEngine } from '../engine.js';
import { extractFeatures } from '../features.js';
import { factsOf, people, talkWith } from './testing.js';

const [parent, elder] = people() as [MindRequest, MindRequest];
const engine = new EcoEngine();
type Belief = { faith: number; trust: number; stance: number; heardVoice: boolean; doubtReason: string | null; unansweredPrayers: number };
const beliefOf = (req: MindRequest): Belief => (req.payload.facts as { belief: Belief }).belief;

/** Somebody who has never heard the voice, or has got to know it. What the simulation does with an answer is done here, too. */
function meet(from: MindRequest, trust = 0, stance = 0, seed = 7): ReturnType<typeof talkWith> & { tell(message: string, minutes?: number): number; stance(): number; trust(): number } {
  const start = structuredClone(from);
  const talk = factsOf(start);
  Object.assign(talk, { state: null });
  Object.assign(talk.voice, { times: Math.round(trust / 0.05), promises: [], prayers: [], wonders: [], foretold: [], told: [] });
  const set = (req: MindRequest, b: Partial<Belief>): void => {
    const now = { heardVoice: true, faith: 40, trust, stance, doubtReason: null, unansweredPrayers: 0, ...(req.payload.facts as { belief?: Belief }).belief, ...b };
    req.payload.facts = { ...(req.payload.facts as object), belief: now, ill: false };
    req.payload.belief = { ...(req.payload.belief as object | undefined), faith: now.faith, stance: now.stance };
  };
  set(start, { faith: trust > 0 ? 45 : 0, trust, stance });
  const p = talkWith(start, seed, engine);
  return {
    ...p,
    stance: () => beliefOf(p.req).stance,
    trust: () => beliefOf(p.req).trust,
    tell: (message, minutes = 60) => {
      set(p.req, { trust: Math.min(1, beliefOf(p.req).trust + 0.05) });
      const { left } = p.say(message, minutes);
      set(p.req, { stance: p.stanceOf(), trust: Math.max(0, beliefOf(p.req).trust - (left.tone <= CRUEL ? 0.15 : 0)) });
      return beliefOf(p.req).stance;
    },
  };
}
const ASK = ['What did you do yesterday?', 'Do you like the sea?', 'Who is your best friend?', 'What are you afraid of?', 'Where do you live?', 'What makes you happy?'];
const DO = ['Gather some wood, please.', 'Rest a little, please.', 'Sit by the water, please.', 'Go and explore, please.', 'Pray to me, please.', 'Drink something, please.'];
/** Of all the requests that depend on what they want, and not on what they can: how many does somebody agree to? */
function helps(make: (seed: number) => ReturnType<typeof meet>): number {
  const n = { yes: 0, no: 0 };
  for (let seed = 1; seed <= 25; seed++) for (const message of DO) {
    const { left } = make(seed).say(message, 1440);
    if (left.errand) n.yes++;
    else if (left.state.state === 'no' || left.state.state === 'hurt') n.no++;
  }
  expect(n.yes + n.no).toBeGreaterThan(75);
  return n.yes / (n.yes + n.no);
}

describe('C-ATTITUDE: how they come to stand to the voice', () => {
  it('interest and kind words win them over slowly, and words alone only so far', () => {
    for (const who of [parent, elder]) {
      const p = meet(who);
      expect(p.tell('Hello! How are you?')).toBeGreaterThan(-0.05);
      const way = Array.from({ length: 24 }, (_, i) => p.tell(ASK[i % ASK.length]!, 240));
      expect(way[5]).toBeGreaterThan(0.05);
      expect(way.at(-1)).toBeGreaterThan(way[5]!);
      expect(way.at(-1)).toBeLessThan(0.55);
      // Flattery lifts them a little higher, and there it stays.
      const flattered = meet(who);
      const high = Array.from({ length: 24 }, () => flattered.tell('I love you.', 240)).at(-1)!;
      expect(high).toBeGreaterThan(way.at(-1)!);
      expect(high).toBeLessThan(0.75);
    }
  });

  it('deeds count for more than words', () => {
    const rain: Moment = { kind: 'wonder', tick: 0, part: 'saw', who: [], where: null, thing: 'rain', count: null, weight: 6 };
    const seen = meet(parent, 0.8, 0.3);
    const talk = factsOf(seen.req);
    talk.voice.wonders = [rain, rain];
    talk.voice.promises = [{ text: 'I will send you rain', status: 'kept', tick: 0 }];
    const unseen = meet(parent, 0.8, 0.3);
    for (const m of ASK) {
      seen.tell(m);
      unseen.tell(m);
    }
    expect(seen.stance()).toBeGreaterThan(unseen.stance() + 0.2);
    // ... and a broken word for much less
    const broken = meet(parent, 0.5, 0.3);
    factsOf(broken.req).voice.promises = [{ text: 'I will send you rain', status: 'broken', tick: 0 }];
    for (const m of ASK) broken.tell(m);
    expect(broken.stance()).toBeLessThan(unseen.stance() - 0.15);
  });

  it('cruel words hurt at once, are remembered, and are made good with an apology', () => {
    const p = meet(parent, 0.5, 0.4);
    const after = p.tell('You are stupid.');
    expect(after).toBeLessThan(0.15);
    expect(factsOf(p.req).state!.hurt).toMatchObject({ times: 1 });
    p.tell('I will destroy you.');
    expect(p.stance()).toBeLessThan(-0.2);
    expect(p.trust()).toBeLessThan(0.35);
    expect(factsOf(p.req).state!.hurt).toMatchObject({ times: 2 });
    // One kind word undoes nothing.
    p.tell('I love you.');
    expect(factsOf(p.req).state!.hurt).toMatchObject({ times: 2 });
    const no = p.say('Why do you not trust me?');
    expect(no.ids.join(), no.text).toContain('voice.trust/why/hurt');
    const sorry = p.say('I am sorry.');
    expect(sorry.ids.join(), sorry.text).toContain('act.sorry/what/hurt');
    expect(factsOf(p.req).state!.hurt).toMatchObject({ times: 1 });
    p.say('Forgive me, please.');
    expect(factsOf(p.req).state!.hurt).toBeNull();
    // ... or time heals it
    const q = meet(parent, 0.5, 0.4);
    q.tell('You are stupid.');
    q.say('Hello!', 11 * 1440);
    expect(factsOf(q.req).state!.hurt).toBeNull();
  });

  it('whoever is treated well helps, and whoever is treated badly does not, and says why', () => {
    const well = helps((seed) => meet(parent, 0.4, 0.35, seed));
    const hurt = (seed = 7): ReturnType<typeof meet> => {
      const p = meet(parent, 0.4, 0.3, seed);
      for (const m of ['You are stupid.', 'I will destroy you.', 'I hate you.']) p.tell(m, 30);
      return p;
    };
    const badly = helps(hurt);
    expect(well).toBeGreaterThan(0.65);
    expect(badly).toBeLessThan(well / 2);
    const p = hurt();
    const no = DO.map((m) => p.say(m)).find((a) => !a.left.errand && /what\/hurt/.test(a.ids.join()));
    expect(no, 'nobody says that it still hurts').toBeDefined();
    expect(p.say('Why not?').left.state.matter).toMatch(/^ask\./);
  });

  it('at the first word most wait and see, and some take nothing on trust', () => {
    const first = Array.from({ length: 60 }, (_, seed) => meet(parent, 0, 0, seed + 1).say('Do you trust me?').ids.join());
    const wary = first.filter((id) => id.includes('feel/doubting')).length;
    expect(wary).toBeGreaterThan(3);
    expect(wary).toBeLessThan(30);
  });

  it('leaves requests without these facts, and what an AI model is asked for, as they were', () => {
    const without = structuredClone(parent);
    delete without.payload.talk;
    without.payload.creatorMessage = 'You are stupid.';
    const old = new EcoEngine().complete(without, [], extractFeatures(without, [], 7)) as { tags: { stanceToCreator: number }; left?: unknown };
    expect(old.left).toBeUndefined();
    expect(Math.abs(old.tags.stanceToCreator)).toBeLessThanOrEqual(1);
    expect(Object.keys(SCHEMAS.REPLY.shape)).not.toContain('left');
    expect(TICKS_PER_DAY).toBe(144);
  });
});
