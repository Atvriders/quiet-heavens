import { DEFAULT_WORLD_CONFIG, Rng, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { createWeatherFact } from '../facts/generate.js';
import { ensureWeatherThrough, weatherDay } from '../weather/table.js';
import { createDeity } from './deities.js';
import { addDevotion } from './devotion.js';
import { recordDevotionAct } from './priests.js';
import { getRegardRaw } from '../social/relationships.js';
import { offeringMultiplier } from './offerings.js';
import { followChance, followersCount } from '../ages/follow.js';
import { prophecyDaily } from './prophecy.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p10s17', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function spawnAt(sim: Sim, name: string, x: number, y: number): Human {
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function forceBelow(sim: Sim, threshold: number): void {
  let seed = 1;
  while (Rng.fromSeed(seed, 'p10-s17-test').next() >= threshold) seed++;
  sim.state.rng.religion = Rng.fromSeed(seed, 'p10-s17-test').s;
}

function rainDay(sim: Sim): number {
  ensureWeatherThrough(sim.state, 120);
  for (let d = 2; d <= 110; d++) {
    if (weatherDay(sim.state, d).precipMm > 0) return d;
  }
  throw new Error('no rain day in table');
}

function events(sim: Sim): Array<Record<string, unknown>> {
  return sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
}

describe('S17 Named day', () => {
  it('tells the day, a priest contests, rain falls that day, a witness follows and the priest pays', () => {
    const sim = makeSim();
    const day = rainDay(sim);
    const [mx, my] = sim.state.map!.meadow;
    const messenger = spawnAt(sim, 'Ash', mx, my);
    const witnesses = [
      spawnAt(sim, 'Cedar', mx + 1, my),
      spawnAt(sim, 'Birch', mx + 2, my),
      spawnAt(sim, 'Rowan', mx - 1, my),
    ];
    const priest = spawnAt(sim, 'Hazel', mx + 3, my);
    priest.lod = 'ACTIVE';
    const deity = createDeity(sim.state, {
      name: 'Kara',
      gloss: 'the river mother',
      domain: 'river',
      peopleId: priest.peopleId,
      origin: { kind: 'idol', artifactId: 1 },
    });
    addDevotion(sim.state, priest, deity.id, 0.7);
    for (let i = 0; i < 10; i++) recordDevotionAct(sim.state, priest, deity.id, 'worship');

    // The Creator told the messenger the day; the messenger has a crowd.
    const factId = createWeatherFact(sim.state, 'rain is coming in a few days', day);
    messenger.belief.pendingFacts.push({ factId, toldTick: 0 });
    sim.state.messengerId = messenger.id;
    sim.state.tick = 10;
    for (const w of witnesses) {
      getRegardRaw(sim.state, w.id, messenger.id).respect = 50;
      getRegardRaw(sim.state, w.id, priest.id).respect = 50;
    }
    const w0 = witnesses[0]!;
    w0.belief.heardVoice = true;
    w0.belief.trustInVoice = 0.2;
    const baseFollow = followChance(sim.state, witnesses[1]!, messenger);
    events(sim);
    forceBelow(sim, 0.8);

    // Daily: seeded Eco names the day; the ACTIVE priest gets a DECIDE to contest.
    prophecyDaily(sim.state, 0);
    const p = sim.state.prophecies[0]!;
    expect(p.kind).toBe('rain_on');
    expect(p.exactDay).toBe(true);
    expect(p.dueTick).toBe(tickAt(day, 0));
    const decide = sim.drainMindRequests().find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'contest_prophecy',
    );
    expect(decide).toBeDefined();
    expect(decide!.subjects).toEqual([priest.id]);
    expect(decide!.payload.prophecyId).toBe(p.id);
    // Scripted contest choice.
    const applied = sim.applyMindResult({
      requestId: decide!.id,
      worldId: decide!.worldId,
      kind: 'DECIDE',
      ok: true,
      source: 'llm',
      output: {
        choice: 'contest',
        reason: 'I say the day is wrong.',
        says: null,
        tags: { mentionsCreator: false, stanceToCreator: -0.2, thinksOfCreator: true, signature: 'none', emotions: ['anger'] },
      },
      memoriesWritten: [],
    }) as unknown as Array<Record<string, unknown>>;
    expect(p.contesterId).toBe(priest.id);
    expect(applied.find((e) => e.type === 'prophecy.contested')).toMatchObject({
      prophecyId: p.id,
      contesterId: priest.id,
    });

    // The named day comes with rain: the claim is fulfilled.
    sim.state.tick = p.dueTick;
    events(sim);
    prophecyDaily(sim.state, day);
    expect(p.resolved).toBe(true);
    expect(p.fulfilled).toBe(true);
    for (const w of witnesses) {
      expect(getRegardRaw(sim.state, w.id, messenger.id).respect).toBe(60);
      expect(getRegardRaw(sim.state, w.id, priest.id).respect).toBe(35);
      expect(offeringMultiplier(sim.state, w.id, deity.id)).toBe(0.5);
    }
    expect(w0.belief.trustInVoice).toBeCloseTo(0.3, 12);

    // Non-follower witnesses get one follow decision each, with +0.25.
    const follows = sim.drainMindRequests().filter(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'follow_messenger',
    );
    const w1 = witnesses[1]!;
    const req = follows.find((r) => r.subjects.includes(w1.id));
    expect(req).toBeDefined();
    expect(Number(req!.payload.joinChance)).toBeCloseTo(Math.min(1, baseFollow + 0.25), 12);
    sim.applyMindResult({
      requestId: req!.id,
      worldId: req!.worldId,
      kind: 'DECIDE',
      ok: true,
      source: 'llm',
      output: {
        choice: 'follow',
        reason: 'He named the day.',
        says: null,
        tags: { mentionsCreator: true, stanceToCreator: 0.4, thinksOfCreator: true, signature: 'none', emotions: ['hope'] },
      },
      memoriesWritten: [],
    });
    expect(w1.belief.messenger).toMatchObject({ messengerId: messenger.id, status: 'follower' });
    expect(followersCount(sim.state)).toBeGreaterThanOrEqual(1);
  });
});
