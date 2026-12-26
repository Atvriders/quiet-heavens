import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { canonicalStringify, fnv1a64Hex } from '../core/canonical.js';
import { Sim } from '../sim.js';

function cfg(seed: number, size: 'S' | 'M'): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `pin-${seed}` };
}

describe('worldgen determinism pins', () => {
  it('staticMap(seed 1, M) is byte-identical to the inspected render', () => {
    // Pinned after scripts/dev/render-map.mjs wrote evidence/P1.2/seed1.png and a human looked at it.
    const sim = Sim.create({ worldId: 'w_hash00000000', config: cfg(1, 'M') });
    const { summit, ...map } = sim.views.staticMap(); // ext: r6 C-SUMMIT came later and is worked out from the map
    expect(summit).toHaveLength(2);
    expect(fnv1a64Hex(canonicalStringify(map))).toBe('ec5128596841eed2');
  });

  it('two creations of the same world produce the same snapshot bytes', () => {
    const a = Sim.create({ worldId: 'w_same00000000', config: cfg(5, 'S') });
    const b = Sim.create({ worldId: 'w_same00000000', config: cfg(5, 'S') });
    expect(Buffer.from(a.snapshot()).equals(Buffer.from(b.snapshot()))).toBe(true);
  });

  it('a different seed changes the map hash', () => {
    const a = Sim.create({ worldId: 'w_diff00000000', config: cfg(1, 'M') });
    const b = Sim.create({ worldId: 'w_diff00000000', config: cfg(2, 'M') });
    expect(fnv1a64Hex(canonicalStringify(a.views.staticMap()))).not.toBe(fnv1a64Hex(canonicalStringify(b.views.staticMap())));
  });
});
