import { Rng, TICKS_PER_DAY } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { MobState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { startAction } from '../humans/actions.js';
import { removeItem } from '../humans/items.js';
import { kill } from '../humans/life.js';
import { requestRescueDecisions } from './rescue.js';

/** C-MOB: a mob forms with this many members, disperses below 3, times out after 6 hours. */
export const MOB_FORM_MIN = 4;
export const MOB_DISPERSE_BELOW = 3;
export const MOB_TIMEOUT_TICKS = 6 * 6; // 6 game hours (144 ticks/day)
/** C-MOB: members throw a stone each tick with p 0.5 while within range. */
export const MOB_THROW_CHANCE = 0.5;

export function formMobFromPending(state: WorldState): void {
  const p = state.pendingMob;
  state.pendingMob = null;
  if (!p) return;
  const members = [...new Set(p.joined)];
  if (members.length < MOB_FORM_MIN) return;
  const mob: MobState = {
    id: ++state.counters.mob!,
    inciterId: p.inciterId,
    targetId: p.targetId,
    memberIds: members,
    formedTick: state.tick,
    active: true,
    defending: false,
    pendingReDecisions: 0,
  };
  state.mobs.push(mob);
  emit(state, 'mob.formed', { mobId: mob.id, memberIds: [...members], targetId: mob.targetId });
  requestRescueDecisions(state, mob);
}

export function dismissMob(
  state: WorldState,
  mob: MobState,
  reason: 'defended' | 'timeout' | 'target_dead' | 'too_few' | 'target_gone',
): void {
  if (!mob.active) return;
  mob.active = false;
  emit(state, 'mob.dispersed', { mobId: mob.id, reason });
}

/** DECIDE join_mob result. */
export function resolveJoin(state: WorldState, decider: Human, choice: string): void {
  const p = state.pendingMob;
  if (!p) return;
  if (/join/i.test(choice) && !/refuse/i.test(choice) && !p.joined.includes(decider.id)) p.joined.push(decider.id);
  p.pending -= 1;
  if (p.pending <= 0) formMobFromPending(state);
}

/** C-MOB step 3-5, once per tick for every active mob. */
export function mobTick(state: WorldState): void {
  for (const mob of state.mobs) {
    if (!mob.active) continue;
    const target = state.humans.find((h) => h.id === mob.targetId);
    if (!target || !target.alive) {
      dismissMob(state, mob, 'target_dead');
      continue;
    }
    if (state.tick - mob.formedTick >= MOB_TIMEOUT_TICKS) {
      dismissMob(state, mob, 'timeout');
      continue;
    }
    const living = mob.memberIds.filter((id) => state.humans.some((h) => h.id === id && h.alive));
    if (living.length < MOB_DISPERSE_BELOW && mob.pendingReDecisions <= 0) {
      dismissMob(state, mob, mob.defending ? 'defended' : 'too_few');
      continue;
    }
    // members close in on the target and throw stones while in range
    const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
    for (const id of living) {
      const h = state.humans.find((x) => x.id === id)!;
      if (h.action) continue;
      const d = Math.max(Math.abs(h.x - target.x), Math.abs(h.y - target.y));
      if (d <= 6) {
        if (rng.next() < MOB_THROW_CHANCE) startAction(state, h, 'THROW_STONE', { kind: 'human', id: target.id });
      } else {
        startAction(state, h, 'MOVE', { kind: 'tile', x: target.x, y: target.y });
      }
    }
    state.rng.social = rng.s;
  }
}

/** 6 game hours expressed in ticks (alias for readability in tests). */
export const MOB_TIMEOUT = MOB_TIMEOUT_TICKS;
/** For reference: six hours is a quarter of a day. */
export const MOB_TIMEOUT_DAYS = MOB_TIMEOUT_TICKS / TICKS_PER_DAY;

/** C-ACTIONS: a stone hits p 0.35 for 5-20 damage; a stoning death is 'violence'. */
export const STONE_HIT_CHANCE = 0.35;
export const STONE_DAMAGE_MIN = 5;
export const STONE_DAMAGE_MAX = 20;

export function throwStone(state: WorldState, thrower: Human, victim: Human): boolean {
  if (!removeItem(thrower, 'stone', 1)) return false;
  const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
  const hit = rng.next() < STONE_HIT_CHANCE;
  if (hit && (victim.shieldUntilTick ?? 0) <= state.tick) {
    const damage = STONE_DAMAGE_MIN + Math.floor(rng.next() * (STONE_DAMAGE_MAX - STONE_DAMAGE_MIN + 1));
    victim.needs.health = Math.max(0, victim.needs.health - damage);
    if (victim.needs.health <= 0) kill(state, victim, 'violence');
  }
  state.rng.social = rng.s;
  return hit;
}
