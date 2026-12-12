import type { WorldState } from '../core/state.js';

export type ReachVerdict = 'ok' | 'unknown' | 'dead' | 'not_messenger';

/**
 * C-API: the dead are never reachable, and in messenger mode only the
 * messenger is. The server calls this before it opens a thread or posts.
 */
export function canReach(state: WorldState, humanId: number): ReachVerdict {
  const h = state.humans.find((x) => x.id === humanId);
  if (!h) return 'unknown';
  if (!h.alive) return 'dead';
  if (state.config.vows.addressMode === 'messenger' && state.messengerId !== humanId) {
    return 'not_messenger';
  }
  return 'ok';
}

/** The subset of `ids` the Creator may address, in the order given. */
export function reachableIds(state: WorldState, ids: readonly number[]): number[] {
  return ids.filter((id) => canReach(state, id) === 'ok');
}
