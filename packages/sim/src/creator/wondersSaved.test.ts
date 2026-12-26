import { BIOMES, TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, reopened, village } from '../../test/village.js';
import { stateHash } from '../testing.js';

describe('r6 P14.4: a world saved in the middle of its wonders', () => {
  it('a world saved in the middle of its wonders goes on in the same way', () => {
    const sim = village({ adults: 12, children: 3, seed: 3, food: 30 });
    play(sim, TICKS_PER_DAY);
    const map = sim.state.map!;
    const water = new Set(['ocean', 'shallows', 'lake', 'river', 'ford']);
    const free = (x: number, y: number): boolean =>
      x > 0 &&
      y > 0 &&
      x < map.size &&
      y < map.size &&
      !water.has(BIOMES[map.biome[y * map.size + x]!]!) &&
      !sim.state.structures.some((s) => s.x === x && s.y === y) &&
      !sim.state.nodes.some((n) => n.x === x && n.y === y);
    const [mx, my] = map.meadow;
    const spots: Array<[number, number]> = [];
    for (let r = 0; r <= 12 && spots.length < 3; r++) {
      for (let dy = -r; dy <= r && spots.length < 3; dy++) {
        for (let dx = -r; dx <= r && spots.length < 3; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = mx + dx;
          const y = my + dy;
          if (free(x, y) && !spots.some(([sx, sy]) => Math.max(Math.abs(sx - x), Math.abs(sy - y)) < 2)) spots.push([x, y]);
        }
      }
    }
    expect(spots.length).toBe(3);
    const [light, herd, spring] = spots as [[number, number], [number, number], [number, number]];
    const h = sim.state.humans[0]!;
    const other = sim.state.humans[1]!;
    sim.performWonder({ kind: 'storm' });
    sim.performWonder({ kind: 'guiding_light', x: light[0], y: light[1] });
    sim.performWonder({ kind: 'call_herd', x: herd[0], y: herd[1] });
    sim.performWonder({ kind: 'shield', targetId: h.id });
    sim.performWonder({ kind: 'spring', x: spring[0], y: spring[1] });
    sim.performWonder({ kind: 'dream', targetId: other.id, picture: 'ship' });
    sim.performWonder({ kind: 'dark_noon' });
    sim.performWonder({ kind: 'dry_spell' });
    play(sim, TICKS_PER_DAY);
    const again = reopened(sim);
    play(sim, 12 * TICKS_PER_DAY);
    play(again, 12 * TICKS_PER_DAY);
    expect(stateHash(again)).toBe(stateHash(sim));
  }, 60_000);
});
