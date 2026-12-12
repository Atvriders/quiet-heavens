import type { WorldState } from '../core/state.js';

/** C-REVELATION: a stone cracks or hides something more often than not. */
export const STONE_FLAW_CHANCE = 0.6;
/** C-REVELATION: 1% of land tiles carry something buried. */
export const BURIED_TILE_CHANCE = 0.01;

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
  const rollTile = stream(state, 'buried-tiles');
  const map = state.map;
  if (map) {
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
