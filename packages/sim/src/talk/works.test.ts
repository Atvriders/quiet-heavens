// P15.4 C-WORKS: a temple, a shrine, a ship or a raft for the voice.
import { TICKS_PER_DAY, type ErrandAsked, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { agree, say, play, until, village, reopened, toldBy } from '../../test/village.js';
import type { Human } from '../humans/model.js';
import { stateHash } from '../testing.js';
import { siteRequired } from '../build/basic.js';
import { talkFacts } from './facts.js';

const DAY = TICKS_PER_DAY;
const templeSite = (sim: ReturnType<typeof village>) => sim.state.structures.find((s) => s.kind === 'temple' && s.builtTick === null);
const agreeTemple = (sim: ReturnType<typeof village>, h: Human): ErrandAsked => {
  const answer = say(sim, h, 'Build me a temple.');
  expect(answer.left.errand).not.toBeNull();
  return answer.left.errand!;
};
const forceTemple = (sim: ReturnType<typeof village>, h: Human): void => {
  agree(sim, h, { act: 'BUILD', target: 'temple', done: 'A temple stands.', failed: 'It still is not finished.', lacking: 'It still is not finished.' });
};

describe('R7 C-WORKS: work for the voice', () => {
  it('a temple is begun at once, belongs to the voice, and they come to say that it stands', () => {
    const sim = village({ adults: 30, children: 0, food: 120, knows: ['MASONRY'], trust: 0.8, seed: 61 });
    let h = sim.state.humans[0]! as Human;
    let errand: ErrandAsked | null = null;
    for (const p of sim.state.humans as Human[]) {
      const answer = say(sim, p, 'Build me a temple.');
      if (answer.left.errand?.act === 'BUILD' && answer.left.errand.target === 'temple') { h = p; errand = answer.left.errand; break; }
    }
    expect(errand).not.toBeNull();
    const site = templeSite(sim);
    expect(site).toBeDefined();
    expect(site!.data.forVoice).toBe(h.id);
    expect(h.errand?.siteId).toBe(site!.id);
    site!.delivered = siteRequired(site!).map((r) => ({ ...r }));
    expect(talkFacts(sim.state, h, '').village.building).toBe('temple');
    expect(talkFacts(sim.state, h, '').errand?.thing).toBe('temple');
    const events: SimEvent[] = [];
    for (let d = 0; d < 32 && site!.builtTick === null; d++) events.push(...play(sim, DAY).events);
    expect(site!.builtTick).not.toBeNull();
    expect(toldBy(events, h).join(' ')).toMatch(/temple/i);
  });

  it('whoever agreed gives it at most four hours of a day, and the others help', () => {
    const sim = village({ adults: 8, children: 0, food: 200, knows: ['MASONRY'], trust: 0.8, seed: 67 });
    const h = sim.state.humans[0]! as Human;
    forceTemple(sim, h);
    const site = templeSite(sim)!;
    site.data.work = 10000;
    site.data.workTicks = 0;
    site.delivered = siteRequired(site).map((r) => ({ ...r }));
    play(sim, 3 * DAY);
    expect(site.data.workTicks ?? 0).toBeGreaterThan(24 * 3);
    if (h.errand) expect(h.errand.today?.ticks ?? 0).toBeLessThanOrEqual(24);
  });

  it('thirty people are asked and one temple is begun', () => {
    const sim = village({ adults: 30, children: 0, food: 100, knows: ['MASONRY'], trust: 0.8, seed: 71 });
    const people = sim.state.humans as Human[];
    for (const h of people) say(sim, h, 'Build me a temple.');
    expect(sim.state.structures.filter((s) => s.kind === 'temple' && s.builtTick === null)).toHaveLength(1);
  });

  it('whoever had it built has five more faith, once', () => {
    const sim = village({ adults: 4, children: 0, food: 100, knows: ['MASONRY'], trust: 0.8, seed: 73 });
    const h = sim.state.humans[0]! as Human;
    agreeTemple(sim, h);
    const site = templeSite(sim)!;
    site.data.work = 1;
    site.data.workTicks = 0;
    site.delivered = siteRequired(site).map((r) => ({ ...r }));
    h.x = site.x;
    h.y = site.y;
    h.action = null;
    h.path = null;
    const faith = h.belief.faith;
    play(sim, 20);
    expect(site.builtTick).not.toBeNull();
    expect(h.belief.faith).toBeCloseTo(Math.min(100, faith + 5), 5);
    play(sim, 20);
    expect(h.belief.faith).toBeCloseTo(Math.min(100, faith + 5), 5);
  });

  it('a world saved in the middle of the work finishes it on the same tick', () => {
    const sim = village({ adults: 8, children: 0, food: 150, knows: ['MASONRY'], trust: 0.8, seed: 79 });
    until(sim, 9 * 60);
    const h = sim.state.humans[0]! as Human;
    forceTemple(sim, h);
    play(sim, 60);
    const again = reopened(sim);
    const a = play(sim, 12 * DAY);
    const b = play(again, 12 * DAY);
    const sa = sim.state.structures.find((s) => s.kind === 'temple');
    const sb = again.state.structures.find((s) => s.kind === 'temple');
    expect(sa?.builtTick).not.toBeNull();
    expect(sa?.builtTick).toBe(sb?.builtTick);
    expect(stateHash(again)).toBe(stateHash(sim));
    expect(a.events.length).toBe(b.events.length);
  });

  it('after thirty days without an end they give up and say so', () => {
    const sim = village({ adults: 2, children: 0, food: 600, knows: ['MASONRY'], trust: 0.8, seed: 83 });
    const h = sim.state.humans[0]! as Human;
    const answer = say(sim, h, 'Build me a temple.');
    expect(answer.left.errand).not.toBeNull();
    const site = templeSite(sim)!;
    site.data.work = 1000000;
    site.data.workTicks = 0;
    site.delivered = siteRequired(site).map((r) => ({ ...r }));
    const events = sim.step(31 * DAY);
    expect(h.errand).toBeUndefined();
    expect(toldBy(events, h).join(' ')).toMatch(/temple/i);
  });
});
