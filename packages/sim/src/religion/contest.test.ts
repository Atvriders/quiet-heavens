import { DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { createWeatherFact } from '../facts/generate.js';
import { ensureWeatherThrough, weatherDay } from '../weather/table.js';
import { createDeity } from './deities.js';
import { addDevotion } from './devotion.js';
import { recordDevotionAct } from './priests.js';
import { getRegardRaw } from '../social/relationships.js';
import { followChance } from '../ages/follow.js';
import { offeringMultiplier } from './offerings.js';
import { claimProphecy, prophecyDaily } from './prophecy.js';
import {
  NAMED_DAY_AUDIENCE_TILES,
  contestOutcome,
  contestProphecy,
  nameRainDay,
  namedDayDaily,
} from './contest.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p10contest', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function spawnAt(sim: Sim, name: string, x: number, y: number, ageYears = 30): Human {
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function events(sim: Sim): Array<Record<string, unknown>> {
  return sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
}

function forceBelow(sim: Sim, threshold: number): void {
  let seed = 1;
  while (Rng.fromSeed(seed, 'p10-contest-test').next() >= threshold) seed++;
  sim.state.rng.religion = Rng.fromSeed(seed, 'p10-contest-test').s;
}

function rainDay(sim: Sim, from = 2): number {
  ensureWeatherThrough(sim.state, 120);
  for (let d = from; d <= 110; d++) {
    if (weatherDay(sim.state, d).precipMm > 0) return d;
  }
  throw new Error('no rain day in table');
}

function dryDay(sim: Sim, from = 2): number {
  ensureWeatherThrough(sim.state, 120);
  for (let d = from; d <= 110; d++) {
    if (weatherDay(sim.state, d).precipMm === 0) return d;
  }
  throw new Error('no dry day in table');
}

function setupNamedDay(sim: Sim, day: number): {
  messenger: Human;
  witnesses: Human[];
  factId: number;
} {
  const [mx, my] = sim.state.map!.meadow;
  const messenger = spawnAt(sim, 'Ash', mx, my);
  const witnesses = [
    spawnAt(sim, 'Cedar', mx + 1, my),
    spawnAt(sim, 'Birch', mx + 2, my),
    spawnAt(sim, 'Rowan', mx - 1, my),
  ];
  const factId = createWeatherFact(sim.state, 'rain is coming in a few days', day);
  messenger.belief.pendingFacts.push({ factId, toldTick: sim.state.tick });
  sim.state.messengerId = messenger.id;
  sim.state.tick = 10;
  return { messenger, witnesses, factId };
}

function makePriest(sim: Sim, name: string, x: number, y: number, deityName: string): { human: Human; deityId: number } {
  const human = spawnAt(sim, name, x, y);
  const deity = createDeity(sim.state, {
    name: deityName,
    gloss: 'a name',
    domain: 'river',
    peopleId: human.peopleId,
    origin: { kind: 'idol', artifactId: 1 },
  });
  addDevotion(sim.state, human, deity.id, 0.7);
  for (let i = 0; i < 10; i++) recordDevotionAct(sim.state, human, deity.id, 'worship');
  return { human, deityId: deity.id };
}

describe('P10.1 C-CONTEST', () => {
  it('a messenger told of rain names the day in public', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const messenger = spawnAt(sim, 'Ash', mx, my);
    const w1 = spawnAt(sim, 'Cedar', mx + 1, my);
    const w2 = spawnAt(sim, 'Birch', mx + 2, my);
    const day = rainDay(sim);
    const factId = createWeatherFact(sim.state, 'rain is coming in a few days', day);
    messenger.belief.pendingFacts.push({ factId, toldTick: 0 });
    sim.state.messengerId = messenger.id;
    sim.state.tick = 10;
    forceBelow(sim, 0.8);
    events(sim);
    // Only two adults are within 6 tiles: no public occasion yet.
    namedDayDaily(sim.state);
    expect(sim.state.prophecies).toHaveLength(0);
    // The third adult arrives; the seeded Eco roll claims rain_on with exactDay.
    spawnAt(sim, 'Rowan', mx - 1, my);
    forceBelow(sim, 0.8);
    namedDayDaily(sim.state);
    expect(sim.state.prophecies).toHaveLength(1);
    const p = sim.state.prophecies[0]!;
    expect(p.kind).toBe('rain_on');
    expect(p.exactDay).toBe(true);
    expect(p.dueTick).toBe(tickAt(day, 0));
    expect(p.text).toMatch(/rain/i);
    expect(p.witnessIds.sort()).toEqual([w1.id, w2.id, sim.state.humans.at(-1)!.id].sort());
    expect(p.witnessIds).toHaveLength(3);
    expect(Math.max(...p.witnessIds.map((id) => Math.abs(sim.state.humans.find((h) => h.id === id)!.x - mx)))).toBeLessThanOrEqual(
      NAMED_DAY_AUDIENCE_TILES,
    );
    expect(events(sim).filter((e) => e.type === 'prophecy.claimed')).toHaveLength(1);
    // Naming the same told day a second time creates no second claim.
    forceBelow(sim, 0.8);
    namedDayDaily(sim.state);
    expect(sim.state.prophecies).toHaveLength(1);
  });

  it('a priest who hears it may contest; only the first contester counts', () => {
    const sim = makeSim();
    const day = rainDay(sim);
    const { messenger, witnesses } = setupNamedDay(sim, day);
    const [mx, my] = sim.state.map!.meadow;
    const p1 = makePriest(sim, 'Hazel', mx + 3, my, 'Kara');
    const p2 = makePriest(sim, 'Linden', mx + 4, my, 'Tova');
    const p = nameRainDay(sim.state, messenger)!;
    expect(p).not.toBeNull();
    events(sim);
    expect(contestProphecy(sim.state, p1.human, p.id)?.contesterId).toBe(p1.human.id);
    expect(contestProphecy(sim.state, p2.human, p.id)).toBeNull();
    expect(p.contesterId).toBe(p1.human.id);
    const contested = events(sim).filter((e) => e.type === 'prophecy.contested');
    expect(contested).toHaveLength(1);
    expect(contested[0]).toMatchObject({ prophecyId: p.id, contesterId: p1.human.id });
    for (const w of witnesses) expect(p.witnessIds).toContain(w.id);
  });

  it('at the due tick the winner gains respect and the loser loses it among witnesses', () => {
    const sim = makeSim();
    const day = rainDay(sim);
    const { messenger, witnesses } = setupNamedDay(sim, day);
    const [mx, my] = sim.state.map!.meadow;
    const priest = makePriest(sim, 'Hazel', mx + 3, my, 'Kara');
    const p = nameRainDay(sim.state, messenger)!;
    contestProphecy(sim.state, priest.human, p.id);
    for (const w of witnesses) {
      getRegardRaw(sim.state, w.id, messenger.id).respect = 50;
      getRegardRaw(sim.state, w.id, priest.human.id).respect = 50;
    }
    sim.state.tick = p.dueTick;
    events(sim);
    prophecyDaily(sim.state, day);
    expect(p.resolved).toBe(true);
    expect(p.fulfilled).toBe(true);
    for (const w of witnesses) {
      expect(getRegardRaw(sim.state, w.id, messenger.id).respect).toBe(60);
      expect(getRegardRaw(sim.state, w.id, priest.human.id).respect).toBe(35);
    }
    const memories = events(sim).filter((e) => e.type === 'memory.write' && e.importance === 8);
    expect(memories.filter((e) => e.text === 'I remember who named the day')).toHaveLength(witnesses.length);
  });

  it('a fulfilled messenger prophecy gives non-follower witnesses one follow decision with +0.25', () => {
    const sim = makeSim();
    const day = rainDay(sim);
    const { messenger, witnesses } = setupNamedDay(sim, day);
    const [mx, my] = sim.state.map!.meadow;
    const priest = makePriest(sim, 'Hazel', mx + 3, my, 'Kara');
    const p = nameRainDay(sim.state, messenger)!;
    contestProphecy(sim.state, priest.human, p.id);
    // One witness is already a follower; the other two are not.
    const follower = witnesses[0]!;
    const nonFollowers = witnesses.slice(1);
    follower.belief.messenger = { messengerId: messenger.id, status: 'follower' };
    for (const w of nonFollowers) w.belief.messenger = { messengerId: messenger.id, status: 'heard' };
    const base = nonFollowers.map((w) => followChance(sim.state, w, messenger));
    sim.state.tick = p.dueTick;
    prophecyDaily(sim.state, day);
    const decides = sim.drainMindRequests().filter(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'follow_messenger',
    );
    expect(decides).toHaveLength(nonFollowers.length);
    for (let i = 0; i < nonFollowers.length; i++) {
      const req = decides.find((r) => r.subjects.includes(nonFollowers[i]!.id))!;
      expect(req).toBeDefined();
      expect(Number(req.payload.joinChance)).toBeCloseTo(Math.min(1, base[i]! + 0.25), 12);
    }
    expect(decides.every((r) => !r.subjects.includes(follower.id))).toBe(true);
    // Asking again does not duplicate the decision while the prophecy is live.
    contestOutcome(sim.state, p);
    expect(
      sim.state.mindRequests.filter(
        (r) => r.kind === 'DECIDE' && r.payload.decision === 'follow_messenger' && nonFollowers.some((w) => r.subjects.includes(w.id)),
      ),
    ).toHaveLength(nonFollowers.length);
  });

  it("the loser's offerings halve among witnesses for 60 days", () => {
    const sim = makeSim();
    const day = rainDay(sim);
    const { messenger, witnesses } = setupNamedDay(sim, day);
    const [mx, my] = sim.state.map!.meadow;
    const priest = makePriest(sim, 'Hazel', mx + 3, my, 'Kara');
    const p = nameRainDay(sim.state, messenger)!;
    contestProphecy(sim.state, priest.human, p.id);
    expect(offeringMultiplier(sim.state, witnesses[0]!.id, priest.deityId)).toBe(1);
    sim.state.tick = p.dueTick;
    prophecyDaily(sim.state, day);
    expect(p.fulfilled).toBe(true); // the priest loses
    for (const w of witnesses) {
      expect(offeringMultiplier(sim.state, w.id, priest.deityId)).toBe(0.5);
    }
    expect(offeringMultiplier(sim.state, p.claimantId, priest.deityId)).toBe(1);
    // The penalty lasts 60 days and then lifts.
    sim.state.tick = p.dueTick + 59 * TICKS_PER_DAY;
    expect(offeringMultiplier(sim.state, witnesses[0]!.id, priest.deityId)).toBe(0.5);
    sim.state.tick = p.dueTick + 60 * TICKS_PER_DAY;
    expect(offeringMultiplier(sim.state, witnesses[0]!.id, priest.deityId)).toBe(1);
  });

  it('a rain_on claim names the exact day even when the day is dry', () => {
    const sim = makeSim();
    const day = dryDay(sim);
    const { messenger } = setupNamedDay(sim, day);
    const p = claimProphecy(sim.state, messenger, {
      kind: 'rain_on',
      text: `rain on day ${day + 1}`,
      exactDay: true,
      dueTick: tickAt(day, 0),
    });
    sim.state.tick = p.dueTick;
    prophecyDaily(sim.state, day);
    expect(p.resolved).toBe(true);
    expect(p.fulfilled).toBe(false);
  });
});
