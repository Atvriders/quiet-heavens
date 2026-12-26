import { BIOMES, type StaticMap } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { summitOf } from '../metrics/summit.js';

function base64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function buildStaticMap(state: WorldState): StaticMap {
  const map = state.map;
  if (!map) throw new Error('no map');
  const size = map.size;
  const biomes = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) biomes[i] = map.biome[i] ?? 0;
  const elevation = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) elevation[i] = Math.max(0, Math.min(255, Math.round((map.elevation[i] ?? 0) * 255)));
  return {
    size,
    seed: map.seed,
    biomes: base64(biomes),
    elevation: base64(elevation),
    landmarks: map.landmarks.map((l) => ({ ...l, kind: l.kind as StaticMap['landmarks'][number]['kind'] })),
    fords: map.fords,
    meadow: map.meadow,
    peak: map.peak,
    summit: summitOf(state),
    stars: map.stars,
    riverbedSigil: map.riverbedSigil,
  };
}

export function biomeNameAt(state: WorldState, x: number, y: number): string | null {
  if (!state.map) return null;
  const size = state.map.size;
  if (x < 0 || y < 0 || x >= size || y >= size) return null;
  return BIOMES[state.map.biome[y * size + x]!] ?? null;
}
