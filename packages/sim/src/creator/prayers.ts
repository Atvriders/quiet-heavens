import type { WorldState } from '../core/state.js';

/** Days a prayer may wait before silence starts to cost trust (C-FAITH). */
export const PRAYER_PATIENCE_DAYS = 3;
/** trustInVoice lost per day once the wait passes that patience. */
export const PRAYER_TRUST_DECAY = 0.02;

export interface PrayerState {
  id: number;
  humanId: number;
  tick: number;
  text: string;
  status: 'open' | 'answered' | 'dismissed';
  /** the game day this prayer was last counted against trust */
  chargedThroughDay: number;
}

/** The daily prayer bookkeeping: unanswered words quietly cost trust. */
export function prayersDaily(state: WorldState, dayIndex: number): void {
  for (const prayer of state.prayers) {
    if (prayer.status !== 'open') continue;
    const h = state.humans.find((x) => x.id === prayer.humanId);
    if (!h || !h.alive) {
      prayer.status = 'dismissed';
      continue;
    }
    const ageDays = Math.floor((state.tick - prayer.tick) / 144);
    if (ageDays < PRAYER_PATIENCE_DAYS) continue;
    if (prayer.chargedThroughDay >= dayIndex) continue;
    prayer.chargedThroughDay = dayIndex;
    h.belief.trustInVoice = Math.max(0, h.belief.trustInVoice - PRAYER_TRUST_DECAY);
  }
}

/** Test hook and server bridge: 0.02 per day of silence beyond the patience. */
export function unansweredDays(state: WorldState, prayer: PrayerState): number {
  const open = prayer.status === 'open';
  if (!open) return 0;
  const days = Math.floor((state.tick - prayer.tick) / 144);
  return Math.max(0, days - PRAYER_PATIENCE_DAYS);
}
