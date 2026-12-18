import { TICKS_PER_DAY, type AgeState } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/** C-MESSENGER: an age also ends 50 years (6,000 days) after its start. */
export const AGE_LENGTH_DAYS = 6000;
export const AGE_LENGTH_TICKS = AGE_LENGTH_DAYS * TICKS_PER_DAY;

export interface AgeMeta {
  index: number;
  startTick: number;
  endTick: number | null;
}

export function emptyAgeMeta(): AgeMeta {
  return { index: 0, startTick: 0, endTick: null };
}

export function ageView(state: WorldState): AgeState {
  return {
    index: state.age.index,
    messengerId: state.messengerId,
    startTick: state.age.startTick,
    endTick: state.age.endTick,
  };
}

/** True while an age has a living, un-ended messenger. */
export function ageActive(state: WorldState): boolean {
  return state.messengerId !== null && state.age.endTick === null;
}

/** Ends the current age (once): the messenger id is cleared, endTick is stamped. */
export function endAge(state: WorldState, _reason: 'death' | 'time' | 'mode'): boolean {
  if (!ageActive(state)) return false;
  const activeId = state.messengerId;
  state.age.endTick = state.tick;
  state.messengerId = null;
  // ext: r2 C-HAVEN: retain the age's messenger for haven eligibility after death.
  if (activeId !== null) {
    const log = (state.messengerLog ??= []);
    const open = log.find((m) => m.messengerId === activeId && m.endTick === null);
    if (open) open.endTick = state.tick;
    else log.push({ messengerId: activeId, ageIndex: state.age.index, startTick: state.age.startTick, endTick: state.tick });
  }
  return true;
}

/** Daily: an age ends at its messenger's death or after 50 years. */
export function agesDaily(state: WorldState, _dayIndex: number): void {
  if (!ageActive(state)) return;
  const messenger = state.humans.find((h) => h.id === state.messengerId);
  if (!messenger || !messenger.alive) {
    endAge(state, 'death');
    return;
  }
  if (state.tick - state.age.startTick >= AGE_LENGTH_TICKS) endAge(state, 'time');
}
