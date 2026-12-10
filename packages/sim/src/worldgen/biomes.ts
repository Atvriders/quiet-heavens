import { BIOMES, type Biome } from '@qh/contracts';
import type { Terrain } from './terrain.js';

export function biomeIndex(name: Biome): number {
  return BIOMES.indexOf(name);
}

export interface BiomeResult {
  biome: Uint8Array;
  counts: Record<string, number>;
  landTiles: number;
}

/** Classifies land by elevation quantiles and a north/south moisture split. */
export function classifyBiomes(t: Terrain): BiomeResult {
  const { size, elevation, moisture, isLand } = t;
  // Orographic score: elevation biased toward the eastern third (C-WORLDGEN "biased by region").
  const orographic = new Array<number>(size * size).fill(0);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) orographic[y * size + x] = (elevation[y * size + x] ?? 0) + 0.42 * (x / size);
  const landElev: number[] = [];
  for (let i = 0; i < isLand.length; i++) if (isLand[i]) landElev.push(orographic[i]!);
  landElev.sort((a, b) => a - b);
  const q = (p: number) => landElev[Math.min(landElev.length - 1, Math.floor(p * landElev.length))] ?? 0;
  const peakQ = q(0.99);
  const mountainQ = q(0.945);
  const hillsQ = q(0.86);

  const biome = new Uint8Array(size * size);
  const counts: Record<string, number> = {};
  let landTiles = 0;
  const bump = (name: string) => (counts[name] = (counts[name] ?? 0) + 1);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      let name: Biome;
      if (!isLand[i]) {
        // shallows ring: one tile of ocean next to land
        let nearLand = false;
        for (let dy = -1; dy <= 1 && !nearLand; dy++)
          for (let dx = -1; dx <= 1 && !nearLand; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < size && ny < size && isLand[ny * size + nx]) nearLand = true;
          }
        name = nearLand ? 'shallows' : 'ocean';
        biome[i] = biomeIndex(name);
        continue;
      }
      landTiles++;
      const e = orographic[i]!;
      const m = moisture[i]!;
      const south = y / size;
      if (e >= peakQ) name = 'peak';
      else if (e >= mountainQ) name = 'mountain';
      else if (e >= hillsQ) name = 'hills';
      else if (south > 0.66 && m < 0.34) name = 'desert';
      else if (south > 0.56 && m < 0.46) name = 'scrub';
      else if (m > 0.72) name = 'dense_forest';
      else if (m > 0.53) name = 'forest';
      else name = 'grass';
      biome[i] = biomeIndex(name);
      bump(name);
    }
  }
  // Beaches: low coastal land next to ocean.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!isLand[i] || elevation[i]! > 0.10) continue;
      let coast = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        if (!isLand[ny * size + nx]) coast = true;
      }
      if (coast) {
        const before = BIOMES[biome[i]!]!;
        counts[before] = (counts[before] ?? 1) - 1;
        biome[i] = biomeIndex('beach');
        bump('beach');
      }
    }
  }
  return { biome, counts, landTiles };
}
