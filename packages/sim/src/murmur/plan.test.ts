import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, tickAt, type MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import {
  forecastTextFor, FORECAST_DAYS, murmurPlanPayload, peopleDigestFor, placeWhispers, scheduleWhispers, spreadOverDays,
  whisperHistoryFor, type QueuedWhisper,
} from '../index.js';

function makeSim(over: { whispersPerDay?: 1 | 2 | 3 | 4 | 5; seed?: number } = {}): Sim {
  const cfg = {
    ...DEFAULT_WORLD_CONFIG,
    seed: over.seed ?? 13,
    size: 'S' as const,
    murmur: { ...DEFAULT_WORLD_CONFIG.murmur, enabled: true, whispersPerDay: over.whispersPerDay ?? 3 },
  };
  return Sim.create({ worldId: 'w_p62plan', config: cfg });
}

function landNearMeadow(sim: Sim, k: number): [number, number] {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  let seen = 0;
  for (let r = 0; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[y * map.size + x]!))) continue;
        if (seen === k) return [x, y];
        seen += 1;
      }
    }
  }
  throw new Error('no land near the meadow');
}

function spawn(sim: Sim, name: string, k: number): Human {
  const [x, y] = landNearMeadow(sim, k);
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function creatorMessage(sim: Sim, toIds: number[]) {
  deliverCreatorMessage(sim.state, {
    threadId: 1, messageId: 1, toIds, text: 'Do you hear me?', kind: 'speech', factId: null,
  });
}

function planWhisper(target: string, n: number): { target: string; text: string; tactic: string; rationale: string } {
  const tactics = ['credit', 'silence', 'tangible', 'weather', 'grievance', 'fear', 'pride'] as const;
  return { target, text: `Whisper number ${n} for you.`, tactic: tactics[n % tactics.length]!, rationale: `r${n}` };
}

function applyPlan(sim: Sim, req: MindRequest, whispers: Array<{ target: string; text: string; tactic: string; rationale: string }>) {
  return sim.applyMindResult({
    requestId: req.id, worldId: req.worldId, kind: req.kind, ok: true, source: 'template',
    output: { assessment: 'test', whispers, notes: 'n' }, memoriesWritten: [],
  }) as unknown as Array<Record<string, unknown>>;
}

describe('P6.2 digest', () => {
  it('includes exactly 7 forecast days', () => {
    const sim = makeSim();
    spawn(sim, 'Ash', 0);
    const text = forecastTextFor(sim.state);
    const lines = text.split('\n');
    expect(FORECAST_DAYS).toBe(7);
    expect(lines).toHaveLength(7);
    expect(lines[0]).toMatch(/^today: /);
    expect(lines[6]).toMatch(/^day \+6: /);
  });

  it('is public only: no REFLECT insight, no Creator thread text, no private thought — but public utterances and events', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    a.lifeSummary = 'PRIVATE-REFLECT-TOKEN lives in my summary.';
    a.recentMoments = ['You thought: PRIVATE-THOUGHT-TOKEN in the dark'];
    // A Creator thread message lands as a story in the sim.
    deliverCreatorMessage(sim.state, {
      threadId: 1, messageId: 1, toIds: [a.id], text: 'PRIVATE-THREAD-TOKEN spoken by the voice', kind: 'speech', factId: null,
    });
    a.recentLines = ['The river is high today.'];
    sim.state.publicLog.push({ tick: sim.state.tick, text: 'Ash built a hut.', people: [a.id] });
    const payload = murmurPlanPayload(sim.state);
    const everything = [payload.peopleDigest, payload.forecastText, payload.publicEvents, payload.whisperHistory, payload.murmurNotes].join('\n');
    expect(everything).not.toContain('PRIVATE-REFLECT-TOKEN');
    expect(everything).not.toContain('PRIVATE-THREAD-TOKEN');
    expect(everything).not.toContain('PRIVATE-THOUGHT-TOKEN');
    expect(payload.peopleDigest).toContain('The river is high today.');
    expect(payload.publicEvents).toContain('Ash built a hut.');
    expect(peopleDigestFor(sim.state)).toContain('Ash');
  });

  it('records public events from the sim tick and never whispers or creator messages', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    sim.step(2);
    creatorMessage(sim, [a.id]);
    const events = sim.step(1);
    expect(events.some((e) => e.type === 'creator.message')).toBe(true);
    expect(sim.state.publicLog.some((e) => /PRIVATE/.test(e.text))).toBe(false);
    expect(sim.state.publicLog.every((e) => e.tick >= 0)).toBe(true);
  });
});

describe('P6.2 planning cadence', () => {
  it('requests MURMUR_PLAN every 3 game days while awake: 4 requests over 12 days', () => {
    const sim = makeSim({ whispersPerDay: 1 });
    const a = spawn(sim, 'Ash', 0);
    sim.step(5);
    creatorMessage(sim, [a.id]);
    // Wake happens on tick 5; the first plan is requested right away.
    const seenAt: number[] = [];
    const end = sim.state.tick + 12 * TICKS_PER_DAY - 1;
    for (let i = 0; i < 100_000 && sim.state.tick < end; i++) {
      sim.step(1);
      const reqs = sim.drainMindRequests();
      const plan = reqs.find((r) => r.kind === 'MURMUR_PLAN');
      if (plan) {
        seenAt.push(plan.createdTick);
        expect(plan.priority).toBe(4);
        expect(plan.payload.whispersAvailable).toBe(3);
        expect(String(plan.payload.forecastText).split('\n')).toHaveLength(7);
        expect(typeof plan.payload.peopleDigest).toBe('string');
        applyPlan(sim, plan, [planWhisper('Ash', seenAt.length)]);
      }
    }
    expect(seenAt).toHaveLength(4);
    expect(seenAt[0]).toBe(6); // the wake tick is 5; mindTick plans on the next tick
    for (let i = 1; i < seenAt.length; i++) {
      expect(seenAt[i]! - seenAt[i - 1]!).toBe(3 * TICKS_PER_DAY);
    }
  });

  it('with whispersPerDay 5 a plan proposes up to 15 whispers and all 15 are placed over its 3 days', () => {
    const sim = makeSim({ whispersPerDay: 5 });
    const a = spawn(sim, 'Ash', 0);
    sim.step(5);
    creatorMessage(sim, [a.id]);
    sim.step(1);
    const reqs = sim.drainMindRequests();
    const plan = reqs.find((r) => r.kind === 'MURMUR_PLAN');
    expect(plan).toBeDefined();
    expect(plan!.payload.whispersAvailable).toBe(15);
    const whispers = Array.from({ length: 15 }, (_, i) => planWhisper('Ash', i));
    const events = applyPlan(sim, plan!, whispers);
    expect(events.filter((e) => e.type === 'whisper')).toHaveLength(5);
    expect(sim.state.murmur.queue).toHaveLength(10);
    const applyTick = sim.state.tick;
    let placedTotal = 5;
    while (sim.state.tick < applyTick + 2 * TICKS_PER_DAY) {
      const out = sim.step(1);
      placedTotal += out.filter((e) => e.type === 'whisper').length;
    }
    expect(placedTotal).toBe(15);
    expect(sim.state.murmur.whispers).toHaveLength(15);
    expect(sim.state.murmur.queue).toHaveLength(0);
    const days = new Set(sim.state.murmur.whispers.map((w) => w.day));
    expect(days.size).toBe(3);
  });

  it('spreads the plan over three days by interleaving', () => {
    const items = Array.from({ length: 6 }, (_, i): QueuedWhisper => ({
      target: 'Ash', text: `w${i}`, tactic: 'fear', rationale: '',
    }));
    expect(spreadOverDays([0, 1, 2, 3, 4, 5], 3)).toEqual([0, 3, 1, 4, 2, 5]);
    expect(scheduleWhispers(items, 3).map((w) => w.text)).toEqual(['w0', 'w3', 'w1', 'w4', 'w2', 'w5']);
  });
});

describe('P6.2 outcomes', () => {
  it('fills faithAfter10d on day 20 for a whisper placed on day 10, equal to the target faith that day', () => {
    const sim = makeSim({ whispersPerDay: 1 });
    const a = spawn(sim, 'Ash', 0);
    a.belief.faith = 60;
    sim.state.tick = tickAt(10, 0) + 30;
    creatorMessage(sim, [a.id]);
    sim.state.murmur.queue.push({ target: 'Ash', text: 'A whisper on day ten.', tactic: 'fear', rationale: '' });
    // place on day 10 through the budget path
    const placed = placeWhispers(sim.state);
    expect(placed).toHaveLength(1);
    expect(sim.state.eventBuffer.some((e) => e.type === 'whisper')).toBe(true);
    const w = sim.state.murmur.whispers[0]!;
    expect(w.day).toBe(10);
    expect(w.faithAfter10d).toBeNull();

    // Day 19: still nothing.
    sim.state.tick = tickAt(19, 0) - 3;
    sim.step(5);
    expect(w.faithAfter10d).toBeNull();

    // Day 20: filled with the person's faith at day 20.
    a.belief.faith = 33;
    sim.state.tick = tickAt(20, 0) - 3;
    sim.step(5);
    expect(w.faithAfter10d).not.toBeNull();
    expect(w.faithAfter10d).toBe(a.belief.faith);
    expect(w.faithAfter10d).toBeLessThan(60);

    // whisperHistoryFor reports the outcome.
    expect(whisperHistoryFor(sim.state)).toContain('day 10');
    expect(whisperHistoryFor(sim.state)).toContain('faith 60');
  });
});
