import { siltGrowth } from '../flood/flood.js';
import { covered } from '../flood/level.js';
import { nodesGrew } from '../core/nodesIndex.js';
import { SEASONS, calendarAt, type WeatherDay } from '@qh/contracts';
import type { HerdState, WorldState } from '../core/state.js';

export const REGROW_SEASON_INDEX = (dayIndex: number) => Math.floor((((dayIndex % 120) + 120) % 120) / 30);

/** Regrowth per day by season: [spring, summer, autumn, winter]. */
const REGROW: Record<string, [number, number, number, number]> = {
  berry_bush: [0.5, 1, 1, 0],
  fruit_tree: [0, 0.5, 2, 0],
  wild_grain: [0, 1.5, 0.5, 0],
  roots: [0.3, 0.3, 0.3, 0.1],
  reeds: [1, 1, 0.3, 0],
  flint: [0.05, 0.05, 0.05, 0.05],
  timber: [0.02, 0.02, 0.02, 0.02],
  fish: [0.5, 0.5, 0.5, 0.5],
  eggs: [1, 0, 0, 0],
  // ext: r6 C-WONDERS: bears in every season and every weather
  wonder_tree: [1.5, 1.5, 1.5, 1.5],
};

const REGIME_MULT: Record<string, number> = { wet: 1.2, normal: 1, dry: 0.6, drought: 0.2 };

/** Daily regrowth of resource nodes (C-ECOLOGY). */
export function regrowNodes(state: WorldState, day: WeatherDay): void {
  const seasonIdx = REGROW_SEASON_INDEX(day.dayIndex);
  const mult = REGIME_MULT[day.regime] ?? 1;
  let again = false;
  for (const node of state.nodes) {
    const base = REGROW[node.kind];
    if (!base) continue;
    if (node.burnedUntilDay !== undefined && day.dayIndex < node.burnedUntilDay) continue;
    if (node.kind !== 'fish' && covered(state, node.x, node.y)) continue;
    let rate = base[seasonIdx]! * (node.kind === 'wonder_tree' ? 1 : mult) * siltGrowth(state, node.x, node.y);
    if (node.kind === 'fish') rate *= Math.max(0.1, day.riverLevel);
    if (node.qty >= node.max) continue;
    const before = node.qty;
    node.qty = Math.min(node.max, Math.round((node.qty + rate) * 1000) / 1000);
    if (before <= 0 && node.qty > 0) again = true;
  }
  if (again) nodesGrew(state);
}

export const FIRE_DURATION_TICKS = 6 * 6; // six game hours
export const FIRE_REGROW_DELAY_DAYS = 30;

/** Burns for six hours and spreads while the sky is dry. */
export function burnDaily(state: WorldState, day: WeatherDay, events: string[]): void {
  const raining = day.sky === 'rain' || day.sky === 'storm' || day.sky === 'snow';
  if (raining) {
    state.fires = [];
    return;
  }
  state.fires = state.fires.filter((f) => state.tick < f.endTick);
  void events;
}

/** Spreads a fire to adjacent forest/grass tiles; each spread tile needs a node to burn. */
export function tryIgnite(state: WorldState, x: number, y: number): boolean {
  if (!state.map) return false;
  const size = state.map.size;
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  const i = y * size + x;
  const biome = state.map.biome[i]!;
  const name = ['ocean', 'shallows', 'beach', 'grass', 'forest', 'dense_forest', 'scrub', 'desert', 'hills', 'mountain', 'peak', 'river', 'ford', 'lake', 'marsh'][biome];
  if (name !== 'grass' && name !== 'forest' && name !== 'dense_forest') return false;
  if (state.fires.some((f) => f.x === x && f.y === y)) return false;
  state.fires.push({ x, y, startTick: state.tick, endTick: state.tick + FIRE_DURATION_TICKS });
  const day = Math.floor(state.tick / 144);
  for (const node of state.nodes)
    if (node.x === x && node.y === y) {
      node.qty = 0;
      node.burnedUntilDay = day + FIRE_REGROW_DELAY_DAYS;
    }
  return true;
}

export function seasonName(dayIndex: number): string {
  return SEASONS[REGROW_SEASON_INDEX(dayIndex)]!;
}

export function herdHungry(state: WorldState, herd: HerdState): boolean {
  if (herd.kind !== 'wolf') return false;
  if (herd.lastKillTick === null) return state.tick > 4 * 144;
  return state.tick - herd.lastKillTick > 4 * 144;
}

export function currentDayIndex(state: WorldState): number {
  return calendarAt(state.tick).dayIndex;
}
