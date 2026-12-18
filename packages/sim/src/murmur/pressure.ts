import { TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/** C-MURMUR: pressure counts perceived whispers from the last 30 days only. */
export const PRESSURE_WINDOW_DAYS = 30;

/**
 * Pressure = 10 · Σ over perceived whispers in the last 30 days of
 * max(0, faithBefore − (faithAfter10d ?? faithNow)) / 100, capped at 100.
 * Dissolved whispers never count.
 */
export function murmurPressure(state: WorldState): number {
  let sum = 0;
  const window = PRESSURE_WINDOW_DAYS * TICKS_PER_DAY;
  for (const w of state.murmur.whispers) {
    if (!w.perceived) continue;
    if (state.tick - w.placedTick > window) continue;
    const now =
      w.faithAfter10d ?? state.humans.find((h) => h.id === w.targetId)?.belief.faith ?? w.faithBefore;
    sum += Math.max(0, w.faithBefore - now) / 100;
  }
  return Math.min(100, 10 * sum);
}
