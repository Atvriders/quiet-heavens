// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, type SimEvent } from '@qh/contracts';
import { Sim } from '../index.js';

/**
 * C-DAYS 3 (round 4), locked. Written by the reviewer; copy it unchanged.
 *
 * On this island 151 people were alive on the first day of the first winter after a 180-year time skip, and 42 at its end:
 * by then they had picked every bush within reach bare. It takes about half a minute.
 */
describe('C-DAYS 3: a village does not strip its land bare', () => {
  it('a village of 150 comes through its first winter after a long time skip', () => {
    const sim = Sim.create({ worldId: 'w_r4winter', config: { ...DEFAULT_WORLD_CONFIG, seed: 21, size: 'S' } });
    const [x, y] = sim.state.map!.meadow;
    ([['Ash', 'F'], ['Birch', 'M'], ['Cedar', 'F'], ['Dune', 'M']] as const).forEach(([name, sex], i) => sim.createHuman({ name, sex, x: x + (i % 2), y, surprise: true }));
    sim.runEra(180);
    sim.drainMindRequests();
    const living = () => sim.state.humans.filter((h) => h.alive).length;
    const before = living();
    expect(before).toBeGreaterThan(120);
    let starved = 0;
    for (let day = 0; day < 120; day++) {
      for (const e of sim.step(144)) if (e.type === 'human.died' && (e as SimEvent & { cause: string }).cause === 'starvation') starved += 1;
      sim.drainMindRequests();
    }
    expect(starved).toBe(0);
    expect(living()).toBeGreaterThan(before * 0.95);
  }, 180_000);
});
