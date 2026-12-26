// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). What the page draws of a wonder comes from these views and from nowhere else.
import { BIOMES, DEFAULT_WORLD_CONFIG, FLOOD_SIZES, FLOOD_WATER_BIOMES, TICKS_PER_DAY, underWater, type FloodSize } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { floodEstimate } from '../flood/estimate.js';
import { Sim } from '../sim.js';

const world = (): Sim => {
  const sim = Sim.create({ worldId: 'w_r6_seen', config: { ...DEFAULT_WORLD_CONFIG, vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false }, seed: 3, size: 'S' } });
  const [x, y] = sim.state.map!.meadow;
  for (const name of ['Ash', 'Birch']) sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 25 });
  return sim;
};

describe('r6 C-WONDERS: what the page can see of a wonder', () => {
  it('a dry way empties the river for one day', () => {
    const sim = world();
    const before = sim.views.dynamicSnapshot().weather.day.riverLevel;
    expect(before).toBeGreaterThan(0);
    sim.performWonder({ kind: 'dry_way' });
    expect(sim.views.dynamicSnapshot().weather.day.riverLevel).toBe(0);
    sim.step(TICKS_PER_DAY + 1);
    expect(sim.views.dynamicSnapshot().weather.day.riverLevel).toBeGreaterThan(0);
  });

  it('a shield can be seen on the person for ten days, and only on them', () => {
    const sim = world();
    const shielded = (): number[] => sim.views.dynamicSnapshot().humans.filter((h) => h.shielded).map((h) => h.id);
    const [ash] = sim.state.humans;
    expect(shielded()).toEqual([]);
    sim.performWonder({ kind: 'shield', targetId: ash!.id });
    expect(shielded()).toEqual([ash!.id]);
    sim.step(9 * TICKS_PER_DAY);
    expect(shielded()).toEqual([ash!.id]);
    sim.step(TICKS_PER_DAY + 1);
    expect(shielded()).toEqual([]);
  });

  it('who knows of the water is counted, and stands on their card with what they decided', () => {
    const sim = world();
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 40 });
    const [ash, birch] = sim.state.humans;
    expect(sim.views.flood()!.warned).toBe(0);
    sim.state.flood!.warned = { [ash!.id]: { tick: sim.state.tick, by: 'person', fromId: birch!.id, sure: 0.6, choice: 'carry_up' } };
    expect(sim.views.flood()!.warned).toBe(1);
    expect(sim.views.human(ash!.id)?.greatWater).toEqual({ by: 'person', fromId: birch!.id, sure: 0.6, choice: 'carry_up' });
    expect(sim.views.human(birch!.id)).not.toHaveProperty('greatWater');
  });

  it('after the water the page knows for sixty days where it stood', () => {
    const sim = world();
    sim.performWonder({ kind: 'high_water', size: 'shores', waitDays: 10 });
    expect(sim.views.dynamicSnapshot().silt).toBeNull();
    sim.step(sim.state.flood!.riseTick + 2 * TICKS_PER_DAY - sim.state.tick);
    const { crest } = sim.state.flood!;
    sim.performWonder({ kind: 'low_water' });
    while (sim.state.flood) sim.step(6);
    const end = sim.state.tick;
    expect(sim.views.dynamicSnapshot().silt).toEqual({ crest, untilTick: sim.state.silt!.untilTick });
    expect(sim.state.silt!.untilTick - end).toBeGreaterThan(59 * TICKS_PER_DAY);
    sim.step(60 * TICKS_PER_DAY + 6);
    expect(sim.views.dynamicSnapshot().silt).toBeNull();
  });

  it('the page can draw which land stays dry before anybody calls the water, by the rule of the game', () => {
    const sim = world();
    const map = sim.views.staticMap();
    const [biomes, heights] = [Buffer.from(map.biomes, 'base64'), Buffer.from(map.elevation, 'base64')];
    const land = [...heights.keys()].filter((i) => !FLOOD_WATER_BIOMES.includes(BIOMES[biomes[i]!]!));
    for (const size of Object.keys(FLOOD_SIZES) as FloodSize[]) {
      const { crest, dryTiles } = floodEstimate(sim.state, size);
      expect(land.filter((i) => !underWater(heights[i]!, crest)).length, size).toBe(dryTiles);
      expect(dryTiles / land.length, size).toBeCloseTo(1 - FLOOD_SIZES[size].share, 1);
      sim.performWonder({ kind: 'high_water', size, waitDays: 10 });
      expect(sim.views.flood()!.crest, size).toBe(crest);
      sim.performWonder({ kind: 'low_water' });
    }
  });

  it('the dark noon, the rainbow and the light stand in the views while they last', () => {
    const sim = world();
    sim.performWonder({ kind: 'rainbow' });
    sim.performWonder({ kind: 'dark_noon' });
    const [x, y] = sim.state.map!.meadow;
    sim.performWonder({ kind: 'guiding_light', x, y });
    expect(sim.views.dynamicSnapshot().lights).toMatchObject([{ x, y }]);
    let [dark, bow] = [0, 0];
    for (let i = 0; i < 2 * TICKS_PER_DAY; i++) {
      const { weather } = sim.views.dynamicSnapshot();
      dark += Number(weather.dark ?? false);
      bow += Number(weather.rainbow ?? false);
      sim.step(1);
    }
    expect(dark).toBe(18); // three hours
    expect(bow).toBeGreaterThan(12);
    expect(bow).toBeLessThanOrEqual(13 * 6);
    sim.step(6 * TICKS_PER_DAY);
    expect(sim.views.dynamicSnapshot().lights ?? []).toEqual([]);
  });
});
