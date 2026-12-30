// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-GROUNDWORK §1: the nearest bush, tree and water are really the nearest.
import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { createStructure } from '../build/basic.js';
import { nearestNode, nearestWater } from '../humans/utility.js';
import { Sim } from '../sim.js';
import type { WorldState } from './state.js';

/**
 * Whoever looks for a bush or for water gets what is really nearest. The answers are kept, and they may only be kept as long
 * as they are true: a world that was opened again has kept nothing and must go on like one that ran on.
 */
const world = (): WorldState => Sim.create({ worldId: 'w_nearest00000', config: { ...DEFAULT_WORLD_CONFIG, seed: 5, size: 'S' } }).state;
const apart = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

function byLookingAtAll(state: WorldState, kinds: readonly string[], x: number, y: number, maxDist: number) {
  let best: WorldState['nodes'][number] | null = null;
  let bestD = maxDist;
  for (const n of state.nodes) {
    if (n.qty <= 0 || !kinds.includes(n.kind) || apart(n, x, y) >= bestD) continue;
    best = n;
    bestD = apart(n, x, y);
  }
  return best;
}

describe('the nearest bush, tree and water', () => {
  it('is what a look at everything finds, also after something was emptied and has grown again', () => {
    const sim = Sim.create({ worldId: 'w_nearest00000', config: { ...DEFAULT_WORLD_CONFIG, seed: 5, size: 'S' } });
    const { state } = sim;
    const [mx, my] = state.map!.meadow;
    const last = new Map<string, number>();
    let nearerAgain = 0;
    for (let day = 0; day < 9; day++) {
      for (const [kinds, reach] of [[['berry_bush', 'roots'], Infinity], [['berry_bush'], 9], [['fish'], 40], [['timber'], 60]] as const) {
        for (let i = 0; i < 12; i++) {
          const [x, y] = [mx + ((i * 7) % 19) - 9, my + ((i * 5) % 17) - 8];
          for (let again = 0; again < 2; again++) {
            const found = nearestNode(state, kinds, x, y, reach);
            expect(found, `${kinds} from ${x},${y} on day ${day}`).toBe(byLookingAtAll(state, kinds, x, y, reach));
            if (found === null) continue;
            const key = `${kinds}:${i}:${again}`;
            if (again === 0 && apart(found, x, y) < (last.get(key) ?? 0)) nearerAgain += 1;
            last.set(key, apart(found, x, y));
            if (day < 4) found.qty = 0;
          }
        }
      }
      sim.step(144);
    }
    expect(nearerAgain).toBeGreaterThan(5); // or nothing has grown again and this proves nothing
  });

  it('is found at once when it is new', () => {
    const state = world();
    const [x, y] = state.map!.meadow;
    expect(nearestNode(state, ['wonder_tree'], x, y)).toBeNull();
    const tree = { id: 99_999, kind: 'wonder_tree', x: x + 3, y, qty: 4, max: 4 };
    state.nodes.push(tree);
    expect(nearestNode(state, ['wonder_tree'], x, y)).toBe(tree);
  });

  it('is the well that stands now and not the one that stood there before', () => {
    const state = world();
    const [x, y] = state.map!.meadow;
    const far = nearestWater(state, x, y)!;
    const first = createStructure(state, 'well', x + 1, y, null);
    first.builtTick = state.tick;
    const near = nearestWater(state, x, y)!;
    expect(apart(first, near[0], near[1])).toBeLessThanOrEqual(1);
    expect(apart({ x, y }, near[0], near[1])).toBeLessThan(apart({ x, y }, far[0], far[1]));
    state.structures = state.structures.filter((s) => s !== first);
    const second = createStructure(state, 'well', x - 4, y, null);
    second.builtTick = state.tick;
    const other = nearestWater(state, x, y)!;
    expect(apart(second, other[0], other[1])).toBeLessThanOrEqual(1);
  });
});
