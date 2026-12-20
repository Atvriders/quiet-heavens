import { Rng, type WorldConfig } from '@qh/contracts';
import type { HerdState, ResourceNodeState, TileMapState } from '../core/state.js';
import { buildTerrain } from './terrain.js';
import { classifyBiomes } from './biomes.js';
import { carveRiver } from './river.js';
import { chooseMeadow, placeLandmarks } from './landmarks.js';
import { placeResources } from './resources.js';
import { makeSky, riverbedStones } from './sky.js';
import { BIOMES } from '@qh/contracts';

export interface GeneratedWorld {
  map: TileMapState;
  nodes: ResourceNodeState[];
  herds: HerdState[];
  rngStates: Record<string, [number, number, number, number]>;
}

export interface WorldGenChecks {
  landFraction: number;
  mountainShare: number;
  mountainCentroidX: number;
  desertShare: number;
  desertCentroidY: number;
  forestShare: number;
  forestCentroidY: number;
  riverLength: number;
  sourceElevation: number;
  mouthAdjacentToOcean: boolean;
  nearCentre: number;
  fordCount: number;
  wideStretch: { x0: number; y0: number; x1: number; y1: number } | null;
  landmarkCount: number;
  violetTreeToMeadow: number | null;
  meadow: [number, number] | null;
  meadowRiverDistance: number | null;
  meadowCentreDistance: number | null;
  fordWithin20: boolean;
  size: number;
}

const SIZES = { S: 64, M: 96, L: 128 } as const;

/** One generation attempt from a derived seed. */
export function generateOnce(seed: number, config: WorldConfig): GeneratedWorld {
  const size = SIZES[config.size];
  const rng = Rng.fromSeed(seed, 'worldgen');
  const terrain = buildTerrain(seed, size);
  const { biome, counts, landTiles } = classifyBiomes(terrain);
  const river = carveRiver(terrain, biome, rng);
  if (!river) throw new GenFailure('no river');
  const meadow = chooseMeadow(terrain, biome, river.path, river.fords);
  if (!meadow) throw new GenFailure('no meadow');
  const landmarks = placeLandmarks(terrain, biome, meadow, rng);
  if (landmarks.length < 3) throw new GenFailure('not enough landmarks');
  const { nodes } = placeResources(terrain, biome, river.path, rng);
  const stars = makeSky(seed, config.sigil);
  const stones = river.wideStretch ? riverbedStones(config.sigil, river.wideStretch) : [];

  const peak = findPeak(terrain);
  const map: TileMapState = {
    size,
    seed: config.seed,
    biome: Array.from(biome),
    elevation: terrain.elevation.map((e) => Math.round(e * 1000) / 1000),
    moisture: terrain.moisture.map((m) => Math.round(m * 1000) / 1000),
    riverMask: Array.from(biome, (b) => (BIOMES[b] === 'river' ? 1 : 0)),
    landmarks: landmarks.map((l) => ({ ...l })),
    fords: river.fords,
    meadow,
    peak,
    wideStretch: river.wideStretch,
    riverbedSigil: stones,
    stars,
    riverPath: river.path,
    lake: null,
  };
  const herds = placeHerds(terrain, biome, rng, config.kind !== 'haven');
  void counts;
  void landTiles;
  return {
    map,
    nodes,
    herds,
    rngStates: {
      worldgen: rng.s as [number, number, number, number],
      weather: Rng.fromSeed(config.seed, 'weather').s as [number, number, number, number],
      ecology: Rng.fromSeed(config.seed, 'ecology').s as [number, number, number, number],
      humans: Rng.fromSeed(config.seed, 'humans').s as [number, number, number, number],
      utility: Rng.fromSeed(config.seed, 'utility').s as [number, number, number, number],
      life: Rng.fromSeed(config.seed, 'life').s as [number, number, number, number],
      discovery: Rng.fromSeed(config.seed, 'discovery').s as [number, number, number, number],
      social: Rng.fromSeed(config.seed, 'social').s as [number, number, number, number],
      lexicon: Rng.fromSeed(config.seed, 'lexicon').s as [number, number, number, number],
      religion: Rng.fromSeed(config.seed, 'religion').s as [number, number, number, number],
      murmur: Rng.fromSeed(config.seed, 'murmur').s as [number, number, number, number],
      era: Rng.fromSeed(config.seed, 'era').s as [number, number, number, number],
      facts: Rng.fromSeed(config.seed, 'facts').s as [number, number, number, number],
      'eco-mind': Rng.fromSeed(config.seed, 'eco-mind').s as [number, number, number, number],
      misc: Rng.fromSeed(config.seed, 'misc').s as [number, number, number, number],
      herald: Rng.fromSeed(config.seed, 'herald').s as [number, number, number, number],
      groups: Rng.fromSeed(config.seed, 'groups').s as [number, number, number, number],
    },
  };
}

export class GenFailure extends Error {}

export interface GeneratedAttempts {
  world: GeneratedWorld;
  attempts: number;
  seed: number;
}

/** Re-rolls from derived seeds until every worldgen constraint holds; the attempt count is kept. */
export function generateWorld(config: WorldConfig): GeneratedWorld & { attempts: number } {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 50; attempt++) {
    const seed = (config.seed + Math.imul(attempt, 0x9e3779b1)) >>> 0;
    try {
      const generated = generateOnce(seed, config);
      const checks = checkWorld(generated, config);
      const problems = constraintProblems(checks);
      if (problems.length === 0) return { ...generated, attempts: attempt };
      lastError = new Error(`attempt ${attempt}: ${problems.join('; ')}`);
    } catch (err) {
      lastError = err as Error;
    }
  }
  throw new Error(`worldgen failed after 50 attempts: ${lastError?.message}`);
}

function findPeak(t: ReturnType<typeof buildTerrain>): [number, number] {
  let best = -1;
  let bx = 0;
  let by = 0;
  for (let y = 0; y < t.size; y++)
    for (let x = 0; x < t.size; x++) {
      if (!t.isLand[y * t.size + x]) continue;
      const e = t.elevation[y * t.size + x]!;
      if (e > best) {
        best = e;
        bx = x;
        by = y;
      }
    }
  return [bx, by];
}

function placeHerds(
  t: ReturnType<typeof buildTerrain>,
  biome: Uint8Array,
  rng: Rng,
  includeWolves = true,
): HerdState[] {
  const herds: HerdState[] = [];
  let id = 1;
  const size = t.size;
  const pick = (names: string[], count: number, group: [number, number], kind: HerdState['kind']) => {
    const tiles: Array<[number, number]> = [];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (t.isLand[y * size + x] && names.includes(BIOMES[biome[y * size + x]!]!)) tiles.push([x, y]);
    if (tiles.length === 0) return;
    for (let i = 0; i < count; i++) {
      const [hx, hy] = tiles[rng.int(0, tiles.length - 1)]!;
      herds.push({
        id: id++,
        kind,
        x: hx + 0.5,
        y: hy + 0.5,
        size: rng.int(group[0], group[1]),
        state: 'graze',
        lastKillTick: null,
        lastDrinkTick: null,
      });
    }
  };
  // Carrying capacities from C-ECOLOGY at M scale; S/L scale by area.
  const areaScale = (size / 96) ** 2;
  pick(['grass', 'forest'], Math.max(2, Math.round(6 * areaScale)), [5, 12], 'deer');
  pick(['hills', 'mountain'], Math.max(1, Math.round(4 * areaScale)), [4, 10], 'goat');
  if (includeWolves) pick(['forest', 'hills'], Math.max(1, Math.round(2 * areaScale)), [3, 6], 'wolf');
  return herds;
}

/** The measurable checks the worldgen tests use. */
export function checkWorld(world: GeneratedWorld, _config: WorldConfig): WorldGenChecks {
  const map = world.map;
  const size = map.size;
  const land = map.biome.filter((b) => BIOMES[b] !== 'ocean' && BIOMES[b] !== 'shallows');
  const landCount = land.length;
  const share = (names: string[]) => {
    const tiles = map.biome
      .map((b, i) => ({ b, i }))
      .filter(({ b }) => names.includes(BIOMES[b]!));
    const count = tiles.length;
    const cx = count ? tiles.reduce((s, { i }) => s + (i % size), 0) / count : 0;
    const cy = count ? tiles.reduce((s, { i }) => s + Math.floor(i / size), 0) / count : 0;
    return { count, cx, cy };
  };
  const mountains = share(['mountain', 'peak']);
  const desert = share(['desert', 'scrub']);
  const forest = share(['forest', 'dense_forest']);
  const riverPath = map.riverPath;
  const sourceElevation = Math.max(...riverPath.filter(([x, y]) => map.biome[y * size + x] !== undefined).map(([x, y]) => map.elevation[y * size + x] ?? 0));
  const lastLand = [...riverPath].reverse().find(([x, y]) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return false;
    const n = BIOMES[map.biome[y * size + x]!] ?? 'ocean';
    return n !== 'ocean' && n !== 'shallows';
  });
  const mouthAdjacentToOcean = lastLand
    ? ([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const).some(([dx, dy]) => {
        const nx = lastLand[0] + dx;
        const ny = lastLand[1] + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) return true;
        const n = BIOMES[map.biome[ny * size + nx]!]!;
        return n === 'ocean' || n === 'shallows';
      })
    : false;
  const centre = (size - 1) / 2;
  const nearCentre = Math.min(...riverPath.map(([x, y]) => Math.hypot(x - centre, y - centre)));
  const meadow = map.meadow;
  const violet = map.landmarks.find((l) => l.kind === 'violet_tree');
  const riverTiles = riverPath;
  const meadowRiverDistance = meadow
    ? Math.min(...riverTiles.map(([x, y]) => Math.hypot(x - meadow[0], y - meadow[1])))
    : null;
  return {
    landFraction: landCount / (size * size),
    mountainShare: landCount ? mountains.count / landCount : 0,
    mountainCentroidX: mountains.cx,
    desertShare: landCount ? desert.count / landCount : 0,
    desertCentroidY: desert.cy,
    forestShare: landCount ? forest.count / landCount : 0,
    forestCentroidY: forest.cy,
    riverLength: riverPath.length,
    sourceElevation,
    mouthAdjacentToOcean,
    nearCentre,
    fordCount: map.fords.length,
    wideStretch: map.wideStretch,
    landmarkCount: map.landmarks.length,
    violetTreeToMeadow: violet && meadow ? Math.hypot(violet.x - meadow[0], violet.y - meadow[1]) : null,
    meadow,
    meadowRiverDistance,
    meadowCentreDistance: meadow ? Math.hypot(meadow[0] - centre, meadow[1] - centre) : null,
    size,
    fordWithin20: meadow
      ? map.fords.some(([fx, fy]) => Math.hypot(fx - meadow[0], fy - meadow[1]) <= 20)
      : false,
  };
}

export function constraintProblems(c: WorldGenChecks): string[] {
  const p: string[] = [];
  const size = c.meadow ? null : null;
  void size;
  if (!(c.landFraction >= 0.45 && c.landFraction <= 0.65)) p.push(`land fraction ${c.landFraction.toFixed(3)}`);
  if (!(c.mountainShare >= 0.04)) p.push(`mountain share ${c.mountainShare.toFixed(3)}`);
  if (!(c.desertShare >= 0.06)) p.push(`desert share ${c.desertShare.toFixed(3)}`);
  if (!(c.forestShare >= 0.15)) p.push(`forest share ${c.forestShare.toFixed(3)}`);
  if (!(c.sourceElevation >= 0.7)) p.push(`source elevation ${c.sourceElevation.toFixed(3)}`);
  if (!(c.fordCount >= 1 && c.fordCount <= 3)) p.push(`fords ${c.fordCount}`);
  if (!c.wideStretch) p.push('no wide stretch');
  if (!(c.landmarkCount >= 3 && c.landmarkCount <= 5)) p.push(`landmarks ${c.landmarkCount}`);
  if (c.violetTreeToMeadow === null || c.violetTreeToMeadow > 8) p.push('violet tree too far from the meadow');
  if (c.meadowRiverDistance === null || c.meadowRiverDistance > 6) p.push('meadow too far from the river');
  if (c.meadowCentreDistance === null || c.meadowCentreDistance > 0.25 * c.size) p.push('meadow too far from the centre');
  if (!c.fordWithin20) p.push('no ford within 20 of the meadow');
  return p;
}
