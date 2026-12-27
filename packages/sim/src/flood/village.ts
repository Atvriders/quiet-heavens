import { BIOME_MOVE_COST } from '@qh/contracts';
import type { SettlementState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { heightsOf } from './level.js';

export interface RefugeInfo {
  x: number;
  y: number;
  steps: number;
}

/** Shortest walk in steps from (x,y) to any tile matching goal, or null. */
export function stepsTo(state: WorldState, x: number, y: number, goal: (i: number) => boolean): number | null {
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

/** C-REFUGE intro: a settlement with the living people of its peopleId whose homes are within 8 tiles. */
export function villageOf(state: WorldState, h: Human): { settlement: SettlementState; people: Human[] } | null {
  let settlement: SettlementState | null = null;
  let bestD = 9;
  for (const s of state.settlements) {
    if (s.peopleId !== h.peopleId) continue;
    const d = Math.max(Math.abs(h.homeX - s.x), Math.abs(h.homeY - s.y));
    if (d <= 8 && (d < bestD || (d === bestD && settlement !== null && s.id < settlement.id))) {
      bestD = d;
      settlement = s;
    }
  }
  if (!settlement) return null;
  const people = state.humans.filter(
    (o) =>
      o.alive &&
      o.peopleId === settlement!.peopleId &&
      Math.max(Math.abs(o.homeX - settlement!.x), Math.abs(o.homeY - settlement!.y)) <= 8,
  );
  return { settlement, people };
}

const refugeCache = new WeakMap<WorldState, { key: string; at: Map<number, RefugeInfo | null> }>();

/** C-REFUGE intro: nearest walkable dry land with at least 12 dry tiles within 3 tiles, within 60 steps. */
export function refugeOf(state: WorldState, settlement: SettlementState): RefugeInfo | null {
  const f = state.flood;
  if (!f || !state.map) return null;
  const key = `${f.calledTick}:${f.crest}`;
  let cache = refugeCache.get(state);
  if (!cache || cache.key !== key) {
    cache = { key, at: new Map() };
    refugeCache.set(state, cache);
  }
  if (cache.at.has(settlement.id)) return cache.at.get(settlement.id)!;
  const { size, biome } = state.map;
  const { bytes, land } = heightsOf(state);
  const dry = (i: number): boolean => land[i] === 1 && bytes[i]! > f.crest;
  const enough = (i: number): boolean => {
    if (!dry(i)) return false;
    const cx = i % size;
    const cy = Math.floor(i / size);
    let n = 0;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        if (dry(ny * size + nx)) n++;
      }
    return n >= 12;
  };
  const start = settlement.y * size + settlement.x;
  const seen = new Set([start]);
  let edge = [start];
  for (let steps = 0; steps <= 60 && edge.length > 0; steps++) {
    for (const i of edge) {
      if (enough(i)) {
        const result = { x: i % size, y: Math.floor(i / size), steps };
        cache.at.set(settlement.id, result);
        return result;
      }
    }
    const next: number[] = [];
    for (const i of edge) {
      const cx = i % size;
      const cy = Math.floor(i / size);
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
  cache.at.set(settlement.id, null);
  return null;
}
