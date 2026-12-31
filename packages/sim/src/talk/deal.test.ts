// P15.5 C-DEAL: deals between the voice and one person.
import { TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { agree, play, reopened, say, until, toldBy, village } from '../../test/village.js';
import type { Human } from '../humans/model.js';
import { stateHash } from '../testing.js';
import { rewriteWeather } from '../weather/table.js';
import { talkFacts } from './facts.js';
import { errandStep } from './errands.js';

const DAY = TICKS_PER_DAY;
const clear = (sim: ReturnType<typeof village>, through = 30): void => {
  rewriteWeather(sim.state, 0, through, (d) => Object.assign(d, { sky: 'clear', precipMm: 0, windStrength: 0 }));
};
const deal = (sim: ReturnType<typeof village>, h: Human, text = 'If you gather wood today, I will send rain.') => {
  const answer = say(sim, h, text);
  expect(answer.left.deal).not.toBeNull();
  return answer.left.deal!;
};
const untilDone = (sim: ReturnType<typeof village>, h: Human): ReturnType<typeof play> => {
  const events: ReturnType<typeof play> = { events: [], requests: [] };
  for (let t = 0; t < 3 * DAY && !h.deal?.done && h.deal; t += 6) {
    const part = play(sim, 6);
    events.events.push(...part.events);
    events.requests.push(...part.requests);
  }
  return events;
};

describe('R7 C-DEAL: a deal with the voice', () => {
  it('reports a failed start if a promised build becomes impossible before the rain', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 103 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]!;
    const d = deal(sim, h, 'If I send rain, will you gather some wood for me?');
    // A pending deal is saved independently of the current village's knowledge.
    Object.assign(h.deal!, { act: 'BUILD', targetText: 'ship' });
    for (const human of sim.state.humans) human.knowledge = [];
    const events = sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.errand).toBeUndefined();
    expect(h.deal).toBeUndefined();
    expect(toldBy(events, h)).toEqual([d.failed]);
  });

  it('they begin: they do their part, say so, and thank when the voice has done its own', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 101 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    const d = deal(sim, h, 'If you gather wood today, I will send rain.');
    expect(d).toMatchObject({ act: 'GATHER_WOOD', wonder: 'rain', first: 'they' });
    expect(h.deal).toBeDefined();
    expect(h.errand).toBeDefined();
    const done = untilDone(sim, h);
    expect(h.deal?.done).toBe(true);
    expect(toldBy(done.events, h)).toHaveLength(1);
    const trust = h.belief.trustInVoice;
    const events = sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.deal).toBeUndefined();
    expect(toldBy(events, h)).toHaveLength(1);
    expect(h.belief.trustInVoice).toBeCloseTo(Math.min(1, trust + 0.08), 5);
    expect(h.diary?.life.some((m) => m.kind === 'kept')).toBe(true);
    expect(toldBy(done.events, h).concat(toldBy(events, h)).join(' ')).toMatch(/rain/i);
  });

  it('the voice begins: they wait, and do their part when they have seen it', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 103 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    const d = deal(sim, h, 'If I send rain, will you gather some wood for me?');
    expect(d).toMatchObject({ act: 'GATHER_WOOD', wonder: 'rain', first: 'voice' });
    expect(d.late).toBe('');
    expect(d.kept).toBe('');
    expect(h.errand).toBeUndefined();
    const early = play(sim, DAY);
    expect(toldBy(early.events, h)).toHaveLength(0);
    expect(h.errand).toBeUndefined();
    const seen = sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.deal).toBeDefined();
    expect(h.errand).toBeDefined();
    const rest = play(sim, 4 * DAY);
    expect(toldBy([...seen, ...rest.events], h)).toHaveLength(1);
    expect(h.deal).toBeUndefined();
    expect(h.errand).toBeUndefined();
  });

  it('the voice is late: they say so once after three days, and after ten it has broken its word', () => {
    const sim = village({ adults: 2, children: 0, food: 500, trust: 0.8, seed: 107 });
    clear(sim, 50);
    until(sim, 9 * 60);
    sim.performWonder({ kind: 'dry_spell', targetId: null });
    const h = sim.state.humans[0]! as Human;
    deal(sim, h, 'If you gather wood today, I will send rain.');
    untilDone(sim, h);
    expect(h.deal?.done).toBe(true);
    const trust = h.belief.trustInVoice;
    const five = play(sim, 5 * DAY);
    expect(toldBy(five.events, h)).toHaveLength(1);
    expect(h.deal).toBeDefined();
    play(sim, 7 * DAY);
    expect(h.deal).toBeUndefined();
    expect(h.belief.trustInVoice).toBeCloseTo(Math.max(0, trust - 0.1), 5);
    expect(h.belief.doubts).toContain('A promise was not kept.');
    expect(h.diary?.life.some((m) => m.kind === 'broken')).toBe(true);
    expect(talkFacts(sim.state, h, '').voice.promises.some((p) => p.status === 'broken')).toBe(true);
  });

  it('ordinary rain keeps the word as well', () => {
    const sim = village({ adults: 2, children: 0, food: 300, trust: 0.8, seed: 109 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    const today = Math.floor((sim.state.tick + 36) / DAY);
    rewriteWeather(sim.state, today, today + 2, (d) => Object.assign(d, d.dayIndex === today + 1
      ? { sky: 'rain', precipMm: 15, windStrength: 1 }
      : { sky: 'clear', precipMm: 0, windStrength: 0 }));
    deal(sim, h, 'If you gather wood today, I will send rain.');
    untilDone(sim, h);
    expect(h.deal?.done).toBe(true);
    const trust = h.belief.trustInVoice;
    const rain = play(sim, 2 * DAY);
    expect(h.deal).toBeUndefined();
    expect(h.belief.trustInVoice).toBeCloseTo(Math.min(1, trust + 0.08), 5);
    expect(h.diary?.life.some((m) => m.kind === 'kept')).toBe(true);
    expect(toldBy(rain.events, h)).toHaveLength(1);
  });

  it('their own part fails: they say so, and nobody owes anything', () => {
    const sim = village({ adults: 2, children: 0, food: 300, trust: 0.8, seed: 113 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    deal(sim, h, 'If you gather wood today, I will send rain.');
    expect(h.deal).toBeDefined();
    const trust = h.belief.trustInVoice;
    const e = h.errand!;
    e.fromTick = 0;
    e.dueTick = sim.state.tick;
    e.step = null;
    e.tries = 99;
    e.steps = 1;
    e.againTick = sim.state.tick + 1000;
    h.action = null;
    h.path = null;
    h.forcedAction = null;
    h.forcedTarget = undefined;
    errandStep(sim.state, h, null, null);
    const events = sim.state.eventBuffer.splice(0);
    expect(h.errand).toBeUndefined();
    expect(h.deal).toBeUndefined();
    expect(toldBy(events, h)).toHaveLength(1);
    expect(h.belief.trustInVoice).toBeCloseTo(trust, 5);
    expect(h.belief.doubts).not.toContain('A promise was not kept.');
    expect(h.diary?.life.some((m) => m.kind === 'broken')).toBe(false);
    expect(talkFacts(sim.state, h, '').voice.promises.some((p) => p.status === 'broken')).toBe(false);
    sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.deal).toBeUndefined();
  });

  it('a world saved between the two halves goes on in the same way', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 127 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    deal(sim, h, 'If you gather wood today, I will send rain.');
    untilDone(sim, h);
    expect(h.deal?.done).toBe(true);
    const again = reopened(sim);
    const a = sim.performWonder({ kind: 'rain', targetId: null });
    const b = again.performWonder({ kind: 'rain', targetId: null });
    expect(a.length).toBe(b.length);
    expect(stateHash(again)).toBe(stateHash(sim));
    expect(h.deal).toBeUndefined();
    expect((again.state.humans.find((x) => x.id === h.id) as Human).deal).toBeUndefined();
  });

  // Found in the review of 2.2.0: whatever errand came to its end settled the deal, also one that had nothing to do with it.
  it('something else asked in between is not their part: they do both, and only then is it the voice\'s turn', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 101 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    const d = deal(sim, h, 'If you gather wood today, I will send rain.');
    agree(sim, h, { act: 'GATHER_REEDS', done: 'The reeds: {got}.', failed: 'No reeds.', lacking: 'No reeds, {why}.' });
    expect(h.errand).toMatchObject({ act: 'GATHER_REEDS' });
    const told: string[] = [];
    for (let t = 0; t < DAY && !told.length; t += 1) told.push(...toldBy(play(sim, 1).events, h));
    expect(told).toHaveLength(1);
    expect(told[0]).toMatch(/reeds/i);
    expect(h.deal).toMatchObject({ act: 'GATHER_WOOD', done: false });
    const rest = untilDone(sim, h);
    expect(h.deal).toMatchObject({ act: 'GATHER_WOOD', done: true });
    expect(toldBy(rest.events, h)).toHaveLength(1);
    expect(toldBy(rest.events, h)[0]!.slice(-20)).toBe(d.done.slice(-20));
    sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.deal).toBeUndefined();
    expect(h.diary?.life.some((m) => m.kind === 'kept')).toBe(true);
  });

  it('something else asked before the voice has done its part does not end the deal', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 103 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    deal(sim, h, 'If I send rain, will you gather some wood for me?');
    agree(sim, h, { act: 'GATHER_REEDS' });
    const early = play(sim, 2 * DAY);
    expect(toldBy(early.events, h)).toHaveLength(1);
    expect(h.errand).toBeUndefined();
    expect(h.deal).toMatchObject({ act: 'GATHER_WOOD', first: 'voice', errandStarted: false });
    sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.errand).toMatchObject({ act: 'GATHER_WOOD' });
    const rest = play(sim, 4 * DAY);
    expect(toldBy(rest.events, h)).toHaveLength(1);
    expect(h.deal).toBeUndefined();
  });

  it('when the rain comes while they are busy for the voice, they finish that first and tell of both', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 103 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    deal(sim, h, 'If I send rain, will you gather some wood for me?');
    agree(sim, h, { act: 'GATHER_REEDS', done: 'The reeds: {got}.', failed: 'No reeds.', lacking: 'No reeds, {why}.' });
    const seen = sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.errand).toMatchObject({ act: 'GATHER_REEDS' });
    const rest = play(sim, 4 * DAY);
    const told = toldBy([...seen, ...rest.events], h);
    expect(told).toHaveLength(2);
    expect(told[0]).toMatch(/reeds/i);
    expect(told[1]).not.toMatch(/reeds/i);
    expect(h.deal).toBeUndefined();
    expect(h.errand).toBeUndefined();
  });

  it('the same thing asked once more is still the one deal, and is done once', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 101 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    const d = deal(sim, h, 'If you gather wood today, I will send rain.');
    agree(sim, h, { act: 'GATHER_WOOD' });
    const done = untilDone(sim, h);
    expect(h.deal?.done).toBe(true);
    expect(toldBy(done.events, h).map((t) => t.slice(-20))).toEqual([d.done.slice(-20)]);
    play(sim, DAY);
    expect(h.errand).toBeUndefined();
  });

  it('how it ended is remembered, whoever began: kept, broken, or not done', () => {
    const start = (seed: number, text: string) => {
      const sim = village({ adults: 4, children: 0, food: 400, trust: 0.8, seed });
      clear(sim, 40);
      until(sim, 9 * 60);
      const h = sim.state.humans[0]! as Human;
      deal(sim, h, text);
      expect(talkFacts(sim.state, h, '').lastDeal).toBeUndefined();
      return { sim, h, ended: () => talkFacts(sim.state, h, '').lastDeal };
    };
    const theirs = start(101, 'If you gather wood today, I will send rain.');
    untilDone(theirs.sim, theirs.h);
    theirs.sim.performWonder({ kind: 'rain', targetId: null });
    expect(theirs.ended()).toMatchObject({ act: 'GATHER_WOOD', wonder: 'rain', ended: 'kept', tick: theirs.sim.state.tick });

    const mine = start(103, 'If I send rain, will you gather some wood for me?');
    mine.sim.performWonder({ kind: 'rain', targetId: null });
    play(mine.sim, 4 * DAY);
    expect(mine.h.deal).toBeUndefined();
    expect(mine.ended()).toMatchObject({ wonder: 'rain', ended: 'kept' });

    const late = start(107, 'If you gather wood today, I will send rain.');
    late.sim.performWonder({ kind: 'dry_spell', targetId: null });
    untilDone(late.sim, late.h);
    play(late.sim, 11 * DAY);
    expect(late.ended()).toMatchObject({ wonder: 'rain', ended: 'broken' });

    const failed = start(103, 'If I send rain, will you gather some wood for me?');
    Object.assign(failed.h.deal!, { act: 'BUILD', targetText: 'ship' });
    for (const human of failed.sim.state.humans) human.knowledge = [];
    failed.sim.performWonder({ kind: 'rain', targetId: null });
    expect(failed.ended()).toMatchObject({ act: 'BUILD', wonder: 'rain', ended: 'failed' });
  });

  it('goes on the same after saving and opening while the deal waits behind another errand', () => {
    const sim = village({ adults: 4, children: 0, food: 250, trust: 0.8, seed: 101 });
    clear(sim, 20);
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    deal(sim, h, 'If you gather wood today, I will send rain.');
    agree(sim, h, { act: 'GATHER_REEDS' });
    const again = reopened(sim);
    play(sim, 2 * DAY);
    play(again, 2 * DAY);
    expect(stateHash(again)).toBe(stateHash(sim));
    expect(h.deal?.done).toBe(true);
  });
});
