import { carriedUnits, unloadCarryUp } from './works.js';
import { refugeOf, villageOf } from './village.js';
import { TICKS_PER_DAY, type Discovery } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, reopened, village } from '../../test/village.js';
import type { Sim } from '../sim.js';
import { depositSurplusDaily, storedTotal } from '../farm/economy.js';
import { abandonStaleSites } from '../build/sites.js';
import { stateHash } from '../testing.js';
import { warn } from './warned.js';
import { resolveGreatWater } from './decide.js';
import { callFlood, heightsOf } from './level.js';

function setup(adults: number, knows: Discovery[], days = 40, food = 10): Sim {
  const sim = village({ adults, children: 0, seed: 3, food, knows });
  callFlood(sim.state, 'great', days);
  for (const h of sim.state.humans) warn(sim.state, h, 'voice', null, 1);
  return sim;
}

const shipOf = (sim: Sim) => sim.state.structures.find((s) => s.kind === 'ship' && s.data.great === 1);
const houseOf = (sim: Sim) => sim.state.structures.find((s) => s.kind === 'high_house');

function playUntil(sim: Sim, done: () => boolean, maxDays: number): void {
  for (let day = 0; day < maxDays; day++) {
    if (done()) return;
    play(sim, TICKS_PER_DAY);
  }
  if (!done()) throw new Error('condition not reached in time');
}

function finishDays(sim: Sim, begin: number, finish: number): number {
  return (finish - begin) / TICKS_PER_DAY;
}

function dryAtCrest(sim: Sim, x: number, y: number): boolean {
  const size = sim.state.map!.size;
  const { bytes, land } = heightsOf(sim.state);
  return land[y * size + x] === 1 && bytes[y * size + x]! > sim.state.flood!.crest;
}

describe('r6 C-REFUGE §3: building and carrying', () => {
  it('a ship for thirty people who know how is finished in 5 to 10 days, without the knowledge in 7 to 17, and its builders know CARVING and RAFT afterwards', () => {
    const know = setup(30, ['CARVING', 'RAFT', 'HUT']);
    let beginKnow: number | null = null;
    playUntil(
      know,
      () => {
        const s = shipOf(know);
        if (beginKnow === null && s) beginKnow = s.data.plannedTick as number;
        return !!s && s.builtTick !== null;
      },
      45,
    );
    const shipKnow = shipOf(know)!;
    const daysKnow = finishDays(know, beginKnow!, shipKnow.builtTick!);
    expect(daysKnow).toBeGreaterThanOrEqual(5);
    expect(daysKnow).toBeLessThanOrEqual(10);
    const settlement = know.state.settlements.find((s) => s.peopleId === shipKnow.data.peopleId) ?? know.state.settlements[0]!;
    // The ship stands within 8 of the settlement, on land the crest covers.
    const sx = Math.min(...know.state.settlements.map((s) => Math.max(Math.abs(s.x - shipKnow.x), Math.abs(s.y - shipKnow.y))));
    expect(sx).toBeLessThanOrEqual(8);
    const size = know.state.map!.size;
    const { bytes, land } = heightsOf(know.state);
    const i = shipKnow.y * size + shipKnow.x;
    expect(land[i]).toBe(1);
    expect(bytes[i]!).toBeLessThanOrEqual(know.state.flood!.crest);
    const builders = Object.keys(know.state.flood!.works?.[shipKnow.id]?.by ?? {}).map(Number);
    expect(builders.length).toBeGreaterThan(0);
    for (const id of builders) {
      const h = know.state.humans.find((x) => x.id === id)!;
      expect(h.knowledge).toContain('CARVING');
      expect(h.knowledge).toContain('RAFT');
    }
    void settlement;

    const plain = setup(30, ['HUT']);
    let beginPlain: number | null = null;
    playUntil(
      plain,
      () => {
        const s = shipOf(plain);
        if (beginPlain === null && s) beginPlain = s.data.plannedTick as number;
        return !!s && s.builtTick !== null;
      },
      50,
    );
    const shipPlain = shipOf(plain)!;
    const daysPlain = finishDays(plain, beginPlain!, shipPlain.builtTick!);
    expect(daysPlain).toBeGreaterThanOrEqual(7);
    expect(daysPlain).toBeLessThanOrEqual(17);
    const plainBuilders = Object.keys(plain.state.flood!.works?.[shipPlain.id]?.by ?? {}).map(Number);
    expect(plainBuilders.length).toBeGreaterThan(0);
    for (const id of plainBuilders) {
      const h = plain.state.humans.find((x) => x.id === id)!;
      expect(h.knowledge).toContain('CARVING');
      expect(h.knowledge).toContain('RAFT');
    }
  }, 120_000);

  it('a high house in 2 to 6 days, on ground that stays dry', () => {
    const sim = setup(30, ['CARVING', 'RAFT', 'HUT']);
    let begin: number | null = null;
    playUntil(
      sim,
      () => {
        const s = houseOf(sim);
        if (begin === null && s) begin = s.data.plannedTick as number;
        return !!s && s.builtTick !== null;
      },
      20,
    );
    const house = houseOf(sim)!;
    const days = finishDays(sim, begin!, house.builtTick!);
    expect(days).toBeGreaterThanOrEqual(2);
    expect(days).toBeLessThanOrEqual(6);
    expect(dryAtCrest(sim, house.x, house.y)).toBe(true);
    const builders = Object.keys(sim.state.flood!.works?.[house.id]?.by ?? {}).map(Number);
    expect(builders.length).toBeGreaterThan(0);
    for (const id of builders) {
      const h = sim.state.humans.find((x) => x.id === id)!;
      expect(h.knowledge).toContain('HUT');
    }
  }, 90_000);

  it('the builders give it at least half of their waking hours, and none of them falls below 20 satiety or hydration for longer than a day', () => {
    const sim = setup(24, ['CARVING', 'RAFT', 'HUT']);
    let beginTick: number | null = null;
    let siteId: number | null = null;
    const low: Record<number, number> = {};
    const awake: Record<number, number> = {};
    const building: Record<number, number> = {};
    const watch = (s: Sim) => {
      const site = shipOf(s);
      if (!site) return;
      if (beginTick === null) beginTick = s.state.tick;
      siteId = site.id;
      for (const h of s.state.humans) {
        if (!h.alive || h.birthTick >= s.state.flood!.calledTick) continue;
        const choice = s.state.flood!.warned?.[h.id]?.choice;
        if (choice !== 'build_ship' && choice !== 'build_house') continue;
        if (choice === 'build_ship') {
          if (h.action?.kind !== 'SLEEP' && h.needs.energy > 10) awake[h.id] = (awake[h.id] ?? 0) + 1;
          if (h.action?.kind === 'BUILD' && h.action.target?.kind === 'structure' && h.action.target.id === site.id) building[h.id] = (building[h.id] ?? 0) + 1;
        }
        if (h.needs.satiety < 20 || h.needs.hydration < 20) low[h.id] = (low[h.id] ?? 0) + 1;
        else low[h.id] = 0;
        expect(low[h.id]).toBeLessThanOrEqual(TICKS_PER_DAY);
      }
    };
    for (let i = 0; i < 30 * TICKS_PER_DAY && shipOf(sim)?.builtTick == null; i += 6) {
      play(sim, Math.min(6, 30 * TICKS_PER_DAY - i), watch);
    }
    expect(siteId).not.toBeNull();
    const workers = Object.keys(awake).map(Number);
    expect(workers.length).toBeGreaterThan(0);
    let totalBuilding = 0;
    let totalAwake = 0;
    for (const id of workers) {
      totalBuilding += building[id] ?? 0;
      totalAwake += awake[id] ?? 0;
    }
    expect(totalAwake).toBeGreaterThan(0);
    expect(totalBuilding / totalAwake).toBeGreaterThanOrEqual(0.5);
  }, 120_000);

  it('ten units of food for each of them lie on high ground before the water comes, nothing is carried back down', () => {
    const sim = setup(12, ['CARVING', 'RAFT', 'HUT']);
    const adults = sim.state.humans.filter((h) => h.alive && h.birthTick < sim.state.flood!.calledTick);
    for (const h of adults) resolveGreatWater(sim.state, h, 'carry_up');
    expect(adults.every((h) => sim.state.flood!.warned![h.id]!.choice === 'carry_up')).toBe(true);
    const size = sim.state.map!.size;
    const { bytes, land } = heightsOf(sim.state);
    let refugeStore: (typeof sim.state.structures)[number] | null = null;
    const high = (): number => {
      let units = 0;
      for (const s of sim.state.structures) {
        if (s.builtTick === null || !dryAtCrest(sim, s.x, s.y)) continue;
        if (s.kind === 'pile' || s.kind === 'ship' || s.kind === 'high_house') {
          const qty = storedTotal(s);
          if (qty > 0) {
            units += qty;
            refugeStore = s;
          }
        }
      }
      return units;
    };
    play(sim, 20 * TICKS_PER_DAY);
    // r7: somebody hungry may just have eaten from it, then it is filled up again the next day.
    playUntil(sim, () => high() >= 10 * adults.length, 3);
    expect(refugeStore).not.toBeNull();
    const before = storedTotal(refugeStore!);
    const lowBefore = sim.state.structures
      .filter((s) => s.builtTick !== null && (s.kind === 'granary' || s.kind === 'pile'))
      .filter((s) => {
        const i = s.y * size + s.x;
        return land[i] === 1 && bytes[i]! <= sim.state.flood!.crest;
      })
      .reduce((n, s) => n + storedTotal(s), 0);
    depositSurplusDaily(sim.state);
    expect(storedTotal(refugeStore!)).toBeGreaterThanOrEqual(before);
    const lowAfter = sim.state.structures
      .filter((s) => s.builtTick !== null && (s.kind === 'granary' || s.kind === 'pile'))
      .filter((s) => {
        const i = s.y * size + s.x;
        return land[i] === 1 && bytes[i]! <= sim.state.flood!.crest;
      })
      .reduce((n, s) => n + storedTotal(s), 0);
    expect(lowAfter).toBeLessThanOrEqual(lowBefore);
    // Nobody eats carried-up food before the water comes while above 25 satiety.
    const store = refugeStore!;
    const foodBefore = storedTotal(store);
    const h = adults[0]!;
    h.needs.satiety = 80;
    h.needs.hydration = 80;
    Object.assign(h, { x: store.x, y: store.y });
    play(sim, 60);
    expect(storedTotal(store)).toBeGreaterThanOrEqual(foodBefore);
  }, 90_000);

  it('saved while half built: the restored copy finishes it on the same tick', () => {
    const sim = setup(30, ['CARVING', 'RAFT', 'HUT']);
    for (let i = 0; i < 30 * TICKS_PER_DAY; i += 12) {
      const s = shipOf(sim);
      if (s && s.builtTick === null && s.progress >= 20 && s.progress <= 80) break;
      play(sim, 12);
    }
    const site = shipOf(sim)!;
    expect(site.progress).toBeGreaterThanOrEqual(20);
    expect(site.progress).toBeLessThanOrEqual(80);
    const twin = reopened(sim);
    const originalHash = stateHash(sim);
    expect(stateHash(twin)).toBe(originalHash);
    play(sim, 15 * TICKS_PER_DAY);
    play(twin, 15 * TICKS_PER_DAY);
    expect(shipOf(sim)!.builtTick).toBe(shipOf(twin)!.builtTick);
    expect(shipOf(sim)!.builtTick).not.toBeNull();
    expect(stateHash(sim)).toBe(stateHash(twin));
  }, 120_000);

  it('sent back while they build: they stop, and the site is given up after a while like any other', () => {
    const sim = setup(30, ['CARVING', 'RAFT', 'HUT'], 40);
    for (const h of sim.state.humans.slice(0, 15)) resolveGreatWater(sim.state, h, 'build_ship');
    for (let i = 0; i < 20 * TICKS_PER_DAY; i += 12) {
      const s = shipOf(sim);
      if (s && s.builtTick === null && ((s.data.workTicks as number) ?? 0) > 0) break;
      play(sim, 12);
    }
    const site = shipOf(sim);
    expect(site).toBeDefined();
    expect(site!.builtTick).toBeNull();
    const before = site!.data.workTicks as number;
    expect(before).toBeGreaterThan(0);
    sim.performWonder({ kind: 'low_water' });
    play(sim, TICKS_PER_DAY);
    const siteAfter = shipOf(sim)!;
    expect((siteAfter.data.workTicks as number) ?? 0).toBeLessThanOrEqual(before + 1);
    const frozen = ((siteAfter.data.workTicks as number) ?? 0);
    play(sim, TICKS_PER_DAY);
    expect((shipOf(sim)!.data.workTicks as number) ?? 0).toBe(frozen);
    // Like any stale site: after long enough without deliveries it is abandoned.
    shipOf(sim)!.data.plannedTick = sim.state.tick - 200 * TICKS_PER_DAY;
    shipOf(sim)!.data.lastDeliveredTick = sim.state.tick - 200 * TICKS_PER_DAY;
    expect(abandonStaleSites(sim.state)).toBeGreaterThanOrEqual(1);
    expect(shipOf(sim)).toBeUndefined();
  }, 120_000);
});

it('keeps food for the walk home once a refuge has ten units per carrier', () => {
  const { state } = setup(12, ['CARVING', 'RAFT', 'HUT']);
  const h = state.humans[0]!;
  resolveGreatWater(state, h, 'carry_up');
  const stop = refugeOf(state, villageOf(state, h)!.settlement)!;
  h.x = stop.x;
  h.y = stop.y;
  h.inventory = [{ item: 'roots', qty: 15, acquiredTick: state.tick }];
  expect(unloadCarryUp(state, h)).toBe(true);
  expect(carriedUnits(h)).toBe(5);
  expect(unloadCarryUp(state, h)).toBe(false);
  expect(carriedUnits(h)).toBe(5);
});
