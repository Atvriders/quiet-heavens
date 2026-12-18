import type { ItemKind } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { removeItem } from '../humans/items.js';
import type { Human } from '../humans/model.js';
import { recordDevotionAct } from './priests.js';

/** The order food is given up in (cheapest-to-spare first). */
export const OFFERING_FOODS: ItemKind[] = [
  'berries', 'fruit', 'grain', 'porridge', 'roots', 'meat', 'cooked_meat', 'fish', 'cooked_fish', 'eggs', 'milk',
];

/** ext: r2 C-CONTEST: witness offering probability multiplier toward a loser deity. */
export function offeringMultiplier(state: WorldState, humanId: number, deityId: number): number {
  let factor = 1;
  for (const p of state.offeringPenalties ?? []) {
    if (p.humanId === humanId && p.deityId === deityId && state.tick < p.untilTick) factor *= p.factor;
  }
  return factor;
}

export function addOfferingPenalty(
  state: WorldState,
  humanId: number,
  deityId: number,
  factor: number,
  untilTick: number,
): void {
  (state.offeringPenalties ??= []).push({ humanId, deityId, factor, untilTick });
  state.offeringPenalties = state.offeringPenalties.filter((p) => p.untilTick > state.tick);
}

/** OFFER: one food item moves to the deity's store (C-RELIGION). */
export function offerAt(state: WorldState, h: Human, site: { deityId: number }): boolean {
  const deity = state.deities.find((d) => d.id === site.deityId);
  if (!deity) return false;
  for (const item of OFFERING_FOODS) {
    if (!removeItem(h, item, 1)) continue;
    const slot = deity.store.find((s) => s.item === item);
    if (slot) slot.qty += 1;
    else deity.store.push({ item, qty: 1 });
    recordDevotionAct(state, h, deity.id, 'offer');
    (state.offeringLog ??= []).push({ deityId: deity.id, humanId: h.id, tick: state.tick });
    return true;
  }
  return false;
}
