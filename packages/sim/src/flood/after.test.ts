import { PROMISE_PATIENCE_DAYS, updateCreatorPromisesDaily } from '../creator/promises.js';
import { promisesNoFlood, TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { village } from '../../test/village.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { kill } from '../humans/life.js';
import { ageOf, type Human } from '../humans/model.js';
import { tellStoryDirect } from '../story/stories.js';
import { pressureView } from '../views/pressure.js';
import { floodStoryText } from './after.js';
import { floodHourly } from './flood.js';

function keepAlive(sim: ReturnType<typeof village>): void {
  for (const h of sim.state.humans) {
    if (h.alive) Object.assign(h.needs, { satiety: 100, hydration: 100, energy: 100, warmth: 100, health: 100 });
  }
  sim.drainMindRequests();
}

function runFlood(sim: ReturnType<typeof village>): void {
  const state = sim.state;
  const f = state.flood!;
  for (let i = 0; i < f.endTick - f.calledTick + 300 && state.flood; i++) {
    keepAlive(sim);
    sim.step(1);
  }
  expect(state.flood).toBeUndefined();
}

describe('r6 C-FLOOD §10 and C-REFUGE §8: after the water', () => {
  it('every survivor over six holds the story, in these words, and it is told on', () => {
    const sim = village({ adults: 4, children: 0, seed: 3, food: 100 });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    runFlood(sim);
    const story = state.stories.find(
      (s) => s.originKind === 'event' && s.importance === 10 && s.originalText.startsWith('The great water came over the land.'),
    );
    expect(story).toBeDefined();
    expect(story!.originalText).toBe(
      'The great water came over the land. Nobody was lost. We went up to the high ground and waited until it went back.',
    );
    expect(story!.originalText).toBe(floodStoryText(0, 0, 0));
    const survivors = state.humans.filter((h) => h.alive && ageOf(h, state.tick) > 6);
    expect(survivors.length).toBeGreaterThan(0);
    for (const h of survivors) {
      const v = story!.versions.find((x) => x.holderId === h.id);
      expect(v).toBeDefined();
      expect(v!.text).toBe(story!.originalText);
      expect(v!.fidelity).toBe(1);
    }
    const teller = survivors[0]!;
    const laterId = sim.createHuman({ name: 'After', sex: 'F', x: teller.x, y: teller.y, surprise: true, ageYears: 20 }).humanId;
    const later = state.humans.find((h) => h.id === laterId)!;
    later.birthTick = state.tick;
    expect(story!.versions.some((v) => v.holderId === later.id)).toBe(false);
    tellStoryDirect(state, teller, later, story!);
    expect(story!.versions.some((v) => v.holderId === later.id)).toBe(true);
  }, 60_000);

  it('it tells where they were when it began to fall, and says nothing of a high ground that nobody went to', () => {
    expect(floodStoryText(3, 20, 9, 12)).toBe(
      'The great water came over the land. It took 3 of us. Some of us lived on the great ship. Some of us lived in the high house. The rest went up to the high ground and waited until it went back.',
    );
    expect(floodStoryText(0, 20, 0, 0)).toBe('The great water came over the land. Nobody was lost. Some of us lived on the great ship. We waited there until it went back.');
    expect(floodStoryText(0, 0, 0, 0)).toBe('The great water came over the land. Nobody was lost. It did not reach our homes, and then it went back.');
    expect(floodStoryText(0, 0, 0, 5)).toBe(floodStoryText(0, 0, 0));
  });

  it('with nobody lost it says so; called off while it waits there is no story', () => {
    const sim = village({ adults: 2, children: 0, seed: 3, food: 80 });
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    runFlood(sim);
    const story = sim.state.stories.find(
      (s) => s.originKind === 'event' && s.importance === 10 && s.originalText.includes('Nobody was lost.'),
    );
    expect(story).toBeDefined();
    expect(story!.originalText).not.toContain('It took');
    expect(story!.originalText).toContain('The great water came over the land.');

    const off = village({ adults: 2, children: 0, seed: 3, food: 40 });
    off.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    off.performWonder({ kind: 'low_water' });
    expect(off.state.flood).toBeUndefined();
    expect(
      off.state.stories.some((s) => s.originKind === 'event' && s.originalText.startsWith('The great water came over the land.')),
    ).toBe(false);
    for (let i = 0; i < 20; i++) off.step(1);
    expect(
      off.state.stories.some((s) => s.originKind === 'event' && s.originalText.startsWith('The great water came over the land.')),
    ).toBe(false);
  }, 60_000);

  it('a promise that it will never come again is not kept by a wonder, does not run out, and is broken by the next great water', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const state = sim.state;
    const [a] = state.humans as [Human, Human];
    deliverCreatorMessage(state, {
      threadId: 1,
      messageId: 1,
      toIds: [a.id],
      text: 'No great water will come again.',
      kind: 'speech',
      factId: null,
    });
    const promise = state.creatorPromises?.find((p) => p.humanId === a.id && p.status === 'open');
    expect(promise).toBeDefined();
    expect(promisesNoFlood(promise!.text)).toBe(true);
    sim.performWonder({ kind: 'rain' });
    expect(promise!.status).toBe('open');
    state.tick += (PROMISE_PATIENCE_DAYS + 1) * TICKS_PER_DAY;
    updateCreatorPromisesDaily(state);
    expect(promise!.status).toBe('open');
    const beforeTrust = a.belief.trustInVoice;
    const events = sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    expect(promise!.status).toBe('broken');
    expect(events.some((e) => e.type === 'promise.broken' && e.promiseId === promise!.id)).toBe(true);
    const memory = events.find((e) => e.type === 'memory.write' && e.humanId === a.id);
    expect(memory).toBeDefined();
    expect(memory!.type === 'memory.write' ? memory!.importance : 0).toBe(8);
    expect(a.belief.trustInVoice).toBeCloseTo(beforeTrust - 0.3, 5);
  });

  it('whoever starves while the water stands is counted among the lost, whoever dies of old age is not', () => {
    const sim = village({ adults: 4, children: 0, seed: 3 });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const f = state.flood!;
    const [a, b, c, d] = state.humans as [Human, Human, Human, Human];
    state.tick = f.riseTick - 1;
    kill(state, a, 'starvation');
    expect(f.lost).toBe(0);
    state.tick = f.riseTick + 1;
    kill(state, b, 'starvation');
    expect(f.lost).toBe(1);
    kill(state, c, 'old_age');
    expect(f.lost).toBe(1);
    kill(state, d, 'drowning');
    expect(f.lost).toBe(2);
  });

  it('what the water takes is marked as taken by the water, what burns is not', () => {
    const water = village({ adults: 2, children: 0, seed: 3, food: 40 });
    water.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const wf = water.state.flood!;
    const hut = water.state.structures.find((s) => s.kind === 'hut' && s.builtTick !== null)!;
    expect(hut).toBeDefined();
    for (let i = 0; i < 250; i++) {
      water.state.tick = wf.highTick + i * 6;
      floodHourly(water.state);
    }
    const taken = water.state.burnedStructures?.find((b) => b.structureId === hut.id);
    expect(taken?.by).toBe('water');
    expect(pressureView(water.state).burnedStructures.find((b) => b.structureId === hut.id)?.by).toBe('water');

    const fire = village({ adults: 2, children: 0, seed: 3, food: 40 });
    const fh = fire.state.structures.find((s) => s.kind === 'hut' && s.builtTick !== null)!;
    fh.condition = 1;
    fire.performWonder({ kind: 'lightning', x: fh.x, y: fh.y });
    const burned = fire.state.burnedStructures?.find((b) => b.structureId === fh.id);
    expect(burned).toBeDefined();
    expect(burned?.by).toBeUndefined();

    const quake = village({ adults: 2, children: 0, seed: 3, food: 40 });
    const qh = quake.state.structures.find((s) => s.kind === 'hut' && s.builtTick !== null)!;
    qh.condition = 1;
    quake.performWonder({ kind: 'quake', x: qh.x, y: qh.y });
    const shaken = quake.state.burnedStructures?.find((b) => b.structureId === qh.id);
    expect(shaken?.by).toBe('quake');
  });
});
