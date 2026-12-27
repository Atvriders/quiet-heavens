import type { ItemKind } from '@qh/contracts';
import { REFUGE_STORE, TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { heightsOf, reachable } from '../flood/level.js';
import type { Human, TargetRef } from '../humans/model.js';
import { addItemForce, bestFood, countItem, foodUnits, NUTRITION, removeItem, SPOIL_DAYS } from '../humans/items.js';
import { emit } from '../core/events.js';
import { ageOf, clamp100 } from '../humans/model.js';
import { tieBetween } from '../social/relationships.js';

export const GRANARY_CAPACITY = 120;
export const PILE_CAPACITY = 80;

const FOOD_PREF: ItemKind[] = ['cooked_meat', 'cooked_fish', 'porridge', 'eggs', 'milk', 'fruit', 'roots', 'grain', 'berries', 'meat', 'fish'];
const FOOD_SET = new Set<string>(Object.keys(NUTRITION));

export function isFoodItem(item: string): boolean {
  return FOOD_SET.has(item);
}

function storageCapacity(s: { kind: string; data?: Record<string, number> }): number {
  if (s.kind === 'granary') return GRANARY_CAPACITY;
  if (s.kind === 'pile') return PILE_CAPACITY;
  if (s.kind === 'temple' || s.kind === 'shrine') return 30;
  if (s.kind === 'high_house') return REFUGE_STORE;
  if (s.kind === 'ship' && s.data?.great === 1) return REFUGE_STORE;
  return 0;
}

/** C-REFUGE §3: the great ship, the high house, and the piles carried up to the refuge. */
export function isRefugeStore(state: WorldState, s: { kind: string; data?: Record<string, number>; x: number; y: number }): boolean {
  if (s.data?.refugeStore === 1) return true;
  if (s.kind === 'high_house') return true;
  if (s.kind === 'ship' && s.data?.great === 1) return true;
  if (s.kind !== 'pile' || !state.flood || !state.map) return false;
  const size = state.map.size;
  if (s.x < 0 || s.y < 0 || s.x >= size || s.y >= size) return false;
  const { bytes, land } = heightsOf(state);
  const i = s.y * size + s.x;
  return land[i] === 1 && bytes[i]! > state.flood.crest;
}

/** Before the water comes, carried-up food is kept for the flood unless somebody is below 25. */
function lockedRefugeFood(state: WorldState, h: Human, s: { kind: string; data?: Record<string, number>; x: number; y: number }): boolean {
  if (!state.flood || state.flood.level >= 0 || h.needs.satiety < 25) return false;
  return isRefugeStore(state, s);
}

export function storedQty(s: { storage?: Array<{ item: string; qty: number }> }, item: string): number {
  return s.storage?.find((x) => x.item === item)?.qty ?? 0;
}

export function storedTotal(s: { storage?: Array<{ item: string; qty: number }> }): number {
  return s.storage?.reduce((sum, x) => sum + x.qty, 0) ?? 0;
}

/** Add up to capacity; returns the number actually stored. */
export function addToStorage(state: WorldState, s: { storage?: Array<{ item: string; qty: number }>; data: Record<string, number>; kind: string }, item: string, qty: number): number {
  const cap = storageCapacity(s);
  if (cap <= 0) return 0;
  const room = Math.max(0, cap - storedTotal(s));
  const add = Math.min(Math.max(0, qty), room);
  if (add <= 0) return 0;
  const slot = s.storage?.find((x) => x.item === item);
  if (slot) slot.qty += add;
  else (s.storage ??= []).push({ item, qty: add });
  // Remember when this stack was put away so stored food can age separately.
  if (s.data[`fresh_${item}`] === undefined) s.data[`fresh_${item}`] = state.tick;
  return add;
}

export function removeFromStorage(s: { storage?: Array<{ item: string; qty: number }>; data?: Record<string, number> }, item: string, qty = 1): boolean {
  const slot = s.storage?.find((x) => x.item === item);
  if (!slot || slot.qty < qty) return false;
  slot.qty -= qty;
  if (slot.qty <= 0) {
    s.storage = s.storage?.filter((x) => x !== slot);
    if (s.data) delete s.data[`fresh_${item}`];
  }
  return true;
}

export function bestStoredFood(s: { storage?: Array<{ item: string; qty: number }> }): ItemKind | null {
  for (const item of FOOD_PREF) {
    if (IS_ITEM(item) && storedQty(s, item) > 0) return item;
  }
  for (const slot of s.storage ?? []) {
    if (slot.qty > 0 && isFoodItem(slot.item)) return slot.item as ItemKind;
  }
  return null;
}

function IS_ITEM(item: string): item is ItemKind {
  return FOOD_SET.has(item);
}

/** Nearest built store with food in it. */
export function nearestFoodStore(state: WorldState, h: Human, radius = 20): { structure: WorldState['structures'][number]; item: ItemKind } | null {
  let best: WorldState['structures'][number] | null = null;
  let bestItem: ItemKind | null = null;
  let bestD = radius + 1;
  for (const s of state.structures) {
    if (s.builtTick === null || (s.kind !== 'granary' && s.kind !== 'pile')) continue;
    if (state.flood && lockedRefugeFood(state, h, s)) continue;
    const item = bestStoredFood(s);
    if (!item) continue;
    if (!reachable(state, h, s.x, s.y)) continue;
    const d = Math.min(Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)), Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)));
    if (d < bestD) {
      bestD = d;
      best = s;
      bestItem = item;
    }
  }
  return best && bestItem ? { structure: best, item: bestItem } : null;
}

function householdDonor(state: WorldState, h: Human, item?: string, radius = 10): { human: Human; item: ItemKind } | null {
  if (h.householdId === null) return null;
  let best: Human | null = null;
  let bestD = radius + 1;
  for (const o of state.humans) {
    if (!o.alive || o.id === h.id || o.householdId !== h.householdId) continue;
    const food = item ? (countItem(o, item as ItemKind) > 0 ? (item as ItemKind) : null) : bestFood(o);
    if (!food) continue;
    const d = Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  if (!best) return null;
  const food = item ? (item as ItemKind) : bestFood(best);
  return food ? { human: best, item: food } : null;
}

function nearbyStore(state: WorldState, h: Human, radius = 5): WorldState['structures'][number] | null {
  let best: WorldState['structures'][number] | null = null;
  let bestD = radius + 1;
  for (const s of state.structures) {
    if (s.builtTick === null || (s.kind !== 'granary' && s.kind !== 'pile')) continue;
    if (state.flood && lockedRefugeFood(state, h, s)) continue;
    if (!bestStoredFood(s)) continue;
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/** Can this person eat now? Own food, a named store, a nearby store, or a household member's basket. */
export function canEat(state: WorldState, h: Human, target?: TargetRef | null): boolean {
  if (bestFood(h) !== null) return true;
  if (target?.kind === 'structure' && typeof target.id === 'number') {
    const s = state.structures.find((x) => x.id === target.id);
    if (s && s.builtTick !== null && !(state.flood && lockedRefugeFood(state, h, s)) && bestStoredFood(s)) return true;
  }
  if (nearbyStore(state, h, 5)) return true;
  return householdDonor(state, h, undefined, 10) !== null;
}

/**
 * Eat one portion, taking it from own basket, a named store, the nearest
 * granary/pile, or a household member. Returns the item eaten.
 */
export function eatFromSources(state: WorldState, h: Human, target?: TargetRef | null): ItemKind | null {
  const own = bestFood(h);
  if (own) {
    removeItem(h, own, 1);
    return own;
  }
  if (target?.kind === 'structure' && typeof target.id === 'number') {
    const s = state.structures.find((x) => x.id === target.id);
    if (s && s.builtTick !== null && !(state.flood && lockedRefugeFood(state, h, s))) {
      const item = bestStoredFood(s);
      if (item && removeFromStorage(s, item, 1)) {
        emit(state, 'food.withdrawn', { humanId: h.id, structureId: s.id, item, qty: 1 });
        return item;
      }
    }
  }
  const store = nearbyStore(state, h, 5);
  if (store) {
    const item = bestStoredFood(store);
    if (item && removeFromStorage(store, item, 1)) {
      emit(state, 'food.withdrawn', { humanId: h.id, structureId: store.id, item, qty: 1 });
      return item;
    }
  }
  const donor = householdDonor(state, h, undefined, 10);
  if (donor && removeItem(donor.human, donor.item, 1)) {
    emit(state, 'food.shared', { fromId: donor.human.id, toId: h.id, item: donor.item, qty: 1, household: true });
    return donor.item;
  }
  return null;
}

/** Can a seed be planted from hand, a granary, or a household member? */
export function hasSeed(state: WorldState, h: Human): boolean {
  if (countItem(h, 'grain') > 0) return true;
  for (const s of state.structures) {
    if (s.builtTick === null) continue;
    if (Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) > 10) continue;
    if (storedQty(s, 'grain') > 0) return true;
  }
  return householdDonor(state, h, 'grain', 10) !== null;
}

export function takeSeed(state: WorldState, h: Human): boolean {
  if (removeItem(h, 'grain', 1)) return true;
  for (const s of state.structures) {
    if (s.builtTick === null) continue;
    if (Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) > 10) continue;
    if (removeFromStorage(s, 'grain', 1)) {
      emit(state, 'food.withdrawn', { humanId: h.id, structureId: s.id, item: 'grain', qty: 1, seed: true });
      return true;
    }
  }
  const donor = householdDonor(state, h, 'grain', 10);
  if (donor && removeItem(donor.human, 'grain', 1)) {
    emit(state, 'food.shared', { fromId: donor.human.id, toId: h.id, item: 'grain', qty: 1, seed: true });
    return true;
  }
  return false;
}

/** Surplus food is carried to a nearby granary/pile; the household keeps about a day's worth. */
function carryingUp(state: WorldState, h: Human): boolean {
  const f = state.flood;
  if (!f) return false;
  if (f.warned?.[h.id]?.choice === 'carry_up') return true;
  for (const [sid, w] of Object.entries(f.works ?? {})) {
    if ((w.by[h.id] ?? 0) <= 0) continue;
    const s = state.structures.find((x) => x.id === Number(sid));
    if (s && s.builtTick !== null && (s.kind === 'high_house' || (s.kind === 'ship' && s.data.great === 1))) return true;
  }
  return false;
}

export function depositSurplusDaily(state: WorldState): number {
  const stores = state.structures.filter((s) => s.builtTick !== null && (s.kind === 'granary' || s.kind === 'pile') && storageCapacity(s) > 0);
  if (stores.length === 0) return 0;
  let stored = 0;
  for (const h of state.humans) {
    if (!h.alive) continue;
    // C-REFUGE §3: food carried up is not put back down by the daily deposit.
    if (state.flood && carryingUp(state, h)) continue;
    const store = stores
      .filter((s) => Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 14)
      .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)) || a.id - b.id)[0];
    if (!store) continue;
    let moved = 0;
    // Keep about a day's food (8 units); grain is deposited first so seed
    // reserves and communal stores are built up.
    while (foodUnits(h) > 8 && moved < 20) {
      const candidates = h.inventory
        .filter((slot) => NUTRITION[slot.item as ItemKind] && slot.qty > 0)
        .sort((a, b) => {
          const pa = a.item === 'grain' ? 0 : 1;
          const pb = b.item === 'grain' ? 0 : 1;
          return pa - pb || (NUTRITION[a.item as ItemKind] ?? 0) - (NUTRITION[b.item as ItemKind] ?? 0);
        });
      const slot = candidates[0];
      if (!slot) break;
      if (!removeItem(h, slot.item as ItemKind, 1)) break;
      if (addToStorage(state, store, slot.item, 1) <= 0) {
        addItemForce(state, h, slot.item as ItemKind, 1);
        break;
      }
      moved++;
    }
    if (moved > 0) {
      stored += moved;
      emit(state, 'food.stored', { humanId: h.id, structureId: store.id, qty: moved });
    }
  }
  return stored;
}

/** Children, the sick and elders are fed from household baskets and communal stores. */
export function shareFoodDaily(state: WorldState): number {
  let shared = 0;
  const stores = state.structures.filter((s) => s.builtTick !== null && (s.kind === 'granary' || s.kind === 'pile') && bestStoredFood(s));
  for (const h of state.humans) {
    if (!h.alive) continue;
    const age = ageOf(h, state.tick);
    const vulnerable = age < 6 || age > 58 || (h.illUntilTick !== null && h.illUntilTick > state.tick) || h.needs.health < 50;
    if (!vulnerable || h.needs.satiety >= 65 || bestFood(h) !== null) continue;
    // First a household basket nearby.
    const donor = householdDonor(state, h, undefined, 18);
    if (donor && removeItem(donor.human, donor.item, 1)) {
      addItemForce(state, h, donor.item, 1);
      shared++;
      emit(state, 'food.shared', { fromId: donor.human.id, toId: h.id, item: donor.item, qty: 1 });
      continue;
    }
    // Kin and friends outside the household also help.
    let helper: Human | null = null;
    let helperItem: ItemKind | null = null;
    let helperD = 13;
    for (const o of state.humans) {
      if (!o.alive || o.id === h.id) continue;
      const d = Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y));
      if (d >= helperD) continue;
      const kin = o.children.includes(h.id) || h.parents.includes(o.id) || h.children.includes(o.id) || o.parents.includes(h.id) ||
        h.parents.some((p) => p !== null && o.parents.includes(p));
      const friend = tieBetween(state, h.id, o.id)?.bond === 'friend';
      if (!kin && !friend) continue;
      const food = bestFood(o);
      if (!food) continue;
      helper = o;
      helperItem = food;
      helperD = d;
    }
    if (helper && helperItem && removeItem(helper, helperItem, 1)) {
      addItemForce(state, h, helperItem, 1);
      shared++;
      emit(state, 'food.shared', { fromId: helper.id, toId: h.id, item: helperItem, qty: 1, kin: true });
      continue;
    }
    // Then the nearest communal store within reach of the settlement.
    const store = stores
      .filter((s) => Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 28)
      .filter((s) => !state.flood || !lockedRefugeFood(state, h, s) || h.needs.satiety < 25)
      .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)) || a.id - b.id)[0];
    if (!store) continue;
    const food = bestStoredFood(store);
    if (food && removeFromStorage(store, food, 1)) {
      addItemForce(state, h, food, 1);
      shared++;
      emit(state, 'food.shared', { structureId: store.id, toId: h.id, item: food, qty: 1 });
    }
  }
  return shared;
}

/** Stored food ages more slowly than food carried in a basket; granaries roughly double its life. */
export function spoilStoredDaily(state: WorldState): number {
  let lost = 0;
  for (const s of state.structures) {
    if (s.builtTick === null || (s.kind !== 'granary' && s.kind !== 'pile') || !s.storage) continue;
    const factor = s.kind === 'granary' ? 2 : 1;
    for (const slot of [...s.storage]) {
      const days = SPOIL_DAYS[slot.item as ItemKind];
      if (!days) continue;
      const key = `fresh_${slot.item}`;
      if (s.data[key] === undefined) s.data[key] = state.tick;
      const age = (state.tick - s.data[key]!) / TICKS_PER_DAY;
      if (age <= days * factor) continue;
      const qty = slot.qty;
      s.storage = s.storage.filter((x) => x !== slot);
      delete s.data[key];
      lost += qty;
      emit(state, 'food.spoiled', { structureId: s.id, item: slot.item, qty, stored: true });
    }
  }
  return lost;
}

/** One daily pass over the settlement's food economy. */
export function foodEconomyDaily(state: WorldState): void {
  depositSurplusDaily(state);
  shareFoodDaily(state);
  spoilStoredDaily(state);
}

export function totalAccessibleFood(state: WorldState, h: Human, radius = 24): number {
  let total = foodUnits(h);
  for (const s of state.structures) {
    if (s.builtTick === null || (s.kind !== 'granary' && s.kind !== 'pile')) continue;
    if (Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) > radius) continue;
    for (const slot of s.storage ?? []) total += (NUTRITION[slot.item as ItemKind] ?? 0) * slot.qty;
  }
  return total;
}

export function feedDirect(state: WorldState, h: Human, item: ItemKind, satiety = 0): void {
  h.needs.satiety = clamp100(h.needs.satiety + (satiety || NUTRITION[item] || 5));
}
