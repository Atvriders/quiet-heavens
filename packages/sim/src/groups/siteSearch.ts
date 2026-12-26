import type { WorldState } from '../core/state.js';
import { biomeNameOf } from '../humans/path.js';

/** C-GROUPS site search. */
export const SITE_MIN_SETTLEMENT_DISTANCE = 15;
export const SITE_WATER_RANGE = 3;
export const SITE_FOOD_RANGE = 8;
export const ACROSS_RIVER_BONUS = 20;
export const NORTH_FOREST_BONUS = 10;

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);
const FOOD_NODES = new Set(['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs', 'wonder_tree']);

function isWater(state: WorldState, x: number, y: number): boolean {
  const map = state.map!;
  if (x < 0 || y < 0 || x >= map.size || y >= map.size) return false;
  return WATER.has(biomeNameOf(map.biome[y * map.size + x]!));
}

/** Does the straight line from (x0,y0) to (x1,y1) cross a river tile? */
export function crossesRiver(state: WorldState, x0: number, y0: number, x1: number, y1: number): boolean {
  const map = state.map!;
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)) * 2);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
    if (map.riverMask[y * map.size + x] === 1) return true;
  }
  return false;
}

function peopleCentre(state: WorldState, peopleId: number): [number, number] {
  const own = state.settlements.filter((s) => s.peopleId === peopleId);
  if (own.length > 0) {
    const x = own.reduce((s, q) => s + q.x, 0) / own.length;
    const y = own.reduce((s, q) => s + q.y, 0) / own.length;
    return [x, y];
  }
  const members = state.humans.filter((h) => h.alive && h.peopleId === peopleId);
  if (members.length === 0) return [state.map!.meadow[0], state.map!.meadow[1]];
  return [
    members.reduce((s, h) => s + h.x, 0) / members.length,
    members.reduce((s, h) => s + h.y, 0) / members.length,
  ];
}

/** The C-GROUPS score of one tile as a split site (no legality check). */
export function siteScore(state: WorldState, peopleId: number, x: number, y: number): number {
  const map = state.map!;
  let score = 0;
  // water within 3 (+30)
  let water = false;
  for (let dy = -SITE_WATER_RANGE; dy <= SITE_WATER_RANGE && !water; dy++) {
    for (let dx = -SITE_WATER_RANGE; dx <= SITE_WATER_RANGE; dx++) {
      if (isWater(state, x + dx, y + dy)) {
        water = true;
        break;
      }
    }
  }
  if (water) score += 30;
  // food nodes within 8 (+2 each)
  for (const node of state.nodes) {
    if (!FOOD_NODES.has(node.kind) || node.qty <= 0) continue;
    if (Math.max(Math.abs(node.x - x), Math.abs(node.y - y)) <= SITE_FOOD_RANGE) score += 2;
  }
  // across the river (+20)
  const [cx, cy] = peopleCentre(state, peopleId);
  if (crossesRiver(state, cx, cy, x, y)) score += ACROSS_RIVER_BONUS;
  // north forest (+10)
  const biome = biomeNameOf(map.biome[y * map.size + x]!);
  if (y < map.size / 2 && (biome === 'forest' || biome === 'dense_forest')) score += NORTH_FOREST_BONUS;
  return score;
}

/**
 * C-GROUPS site search: land tiles at Euclidean distance >= 15 from every
 * settlement of every people, highest score wins, ties go to the lowest
 * y·size + x. Deterministic.
 */
export function findSplitSite(state: WorldState, peopleId: number): { x: number; y: number; score: number } | null {
  const map = state.map!;
  let best: { x: number; y: number; score: number } | null = null;
  for (let y = 0; y < map.size; y++) {
    for (let x = 0; x < map.size; x++) {
      const biome = biomeNameOf(map.biome[y * map.size + x]!);
      if (WATER.has(biome)) continue;
      let legal = true;
      for (const s of state.settlements) {
        if (Math.hypot(x - s.x, y - s.y) < SITE_MIN_SETTLEMENT_DISTANCE) {
          legal = false;
          break;
        }
      }
      if (!legal) continue;
      const score = siteScore(state, peopleId, x, y);
      if (!best || score > best.score) best = { x, y, score };
    }
  }
  return best;
}
