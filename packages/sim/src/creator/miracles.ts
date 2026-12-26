import { WONDER_SIGHT_TILES, calendarAt, type WonderId } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { performWonder } from './wonders.js';

export type MiracleKind = WonderId;
export const MIRACLE_WITNESS_TILES = WONDER_SIGHT_TILES;

/** C-MIRACLES: the short form of `performWonder`. */
export function performMiracle(state: WorldState, kind: MiracleKind, targetId: number | null): void {
  performWonder(state, { kind, targetId });
}

/** C-MIRACLES: ×1.5 while a blessing runs for that person's people. */
export function harvestMultiplier(state: WorldState, h: Human): number {
  const b = state.harvestBlessing;
  if (!b) return 1;
  const dayIndex = calendarAt(state.tick).dayIndex;
  if (dayIndex > b.untilDay) return 1;
  if (b.peopleId !== null && b.peopleId !== h.peopleId) return 1;
  return 1.5;
}
