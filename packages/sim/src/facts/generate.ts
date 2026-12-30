import type { WorldState } from '../core/state.js';
import { biomeNameOf } from '../humans/path.js';
import { WATER_FACT_TEXT } from './water.js';
import { wholeNode } from '../core/shapes.js';

/** C-REVELATION: a stone cracks or hides something more often than not. */
export const STONE_FLAW_CHANCE = 0.6;
/** C-REVELATION: 1% of land tiles carry something buried. */
export const BURIED_TILE_CHANCE = 0.01;
/** ext: r2 C-EXODUS water facts. */
export const WATER_CLUSTER_MIN = 30;
export const WATER_FACT_CHANCE = 0.7;

const FLAW_TEXTS = [
  'a crack runs from its upper left to its centre',
  'a pocket of red crystal sits at its heart',
  'the stone is hollow where the rain got in',
  'a vein of white quartz runs through its foot',
  'it split once and was mended by pressure, not by hands',
  'a fossil shell is pressed into its face',
];

const BURIED_TEXTS = [
  'old bones lie under the roots',
  'a shell bed sleeps in the clay',
  'a seam of clay runs clean and grey',
  'a smooth black stone sits just beneath the turf',
  'a flint core was knapped here long ago',
];

function stream(state: WorldState, salt: string): () => number {
  const r = state.rng.facts!;
  if (r[0] === 0 && r[1] === 0 && r[2] === 0 && r[3] === 0) r[0] = 0x9e3779b9;
  // stir with the salt so a second call does not replay the first
  let seed = 0;
  for (const ch of salt) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  let x = (r[0]! ^ seed) | 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    r[0] = x | 0;
    return ((x >>> 0) % 100000) / 100000;
  };
}

/**
 * C-REVELATION generation: every stone node may hide a flaw, and a small
 * fraction of the land hides something under it. Same seed, same facts.
 */
export function generateFacts(state: WorldState): void {
  if (state.facts.length > 0) return;
  const map = state.map;
  const rollStone = stream(state, 'stone-flaws');
  for (const node of state.nodes) {
    if (node.kind !== 'stone') continue;
    if (rollStone() >= STONE_FLAW_CHANCE) continue;
    const text = FLAW_TEXTS[Math.floor(rollStone() * FLAW_TEXTS.length)] ?? FLAW_TEXTS[0]!;
    state.facts.push({
      id: ++state.counters.fact!,
      object: { kind: 'node', id: node.id },
      kind: 'flaw',
      text,
      revealBy: 'BREAK',
      revealed: false,
      revealedTick: null,
    });
  }
  if (map) {
    const rollTile = stream(state, 'buried-tiles');
    for (let y = 0; y < map.size; y++) {
      for (let x = 0; x < map.size; x++) {
        if (rollTile() >= BURIED_TILE_CHANCE) continue;
        if (map.riverMask[y * map.size + x] === 1) continue;
        const text = BURIED_TEXTS[Math.floor(rollTile() * BURIED_TEXTS.length)] ?? BURIED_TEXTS[0]!;
        state.facts.push({
          id: ++state.counters.fact!,
          object: { kind: 'tile', x, y },
          kind: 'buried',
          text,
          revealBy: 'DIG',
          revealed: false,
          revealedTick: null,
        });
      }
    }
    generateWaterFacts(state, map);
  }
}

function generateWaterFacts(state: WorldState, map: NonNullable<WorldState['map']>): void {
  const size = map.size;
  const names = map.biome.map((b) => biomeNameOf(b));
  const dry = (x: number, y: number) => {
    const n = names[y * size + x];
    return n === 'desert' || n === 'scrub';
  };
  const seen = new Uint8Array(size * size);
  const clusters: Array<{ tiles: number[]; size: number; first: number; hasDesert: boolean }> = [];
  for (let i = 0; i < size * size; i++) {
    if (seen[i] || !dry(i % size, Math.floor(i / size))) continue;
    const tiles: number[] = [];
    const stack = [i];
    seen[i] = 1;
    let hasDesert = false;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      tiles.push(cur);
      const cx = cur % size;
      const cy = Math.floor(cur / size);
      if (names[cur] === 'desert') hasDesert = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const ni = ny * size + nx;
        if (seen[ni] || !dry(nx, ny)) continue;
        seen[ni] = 1;
        stack.push(ni);
      }
    }
    tiles.sort((a, b) => a - b);
    clusters.push({ tiles, size: tiles.length, first: tiles[0]!, hasDesert });
  }
  if (clusters.length === 0) return;
  clusters.sort((a, b) => b.size - a.size || a.first - b.first);
  const anyDesert = names.includes('desert');
  const forced = anyDesert ? clusters[0]! : null;
  const roll = stream(state, 'water-facts');
  const usedTiles = new Set<number>();
  for (const cluster of clusters) {
    if (cluster.size < WATER_CLUSTER_MIN && cluster !== forced) continue;
    const r = roll();
    const make = r < WATER_FACT_CHANCE || cluster === forced;
    if (!make) continue;
    const inCluster = new Set(cluster.tiles);
    // Prefer a stone node inside the cluster, else the nearest existing stone.
    let rock = state.nodes.find((n) => n.kind === 'stone' && inCluster.has(n.y * size + n.x));
    if (!rock) {
      const tx = cluster.tiles[Math.floor(cluster.tiles.length / 2)]! % size;
      const ty = Math.floor(cluster.tiles[Math.floor(cluster.tiles.length / 2)]! / size);
      const stones = state.nodes
        .filter((n) => n.kind === 'stone' && n.y > 0)
        .sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty) || a.id - b.id);
      rock = stones.find((n) => !usedTiles.has((n.y - 1) * size + n.x));
    }
    if (!rock) {
      for (const tile of cluster.tiles) {
        const x = tile % size;
        const y = Math.floor(tile / size);
        if (y <= 0) continue;
        const northName = names[(y - 1) * size + x];
        if (northName === 'ocean' || northName === 'shallows' || northName === 'lake' || northName === 'river') continue;
        if (usedTiles.has((y - 1) * size + x)) continue;
        const id = state.nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
        rock = wholeNode({ id, kind: 'stone', x, y, qty: 1e9, max: 1e9 });
        state.nodes.push(rock);
        state.counters.node = Math.max(state.counters.node ?? 0, id);
        break;
      }
    }
    if (!rock || rock.y <= 0) continue;
    const fx = rock.x;
    const fy = rock.y - 1;
    const northName = names[fy * size + fx];
    if (northName === 'ocean' || northName === 'shallows' || northName === 'lake' || northName === 'river') continue;
    const key = fy * size + fx;
    if (usedTiles.has(key)) continue;
    usedTiles.add(key);
    state.facts.push({
      id: ++state.counters.fact!,
      object: { kind: 'tile', x: fx, y: fy },
      kind: 'water',
      text: WATER_FACT_TEXT,
      revealBy: 'DIG',
      revealed: false,
      revealedTick: null,
    });
  }
}

/** C-REVELATION: a fact about the weather ahead, told before it happens. */
export function createWeatherFact(state: WorldState, text: string, day: number): number {
  const id = ++state.counters.fact!;
  state.facts.push({
    id,
    object: { kind: 'tile', x: -1, y: -1 },
    kind: 'future_weather',
    text,
    revealBy: 'TIME',
    revealed: false,
    revealedTick: null,
    futureDay: day,
  });
  return id;
}

/** Node ids that carry a flaw, for the generator's own sanity checks. */
export function stoneFlawFacts(state: WorldState): WorldState['facts'] {
  return state.facts.filter((f) => f.kind === 'flaw' && f.object.kind === 'node');
}
