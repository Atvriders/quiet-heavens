import type { WorldState } from '../core/state.js';
import type { MobState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { createMindRequest } from '../mind/triggers.js';
import { respectOf } from '../social/relationships.js';
import { dismissMob, MOB_DISPERSE_BELOW } from './mob.js';

/** C-MOB: a respected defender needs this influence; kin of the target may always step in. */
export const DEFEND_INFLUENCE = 0.6;

export function isKinOfTarget(state: WorldState, defender: Human, target: Human): boolean {
  void state;
  return (
    defender.id === target.partnerId ||
    defender.children.includes(target.id) ||
    target.children.includes(defender.id) ||
    defender.parents.includes(target.id) ||
    target.parents.includes(defender.id)
  );
}

export function canDefend(state: WorldState, defender: Human, target: Human): boolean {
  return defender.influence >= DEFEND_INFLUENCE || isKinOfTarget(state, defender, target);
}

/**
 * C-MOB step 4: DEFEND makes every member re-decide; the join chance is
 * multiplied by (1 − defenderMeanRespect/100) and the defender's name is in
 * the prompt. Fewer than 3 members after the re-decisions disperses the mob.
 */
export function defend(state: WorldState, defender: Human, mob: MobState): void {
  if (!mob.active) return;
  const target = state.humans.find((h) => h.id === mob.targetId);
  if (!target || !canDefend(state, defender, target)) return;
  const meanRespect = respectOf(state, defender.id);
  const chance = Math.max(0, 1 - meanRespect / 100);
  mob.defending = true;
  const members = mob.memberIds.filter((id) => state.humans.some((h) => h.id === id && h.alive));
  mob.pendingReDecisions = members.length;
  for (const id of members) {
    const h = state.humans.find((x) => x.id === id)!;
    createMindRequest(
      state,
      'DECIDE',
      [h],
      {
        decision: 'defend_mob',
        mobId: mob.id,
        defenderId: defender.id,
        defenderName: defender.name,
        joinChance: chance,
        options: [
          { id: 'join', label: 'join' },
          { id: 'refuse', label: 'refuse' },
        ],
        deadlineTick: state.tick + 24,
      },
      { priority: 1 },
    );
  }
  if (members.length === 0) afterReDecisions(state, mob);
}

/** DECIDE defend_mob result. */
export function resolveDefend(state: WorldState, decider: Human, mob: MobState | undefined, choice: string): void {
  if (!mob || !mob.active) return;
  const refuses = /refuse/i.test(choice) && !/join/i.test(choice);
  if (refuses) mob.memberIds = mob.memberIds.filter((id) => id !== decider.id);
  mob.pendingReDecisions -= 1;
  if (mob.pendingReDecisions <= 0) afterReDecisions(state, mob);
}

function afterReDecisions(state: WorldState, mob: MobState): void {
  const living = mob.memberIds.filter((id) => state.humans.some((h) => h.id === id && h.alive));
  if (living.length < MOB_DISPERSE_BELOW) {
    dismissMob(state, mob, 'defended');
    return;
  }
  mob.defending = false;
}
