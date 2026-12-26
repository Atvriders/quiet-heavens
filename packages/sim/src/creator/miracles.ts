import { WONDER_SIGHT_TILES, TICKS_PER_DAY, calendarAt, underWater, type WonderId } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { heightsOf } from '../flood/level.js';
import type { Human } from '../humans/model.js';
import { performWonder } from './wonders.js';

export type MiracleKind = WonderId;
export const MIRACLE_WITNESS_TILES = WONDER_SIGHT_TILES;

/** C-MIRACLES: the short form of `performWonder`. */
export function performMiracle(state: WorldState, kind: MiracleKind, targetId: number | null): void {
  performWonder(state, { kind, targetId });
}

/** C-MIRACLES: ×1.5 while a blessing runs for that person's people; ext r6 C-FLOOD §10: ×1.25 for silt-sown fields. */
export function harvestMultiplier(
  state: WorldState,
  h: Human,
  field?: { x?: number; y?: number; data?: Record<string, number | string | null> } | null,
): number {
  let mult = 1;
  const b = state.harvestBlessing;
  const dayIndex = calendarAt(state.tick).dayIndex;
  if (b && dayIndex <= b.untilDay && (b.peopleId === null || b.peopleId === h.peopleId)) mult *= 1.5;
  if (field && state.silt && state.map && typeof field.x === 'number' && typeof field.y === 'number' && typeof field.data?.plantedDay === 'number') {
    const endDay = calendarAt(state.silt.untilTick - 60 * TICKS_PER_DAY).dayIndex;
    const plantedDay = field.data.plantedDay;
    const { size } = state.map;
    const height = heightsOf(state).bytes[field.y * size + field.x];
    if (height !== undefined && underWater(height, state.silt.crest) && plantedDay >= endDay && plantedDay <= endDay + 120) mult *= 1.25;
  }
  return mult;
}
