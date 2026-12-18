import { Rng } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { createMindRequest } from '../mind/triggers.js';
import { getRegardRaw } from '../social/relationships.js';
import { formMobFromPending } from './mob.js';

/** C-MOB: adolescents and adults within this many tiles of the inciter are asked. */
export const JOIN_RADIUS = 8;

function dayOf(tick: number): number {
  return Math.floor((36 + tick) / 144);
}

/**
 * C-MOB Eco join rule: join if affinity(P) − affinity(V) > 20 and (anger in
 * recent emotions or devotion to P's deity > 0.5); p 0.6 when it holds, else 0.
 */
export function ecoJoinChance(state: WorldState, joiner: Human, inciter: Human, target: Human): number {
  const aff = getRegardRaw(state, joiner.id, inciter.id).affinity - getRegardRaw(state, joiner.id, target.id).affinity;
  if (aff <= 20) return 0;
  const angry = (state.mindTagsDaily[`${dayOf(state.tick)}:${joiner.id}`]?.emotions.anger ?? 0) > 0;
  const inciterDeity = inciter.belief.devotions.find((d) => d.devotion > 0.5);
  const devoted =
    inciterDeity !== undefined &&
    (joiner.belief.devotions.find((d) => d.deityId === inciterDeity.deityId)?.devotion ?? 0) > 0.5;
  return angry || devoted ? 0.6 : 0;
}

/**
 * C-MOB step 1-2: INCITE emits mob.incited; every adolescent or adult within 8
 * tiles gets a DECIDE join_mob (FOCAL/ACTIVE); the rest roll the Eco rule.
 */
export function incite(state: WorldState, inciter: Human, target: Human): void {
  emit(state, 'mob.incited', { inciterId: inciter.id, targetId: target.id });
  const near = state.humans.filter(
    (h) =>
      h.alive &&
      h.id !== inciter.id &&
      h.id !== target.id &&
      ageOf(h, state.tick) >= 12 &&
      Math.max(Math.abs(h.x - inciter.x), Math.abs(h.y - inciter.y)) <= JOIN_RADIUS,
  );
  state.pendingMob = { inciterId: inciter.id, targetId: target.id, joined: [], pending: 0 };
  const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
  for (const h of near) {
    if (h.lod === 'FOCAL' || h.lod === 'ACTIVE') {
      state.pendingMob.pending += 1;
      createMindRequest(
        state,
        'DECIDE',
        [h],
        {
          decision: 'join_mob',
          inciterId: inciter.id,
          inciterName: inciter.name,
          targetId: target.id,
          targetName: target.name,
          options: [
            { id: 'join', label: 'join' },
            { id: 'refuse', label: 'refuse' },
          ],
          deadlineTick: state.tick + 24,
        },
        { priority: 1 },
      );
    } else {
      const p = ecoJoinChance(state, h, inciter, target);
      if (p > 0 && rng.next() < p) state.pendingMob.joined.push(h.id);
    }
  }
  state.rng.social = rng.s;
  if (state.pendingMob.pending === 0) formMobFromPending(state);
}

