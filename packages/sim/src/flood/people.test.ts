import { TICKS_PER_DAY, WATER_MOMENTS, type MindRequest, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { village } from '../../test/village.js';
import type { Human } from '../humans/model.js';
import { humanTick } from '../humans/tick.js';
import { floodCounts } from './flood.js';
import { covered, heightsOf } from './level.js';
import { waterMoment } from './moments.js';

describe('r6 C-FLOOD §6 and C-ECO-R6 §1: people and the water', () => {
  it('at most twelve people a day are asked about one moment, everybody else remembers it', () => {
    const sim = village({ adults: 20, children: 0, seed: 3 });
    const state = sim.state;
    sim.drainMindRequests();
    state.eventBuffer = [];
    for (const h of state.humans) waterMoment(state, 'land_back', h);
    const requests = sim
      .drainMindRequests()
      .filter((r) => r.kind === 'REACT' && r.payload.eventText === WATER_MOMENTS.land_back.event);
    expect(requests).toHaveLength(12);
    expect(requests.every((r) => r.priority === 0 && r.payload.salience === 9)).toBe(true);
    const memories = state.eventBuffer.filter(
      (e): e is Extract<SimEvent, { type: 'memory.write' }> =>
        e.type === 'memory.write' && e.text === WATER_MOMENTS.land_back.event,
    );
    expect(memories).toHaveLength(8);
    expect(new Set(requests.flatMap((r) => r.subjects)).size).toBe(12);
    expect(new Set(memories.map((e) => e.humanId)).size).toBe(8);
    for (const m of memories) {
      expect(m.kind).toBe('observation');
      expect(m.importance).toBe(7);
      expect(m.tags).toContain('great_water');
    }
    expect(state.waterAsked?.count.land_back).toBe(20);

    // A new day starts the count again, and the moment is counted separately.
    state.tick += TICKS_PER_DAY;
    sim.drainMindRequests();
    state.eventBuffer = [];
    const [a, b] = state.humans as [Human, Human];
    waterMoment(state, 'warning', a, b);
    const warning = sim
      .drainMindRequests()
      .find((r) => r.kind === 'REACT' && r.payload.eventText === WATER_MOMENTS.warning.event.replace('{name}', b.name));
    expect(warning).toBeDefined();
    waterMoment(state, 'land_back', a);
    const nextDay = sim
      .drainMindRequests()
      .filter((r) => r.kind === 'REACT' && r.payload.eventText === WATER_MOMENTS.land_back.event);
    expect(nextDay).toHaveLength(1);
  });

  it('whoever loses their home is told so once', () => {
    const sim = village({ adults: 4, children: 0, seed: 3, food: 40 });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const f = state.flood!;
    const lostEvents: Array<Extract<SimEvent, { type: 'home.lost' }>> = [];
    const asked: MindRequest[] = [];
    const memories: Array<Extract<SimEvent, { type: 'memory.write' }>> = [];
    const end = f.highTick + 11 * TICKS_PER_DAY;
    while (state.tick < end) {
      for (const e of sim.step(1)) {
        if (e.type === 'home.lost') lostEvents.push(e);
        if (e.type === 'memory.write') memories.push(e);
      }
      asked.push(...sim.drainMindRequests());
    }
    expect(lostEvents.length).toBeGreaterThan(0);
    const ids = lostEvents.map((e) => e.humanId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      const requests = asked.filter(
        (r) =>
          r.kind === 'REACT' &&
          r.subjects.includes(id) &&
          r.payload.eventText === WATER_MOMENTS.home_lost.event,
      );
      const mem = memories.filter(
        (e) => e.humanId === id && e.text === WATER_MOMENTS.home_lost.event && e.tags.includes('great_water'),
      );
      expect(requests.length + mem.length).toBe(1);
    }
  });

  it('a household leaves together, twelve hours before the water, and comes back when the old home is dry', () => {
    const sim = village({ adults: 2, children: 0, seed: 3, food: 80 });
    const state = sim.state;
    const [a, b] = state.humans as [Human, Human];
    const old: [number, number] = [a.homeX, a.homeY];
    expect([b.homeX, b.homeY]).toEqual(old);
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const f = state.flood!;
    let leftTick: number | null = null;
    let homeWetTick: number | null = null;
    let backTick: number | null = null;
    const { size } = state.map!;
    const { bytes } = heightsOf(state);
    for (let i = 0; i < f.endTick - f.calledTick + TICKS_PER_DAY; i++) {
      for (const h of [a, b]) {
        if (h.alive) Object.assign(h.needs, { satiety: 100, hydration: 100, energy: 100, warmth: 100, health: 100 });
      }
      sim.step(1);
      if (leftTick === null && (a.homeX !== old[0] || a.homeY !== old[1])) {
        leftTick = state.tick;
        expect([a.homeX, a.homeY]).toEqual([b.homeX, b.homeY]);
        expect([a.homeX, a.homeY]).not.toEqual(old);
        expect(bytes[a.homeY * size + a.homeX]!).toBeGreaterThan(f.crest);
      }
      if (leftTick !== null && homeWetTick === null && covered(state, old[0], old[1])) {
        homeWetTick = state.tick;
      }
      if (leftTick !== null && a.homeX === old[0] && a.homeY === old[1]) {
        backTick = state.tick;
        expect([b.homeX, b.homeY]).toEqual(old);
        expect(covered(state, old[0], old[1])).toBe(false);
        break;
      }
    }
    expect(leftTick).not.toBeNull();
    expect(homeWetTick).not.toBeNull();
    expect(homeWetTick! - leftTick!).toBeGreaterThan(0);
    expect(homeWetTick! - leftTick!).toBeLessThanOrEqual(78);
    expect(backTick).not.toBeNull();
    expect(backTick!).toBeLessThan(f.endTick);
  }, 60_000);

  it('whoever of the household lives where it stays dry keeps that home', () => {
    const sim = village({ adults: 2, children: 0, seed: 3, food: 80 });
    const state = sim.state;
    const [a, b] = state.humans as [Human, Human];
    expect(b.householdId).toBe(a.householdId);
    const { size } = state.map!;
    const { bytes, land } = heightsOf(state);
    sim.performWonder({ kind: 'high_water', size: 'shores', waitDays: 10 });
    const f = state.flood!;
    const dry: [number, number] = [a.homeX, a.homeY];
    expect(bytes[dry[1] * size + dry[0]]!).toBeGreaterThan(f.crest);
    // The first of the lowest tiles of land: the beach.
    const beach = bytes.findIndex((h, i) => land[i] === 1 && h <= 9);
    expect(beach).toBeGreaterThan(0);
    state.tick = f.riseTick - 80;
    [b.homeX, b.homeY] = [beach % size, Math.floor(beach / size)];
    while (state.tick < f.highTick) {
      for (const h of [a, b])
        Object.assign(h.needs, { satiety: 100, hydration: 100, energy: 100, warmth: 100, health: 100 });
      sim.step(1);
      expect([a.homeX, a.homeY]).toEqual(dry);
    }
    expect(f.homes).toEqual({ [b.id]: [beach % size, Math.floor(beach / size)] });
    expect(bytes[b.homeY * size + b.homeX]!).toBeGreaterThan(f.crest);
    expect(floodCounts(state)).toMatchObject({ high: 1, home: 1, lost: 0 });
  }, 60_000);

  it('in deep water they swim uphill, lose 8 health a tick and can drown; the lost are counted', () => {
    const sim = village({ adults: 2, children: 0, seed: 3, food: 40 });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const f = state.flood!;
    state.tick = f.highTick + 1;
    f.phase = 'high';
    f.level = f.crest;
    f.revision += 1;
    const { size } = state.map!;
    const { bytes, land } = heightsOf(state);
    let deep: [number, number] | null = null;
    for (let y = 1; y < size - 1 && !deep; y++) {
      for (let x = 1; x < size - 1; x++) {
        const i = y * size + x;
        if (land[i] !== 1 || f.crest - bytes[i]! <= 2) continue;
        let higher = false;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const j = (y + dy) * size + (x + dx);
            if (land[j] === 1 && bytes[j]! > bytes[i]!) higher = true;
          }
        if (higher) {
          deep = [x, y];
          break;
        }
      }
    }
    expect(deep).not.toBeNull();
    const [dx, dy] = deep!;
    let best = dy * size + dx;
    for (let y = Math.max(0, dy - 1); y <= Math.min(size - 1, dy + 1); y++)
      for (let x = Math.max(0, dx - 1); x <= Math.min(size - 1, dx + 1); x++) {
        const i = y * size + x;
        if (bytes[i]! > bytes[best]!) best = i;
      }
    const [a, b] = state.humans as [Human, Human];
    for (const h of [a, b]) {
      Object.assign(h.needs, { satiety: 100, hydration: 100, energy: 100, warmth: 100, social: 70, safety: 100 });
      h.action = null;
      h.path = null;
      h.pathIndex = 0;
      h.shieldUntilTick = 0;
      h.illUntilTick = null;
    }
    a.x = dx;
    a.y = dy;
    a.needs.health = 20;
    humanTick(state, a);
    expect(a.alive).toBe(true);
    expect(a.needs.health).toBeGreaterThan(11.9);
    expect(a.needs.health).toBeLessThan(12.1);
    expect([a.x, a.y]).toEqual([best % size, Math.floor(best / size)]);
    expect(bytes[best]!).toBeGreaterThan(bytes[dy * size + dx]!);

    const lostBefore = f.lost;
    b.x = dx;
    b.y = dy;
    b.needs.health = 5;
    humanTick(state, b);
    expect(b.alive).toBe(false);
    expect(b.deathCause).toBe('drowning');
    expect(f.lost).toBe(lostBefore + 1);
  });

  it('no trek leaves, no village is founded and no two merge while the water stands', () => {
    const sim = village({ adults: 24, children: 0, seed: 3, food: 60, size: 'M' });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const f = state.flood!;
    const end = f.highTick + 2 * TICKS_PER_DAY;
    let sawWater = false;
    const forbidden: string[] = [];
    let merged = false;
    while (state.tick < end) {
      const stoodBefore = state.flood?.level !== undefined && state.flood.level >= 0;
      const peopleBefore = state.people.map((p) => p.id).sort().join(',');
      const peopleOf = new Map(state.humans.map((h) => [h.id, h.peopleId]));
      const events = sim.step(1);
      const stoodAfter = state.flood?.level !== undefined && state.flood.level >= 0;
      if (stoodBefore || stoodAfter) {
        sawWater = true;
        for (const e of events) {
          if (e.type === 'exodus.departed' || e.type === 'people.founded') forbidden.push(e.type);
        }
        if (state.people.map((p) => p.id).sort().join(',') !== peopleBefore) merged = true;
        for (const h of state.humans) {
          if (peopleOf.has(h.id) && peopleOf.get(h.id) !== h.peopleId) merged = true;
        }
      }
      sim.drainMindRequests();
    }
    expect(sawWater).toBe(true);
    expect(forbidden).toEqual([]);
    expect(merged).toBe(false);
  }, 60_000);
});
