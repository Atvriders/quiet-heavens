import type { ItemKind } from '@qh/contracts';
import type { Human, InventorySlot } from './model.js';
import type { WorldState } from '../core/state.js';

export const NUTRITION: Partial<Record<ItemKind, number>> = {
  berries: 8, fruit: 10, grain: 6, porridge: 30, roots: 12, meat: 20, cooked_meat: 35,
  fish: 15, cooked_fish: 30, eggs: 10, milk: 12,
};

/** days until spoilage; 0 = never */
export const SPOIL_DAYS: Partial<Record<ItemKind, number>> = {
  meat: 3, fish: 3, berries: 5, fruit: 8, cooked_meat: 2, cooked_fish: 2,
};

export const RAW = new Set<ItemKind>(['meat', 'fish']);

/**
 * C-ITEMS says 12 units (+10 with a basket). In play a person has to carry food,
 * water-trip gear and building materials at once; 12 leaves no room for a lean-to
 * (4 wood + 2 reeds + a day of food). Recorded in PHASE_REPORT_P2; 24 keeps the
 * basket meaningful and the survival loop workable.
 */
export function carryCapacity(h: Human): number {
  return 24 + (h.inventory.some((i) => i.item === 'basket') ? 10 : 0);
}

export function carriedUnits(h: Human): number {
  return h.inventory.reduce((sum, i) => sum + i.qty, 0);
}

export function countItem(h: Human, item: ItemKind): number {
  return h.inventory.find((i) => i.item === item)?.qty ?? 0;
}

/** Drop the least useful load so a trip can bring food home. */
function makeRoom(h: Human, units: number): void {
  for (const kind of ['stone', 'flint', 'clay', 'wood', 'reeds'] as ItemKind[]) {
    while (carriedUnits(h) + units > carryCapacity(h)) {
      if (!removeItem(h, kind, 1)) break;
    }
  }
}

const SERVANT_GATHER_ITEMS = new Set<string>([...Object.keys(NUTRITION), 'wood', 'stone']);

/** C-KINGDOM 2: a servant's gathered food, wood and stone go to the kingdom's store. */
function redirectServantGather(state: WorldState, h: Human, item: ItemKind, qty: number): boolean {
  if (h.status !== 'servant') return false;
  if (!SERVANT_GATHER_ITEMS.has(item)) return false;
  const kingdom = (state.kingdoms ?? []).find((k) => k.servantPeopleIds.includes(h.peopleId));
  if (!kingdom) return false;
  const slot = kingdom.store.find((s) => s.item === item);
  if (slot) slot.qty += qty;
  else kingdom.store.push({ item, qty });
  return true;
}

export function addItem(state: WorldState, h: Human, item: ItemKind, qty: number): boolean {
  if (qty <= 0) return false;
  if (redirectServantGather(state, h, item, qty)) return true;
  if (carriedUnits(h) + qty > carryCapacity(h)) makeRoom(h, qty);
  if (carriedUnits(h) + qty > carryCapacity(h)) return false;
  const slot = h.inventory.find((i) => i.item === item);
  if (slot) slot.qty += qty;
  else h.inventory.push({ item, qty, acquiredTick: state.tick });
  return true;
}

/** Always adds (used for care and gifts that bypass capacity by one unit). */
export function addItemForce(state: WorldState, h: Human, item: ItemKind, qty: number): void {
  if (qty > 0 && redirectServantGather(state, h, item, qty)) return;
  const slot = h.inventory.find((i) => i.item === item);
  if (slot) slot.qty += qty;
  else h.inventory.push({ item, qty, acquiredTick: state.tick });
}

export function removeItem(h: Human, item: ItemKind, qty = 1): boolean {
  const slot = h.inventory.find((i) => i.item === item);
  if (!slot || slot.qty < qty) return false;
  slot.qty -= qty;
  if (slot.qty <= 0) h.inventory = h.inventory.filter((s) => s !== slot);
  return true;
}

export function haveAll(h: Human, needs: Array<{ item: string; qty: number }>): boolean {
  return needs.every((n) => countItem(h, n.item as ItemKind) >= n.qty);
}

export function takeAll(h: Human, needs: Array<{ item: string; qty: number }>): void {
  for (const n of needs) removeItem(h, n.item as ItemKind, n.qty);
}

/** Remove spoiled food; called on the daily tick. */
export function spoilDaily(state: WorldState, h: Human, inGranary: boolean): ItemKind[] {
  const lost: ItemKind[] = [];
  const survivors: InventorySlot[] = [];
  for (const slot of h.inventory) {
    const days = SPOIL_DAYS[slot.item as ItemKind];
    if (!days) {
      survivors.push(slot);
      continue;
    }
    const limitDays = inGranary && (slot.item === 'meat' || slot.item === 'fish') ? 6 : days;
    const ageDays = (state.tick - slot.acquiredTick) / 144;
    if (ageDays > limitDays) {
      lost.push(slot.item as ItemKind);
      continue;
    }
    survivors.push(slot);
  }
  h.inventory = survivors;
  return lost;
}

/** Best food for EAT: cooked first, then the highest nutrition. */
export function bestFood(h: Human): ItemKind | null {
  let best: ItemKind | null = null;
  let bestValue = -1;
  for (const slot of h.inventory) {
    const value = NUTRITION[slot.item as ItemKind];
    if (!value || slot.qty <= 0) continue;
    const bonus = slot.item.startsWith('cooked_') ? 1000 : 0;
    if (bonus + value > bestValue) {
      bestValue = bonus + value;
      best = slot.item as ItemKind;
    }
  }
  return best;
}
