import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import { ageActive } from './ages.js';

export type ChooseMessengerResult = 'ok' | 'not_allowed' | 'messenger_already_chosen';

/**
 * C-MESSENGER: selection is allowed only when the current age has no
 * messenger, and it is irreversible. A second selection in the same age
 * answers `messenger_already_chosen` (HTTP 409). Selecting after an ended age
 * starts age index + 1.
 */
export function chooseMessenger(state: WorldState, humanId: number): ChooseMessengerResult {
  const h = state.humans.find((x) => x.id === humanId && x.alive);
  if (!h) return 'not_allowed';
  if (ageActive(state)) return 'messenger_already_chosen';
  if (state.age.endTick !== null) {
    state.age.index += 1;
    state.age.endTick = null;
  }
  state.age.startTick = state.tick;
  state.messengerId = humanId;
  (state.messengerLog ??= []).push({ messengerId: humanId, ageIndex: state.age.index, startTick: state.tick, endTick: null });
  state.ageFirstFollowerId = null;
  h.belief.messenger = { messengerId: humanId, status: 'follower' };
  emit(state, 'messenger.chosen', { humanId, ageIndex: state.age.index });
  return 'ok';
}
