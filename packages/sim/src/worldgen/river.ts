import { BIOMES, Rng } from '@qh/contracts';
import type { Terrain } from './terrain.js';
import { biomeIndex } from './biomes.js';

export interface RiverResult {
  path: Array<[number, number]>;
  fords: Array<[number, number]>;
  wideStretch: { x0: number; y0: number; x1: number; y1: number } | null;
  fromSeaToSea: boolean;
}

const WALKABLE = new Set(['beach', 'grass', 'forest', 'dense_forest', 'scrub', 'desert', 'hills', 'mountain', 'peak', 'marsh']);

function neighbours(x: number, y: number, size: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size) out.push([nx, ny]);
    }
  return out;
}

function biomeNameAt(biome: Uint8Array, size: number, x: number, y: number): string | null {
  if (x < 0 || y < 0 || x >= size || y >= size) return null;
  return BIOMES[biome[y * size + x]!] ?? null;
}

interface Trial {
  source: [number, number];
  head: Array<[number, number]>;
  downhill: Array<[number, number]>;
}

function channelEast(source: [number, number], t: Terrain): Array<[number, number]> | null {
  const { size, isLand } = t;
  const idx = (x: number, y: number) => y * size + x;
  const head: Array<[number, number]> = [];
  let [cx, cy] = source;
  for (let guard = 0; guard < size; guard++) {
    head.push([cx, cy]);
    if (cx >= size - 1) return head;
    const options = neighbours(cx, cy, size).filter(([nx]) => nx > cx);
    const sea = options.find(([nx, ny]) => !isLand[idx(nx, ny)]);
    if (sea) return head;
    const land = options.filter(([nx, ny]) => isLand[idx(nx, ny)]);
    if (land.length === 0) return null;
    land.sort((a, b) => b[0] - a[0] || t.elevation[idx(a[0], a[1])]! - t.elevation[idx(b[0], b[1])]!);
    const next = land[0]!;
    if (next[0] <= cx) return null;
    cx = next[0];
    cy = next[1];
  }
  return null;
}

function downhillWest(source: [number, number], t: Terrain, rng: Rng): Array<[number, number]> | null {
  const { size, isLand } = t;
  const idx = (x: number, y: number) => y * size + x;
  const centre = (size - 1) / 2;
  const path: Array<[number, number]> = [];
  let [x, y] = source;
  for (let guard = 0; guard < size * 3; guard++) {
    path.push([x, y]);
    // The river runs west; it ends when the western sea is reached.
    const westward = neighbours(x, y, size).filter(([nx]) => nx < x);
    const sea = westward.find(([nx, ny]) => !isLand[idx(nx, ny)] && nx <= Math.floor(size * 0.35));
    if (sea) {
      path.push(sea);
      return path;
    }
    if (x === 0) return path;
    // Prefer a lower, more central neighbour; never step back east.
    const scored = westward
      .filter(([nx, ny]) => isLand[idx(nx, ny)] || ny !== y)
      .map((o) => ({
        o,
        score: t.elevation[idx(o[0], o[1])]! * 2.2 + (Math.abs(o[1] - centre) / size) * 0.55 + rng.next() * 0.12,
      }));
    if (scored.length === 0) return null;
    scored.sort((a, b) => a.score - b.score || b.o[0] - a.o[0] || a.o[1] - b.o[1]);
    [x, y] = scored[0]!.o;
  }
  return path;
}

/** Carves a sea-to-sea river through the eastern highlands and the middle third. */
export function carveRiver(t: Terrain, biome: Uint8Array, rng: Rng): RiverResult | null {
  const { size, elevation, isLand } = t;
  const idx = (x: number, y: number) => y * size + x;
  const centre = (size - 1) / 2;

  // Candidate sources: the highest eastern land tiles, in a deterministic order.
  const sources: Array<[number, number, number]> = [];
  for (let y = 0; y < size; y++)
    for (let x = Math.floor(size * 0.6); x < size; x++) {
      if (!isLand[idx(x, y)]) continue;
      sources.push([x, y, elevation[idx(x, y)]!]);
    }
  sources.sort((a, b) => b[2] - a[2] || a[1] - b[1] || a[0] - b[0]);

  const trials: Trial[] = [];
  for (let i = 0; i < Math.min(60, sources.length); i += 4) {
    const [sx, sy, se] = sources[i]!;
    if (se < 0.7) break;
    const head = channelEast([sx, sy], t);
    if (!head) continue;
    const down = downhillWest([sx, sy], t, rng);
    if (!down) continue;
    const full = [...[...head].reverse(), ...down.slice(1)];
    let nearCentre = Infinity;
    for (const [px, py] of full) nearCentre = Math.min(nearCentre, Math.hypot(px - centre, py - centre));
    if (nearCentre > size * 0.2) continue;
    if (full.length < size * 0.5) continue;
    trials.push({ source: [sx, sy], head, downhill: down });
    if (trials.length >= 6) break;
  }
  if (trials.length === 0) return null;
  const chosen = trials[0]!;
  const full = [...[...chosen.head].reverse(), ...chosen.downhill.slice(1)];

  // Carve the one-wide river.
  for (const [px, py] of full) {
    if (!isLand[idx(px, py)]) continue;
    biome[idx(px, py)] = biomeIndex('river');
  }

  // A two-row, six-column band crossing the river near the centre (the wide stretch).
  let band: { x0: number; y0: number; x1: number; y1: number } | null = null;
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < full.length; i++) {
    const d = Math.hypot(full[i]![0] - centre, full[i]![1] - centre);
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  const bx = full[bestIdx]![0];
  const by = full[bestIdx]![1];
  outer: for (const dy of [0, -1, 1, -2, 2]) {
    for (const dx of [0, -1, 1, -2, 2]) {
      const y0 = by + dy;
      const x0 = bx + dx - 2;
      if (y0 < 0 || y0 + 1 >= size) continue;
      let allLand = true;
      let touchesRiver = false;
      for (let x = x0; x <= x0 + 5; x++) {
        for (const yy of [y0, y0 + 1]) {
          if (x < 0 || x >= size) {
            allLand = false;
            break;
          }
          const n = biomeNameAt(biome, size, x, yy);
          if (n === null || n === 'ocean' || n === 'shallows' || n === 'lake') allLand = false;
          if (n === 'river') touchesRiver = true;
        }
        if (!allLand) break;
      }
      if (allLand && touchesRiver) {
        band = { x0, y0, x1: x0 + 5, y1: y0 + 1 };
        break outer;
      }
    }
  }
  if (!band) return null;
  for (let x = band.x0; x <= band.x1; x++)
    for (let y = band.y0; y <= band.y1; y++) biome[idx(x, y)] = biomeIndex('river');

  const inBand = (x: number, y: number) => x >= band!.x0 && x <= band!.x1 && y >= band!.y0 && y <= band!.y1;

  // Fords: path tiles outside the band with walkable land on both banks.
  const candidates: Array<[number, number]> = [];
  for (const [px, py] of full) {
    if (!isLand[idx(px, py)]) continue;
    if (inBand(px, py)) continue;
    const up = WALKABLE.has(biomeNameAt(biome, size, px, py - 1) ?? '');
    const down = WALKABLE.has(biomeNameAt(biome, size, px, py + 1) ?? '');
    const left = WALKABLE.has(biomeNameAt(biome, size, px - 1, py) ?? '');
    const right = WALKABLE.has(biomeNameAt(biome, size, px + 1, py) ?? '');
    if ((up && down) || (left && right)) candidates.push([px, py]);
  }
  const fords: Array<[number, number]> = [];
  const wanted = 1 + rng.int(0, 2);
  const step = Math.max(1, Math.floor(candidates.length / wanted));
  for (let i = 0; i < candidates.length && fords.length < wanted; i += step) {
    const c = candidates[i]!;
    if (fords.some(([fx, fy]) => Math.hypot(fx - c[0], fy - c[1]) < 6)) continue;
    fords.push(c);
  }
  if (fords.length === 0) return null;
  for (const [fx, fy] of fords) biome[idx(fx, fy)] = biomeIndex('ford');

  return { path: full, fords, wideStretch: band, fromSeaToSea: true };
}
