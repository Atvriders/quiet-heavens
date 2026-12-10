import { BIOMES, LANDMARK_KINDS, Rng, type LandmarkKind } from '@qh/contracts';
import type { Terrain } from './terrain.js';

export const LANDMARK_NAMES: Record<LandmarkKind, string> = {
  violet_tree: 'the Violet Tree',
  white_stone: 'the White Stone',
  twin_springs: 'Twin Springs',
  echo_cave: 'the Echo Cave',
  hot_spring: 'the Hot Spring',
  elder_oak: 'the Elder Oak',
  salt_flat: 'the Salt Flat',
  falls: 'the Falls',
};

export interface LandmarkPlacement {
  id: string;
  kind: LandmarkKind;
  displayName: string;
  x: number;
  y: number;
}

function nameAt(biome: Uint8Array, size: number, x: number, y: number): string | null {
  if (x < 0 || y < 0 || x >= size || y >= size) return null;
  return BIOMES[biome[y * size + x]!] ?? null;
}

/** The meadow: grass, near the river and the centre, with a ford within 20 tiles. */
export function chooseMeadow(
  t: Terrain,
  biome: Uint8Array,
  riverPath: Array<[number, number]>,
  fords: Array<[number, number]>,
): [number, number] | null {
  const { size } = t;
  const centre = (size - 1) / 2;
  const candidates: Array<[number, number]> = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (nameAt(biome, size, x, y) !== 'grass') continue;
      if (Math.hypot(x - centre, y - centre) > size * 0.25) continue;
      const nearRiver = riverPath.some(([rx, ry]) => Math.hypot(rx - x, ry - y) <= 6);
      if (!nearRiver) continue;
      const nearFord = fords.some(([fx, fy]) => Math.hypot(fx - x, fy - y) <= 20);
      if (!nearFord) continue;
      candidates.push([x, y]);
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => Math.hypot(a[0] - centre, a[1] - centre) - Math.hypot(b[0] - centre, b[1] - centre));
  return candidates[0]!;
}

/** 3..5 landmarks; the Violet Tree within 8 tiles of the meadow; pairwise ≥ 12 tiles apart. */
export function placeLandmarks(
  t: Terrain,
  biome: Uint8Array,
  meadow: [number, number],
  rng: Rng,
): LandmarkPlacement[] {
  const { size } = t;
  const out: LandmarkPlacement[] = [];
  const farEnough = (x: number, y: number) => out.every((l) => Math.hypot(l.x - x, l.y - y) >= 12);

  // The Violet Tree by the meadow.
  let placedTree = false;
  const treeCandidates: Array<[number, number]> = [];
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      const x = meadow[0] + dx;
      const y = meadow[1] + dy;
      const b = nameAt(biome, size, x, y);
      if (b === 'grass' || b === 'forest') treeCandidates.push([x, y]);
    }
  }
  treeCandidates.sort((a, b) => Math.hypot(a[0] - meadow[0], a[1] - meadow[1]) - Math.hypot(b[0] - meadow[0], b[1] - meadow[1]));
  for (const [x, y] of treeCandidates) {
    out.push({ id: 'violet_tree', kind: 'violet_tree', displayName: LANDMARK_NAMES.violet_tree, x, y });
    placedTree = true;
    break;
  }
  if (!placedTree) return [];

  const others = LANDMARK_KINDS.filter((k) => k !== 'violet_tree');
  const want = 3 + rng.int(0, 2); // 4..5 total including the tree
  const quadrants = new Set<string>();
  for (let attempt = 0; attempt < 400 && out.length < want; attempt++) {
    const kind = others[rng.int(0, others.length - 1)]!;
    const x = rng.int(2, size - 3);
    const y = rng.int(2, size - 3);
    const b = nameAt(biome, size, x, y);
    if (!b || !['grass', 'scrub', 'hills', 'mountain', 'peak', 'forest', 'beach', 'desert'].includes(b)) continue;
    if (!farEnough(x, y)) continue;
    const quad = `${x < size / 2 ? 'w' : 'e'}${y < size / 2 ? 'n' : 's'}`;
    if (quadrants.has(quad) && out.length < Math.min(want, 4)) continue;
    quadrants.add(quad);
    out.push({ id: kind, kind, displayName: LANDMARK_NAMES[kind], x, y });
  }
  return out;
}
