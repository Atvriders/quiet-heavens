import { BIOMES, Rng } from '@qh/contracts';
import type { Terrain } from './terrain.js';
import type { ResourceNodeState } from '../core/state.js';
import { wholeNode } from '../core/shapes.js';

interface Species {
  kind: string;
  density: Record<string, number>;
  max: number;
}

/** C-ECOLOGY densities per land tile. */
const SPECIES: Species[] = [
  { kind: 'berry_bush', density: { grass: 0.04, scrub: 0.03, forest: 0.05 }, max: 20 },
  { kind: 'fruit_tree', density: { forest: 0.03, grass: 0.01 }, max: 30 },
  { kind: 'wild_grain', density: { grass: 0.05 }, max: 25 },
  { kind: 'roots', density: { grass: 0.02, forest: 0.02, scrub: 0.02 }, max: 10 },
  { kind: 'reeds', density: { marsh: 0.5 }, max: 30 },
  { kind: 'clay', density: { beach: 0.1 }, max: 1e9 },
  { kind: 'flint', density: { hills: 0.05, scrub: 0.03, mountain: 0.05 }, max: 15 },
  { kind: 'stone', density: { hills: 0.08, mountain: 0.1, beach: 0.02 }, max: 1e9 },
  { kind: 'timber', density: { forest: 1, dense_forest: 1 }, max: 10 },
  { kind: 'eggs', density: { forest: 0.02 }, max: 6 },
];

function adjacentTo(biome: Uint8Array, size: number, x: number, y: number, names: Set<string>): boolean {
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      if (names.has(BIOMES[biome[ny * size + nx]!]!)) return true;
    }
  return false;
}

export function placeResources(
  t: Terrain,
  biome: Uint8Array,
  riverPath: Array<[number, number]>,
  rng: Rng,
): { nodes: ResourceNodeState[] } {
  const { size, isLand } = t;
  const nodes: ResourceNodeState[] = [];
  let nextId = 1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!isLand[i]) continue;
      const name = BIOMES[biome[i]!]!;
      for (const sp of SPECIES) {
        let density = sp.density[name] ?? 0;
        if (sp.kind === 'reeds' && name !== 'marsh') {
          density = adjacentTo(biome, size, x, y, new Set(['river', 'ford', 'lake'], )) ? 0.3 : 0;
        }
        if (density <= 0) continue;
        if (!rng.chance(density)) continue;
        nodes.push(wholeNode({ id: nextId++, kind: sp.kind, x, y, qty: sp.max, max: sp.max }));
      }
    }
  }
  // Fish: one stock per 8 river tiles, one per lake, a few in the shallows.
  const fishStations: Array<[number, number]> = [];
  for (let i = 0; i < riverPath.length; i += 8) fishStations.push(riverPath[i]!);
  let shallows = 0;
  for (let i = 0; i < biome.length; i++) {
    if (BIOMES[biome[i]!] === 'shallows' && shallows++ % 40 === 0) {
      fishStations.push([i % size, Math.floor(i / size)]);
    }
  }
  for (const [x, y] of fishStations) nodes.push(wholeNode({ id: nextId++, kind: 'fish', x, y, qty: 40, max: 40 }));
  return { nodes };
}
