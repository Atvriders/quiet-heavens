import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { respectOf } from '../social/relationships.js';
import { createDeity } from './deities.js';

/** C-RELIGION: an ancestor needs this mean respect, this many distinct pray-ers. */
export const ANCESTOR_RESPECT = 70;
export const ANCESTOR_PRAYERS = 3;

export function tombFor(state: WorldState, humanId: number): { id: number; x: number; y: number } | null {
  const tomb = state.structures.find((s) => s.kind === 'tomb' && s.builtTick !== null && s.data.bodyId === humanId);
  return tomb ? { id: tomb.id, x: tomb.x, y: tomb.y } : null;
}

export function ancestorDeityFor(state: WorldState, humanId: number) {
  return state.deities.find((d) => d.domain === 'ancestor' && d.origin.kind === 'ancestor' && d.origin.humanId === humanId);
}

/**
 * PRAY to an entombed person (C-RELIGION): a respected ancestor prayed to by
 * three distinct people becomes an ancestor deity.
 */
export function prayToAncestor(state: WorldState, h: Human, ancestorId: number): { deityId: number | null } {
  const ancestor = state.humans.find((o) => o.id === ancestorId && !o.alive);
  if (!ancestor) return { deityId: null };
  const existing = ancestorDeityFor(state, ancestorId);
  if (existing) return { deityId: existing.id };
  if (!state.ancestorPrayers.some((p) => p.ancestorId === ancestorId && p.humanId === h.id)) {
    state.ancestorPrayers.push({ ancestorId, humanId: h.id, tick: state.tick });
  }
  if (!tombFor(state, ancestorId)) return { deityId: null };
  if (respectOf(state, ancestorId) < ANCESTOR_RESPECT) return { deityId: null };
  const distinct = new Set(state.ancestorPrayers.filter((p) => p.ancestorId === ancestorId).map((p) => p.humanId));
  if (distinct.size < ANCESTOR_PRAYERS) return { deityId: null };
  const deity = createDeity(state, {
    name: ancestor.name,
    gloss: 'the ancestor of the people',
    domain: 'ancestor',
    peopleId: ancestor.peopleId,
    origin: { kind: 'ancestor', humanId: ancestorId },
  });
  return { deityId: deity.id };
}
