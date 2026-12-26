import { BIOMES, TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, reopened, village } from '../../test/village.js';
import type { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { createStructure, type StructureState } from '../build/basic.js';
import { giveBirth } from '../humans/life.js';
import { stateHash } from '../testing.js';
import { callFlood, covered, heightsOf } from './level.js';
import { weatherNow } from '../weather/now.js';
import { aboardHourly, aboardStep } from './aboard.js';

function base(adults = 12): Sim {
  const sim = village({ adults, children: 0, seed: 3, food: 10 });
  callFlood(sim.state, 'great', 40);
  return sim;
}

function freeLand(sim: Sim, near = true): [number, number] {
  const map = sim.state.map!;
  const s = sim.state.settlements[0]!;
  const { land } = heightsOf(sim.state);
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let y = 1; y < map.size - 1; y++) {
    for (let x = 1; x < map.size - 1; x++) {
      if (!near) break;
      if (!land[y * map.size + x]) continue;
      if (sim.state.structures.some((o) => o.x === x && o.y === y)) continue;
      if (sim.state.nodes.some((n) => n.x === x && n.y === y)) continue;
      const d = Math.max(Math.abs(x - s.x), Math.abs(y - s.y));
      if (d < bestD) {
        best = [x, y];
        bestD = d;
      }
    }
  }
  return best!;
}

function makeShip(sim: Sim, owner: Human): StructureState {
  const [x, y] = freeLand(sim);
  const s = createStructure(sim.state, 'ship', x, y, owner.id);
  Object.assign(s, { builtTick: sim.state.tick, progress: 100, condition: 100 });
  s.data.great = 1;
  s.data.greatWork = 1;
  s.data.villageId = sim.state.settlements[0]!.id;
  s.storage = [];
  s.refuge = { rule: 'everyone', ownerId: owner.id, helpers: [owner.id], guests: [], turnedAway: [] };
  return s;
}

function aboard(h: Human, s: StructureState): void {
  h.refugeId = s.id;
  h.x = s.x;
  h.y = s.y;
  h.action = null;
  h.path = null;
  if (!s.refuge!.guests.includes(h.id)) s.refuge!.guests.push(h.id);
}

function makeHouse(sim: Sim, owner: Human): StructureState {
  const [x, y] = freeLand(sim);
  const s = createStructure(sim.state, 'high_house', x, y, owner.id);
  Object.assign(s, { builtTick: sim.state.tick, progress: 100, condition: 100 });
  s.data.greatWork = 1;
  s.data.villageId = sim.state.settlements[0]!.id;
  s.storage = [];
  s.refuge = { rule: 'everyone', ownerId: owner.id, helpers: [owner.id], guests: [], turnedAway: [] };
  return s;
}

function windDelta(sim: Sim): [number, number] {
  const wind = weatherNow(sim.state).day.wind;
  return wind === 'W' ? [-1, 0] : wind === 'N' ? [0, -1] : wind === 'S' ? [0, 1] : [1, 0];
}

describe('r6 C-REFUGE §6: aboard and inside', () => {
  it('twelve people live aboard for twenty days on what lies in the store, the fish and the water, and nobody freezes', () => {
    const sim = base(12);
    const owner = sim.state.humans[0]!;
    const ship = makeShip(sim, owner);
    ship.storage = [{ item: 'roots', qty: 30 }];
    for (const h of sim.state.humans) aboard(h, ship);
    const events = [];
    for (let d = 0; d < 20; d++) events.push(...sim.step(TICKS_PER_DAY));
    const alive = sim.state.humans.filter((h) => h.alive);
    expect(alive).toHaveLength(12);
    expect(alive.every((h) => h.refugeId === ship.id)).toBe(true);
    expect(alive.every((h) => h.needs.warmth > 15 && h.needs.health > 50)).toBe(true);
    expect(events.filter((e) => e.type === 'food.withdrawn' && e.structureId === ship.id).length).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'human.fished')).toBe(true);
    expect(alive.every((h) => h.x === ship.x && h.y === ship.y)).toBe(true);
  }, 120_000);

  it('the ship moves with the wind, only over covered land, and everybody on it with it', () => {
    const sim = base(4);
    const owner = sim.state.humans[0]!;
    const ship = makeShip(sim, owner);
    const { land } = heightsOf(sim.state);
    const size = sim.state.map!.size;
    // Find a covered patch with land all around.
    let spot: [number, number] | null = null;
    const f = sim.state.flood!;
    for (let y = 3; y < size - 3 && !spot; y++) {
      for (let x = 3; x < size - 3 && !spot; x++) {
        const i = y * size + x;
        if (land[i] !== 1) continue;
        if (sim.state.structures.some((o) => o.x === x && o.y === y)) continue;
        let ok = true;
        for (let dy = -2; dy <= 2 && ok; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const n = (y + dy) * size + (x + dx);
            const biome = BIOMES[sim.state.map!.biome[n]!] ?? 'ocean';
            if (land[n] !== 1 || ['ocean', 'shallows', 'lake', 'river', 'ford', 'marsh'].includes(biome)) ok = false;
          }
        if (ok) spot = [x, y];
      }
    }
    expect(spot).not.toBeNull();
    ship.x = spot![0];
    ship.y = spot![1];
    f.level = 250;
    f.phase = 'high';
    f.revision += 1;
    const guests = sim.state.humans.slice(0, 4);
    for (const h of guests) aboard(h, ship);
    const seen = new Set<string>([`${ship.x},${ship.y}`]);
    let moves = 0;
    for (let hour = 0; hour < 400; hour++) {
      const from = [ship.x, ship.y] as [number, number];
      sim.state.tick += 6;
      const [wx, wy] = windDelta(sim);
      f.level = 250;
      aboardHourly(sim.state);
      if (ship.x !== from[0] || ship.y !== from[1]) {
        moves++;
        const [dx, dy] = [ship.x - from[0], ship.y - from[1]];
        expect(Math.abs(dx) + Math.abs(dy)).toBe(1);
        expect([dx, dy]).toEqual([wx, wy]);
        expect(covered(sim.state, ship.x, ship.y)).toBe(true);
        expect(land[ship.y * size + ship.x]).toBe(1);
        expect(guests.every((h) => h.x === ship.x && h.y === ship.y && h.refugeId === ship.id)).toBe(true);
        seen.add(`${ship.x},${ship.y}`);
      }
    }
    expect(moves).toBeGreaterThan(0);
    expect(seen.size).toBeGreaterThan(1);
  }, 60_000);

  it('it lands, and a day later all are ashore and none is in the water', () => {
    const sim = base(4);
    const owner = sim.state.humans[0]!;
    const ship = makeShip(sim, owner);
    const f = sim.state.flood!;
    f.level = 250;
    f.phase = 'high';
    f.revision += 1;
    const crew = sim.state.humans.slice(0, 4);
    for (const h of crew) aboard(h, ship);
    sim.state.eventBuffer.splice(0);
    aboardHourly(sim.state);
    expect(ship.data.floating).toBe(1);
    f.level = -1;
    f.phase = 'falling';
    f.revision += 1;
    aboardHourly(sim.state);
    const landed = sim.state.eventBuffer.filter((e) => e.type === 'ship.landed' && e.structureId === ship.id);
    expect(landed).toHaveLength(1);
    expect(ship.data.floating).toBe(0);
    expect(crew.every((h) => h.refugeId === ship.id)).toBe(true);
    sim.state.tick += TICKS_PER_DAY;
    sim.state.eventBuffer.splice(0);
    aboardHourly(sim.state);
    expect(sim.state.eventBuffer.filter((e) => e.type === 'refuge.left' && e.structureId === ship.id)).toHaveLength(4);
    expect(crew.every((h) => h.refugeId === null || h.refugeId === undefined)).toBe(true);
    expect(crew.every((h) => !covered(sim.state, h.x, h.y))).toBe(true);
    aboardHourly(sim.state);
    expect(sim.state.eventBuffer.filter((e) => e.type === 'ship.landed' && e.structureId === ship.id)).toHaveLength(0);
  });

  it('the guests of a high house go out for food and come back to sleep', () => {
    const sim = base(4);
    const owner = sim.state.humans[0]!;
    const house = makeHouse(sim, owner);
    const guest = sim.state.humans[1]!;
    guest.refugeId = house.id;
    guest.houseGuestId = house.id;
    guest.x = house.x;
    guest.y = house.y;
    guest.needs.hydration = 20;
    guest.needs.satiety = 80;
    sim.state.tick = Math.floor(sim.state.tick / TICKS_PER_DAY) * TICKS_PER_DAY + 60; // 10:00
    // Day: out for water.
    expect(aboardStep(sim.state, guest)).toBe(0);
    expect(guest.refugeId ?? null).toBeNull();
    expect(guest.houseGuestId).toBe(house.id);
    // Walk back and sleep at night.
    guest.x = house.x + 2;
    guest.y = house.y;
    guest.action = null;
    guest.path = null;
    sim.state.tick = Math.floor(sim.state.tick / TICKS_PER_DAY) * TICKS_PER_DAY + 132; // 22:00
    const mode = aboardStep(sim.state, guest);
    expect(mode).toBe(1);
    expect(guest.forcedAction).toBe('MOVE');
    guest.x = house.x;
    guest.y = house.y;
    guest.action = null;
    guest.path = null;
    expect(aboardStep(sim.state, guest)).toBe(2);
    expect(guest.refugeId).toBe(house.id);
    expect((guest as { action?: { kind?: string } | null }).action?.kind).toBe('SLEEP');
  });

  it('saved aboard and opened again: both copies land on the same tick', () => {
    const sim = base(4);
    const owner = sim.state.humans[0]!;
    const ship = makeShip(sim, owner);
    const f = sim.state.flood!;
    f.level = 250;
    f.phase = 'high';
    f.revision += 1;
    for (const h of sim.state.humans.slice(0, 4)) aboard(h, ship);
    aboardHourly(sim.state);
    const twin = reopened(sim);
    expect(stateHash(twin)).toBe(stateHash(sim));
    for (let i = 0; i < 40; i++) {
      sim.state.tick += 6;
      twin.state.tick += 6;
      sim.state.flood!.level = 250;
      twin.state.flood!.level = 250;
      aboardHourly(sim.state);
      aboardHourly(twin.state);
    }
    // The water leaves both copies at the same hour.
    sim.state.flood!.level = -1;
    twin.state.flood!.level = -1;
    sim.state.tick += 6;
    twin.state.tick += 6;
    sim.state.eventBuffer.splice(0);
    twin.state.eventBuffer.splice(0);
    aboardHourly(sim.state);
    aboardHourly(twin.state);
    const tickOf = (x: Sim) => x.state.eventBuffer.find((e) => e.type === 'ship.landed' && e.structureId === ship.id)?.tick;
    expect(tickOf(sim)).toBeDefined();
    expect(tickOf(twin)).toBe(tickOf(sim));
    expect(stateHash(sim)).toBe(stateHash(twin));
  });

  it('a child born aboard is aboard', () => {
    const sim = base(4);
    const owner = sim.state.humans[0]!;
    const ship = makeShip(sim, owner);
    const mother = sim.state.humans.find((h) => h.sex === 'F')!;
    aboard(mother, ship);
    mother.pregnantUntilTick = sim.state.tick;
    giveBirth(sim.state, mother);
    const child = sim.state.humans.at(-1)!;
    expect(child.refugeId).toBe(ship.id);
    expect([child.x, child.y]).toEqual([ship.x, ship.y]);
  });

  it('played: a ship floats and lands; those aboard live', () => {
    const sim = base(6);
    const owner = sim.state.humans[0]!;
    const ship = makeShip(sim, owner);
    ship.storage = [{ item: 'roots', qty: 120 }];
    for (const h of sim.state.humans) aboard(h, ship);
    const f = sim.state.flood!;
    sim.state.tick = f.highTick - 6;
    f.level = f.crest;
    f.phase = 'high';
    f.revision += 1;
    play(sim, 12);
    expect(ship.data.floating).toBe(1);
    expect(sim.state.humans.every((h) => h.alive && h.refugeId === ship.id)).toBe(true);
  }, 60_000);
});
