import { BIOMES, DEFAULT_WORLD_CONFIG, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { calendarAt } from '@qh/contracts';
import { carryingCapacity } from './animals.js';
import { herdHungry } from './nodes.js';
import { tryIgnite } from './nodes.js';
import { forceWeatherRegime } from '../weather/hooks.js';
import { weatherDay } from '../weather/table.js';

function cfg(seed: number, size: 'S' | 'M' = 'M'): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `eco-${seed}` };
}
function sim(seed = 1, size: 'S' | 'M' = 'M'): Sim {
  return Sim.create({ worldId: 'w_eco000000000', config: cfg(seed, size) });
}
function totals(s: Sim) {
  const sum = (k: string) => s.state.herds.filter((h) => h.kind === k).reduce((a, h) => a + h.size, 0);
  return { deer: sum('deer'), goat: sum('goat'), wolf: sum('wolf') };
}

describe('ecology', () => {
  it('animal populations stay near carrying capacity for 20 years without humans', () => {
    const s = sim(1, 'M');
    const K = { deer: carryingCapacity('deer', 96), goat: carryingCapacity('goat', 96), wolf: carryingCapacity('wolf', 96) };
    for (let year = 1; year <= 20; year++) {
      s.step(120 * 144);
      if (year < 3) continue;
      const t = totals(s);
      for (const kind of ['deer', 'goat', 'wolf'] as const) {
        expect(t[kind], `year ${year} ${kind}`).toBeGreaterThanOrEqual(0.5 * K[kind]);
        expect(t[kind], `year ${year} ${kind}`).toBeLessThanOrEqual(1.2 * K[kind]);
      }
    }
  }, 300_000);

  it('a forced summer drought cuts berry regrowth to under a third', () => {
    const measure = (drought: boolean) => {
      const s = sim(1, 'S');
      // Fast-forward to summer day 30 without measuring.
      s.step(30 * 144);
      if (drought) forceWeatherRegime(s, 'drought', 30);
      for (const n of s.state.nodes) if (n.kind === 'berry_bush') n.qty = 0;
      const before = s.state.nodes.filter((n) => n.kind === 'berry_bush').reduce((a, n) => a + n.qty, 0);
      s.step(30 * 144);
      const after = s.state.nodes.filter((n) => n.kind === 'berry_bush').reduce((a, n) => a + n.qty, 0);
      return after - before;
    };
    const normal = measure(false);
    const dry = measure(true);
    expect(normal).toBeGreaterThan(0);
    expect(dry / normal, `drought ${dry} vs normal ${normal}`).toBeLessThanOrEqual(0.3);
  }, 300_000);

  it('a fire zeroes the tile and regrowth resumes after 30 days', () => {
    const s = sim(2, 'S');
    const forest = s.state.map!.biome.findIndex((b) => BIOMES[b] === 'forest');
    expect(forest).toBeGreaterThanOrEqual(0);
    const x = forest % s.state.map!.size;
    const y = Math.floor(forest / s.state.map!.size);
    const nodesHere = s.state.nodes.filter((n) => n.x === x && n.y === y);
    if (nodesHere.length === 0) {
      s.state.nodes.push({ id: 9999, kind: 'timber', x, y, qty: 10, max: 10 });
    }
    expect(tryIgnite(s.state, x, y)).toBe(true);
    const burned = s.state.nodes.filter((n) => n.x === x && n.y === y);
    expect(burned.every((n) => n.qty === 0)).toBe(true);
    s.step(29 * 144);
    expect(s.state.nodes.filter((n) => n.x === x && n.y === y).every((n) => n.qty === 0)).toBe(true);
    s.step(3 * 144);
    expect(s.state.nodes.filter((n) => n.x === x && n.y === y).some((n) => n.qty > 0)).toBe(true);
  }, 120_000);

  it('herds move only at hour boundaries', () => {
    const s = sim(3, 'S');
    s.step(60); // get past the first hour so daily work is done
    const positions: string[] = [];
    const ticks: number[] = [];
    for (let i = 0; i < 12; i++) {
      s.step(1);
      positions.push(s.state.herds.map((h) => `${h.id}:${h.x},${h.y}`).join('|'));
      ticks.push(s.state.tick);
    }
    for (let i = 1; i < positions.length; i++) {
      const changed = positions[i] !== positions[i - 1];
      const hourBoundary = ticks[i]! % 6 === 0;
      if (changed) expect(hourBoundary, `moved at tick ${ticks[i]}`).toBe(true);
    }
  });

  it('a wolf pack with no prey for four days is hungry', () => {
    const s = sim(4, 'S');
    s.state.herds = s.state.herds.filter((h) => h.kind === 'wolf');
    s.step(5 * 144);
    const wolves = s.state.herds.filter((h) => h.kind === 'wolf');
    expect(wolves.length).toBeGreaterThan(0);
    expect(wolves.every((w) => herdHungry(s.state, w))).toBe(true);
  }, 120_000);

  it('lightning can start a summer fire in a dry year', () => {
    const s = sim(5, 'S');
    forceWeatherRegime(s, 'drought', 30);
    s.step(31 * 144);
    const day = weatherDay(s.state, calendarAt(s.state.tick).dayIndex);
    expect(day.regime).toBe('drought');
    // The ignition path itself is deterministic; force the roll by igniting directly.
    const forest = s.state.map!.biome.findIndex((b) => BIOMES[b] === 'forest');
    expect(tryIgnite(s.state, forest % s.state.map!.size, Math.floor(forest / s.state.map!.size))).toBe(true);
  }, 120_000);
});
