import { BIOME_MOVE_COST, FLOOD_SIZES, HIGH_HOUSE_CAPACITY, TICKS_PER_DAY, type FloodEstimate, type FloodSize, type ItemKind } from '@qh/contracts';
import { SHIP_CAPACITY } from '../build/basic.js';
import type { WorldState } from '../core/state.js';
import { NUTRITION } from '../humans/items.js';
import { biomeNameOf } from '../humans/path.js';
import { heightFor, heightsOf } from './level.js';

/** Satiety a person uses up in a day. */
const DAILY_HUNGER = 30;

/** ext: r6 C-FLOOD: what is true now, before anybody calls the water. Reads the world, changes nothing. */
export function floodEstimate(state: WorldState, size: FloodSize): FloodEstimate {
  const { share, riseDays, highDays, fallDays } = FLOOD_SIZES[size];
  const map = state.map!;
  const { bytes, land } = heightsOf(state);
  const crest = heightFor(state, share);
  const dry = (i: number): boolean => land[i] === 1 && bytes[i]! > crest;
  const people = state.humans.filter((h) => h.alive);
  const stored = [...people.flatMap((h) => h.inventory), ...state.structures.flatMap((s) => s.storage ?? [])];
  const food = stored.reduce((n, slot) => n + slot.qty * (NUTRITION[slot.item as ItemKind] ?? 0), 0);
  const villages = state.settlements.flatMap((s) => {
    const home = people.filter((h) => Math.max(Math.abs(h.homeX - s.x), Math.abs(h.homeY - s.y)) <= 8 && h.peopleId === s.peopleId).length;
    return home === 0 ? [] : [{ id: s.id, name: s.name, people: home, underWater: !dry(s.y * map.size + s.x), stepsToDryLand: stepsTo(state, s.x, s.y, dry) }];
  });
  const finished = (kind: string): number => state.structures.filter((s) => s.kind === kind && s.refuge).length;
  const heard = (id: number): boolean => state.flood?.warned?.[id] !== undefined || state.tick - (state.heardOfWater?.[id] ?? -Infinity) <= 120 * TICKS_PER_DAY;
  return {
    size,
    days: { rise: riseDays, high: highDays, fall: fallDays },
    crest,
    dryTiles: bytes.reduce((n, _h, i) => n + (dry(i) ? 1 : 0), 0),
    villages,
    foodDays: people.length === 0 ? 0 : Math.floor(food / (people.length * DAILY_HUNGER)),
    places: { ships: SHIP_CAPACITY * finished('ship'), houses: HIGH_HOUSE_CAPACITY * finished('high_house') },
    people: people.length,
    warned: people.filter((h) => heard(h.id)).length,
  };
}
function stepsTo(state: WorldState, x: number, y: number, goal: (i: number) => boolean): number | null {
  const { size, biome } = state.map!;
  const seen = new Set([y * size + x]);
  let edge = [y * size + x];
  for (let steps = 0; edge.length > 0; steps++) {
    if (edge.some(goal)) return steps;
    const next: number[] = [];
    for (const i of edge) {
      const [cx, cy] = [i % size, Math.floor(i / size)];
      for (let ny = Math.max(0, cy - 1); ny <= Math.min(size - 1, cy + 1); ny++)
        for (let nx = Math.max(0, cx - 1); nx <= Math.min(size - 1, cx + 1); nx++) {
          const n = ny * size + nx;
          if (seen.has(n) || BIOME_MOVE_COST[biomeNameOf(biome[n]!)] === null) continue;
          seen.add(n);
          next.push(n);
        }
    }
    edge = next;
  }
  return null;
}
