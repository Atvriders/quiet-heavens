import type { Role } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { respectOf } from '../social/relationships.js';

/** C-ROLES role weights (others 0.2). */
export const ROLE_WEIGHT: Record<Role, number> = {
  king: 1.2,
  chief: 1,
  priest: 0.8,
  prophet: 0.8,
  elder: 0.6,
  messenger: 0.5,
  healer: 0.5,
  carver: 0.4,
  ferryman: 0.2,
  farmer: 0.2,
  hunter: 0.2,
};

/** Living kin: partner, parents, children and siblings (sharing a parent). */
export function kinOf(state: WorldState, h: Human): Set<number> {
  const out = new Set<number>();
  const alive = (id: number | null) => id !== null && state.humans.some((o) => o.id === id && o.alive);
  if (alive(h.partnerId)) out.add(h.partnerId!);
  for (const p of h.parents) if (alive(p)) out.add(p!);
  for (const c of h.children) if (alive(c)) out.add(c);
  for (const o of state.humans) {
    if (!o.alive || o.id === h.id) continue;
    if (o.parents.some((p) => p !== null && h.parents.includes(p))) out.add(o.id);
  }
  return out;
}

export function kinCount(state: WorldState, h: Human): number {
  return kinOf(state, h).size;
}

/** The heaviest role weight this person carries (0.2 when they hold no role). */
export function roleWeight(roles: readonly Role[]): number {
  let w = 0.2;
  for (const r of roles) w = Math.max(w, ROLE_WEIGHT[r] ?? 0.2);
  return w;
}

/**
 * C-ROLES: influence = 0.4·meanRespect/100 + 0.2·min(1, kinCount/10)
 * + 0.2·roleWeight + 0.2·min(1, ageYears/60).
 * For the chief test the chief weight is excluded (it is what is being decided).
 */
export function influenceFor(state: WorldState, h: Human, opts: { excludeChief?: boolean } = {}): number {
  const roles = opts.excludeChief ? h.roles.filter((r) => r !== 'chief') : h.roles;
  const meanRespect = respectOf(state, h.id);
  const kin = kinCount(state, h);
  const age = ageOf(h, state.tick);
  return (
    0.4 * (meanRespect / 100) +
    0.2 * Math.min(1, kin / 10) +
    0.2 * roleWeight(roles) +
    0.2 * Math.min(1, age / 60)
  );
}

export function influenceOf(state: WorldState, h: Human): number {
  return influenceFor(state, h);
}
