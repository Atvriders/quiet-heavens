import { DAYS_PER_YEAR } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { placeWhispers } from './state.js';
import { outcomesDaily } from './outcomes.js';

/** C-MURMUR: with silence the Murmur wakes at Year 2 Day 1 (day index 120). */
export const MURMUR_WAKE_DAY = DAYS_PER_YEAR;

/**
 * Wakes the Murmur at the current tick (once). Returns false when disabled or
 * already awake.
 */
export function wakeMurmur(state: WorldState): boolean {
  if (!state.config.murmur.enabled) return false;
  if (state.murmurAwakeTick !== null) return false;
  state.murmurAwakeTick = state.tick;
  emit(state, 'murmur.awake', {});
  return true;
}

/** Called from the daily tick: wakes on Year 2 Day 1, resets the budget, carries the queue. */
export function murmurDaily(state: WorldState, dayIndex: number): void {
  if (!state.config.murmur.enabled) return;
  if (state.murmurAwakeTick === null) {
    if (dayIndex >= MURMUR_WAKE_DAY) {
      wakeMurmur(state);
      placeWhispers(state);
    }
    return;
  }
  outcomesDaily(state, dayIndex);
  placeWhispers(state);
}

/** Called when the Creator sends a message: the Murmur wakes on that tick. */
export function murmurOnCreatorMessage(state: WorldState): void {
  wakeMurmur(state);
}
