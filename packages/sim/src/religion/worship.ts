import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { addDevotion, maxDevotion, WORSHIP_DEVOTION } from './devotion.js';
import { recordDevotionAct } from './priests.js';

export interface RitualSite {
  deityId: number;
  x: number;
  y: number;
  kind: 'idol' | 'shrine' | 'temple';
}

/**
 * C-ACTIONS: a deity's idol, shrine or temple within range. Shrines and temples
 * have no deity of their own, so they serve the person's most-followed deity
 * (or the people's first).
 */
export function ritualSiteFor(state: WorldState, h: Human, range: number): RitualSite | null {
  const within = (x: number, y: number) => Math.max(Math.abs(x - h.x), Math.abs(y - h.y)) <= range;
  const idol = state.artifacts.find((a) => a.kind === 'idol' && a.deityId !== null && within(a.x, a.y));
  if (idol && idol.deityId !== null) return { deityId: idol.deityId, x: idol.x, y: idol.y, kind: 'idol' };
  const temple = state.structures.find((s) => s.kind === 'temple' && s.builtTick !== null && within(s.x, s.y));
  const shrine = state.structures.find((s) => s.kind === 'shrine' && s.builtTick !== null && within(s.x, s.y));
  const site = temple ?? shrine;
  if (!site) return null;
  const deityId = maxDevotion(h)?.deityId ?? state.deities.find((d) => d.peopleId === h.peopleId)?.id;
  if (deityId === undefined) return null;
  return { deityId, x: site.x, y: site.y, kind: site.kind === 'temple' ? 'temple' : 'shrine' };
}

/** WORSHIP: +0.05 devotion (C-RELIGION), counted toward the priest rule. */
export function worshipAt(state: WorldState, h: Human, site: RitualSite): number {
  recordDevotionAct(state, h, site.deityId, 'worship');
  return addDevotion(state, h, site.deityId, WORSHIP_DEVOTION);
}
