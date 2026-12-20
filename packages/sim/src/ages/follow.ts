import { Rng, TICKS_PER_DAY } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { getRegardRaw } from '../social/relationships.js';
import { maxDevotion } from '../religion/devotion.js';
import { denounceMultiplier } from '../story/canon.js';

/** C-MESSENGER: listeners within 6 tiles hear a PREACH. */
export const PREACH_RADIUS = 6;

/** C-MESSENGER: a listener who refuses becomes a rejecter with this chance. */
export const ECO_REJECT_CHANCE = 0.3;

/**
 * C-MESSENGER Eco follow probability:
 * p = clamp(0.15 + 0.3·trustInVoice + 0.2·faith/100 + 0.2·affinity(messenger)/100 − 0.2·maxDevotion, 0, 1)
 */
/** C-PERSECUTION rule 6: a non-follower who saw a marking/burning has p_follow × 0.5 for 60 days. */
export function fearMultiplier(state: WorldState, listener: Human): number {
  if (listener.belief.messenger.status === 'follower') return 1;
  const cutoff = state.tick - 60 * TICKS_PER_DAY;
  return (state.persecutionWitnesses ?? []).some((w) => w.humanId === listener.id && w.tick >= cutoff) ? 0.5 : 1;
}

export function recantBlocked(state: WorldState, h: Human): boolean {
  return h.recantedUntilTick !== undefined && state.tick < h.recantedUntilTick;
}

function divineRightMultiplier(state: WorldState, listener: Human, messenger: Human): number {
  const people = state.people.find((p) => p.id === listener.peopleId);
  if (!people || people.kingId == null || !people.divineRight) return 1;
  if (listener.id === people.kingId) return 1;
  const king = state.humans.find((h) => h.id === people.kingId && h.alive);
  if (
    king &&
    king.belief.messenger.status === 'follower' &&
    king.belief.messenger.messengerId === messenger.id
  ) {
    return 1;
  }
  return 0.5;
}

export function followChance(state: WorldState, listener: Human, messenger: Human): number {
  if (recantBlocked(state, listener)) return 0;
  const trust = listener.belief.trustInVoice;
  const faith = listener.belief.faith / 100;
  const affinity = getRegardRaw(state, listener.id, messenger.id).affinity / 100;
  const devotion = maxDevotion(listener)?.devotion ?? 0;
  const base = Math.max(0, Math.min(1, 0.15 + 0.3 * trust + 0.2 * faith + 0.2 * affinity - 0.2 * devotion));
  // ext: r3 C-CANON 3 / C-KINGDOM 1: denouncement x0.3 for 60 days; a
  // divine-right kingdom halves subjects' p_follow unless the king follows.
  return Math.max(
    0,
    Math.min(
      1,
      base *
        fearMultiplier(state, listener) *
        denounceMultiplier(state, listener, messenger.id) *
        divineRightMultiplier(state, listener, messenger),
    ),
  );
}

export function setFollowerStatus(
  state: WorldState,
  h: Human,
  messengerId: number,
  status: 'heard' | 'follower' | 'rejecter' | 'undecided' | 'recanted',
): void {
  if (status === 'follower' && recantBlocked(state, h)) return;
  h.belief.messenger = { messengerId, status };
  (state.followerLog ??= []).push({ humanId: h.id, messengerId, status, tick: state.tick });
  if (
    status === 'follower' &&
    state.messengerId === messengerId &&
    h.id !== state.messengerId &&
    state.ageFirstFollowerId == null
  ) {
    state.ageFirstFollowerId = h.id;
  }
  emit(state, 'follower.changed', { humanId: h.id, status });
}

/** One social-stream draw: follow with p, else rejecter with 0.3, else undecided. */
export function rollEcoFollow(state: WorldState, listener: Human, messenger: Human): 'follower' | 'rejecter' | 'undecided' {
  const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
  const p = followChance(state, listener, messenger);
  const first = rng.next();
  let status: 'follower' | 'rejecter' | 'undecided';
  if (first < p) status = 'follower';
  else status = rng.next() < ECO_REJECT_CHANCE ? 'rejecter' : 'undecided';
  state.rng.social = rng.s;
  setFollowerStatus(state, listener, messenger.id, status);
  return status;
}

/** DECIDE follow_messenger result. */
export function resolveFollowMessenger(state: WorldState, listener: Human, messengerId: number, choice: string): void {
  const messenger = state.humans.find((h) => h.id === messengerId);
  if (!messenger) return;
  const refused = /refuse/i.test(choice) && !/follow/i.test(choice);
  if (!refused) {
    setFollowerStatus(state, listener, messengerId, 'follower');
    return;
  }
  const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
  const status = rng.next() < ECO_REJECT_CHANCE ? 'rejecter' : 'undecided';
  state.rng.social = rng.s;
  setFollowerStatus(state, listener, messengerId, status);
}

/** C-MESSENGER: living humans whose status is follower for the current messenger. */
export function followersCount(state: WorldState): number {
  if (state.messengerId === null) return 0;
  return state.humans.filter(
    (h) =>
      h.alive &&
      h.belief.messenger.messengerId === state.messengerId &&
      h.belief.messenger.status === 'follower',
  ).length;
}
