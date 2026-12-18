import type { WorldState } from '../core/state.js';

/** P6.2 outcomes: a whisper's effect is read 10 game days after it was placed. */
export const OUTCOME_DAYS = 10;

/**
 * Fills faithAfter10d on the first daily tick at or after day + 10, with the
 * target's faith at that moment (their last faith if they have died).
 */
export function outcomesDaily(state: WorldState, dayIndex: number): void {
  for (const w of state.murmur.whispers) {
    if (w.faithAfter10d !== null) continue;
    if (dayIndex < w.day + OUTCOME_DAYS) continue;
    const target = state.humans.find((h) => h.id === w.targetId);
    w.faithAfter10d = target ? target.belief.faith : w.faithBefore;
  }
}
