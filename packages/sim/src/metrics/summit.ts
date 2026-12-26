import { BIOME_MOVE_COST } from '@qh/contracts';
import type { TileMapState, WorldState } from '../core/state.js';
import { biomeNameOf } from '../humans/path.js';

const known = new WeakMap<TileMapState, [number, number]>();

/** ext: r6 C-SUMMIT: the highest tile that can be reached on foot from the meadow while the fords are open. */
export function summitOf(state: WorldState): [number, number] {
  const map = state.map!;
  const hit = known.get(map);
  if (hit) return hit;
  const { size } = map;
  let best = map.meadow[1] * size + map.meadow[0];
  const seen = new Uint8Array(size * size);
  const open = [best];
  seen[best] = 1;
  while (open.length > 0) {
    const i = open.pop()!;
    const higher = map.elevation[i]! - map.elevation[best]!;
    if (higher > 0 || (higher === 0 && i < best)) best = i;
    const x = i % size;
    const y = (i - x) / size;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(size - 1, y + 1); ny++)
      for (let nx = Math.max(0, x - 1); nx <= Math.min(size - 1, x + 1); nx++) {
        const n = ny * size + nx;
        if (seen[n] || BIOME_MOVE_COST[biomeNameOf(map.biome[n]!)] === null) continue;
        seen[n] = 1;
        open.push(n);
      }
  }
  const summit: [number, number] = [best % size, Math.floor(best / size)];
  known.set(map, summit);
  return summit;
}
