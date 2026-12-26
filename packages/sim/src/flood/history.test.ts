// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). C-FLOOD §10: nobody can know on the day it is called.
import { DEFAULT_WORLD_CONFIG, WATER_HISTORY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';

const world = (): Sim => {
  const sim = Sim.create({ worldId: 'w_r6_history', config: { ...DEFAULT_WORLD_CONFIG, vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false }, seed: 3, size: 'S' } });
  const [x, y] = sim.state.map!.meadow;
  for (const name of ['Ash', 'Birch', 'Clover', 'Dale']) sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 25 });
  return sim;
};
const told = (sim: Sim): string[] => (sim.state.history ?? []).map((r) => r.summary).filter((t) => /water/i.test(t));

describe('r6 C-FLOOD §10: what the history tells of the water', () => {
  it('nothing on the day it is called, one record when it comes, one when it has gone', () => {
    const sim = world();
    sim.performWonder({ kind: 'high_water', size: 'shores', waitDays: 10 });
    sim.step(1);
    expect(told(sim)).toEqual([]);
    sim.step(sim.state.flood!.riseTick - sim.state.tick + 1);
    expect(told(sim)).toEqual([WATER_HISTORY.came]);
    sim.performWonder({ kind: 'low_water' });
    while (sim.state.flood) sim.step(6);
    expect(told(sim)[0]).toBe(WATER_HISTORY.came);
    expect(told(sim)).toHaveLength(2);
    expect(told(sim)[1]).toMatch(/^The great water went back, and /);
  });

  it('nothing at all when it is called off before it comes', () => {
    const sim = world();
    sim.performWonder({ kind: 'high_water', size: 'shores', waitDays: 10 });
    sim.step(144);
    sim.performWonder({ kind: 'low_water' });
    sim.step(144);
    expect(sim.state.flood ?? null).toBeNull();
    expect(told(sim)).toEqual([]);
  });
});
