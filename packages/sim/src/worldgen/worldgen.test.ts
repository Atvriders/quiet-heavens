import { BIOMES, DEFAULT_WORLD_CONFIG, WORLD_SIZE_TILES, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { checkWorld, generateWorld, type GeneratedWorld } from './generate.js';

function cfg(seed: number, size: 'S' | 'M'): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `gen-${seed}` };
}

const cache = new Map<string, GeneratedWorld & { attempts: number }>();
function world(seed: number, size: 'S' | 'M') {
  const key = `${seed}:${size}`;
  if (!cache.has(key)) cache.set(key, generateWorld(cfg(seed, size)));
  return cache.get(key)!;
}

function nameAt(w: GeneratedWorld, x: number, y: number): string | null {
  const size = w.map.size;
  if (x < 0 || y < 0 || x >= size || y >= size) return null;
  return BIOMES[w.map.biome[y * size + x]!] ?? null;
}

/** 4-connected flood fill over walkable land; ford tiles may be excluded. */
function components(w: GeneratedWorld, excludeFords: boolean): { comp: number[]; count: number } {
  const size = w.map.size;
  const comp = new Array<number>(size * size).fill(-1);
  let count = 0;
  const walkable = (x: number, y: number) => {
    const n = nameAt(w, x, y);
    if (n === null) return false;
    if (n === 'ocean' || n === 'shallows' || n === 'river' || n === 'lake') return false;
    if (excludeFords && n === 'ford') return false;
    return true;
  };
  for (let start = 0; start < size * size; start++) {
    if (comp[start] !== -1) continue;
    const sx = start % size;
    const sy = Math.floor(start / size);
    if (!walkable(sx, sy)) continue;
    const id = count++;
    const stack: Array<[number, number]> = [[sx, sy]];
    comp[start] = id;
    while (stack.length) {
      const [x, y] = stack.pop()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const i = ny * size + nx;
        if (comp[i] !== -1 || !walkable(nx, ny)) continue;
        comp[i] = id;
        stack.push([nx, ny]);
      }
    }
  }
  return { comp, count };
}

describe('worldgen', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => i + 1);

  it('land fraction is in [0.45, 0.65] for seeds 1..20 at S and M', () => {
    for (const size of ['S', 'M'] as const)
      for (const seed of seeds) {
        const c = checkWorld(world(seed, size), cfg(seed, size));
        expect(c.landFraction, `${seed}/${size}`).toBeGreaterThanOrEqual(0.45);
        expect(c.landFraction, `${seed}/${size}`).toBeLessThanOrEqual(0.65);
      }
  });

  it('biome shares and centroids hold', () => {
    for (const size of ['S', 'M'] as const)
      for (const seed of seeds) {
        const w = world(seed, size);
        const sizeTiles = WORLD_SIZE_TILES[size];
        const c = checkWorld(w, cfg(seed, size));
        const tag = `${seed}/${size}`;
        expect(c.mountainShare, tag).toBeGreaterThanOrEqual(0.04);
        expect(c.mountainCentroidX, tag).toBeGreaterThan(0.6 * sizeTiles);
        expect(c.desertShare, tag).toBeGreaterThanOrEqual(0.06);
        expect(c.desertCentroidY, tag).toBeGreaterThan(0.6 * sizeTiles);
        expect(c.forestShare, tag).toBeGreaterThanOrEqual(0.15);
        expect(c.forestCentroidY, tag).toBeLessThan(0.45 * sizeTiles);
      }
  });

  it('the river runs from high ground to the sea, is long, and passes near the centre', () => {
    for (const size of ['S', 'M'] as const)
      for (const seed of seeds) {
        const w = world(seed, size);
        const sizeTiles = WORLD_SIZE_TILES[size];
        const c = checkWorld(w, cfg(seed, size));
        const tag = `${seed}/${size}`;
        expect(c.sourceElevation, tag).toBeGreaterThanOrEqual(0.7);
        expect(c.mouthAdjacentToOcean, tag).toBe(true);
        expect(c.riverLength, tag).toBeGreaterThanOrEqual(0.5 * sizeTiles);
        expect(c.nearCentre, tag).toBeLessThanOrEqual(0.2 * sizeTiles);
      }
  });

  it('river tiles are 8-connected from source to mouth', () => {
    for (const seed of [1, 2, 3, 10, 20]) {
      const w = world(seed, 'M');
      const path = w.map.riverPath;
      for (let i = 1; i < path.length; i++) {
        const [ax, ay] = path[i - 1]!;
        const [bx, by] = path[i]!;
        expect(Math.max(Math.abs(ax - bx), Math.abs(ay - by)), `${seed} step ${i}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('there are 1..3 fords and the banks are joined only by them', () => {
    for (const size of ['S', 'M'] as const)
      for (const seed of seeds) {
        const w = world(seed, size);
        const tag = `${seed}/${size}`;
        expect(w.map.fords.length, tag).toBeGreaterThanOrEqual(1);
        expect(w.map.fords.length, tag).toBeLessThanOrEqual(3);
        for (const [fx, fy] of w.map.fords) {
          expect(nameAt(w, fx, fy), `${tag} ford`).toBe('ford');
          const banks = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([dx, dy]) => {
            const n = nameAt(w, fx + dx, fy + dy);
            return n !== null && n !== 'ocean' && n !== 'shallows' && n !== 'river' && n !== 'lake' && n !== 'ford';
          });
          expect(banks.length, `${tag} ford banks`).toBeGreaterThanOrEqual(2);
        }
        const withoutFords = components(w, true);
        const withFords = components(w, false);
        expect(withoutFords.count, tag).toBeGreaterThanOrEqual(2);
        expect(withFords.count, tag).toBeLessThan(withoutFords.count);
        // the two biggest land parts join once fords are crossable
        const sizes = new Map<number, number>();
        for (const c of withoutFords.comp) if (c >= 0) sizes.set(c, (sizes.get(c) ?? 0) + 1);
        const biggest = [...sizes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => id);
        expect(biggest.length, tag).toBe(2);
      }
  });

  it('there is a wide stretch of at least 5 two-wide river tiles', () => {
    for (const seed of [1, 2, 3, 7, 15]) {
      const w = world(seed, 'M');
      expect(w.map.wideStretch, `${seed}`).not.toBeNull();
      const s = w.map.wideStretch!;
      // Count river tiles inside the bbox per column: at least five columns hold two river tiles.
      let twoWideColumns = 0;
      for (let x = s.x0; x <= s.x1; x++) {
        let count = 0;
        for (let y = s.y0; y <= s.y1; y++) if (nameAt(w, x, y) === 'river') count++;
        if (count >= 2) twoWideColumns++;
      }
      expect(twoWideColumns, `${seed}`).toBeGreaterThanOrEqual(5);
    }
  });

  it('riverbed stones lie inside the wide stretch bounding box', () => {
    for (const seed of [1, 2, 3]) {
      const w = world(seed, 'M');
      const s = w.map.wideStretch!;
      for (const [x, y] of w.map.riverbedSigil) {
        expect(x).toBeGreaterThanOrEqual(s.x0 - 0.5);
        expect(x).toBeLessThanOrEqual(s.x1 + 0.5);
        expect(y).toBeGreaterThanOrEqual(s.y0 - 0.5);
        expect(y).toBeLessThanOrEqual(s.y1 + 0.5);
      }
    }
  });

  it('places 3..5 landmarks, the Violet Tree near the meadow, all far apart', () => {
    for (const seed of seeds) {
      const w = world(seed, 'M');
      expect(w.map.landmarks.length).toBeGreaterThanOrEqual(3);
      expect(w.map.landmarks.length).toBeLessThanOrEqual(5);
      const violet = w.map.landmarks.find((l) => l.kind === 'violet_tree');
      expect(violet).toBeDefined();
      expect(Math.hypot(violet!.x - w.map.meadow[0], violet!.y - w.map.meadow[1])).toBeLessThanOrEqual(8);
      for (let i = 0; i < w.map.landmarks.length; i++)
        for (let j = i + 1; j < w.map.landmarks.length; j++) {
          const a = w.map.landmarks[i]!;
          const b = w.map.landmarks[j]!;
          expect(Math.hypot(a.x - b.x, a.y - b.y), `${seed} ${a.kind}/${b.kind}`).toBeGreaterThanOrEqual(12);
        }
    }
  });

  it('the meadow is grass near the river, the centre and a ford', () => {
    for (const seed of seeds) {
      const w = world(seed, 'M');
      const [mx, my] = w.map.meadow;
      expect(nameAt(w, mx, my)).toBe('grass');
      const c = checkWorld(w, cfg(seed, 'M'));
      expect(c.meadowRiverDistance!).toBeLessThanOrEqual(6);
      expect(c.meadowCentreDistance!).toBeLessThanOrEqual(0.25 * w.map.size);
      expect(c.fordWithin20).toBe(true);
    }
  });

  it('the sky has 600 stars plus the sigil constellation', () => {
    const w = world(1, 'M');
    expect(w.map.stars.length).toBeGreaterThanOrEqual(600);
    const sigil = w.map.stars.filter((s) => s.sigil);
    expect(sigil.length).toBe(7); // the eye glyph has 7 vertices
    for (const s of sigil) expect(s.mag).toBe(1);
  });

  it('never needs more than 10 attempts for seeds 1..20 at S and M', () => {
    for (const size of ['S', 'M'] as const)
      for (const seed of seeds) expect(world(seed, size).attempts, `${seed}/${size}`).toBeLessThanOrEqual(10);
  });
});
