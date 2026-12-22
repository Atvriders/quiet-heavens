import { DAYS_PER_YEAR, ROLES, TICKS_PER_YEAR, LIFE_STAGE_START_YEARS } from '@qh/contracts';
import type { Role } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { respectOf } from '../social/relationships.js';
import { isPriest } from '../religion/priests.js';
import { influenceFor, influenceOf } from './influence.js';
import { checkKingdoms, noteChiefChange } from '../groups/kingdom.js';

/** C-KINGDOM-R4 §1: how much more people look to a dead chief's grown children when they choose the next one. */
export const HEIR_BONUS = 1.5;

/** The activity kinds the role rules count over the last year. */
export type RoleActKind = 'CARVE' | 'HUNT' | 'HARVEST' | 'CARE_SICK' | 'CROSS_PEOPLE';

export function recordRoleAct(h: Human, kind: RoleActKind, tick: number): void {
  const log = (h.roleActs ??= {});
  const arr = (log[kind] ??= []);
  arr.push(tick);
  const cutoff = tick - TICKS_PER_YEAR;
  while (arr.length > 0 && arr[0]! < cutoff) arr.shift();
}

function actsInYear(h: Human, kind: RoleActKind, tick: number): number {
  const arr = h.roleActs?.[kind] ?? [];
  const cutoff = tick - TICKS_PER_YEAR;
  return arr.filter((t) => t >= cutoff).length;
}

/**
 * C-ROLES: recompute every person's roles (priority order) and influence.
 * Individual roles come from this year's acts; the chief is the people's
 * highest influence with >= 8 adults and influence >= 1.5 × the next highest.
 */
export function recomputeRoles(state: WorldState): void {
  const tick = state.tick;
  for (const h of state.humans) {
    if (!h.alive) {
      h.roles = [];
      continue;
    }
    const roles = new Set<Role>();
    if (actsInYear(h, 'CARVE', tick) >= 3) roles.add('carver');
    if (h.knowledge.includes('MEDICINE') && actsInYear(h, 'CARE_SICK', tick) >= 5) roles.add('healer');
    if (actsInYear(h, 'HUNT', tick) >= 10) roles.add('hunter');
    if (actsInYear(h, 'HARVEST', tick) >= 3) roles.add('farmer');
    if (actsInYear(h, 'CROSS_PEOPLE', tick) >= 5) roles.add('ferryman');
    if (ageOf(h, tick) >= LIFE_STAGE_START_YEARS.elder && respectOf(state, h.id) >= 50) roles.add('elder');
    if (state.prophecies.some((p) => p.claimantId === h.id && p.fulfilled === true && p.deityId !== null)) roles.add('prophet');
    if (state.deities.some((d) => isPriest(state, h, d.id))) roles.add('priest');
    if (state.messengerId === h.id) roles.add('messenger');
    h.roles = ROLES.filter((r) => roles.has(r));
  }
  // C-KINGDOM: a kingdom's king rules by succession, not chiefly influence.
  const kings = new Map<number, number>();
  for (const people of state.people) {
    if (people.kingId == null) continue;
    const king = state.humans.find((h) => h.id === people.kingId && h.alive);
    if (king) kings.set(people.id, king.id);
  }
  // Chiefs: decided per people from the influence without the chief weight.
  const chiefs = new Map<number, number>();
  for (const people of state.people) {
    if (kings.has(people.id)) continue;
    const adults = state.humans.filter(
      (h) => h.alive && h.peopleId === people.id && ageOf(h, tick) >= LIFE_STAGE_START_YEARS.adult,
    );
    if (adults.length < 8) continue;
    // C-KINGDOM-R4 §1: when a chief has died, people look to the chief's children first.
    const lastChief = people.lastChiefId ?? null;
    const vacant = lastChief !== null && !state.humans.some((h) => h.id === lastChief && h.alive);
    const scored = adults
      .map((h) => ({ h, inf: influenceFor(state, h, { excludeChief: true }) * (vacant && h.parents.includes(lastChief) ? HEIR_BONUS : 1) }))
      .sort((a, b) => b.inf - a.inf || a.h.id - b.h.id);
    const top = scored[0]!;
    const second = scored[1]!;
    if (top.inf >= 1.5 * second.inf) chiefs.set(people.id, top.h.id);
  }
  for (const people of state.people) {
    const chiefId = chiefs.get(people.id);
    if (chiefId !== undefined) noteChiefChange(state, people.id, chiefId);
  }
  for (const h of state.humans) {
    if (!h.alive) continue;
    const shouldBeChief = !kings.has(h.peopleId) && chiefs.get(h.peopleId) === h.id;
    const isChief = h.roles.includes('chief');
    if (shouldBeChief && !isChief) h.roles = ROLES.filter((r) => r === 'chief' || h.roles.includes(r));
    else if (!shouldBeChief && isChief) h.roles = h.roles.filter((r) => r !== 'chief');
    const shouldBeKing = kings.get(h.peopleId) === h.id;
    if (shouldBeKing && !h.roles.includes('king')) {
      h.roles = ROLES.filter((r) => r === 'king' || (h.roles.includes(r) && r !== 'chief'));
    } else if (!shouldBeKing && h.roles.includes('king')) {
      h.roles = h.roles.filter((r) => r !== 'king');
    }
    h.influence = influenceOf(state, h);
  }
  checkKingdoms(state);
}

/** Yearly recompute at the start of each game year (day 0). */
export function rolesDaily(state: WorldState, dayIndex: number): void {
  if (dayIndex % DAYS_PER_YEAR === 0) recomputeRoles(state);
}
