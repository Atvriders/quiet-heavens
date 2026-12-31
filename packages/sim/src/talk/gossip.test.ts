// P15.7 C-GOSSIP: news goes from mouth to mouth in the simulation.
import { TICKS_PER_DAY, TICKS_PER_YEAR, type MindRequest, type NewsKnown, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, village } from '../../test/village.js';
import type { Human } from '../humans/model.js';
import { noteMoment, recordMoments } from './diary.js';
import { newsFor } from './gossip.js';

const DAY = TICKS_PER_DAY;

const at = (h: Human, x: number, y: number): void => {
  h.x = x;
  h.y = y;
};

const emptyDiaries = (sim: ReturnType<typeof village>): void => {
  for (const h of sim.state.humans) h.diary = { days: [], life: [] };
};

describe('R7 C-GOSSIP: news in the world', () => {
  it('whoever stands within six tiles of a quarrel has seen it, whoever sleeps has not', () => {
    const sim = village({ adults: 4, children: 2, food: 200, seed: 201 });
    const [a, b, watcher, far, oldChild, youngChild] = sim.state.humans as [
      Human, Human, Human, Human, Human, Human,
    ];
    const sleeper = watcher;
    at(a, 10, 10);
    at(b, 11, 10);
    at(watcher, 12, 10);
    at(far, 19, 10);
    at(oldChild, 10, 12);
    at(youngChild, 10, 14);
    oldChild.birthTick = sim.state.tick - 7 * TICKS_PER_YEAR;
    youngChild.birthTick = sim.state.tick - 3 * TICKS_PER_YEAR;
    (sleeper as unknown as { action: unknown }).action = { kind: 'SLEEP' };
    const argued = { seq: 1, tick: sim.state.tick, type: 'human.argued', humanId: a.id, otherId: b.id, cause: 'food' } as unknown as SimEvent;
    recordMoments(sim.state, [argued]);
    const seen = (h: Human) => h.diary?.life.find((m) => m.kind === 'argued' && m.part === 'saw');
    expect(seen(sleeper)).toBeUndefined();
    expect(seen(far)).toBeUndefined();
    expect(seen(youngChild)).toBeUndefined();
    expect(seen(oldChild)).toMatchObject({ kind: 'argued', part: 'saw', who: [a.id, b.id], w: 4 });
    // The two who quarrelled have their own moment, not a witness's.
    expect(a.diary?.life.some((m) => m.kind === 'argued' && m.part === 'did')).toBe(true);
  });

  it('the news is at most five days old, never light, never about the listener, and about somebody else first', () => {
    const sim = village({ adults: 4, children: 0, food: 200, seed: 203 });
    const [teller, listener, x, y] = sim.state.humans as [Human, Human, Human, Human];
    emptyDiaries(sim);
    const now = sim.state.tick;
    noteMoment(sim.state, teller, now - 6 * DAY, { kind: 'fished', part: 'did', who: [], thing: 'fish', w: 9 });
    noteMoment(sim.state, teller, now - DAY, { kind: 'cooked', part: 'did', who: [], thing: 'fish', w: 3 });
    noteMoment(sim.state, teller, now - DAY, { kind: 'argued', part: 'saw', who: [listener.id], thing: 'food', w: 8 });
    noteMoment(sim.state, teller, now - DAY, { kind: 'built', part: 'did', who: [], thing: 'hut', w: 9 });
    noteMoment(sim.state, teller, now - 3 * DAY, { kind: 'made_up', part: 'saw', who: [x.id, y.id], w: 4 });
    sim.state.mindRuntime.ecoMode = true;
    const news = newsFor(sim.state, teller, listener);
    expect(news).not.toBeNull();
    expect(news!.teller).toBe(teller.id);
    expect(news!.known).toBe(false);
    expect(news!.moment.kind).toBe('made_up');
    expect(news!.moment.tick).toBe(now - 3 * DAY);
    expect(news!.moment.weight).toBeGreaterThanOrEqual(4);
    expect(now - news!.moment.tick).toBeLessThanOrEqual(5 * DAY);
    expect(news!.moment.who.some((w) => w.id === listener.id)).toBe(false);
  });

  it('whoever heard it knows it, with two less weight, and nobody tells them again', () => {
    const sim = village({ adults: 4, children: 0, food: 200, seed: 207 });
    const [teller, listener, other] = sim.state.humans as [Human, Human, Human];
    emptyDiaries(sim);
    sim.state.mindRuntime.ecoMode = true;
    sim.state.gossipTold = [];
    const now = sim.state.tick;
    noteMoment(sim.state, teller, now, { kind: 'argued', part: 'did', who: [other.id], thing: 'food', w: 4 });
    const news = newsFor(sim.state, teller, listener) as NewsKnown;
    expect(news).not.toBeNull();
    expect(news.moment.kind).toBe('argued');
    const scene = (id: string): MindRequest => ({
      id,
      worldId: sim.state.worldId,
      kind: 'CONVERSE_SCENE',
      tier: 'fast',
      priority: 2,
      createdTick: now,
      expiresTick: now + 36,
      subjects: [teller.id, listener.id],
      persons: [],
      payload: { news },
      memoryQuery: '',
    } as unknown as MindRequest);
    const apply = (id: string): void => {
      const req = scene(id);
      sim.state.mindRequests.push(req);
      sim.applyMindResult({
        requestId: id, worldId: sim.state.worldId, kind: 'CONVERSE_SCENE', ok: true,
        source: 'template', memoriesWritten: [],
        output: {
          lines: [
            { speaker: teller.name, text: 'Have you heard?', gesture: null, mentionsCreator: false, stance: 0 },
            { speaker: listener.name, text: 'No.', gesture: null, mentionsCreator: false, stance: 0 },
          ],
          coined: [], outcomes: [], told: true,
        },
      });
    };
    apply('gossip-1');
    apply('gossip-2');
    const heard = listener.diary!.life.filter((m) => m.kind === 'argued');
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({ part: 'saw', w: 2, tick: now, who: [teller.id, other.id] });
    const again = newsFor(sim.state, teller, listener);
    expect(again === null || again.moment.kind !== 'argued' || again.moment.tick !== now).toBe(true);
  });

  it('news dies out', () => {
    const sim = village({ adults: 4, children: 0, food: 300, seed: 209 });
    sim.state.mindRuntime.ecoMode = true;
    emptyDiaries(sim);
    const [a, b] = sim.state.humans as [Human, Human];
    const firstTick = sim.state.tick;
    const argued = { seq: 1, tick: firstTick, type: 'human.argued', humanId: a.id, otherId: b.id, cause: 'food' } as unknown as SimEvent;
    recordMoments(sim.state, [argued]);
    const out = play(sim, 15 * DAY);
    const told = out.requests
      .filter((r) => r.request.kind === 'CONVERSE_SCENE')
      .map((r) => r.request.payload.news as NewsKnown | undefined)
      .filter((n): n is NewsKnown => Boolean(n))
      .filter((n) => n.moment.kind === 'argued' && n.moment.tick === firstTick);
    expect(told).toHaveLength(0);
  });
});
