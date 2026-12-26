import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, calendarAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { createStructure } from '../build/basic.js';
import { nearestTo, eveningPlace } from '../humans/days.js';
import { activeSiteFor, placeForMaterial } from '../build/sites.js';
import { nearestFoodStore } from '../farm/economy.js';
import { harvestField } from '../farm/crops.js';
import { harvestMultiplier } from '../creator/miracles.js';
import { weatherDay } from '../weather/table.js';
import { callFlood, heightFor, pieceAt } from './level.js';

function world(seed = 3, size: 'S' | 'M' = 'S'): Sim {
  return Sim.create({
    worldId: 'w_land',
    config: { ...DEFAULT_WORLD_CONFIG, seed, size, vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false, worldNotPeople: false } },
  });
}

describe('r6 C-FLOOD §5 / §10: water and land', () => {
  it('nobody picks company, a building site, material or a store on another piece of land', () => {
    const sim = world(1, 'M');
    const state = sim.state;
    callFlood(state, 'shores', 10);
    state.flood!.level = 240;
    state.flood!.revision += 1;
    const map = state.map!;
    const byPiece = new Map<number, Array<[number, number]>>();
    for (let y = 0; y < map.size; y++) {
      for (let x = 0; x < map.size; x++) {
        const p = pieceAt(state, x, y);
        if (p < 0) continue;
        const list = byPiece.get(p) ?? [];
        list.push([x, y]);
        byPiece.set(p, list);
      }
    }
    const pieces = [...byPiece.entries()].filter(([, tiles]) => tiles.length >= 8).sort((a, b) => b[1].length - a[1].length);
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    const [pieceA, tilesA] = pieces[0]!;
    const [pieceB, tilesB] = pieces[1]!;
    let pair: { a: [number, number]; b: [number, number] } | null = null;
    for (const a of tilesA)
      for (const b of tilesB) {
        const d = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
        if (!pair || d < Math.max(Math.abs(pair.a[0] - pair.b[0]), Math.abs(pair.a[1] - pair.b[1]))) pair = { a, b };
      }
    expect(pair).not.toBeNull();
    const home = pair!.a;
    const away = pair!.b;
    const farHome = tilesA.filter(([x, y]) => Math.max(Math.abs(x - home[0]), Math.abs(y - home[1])) > 3)[0] ?? home;
    // The away piece is closer, yet all choices must stay on the person's own piece.
    const otherId = sim.createHuman({ name: 'Away', sex: 'M', x: away[0], y: away[1], surprise: true, ageYears: 30 }).humanId;
    const sameId = sim.createHuman({ name: 'Near', sex: 'F', x: farHome[0], y: farHome[1], surprise: true, ageYears: 30 }).humanId;
    const selfId = sim.createHuman({ name: 'Self', sex: 'F', x: home[0], y: home[1], surprise: true, ageYears: 30 }).humanId;
    void otherId;
    void sameId;
    const self = state.humans.find((h) => h.id === selfId)!;
    const near = state.humans.find((h) => h.id === sameId)!;
    self.homeX = home[0];
    self.homeY = home[1];
    expect(pieceAt(state, home[0], home[1])).toBe(pieceA);
    expect(pieceAt(state, away[0], away[1])).toBe(pieceB);
    expect(nearestTo(state, self, 20, () => true)).toEqual({ kind: 'human', id: near.id });

    const awayFire = createStructure(state, 'fire_pit', away[0], away[1], null);
    Object.assign(awayFire, { builtTick: 0, progress: 100, condition: 100 });
    const noHearth = eveningPlace(state, self);
    expect(noHearth).toEqual({ kind: 'tile', x: home[0], y: home[1] });
    const homeFire = createStructure(state, 'fire_pit', farHome[0], farHome[1], null);
    Object.assign(homeFire, { builtTick: 0, progress: 100, condition: 100 });
    expect(eveningPlace(state, self)).toEqual({ kind: 'structure', id: homeFire.id });

    const awaySite = createStructure(state, 'hut', away[0], away[1], null);
    const homeSite = createStructure(state, 'hut', farHome[0], farHome[1], null);
    expect(activeSiteFor(state, self, 40)?.id).toBe(homeSite.id);
    void awaySite;

    const awayNode = { id: 90001, kind: 'timber', x: away[0], y: away[1], qty: 5, max: 5 };
    const homeNode = { id: 90002, kind: 'timber', x: farHome[0], y: farHome[1], qty: 5, max: 5 };
    state.nodes.push(awayNode, homeNode);
    expect(placeForMaterial(state, self, 'wood')).toEqual({ kind: 'node', id: homeNode.id });

    const awayStore = createStructure(state, 'granary', away[0], away[1], null);
    Object.assign(awayStore, { builtTick: 0, progress: 100, condition: 100, storage: [{ item: 'roots', qty: 8 }] });
    const homeStore = createStructure(state, 'granary', farHome[0], farHome[1], null);
    Object.assign(homeStore, { builtTick: 0, progress: 100, condition: 100, storage: [{ item: 'roots', qty: 8 }] });
    expect(nearestFoodStore(state, self)?.structure.id).toBe(homeStore.id);
  });

  it('food in a store on covered land floats away, a fire goes out, a field loses its crop', () => {
    const sim = world();
    const state = sim.state;
    const [mx, my] = state.map!.meadow;
    const granary = createStructure(state, 'granary', mx, my, null);
    Object.assign(granary, { builtTick: 0, progress: 100, condition: 100, storage: [{ item: 'roots', qty: 7 }] });
    const fire = createStructure(state, 'fire_pit', mx + 1, my, null);
    Object.assign(fire, { builtTick: 0, progress: 100, condition: 100, litUntilTick: 100000 });
    state.fires.push({ x: mx + 1, y: my, startTick: 0, endTick: 100000 });
    const field = createStructure(state, 'field', mx + 2, my, null);
    Object.assign(field, { builtTick: 0, progress: 100, condition: 100 });
    field.data.plantedDay = 5;
    field.data.ripe = 1;
    callFlood(state, 'great', 10);
    state.tick = state.flood!.highTick;
    sim.step(6);
    expect(granary.storage).toEqual([]);
    expect(fire.litUntilTick).toBeNull();
    expect(state.fires.some((f) => f.x === mx + 1 && f.y === my)).toBe(false);
    expect(field.data.plantedDay).toBeUndefined();
    expect(field.data.ripe).toBe(0);
  });

  it('a hut under water is gone after ten days, a stele stands', () => {
    const sim = world();
    const state = sim.state;
    const [mx, my] = state.map!.meadow;
    const hut = createStructure(state, 'hut', mx, my, null);
    Object.assign(hut, { builtTick: 0, progress: 100, condition: 100 });
    const stele = createStructure(state, 'stele', mx + 1, my, null);
    Object.assign(stele, { builtTick: 0, progress: 100, condition: 100 });
    callFlood(state, 'great', 10);
    state.tick = state.flood!.highTick;
    sim.step(10 * TICKS_PER_DAY);
    expect(state.structures.some((s) => s.id === hut.id)).toBe(false);
    expect(state.structures.some((s) => s.id === stele.id)).toBe(true);
  });

  it('a field that was under water gives a quarter more, and after a year no longer', () => {
    const sim = world();
    const state = sim.state;
    const [mx, my] = state.map!.meadow;
    const ashId = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
    const h = state.humans.find((o) => o.id === ashId)!;
    const crest = heightFor(state, 0.94);
    const fresh = createStructure(state, 'field', mx, my, null);
    Object.assign(fresh, { builtTick: 0, progress: 100, condition: 100 });
    fresh.data.ripe = 1;
    fresh.data.plantedDay = 10;
    state.silt = { crest, untilTick: 60 * TICKS_PER_DAY };
    state.tick = 50 * TICKS_PER_DAY;
    const day = calendarAt(state.tick).dayIndex;
    weatherDay(state, day).regime = 'normal';
    expect(harvestMultiplier(state, h, fresh)).toBe(1.25);
    expect(harvestField(state, h, fresh)).toBe(25);

    const late = createStructure(state, 'field', mx + 1, my, null);
    Object.assign(late, { builtTick: 0, progress: 100, condition: 100 });
    late.data.ripe = 1;
    late.data.plantedDay = 130;
    state.tick = 170 * TICKS_PER_DAY;
    weatherDay(state, calendarAt(state.tick).dayIndex).regime = 'normal';
    expect(harvestMultiplier(state, h, late)).toBe(1);
    expect(harvestField(state, h, late)).toBe(20);
  });

  it('deer and goats never fall below two', () => {
    const sim = world();
    const state = sim.state;
    const [mx, my] = state.map!.meadow;
    for (const kind of ['deer', 'goat'] as const) {
      const existing = state.herds.filter((h) => h.kind === kind && !h.domesticated);
      if (existing.length === 0) {
        state.herds.push({
          id: Math.max(0, ...state.herds.map((h) => h.id)) + 1,
          kind,
          x: mx + 0.5,
          y: my + 0.5,
          size: 4,
          state: 'graze',
          lastKillTick: null,
          lastDrinkTick: null,
        });
      } else {
        existing[0]!.x = mx + 0.5;
        existing[0]!.y = my + 0.5;
        existing[0]!.size = Math.max(existing[0]!.size, 4);
      }
    }
    callFlood(state, 'great', 10);
    state.tick = state.flood!.highTick;
    for (let i = 0; i < 40; i++) {
      sim.step(6);
      for (const kind of ['deer', 'goat'] as const) {
        const total = state.herds.filter((h) => h.kind === kind).reduce((n, h) => n + h.size, 0);
        expect(total).toBeGreaterThanOrEqual(2);
      }
      if (!state.flood) break;
    }
  });
});
