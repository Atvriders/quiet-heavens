import { REFUGE_STORE, TICKS_PER_DAY, underWater, type ActionKind, type Discovery, type ItemKind } from '@qh/contracts';
import type { SettlementState, WorldState } from '../core/state.js';
import type { Human, TargetRef } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import {
  GREAT_SHIP,
  STRUCTURE_DEFS,
  createStructure,
  siteMissing,
  structureAt,
  type StructureState,
} from '../build/basic.js';
import { nodesWithinRadius, FOOD_NODE_KINDS } from '../core/nodesIndex.js';
import { addItemForce, countItem, removeItem } from '../humans/items.js';
import {
  addToStorage,
  bestStoredFood,
  isFoodItem,
  isRefugeStore,
  removeFromStorage,
  storedTotal,
} from '../farm/economy.js';
import { emit } from '../core/events.js';
import { covered, heightsOf, phaseAt, reachable } from './level.js';
import { refugeOf, villageOf, type RefugeInfo } from './village.js';

export type WorkKind = 'BUILD' | 'GATHER';
export interface WorkIntent {
  kind: WorkKind;
  action: ActionKind;
  target: TargetRef;
}
export interface CarryIntent {
  action: ActionKind;
  target: TargetRef | null;
}

export function isGreatShip(s: StructureState): boolean {
  return s.kind === 'ship' && s.data.great === 1;
}

export function isGreatHouse(s: StructureState): boolean {
  return s.kind === 'high_house';
}

export function isGreatSite(s: StructureState): boolean {
  return isGreatShip(s) || (s.kind === 'high_house' && (s.data.greatWork === 1 || s.data.villageId !== undefined));
}

/** Any finished great ship or high house is a refuge, however it was begun. */
export function isRefugeBuilding(s: StructureState): boolean {
  return isGreatShip(s) || s.kind === 'high_house';
}

/** A great work can still be worked: the flood stands, before its water reaches the site. */
export function isGreatSiteOpen(state: WorldState, s: StructureState): boolean {
  const f = state.flood;
  if (!f) return false;
  if (s.builtTick !== null || s.progress >= 100) return false;
  const phase = phaseAt(f, state.tick);
  if (phase !== 'waiting' && phase !== 'rising') return false;
  if (covered(state, s.x, s.y)) return false;
  return true;
}

function villageSites(state: WorldState, settlement: SettlementState, refuge: RefugeInfo | null): StructureState[] {
  const out: StructureState[] = [];
  for (const s of state.structures) {
    if (!isGreatSite(s)) continue;
    if (s.data.villageId === settlement.id) {
      out.push(s);
      continue;
    }
    if (isGreatShip(s)) {
      if (Math.max(Math.abs(s.x - settlement.x), Math.abs(s.y - settlement.y)) <= 8) out.push(s);
    } else if (refuge && Math.max(Math.abs(s.x - refuge.x), Math.abs(s.y - refuge.y)) <= 4) {
      out.push(s);
    }
  }
  return out;
}

function findSiteForChoice(state: WorldState, settlement: SettlementState, choice: 'build_ship' | 'build_house', refuge: RefugeInfo | null): StructureState | null {
  const sites = villageSites(state, settlement, refuge).filter((s) =>
    choice === 'build_ship' ? isGreatShip(s) : isGreatHouse(s),
  );
  if (sites.length === 0) return null;
  const open = sites.find((s) => s.builtTick === null && s.progress < 100);
  if (open) return open;
  return sites[0]!;
}

function choosersOf(state: WorldState, people: Human[], choice: 'build_ship' | 'build_house'): Human[] {
  return people.filter((p) => p.alive && state.flood?.warned?.[p.id]?.choice === choice);
}

function knowsFor(choice: 'build_ship' | 'build_house', choosers: Human[]): boolean {
  if (choice === 'build_ship') {
    return choosers.some((p) => p.knowledge.includes('CARVING') && p.knowledge.includes('RAFT'));
  }
  return choosers.some((p) => p.knowledge.includes('HUT'));
}

function shipSpot(state: WorldState, settlement: SettlementState): { x: number; y: number } | null {
  const f = state.flood;
  const map = state.map;
  if (!f || !map) return null;
  const { size } = map;
  const { bytes, land } = heightsOf(state);
  let best: { x: number; y: number; d: number } | null = null;
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (d > 8) continue;
      const x = settlement.x + dx;
      const y = settlement.y + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const i = y * size + x;
      if (land[i] !== 1 || !underWater(bytes[i]!, f.crest)) continue;
      if (structureAt(state, x, y)) continue;
      if (state.nodes.some((n) => n.x === x && n.y === y && n.qty > 0)) continue;
      if (!best || d < best.d || (d === best.d && (y < best.y || (y === best.y && x < best.x)))) {
        best = { x, y, d };
      }
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

function houseSpot(state: WorldState, refuge: RefugeInfo): { x: number; y: number } | null {
  const map = state.map;
  if (!map) return null;
  const { size } = map;
  const { bytes, land } = heightsOf(state);
  const f = state.flood!;
  if (!structureAt(state, refuge.x, refuge.y)) {
    const i = refuge.y * size + refuge.x;
    if (land[i] === 1 && !underWater(bytes[i]!, f.crest)) return { x: refuge.x, y: refuge.y };
  }
  let best: { x: number; y: number; d: number } | null = null;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = refuge.x + dx;
      const y = refuge.y + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const i = y * size + x;
      if (land[i] !== 1 || underWater(bytes[i]!, f.crest)) continue;
      if (structureAt(state, x, y)) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (!best || d < best.d || (d === best.d && (y < best.y || (y === best.y && x < best.x)))) best = { x, y, d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

function beginGreatSite(
  state: WorldState,
  village: { settlement: SettlementState; people: Human[] },
  choice: 'build_ship' | 'build_house',
  actor: Human,
  refuge: RefugeInfo | null,
): StructureState | null {
  const f = state.flood;
  if (!f) return null;
  const spot = choice === 'build_ship' ? shipSpot(state, village.settlement) : refuge ? houseSpot(state, refuge) : null;
  if (!spot) return null;
  const choosers = choosersOf(state, village.people, choice);
  if (!choosers.some((p) => p.id === actor.id)) choosers.push(actor);
  const kind = choice === 'build_ship' ? 'ship' : 'high_house';
  const base = choice === 'build_ship' ? GREAT_SHIP : { work: STRUCTURE_DEFS.high_house.work, needs: STRUCTURE_DEFS.high_house.needs };
  const s = createStructure(state, kind, spot.x, spot.y, actor.id);
  s.required = base.needs.map((n) => ({ item: n.item, qty: n.qty }));
  s.delivered = [];
  s.data.work = base.work * (knowsFor(choice, choosers) ? 1 : 2);
  s.data.greatWork = 1;
  if (choice === 'build_ship') s.data.great = 1;
  s.data.villageId = village.settlement.id;
  s.data.plannedTick = state.tick;
  (f.works ??= {})[s.id] = { by: {} };
  emit(state, 'structure.planned', { structureId: s.id, kind: s.kind, x: s.x, y: s.y });
  return s;
}

/** C-REFUGE §3: the village's great work is the first work for those who chose it, however far it is. */
export function activeGreatSiteFor(state: WorldState, h: Human): StructureState | null {
  const f = state.flood;
  if (!f || !state.map || !h.alive) return null;
  const choice = f.warned?.[h.id]?.choice;
  if (choice !== 'build_ship' && choice !== 'build_house') return null;
  const village = villageOf(state, h);
  if (!village) return null;
  const refuge = refugeOf(state, village.settlement);
  let site = findSiteForChoice(state, village.settlement, choice, refuge);
  if (site && (site.builtTick !== null || site.progress >= 100 || !isGreatSiteOpen(state, site))) return null;
  if (!site) site = beginGreatSite(state, village, choice, h, refuge);
  if (!site) return null;
  if (!site.data.villageId) site.data.villageId = village.settlement.id;
  if (!reachable(state, h, site.x, site.y)) return null;
  return site;
}

/** What a chooser should do next on the village's great work. */
export function greatWorkIntent(state: WorldState, h: Human): WorkIntent | null {
  const site = activeGreatSiteFor(state, h);
  if (!site) return null;
  const missing = siteMissing(site);
  if (missing.length === 0 || missing.some((m) => countItem(h, m.item as ItemKind) > 0)) {
    return { kind: 'BUILD', action: 'BUILD', target: { kind: 'structure', id: site.id } };
  }
  const pick = missing[(Math.floor(state.tick / TICKS_PER_DAY) + h.id) % missing.length]!;
  const node = materialNode(state, h, pick.item);
  const action = GATHER_FOR[pick.item];
  if (!node || !action) return null;
  return { kind: 'GATHER', action, target: { kind: 'node', id: node.id } };
}

const GATHER_FOR: Record<string, ActionKind> = {
  wood: 'GATHER_WOOD',
  stone: 'GATHER_STONE',
  reeds: 'GATHER_REEDS',
  clay: 'GATHER_CLAY',
};
const MATERIAL_NODES: Record<string, string[]> = {
  wood: ['timber'],
  stone: ['stone', 'flint'],
  reeds: ['reeds'],
  clay: ['clay'],
};

function nearestReachableNode(
  state: WorldState,
  h: Human,
  kinds: readonly string[],
  radius: number,
): WorldState['nodes'][number] | null {
  const near = nodesWithinRadius(state, h.x, h.y, radius, kinds)
    .filter((n) => n.qty > 0)
    .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)) || a.id - b.id);
  for (const n of near) if (reachable(state, h, n.x, n.y)) return n;
  return null;
}

function materialNode(state: WorldState, h: Human, item: string): WorldState['nodes'][number] | null {
  const kinds = MATERIAL_NODES[item];
  if (!kinds) return null;
  return nearestReachableNode(state, h, kinds, 80);
}

export function creditGreatWork(state: WorldState, s: StructureState, h: Human, amount: number): void {
  if (!isGreatSite(s) || !state.flood || amount <= 0) return;
  const works = (state.flood.works ??= {});
  const entry = (works[s.id] ??= { by: {} });
  entry.by[h.id] = (entry.by[h.id] ?? 0) + amount;
}

export function worksContributors(state: WorldState, s: StructureState): number[] {
  const by = state.flood?.works?.[s.id]?.by;
  const ids = new Set<number>();
  if (by) for (const [id, n] of Object.entries(by)) if (n > 0) ids.add(Number(id));
  if (s.builderId !== null) ids.add(s.builderId);
  return [...ids].sort((a, b) => a - b);
}

/** C-REFUGE §3: the builders of a finished great work, and what they learn. */
export function finishGreatWork(state: WorldState, s: StructureState, h: Human): { ids: number[]; knowledge: Discovery[] } {
  if (!isGreatSite(s)) return { ids: [], knowledge: [] };
  creditGreatWork(state, s, h, 1);
  const ids = new Set(worksContributors(state, s));
  ids.add(h.id);
  return {
    ids: [...ids].sort((a, b) => a - b),
    knowledge: isGreatShip(s) ? ['CARVING', 'RAFT'] : ['HUT'],
  };
}

/** C-REFUGE §3: those who chose carry_up, and the builders once their work is done. */
export function carrierIds(state: WorldState, settlement: SettlementState, people: Human[], refuge: RefugeInfo | null): number[] {
  const finished = villageSites(state, settlement, refuge).filter((s) => s.builtTick !== null);
  const contributors = new Set<number>();
  for (const s of finished) for (const id of worksContributors(state, s)) contributors.add(id);
  const out: number[] = [];
  for (const h of people) {
    if (!h.alive || ageOf(h, state.tick) < 16) continue;
    if (state.flood?.warned?.[h.id]?.choice === 'carry_up' || contributors.has(h.id)) out.push(h.id);
  }
  return out;
}

export function isCarrier(state: WorldState, h: Human): boolean {
  const f = state.flood;
  if (!f || !h.alive || ageOf(h, state.tick) < 16) return false;
  const village = villageOf(state, h);
  if (!village) return false;
  const refuge = refugeOf(state, village.settlement);
  return carrierIds(state, village.settlement, village.people, refuge).includes(h.id);
}

function finishedRefugeStorage(state: WorldState, settlement: SettlementState, refuge: RefugeInfo | null): StructureState[] {
  return villageSites(state, settlement, refuge).filter((s) => s.builtTick !== null && s.progress >= 100);
}

function refugePiles(state: WorldState, refuge: RefugeInfo): StructureState[] {
  return state.structures.filter(
    (s) => s.kind === 'pile' && s.builtTick !== null && s.data.refugeStore === 1 && Math.max(Math.abs(s.x - refuge.x), Math.abs(s.y - refuge.y)) <= 6,
  );
}

function refugeStored(state: WorldState, settlement: SettlementState, refuge: RefugeInfo | null): number {
  let total = 0;
  for (const s of finishedRefugeStorage(state, settlement, refuge)) total += storedTotal(s);
  if (refuge) for (const p of refugePiles(state, refuge)) total += storedTotal(p);
  return total;
}

function foodStillNeeded(state: WorldState, village: NonNullable<ReturnType<typeof villageOf>>, refuge: RefugeInfo): number {
  const carriers = carrierIds(state, village.settlement, village.people, refuge);
  return 10 * carriers.length - refugeStored(state, village.settlement, refuge);
}

function freePileSpot(state: WorldState, refuge: RefugeInfo): { x: number; y: number } | null {
  const map = state.map;
  if (!map) return null;
  const { size } = map;
  const { bytes, land } = heightsOf(state);
  let best: { x: number; y: number; d: number } | null = null;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const x = refuge.x + dx;
      const y = refuge.y + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const i = y * size + x;
      if (land[i] !== 1 || !(bytes[i]! > (state.flood?.crest ?? 255))) continue;
      if (structureAt(state, x, y)) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (!best || d < best.d || (d === best.d && (y < best.y || (y === best.y && x < best.x)))) best = { x, y, d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

function ensureRefugePile(state: WorldState, refuge: RefugeInfo): StructureState | null {
  const existing = refugePiles(state, refuge).find((p) => storedTotal(p) < 80);
  if (existing) return existing;
  const spot = freePileSpot(state, refuge);
  if (!spot) return null;
  const p = createStructure(state, 'pile', spot.x, spot.y, null);
  p.progress = 100;
  p.builtTick = state.tick;
  p.data.refugeStore = 1;
  p.data.plannedTick = state.tick;
  return p;
}

interface Stop {
  structure: StructureState | null;
  x: number;
  y: number;
}

function refugeStop(state: WorldState, settlement: SettlementState, refuge: RefugeInfo): Stop {
  const finished = finishedRefugeStorage(state, settlement, refuge).filter((s) => storedTotal(s) < REFUGE_STORE);
  // The house is on high ground; the ship at home: both keep the food dry.
  const house = finished.find((s) => isGreatHouse(s));
  if (house) return { structure: house, x: house.x, y: house.y };
  const ship = finished.find((s) => isGreatShip(s));
  if (ship) return { structure: ship, x: ship.x, y: ship.y };
  const pile = ensureRefugePile(state, refuge);
  return pile ? { structure: pile, x: pile.x, y: pile.y } : { structure: null, x: refuge.x, y: refuge.y };
}

function villageStoreFor(state: WorldState, settlement: SettlementState, h: Human, radius: number): StructureState | null {
  let best: StructureState | null = null;
  let bestD = Infinity;
  for (const s of state.structures) {
    if (s.builtTick === null || (s.kind !== 'granary' && s.kind !== 'pile')) continue;
    if (isRefugeStore(state, s)) continue;
    if (!bestStoredFood(s)) continue;
    if (Math.max(Math.abs(s.x - settlement.x), Math.abs(s.y - settlement.y)) > 14) continue;
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d > radius) continue;
    if (d < bestD || (d === bestD && best !== null && s.id < best.id)) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function carriedFoodQty(h: Human): number {
  let n = 0;
  for (const slot of h.inventory) if (slot.qty > 0 && isFoodItem(slot.item)) n += slot.qty;
  return n;
}

function withdrawFood(state: WorldState, h: Human, store: StructureState, want: number): number {
  let moved = 0;
  while (moved < want) {
    const item = bestStoredFood(store);
    if (!item) break;
    if (!removeFromStorage(store, item, 1)) break;
    addItemForce(state, h, item, 1);
    moved++;
  }
  if (moved > 0) emit(state, 'food.withdrawn', { humanId: h.id, structureId: store.id, item: bestStoredFood(store) ?? 'roots', qty: moved });
  return moved;
}

function nearStop(state: WorldState, h: Human, stop: Stop): boolean {
  return Math.max(Math.abs(h.x - stop.x), Math.abs(h.y - stop.y)) <= 1;
}

/** The end of a carrying walk: food goes into the ship, the house or a pile at the refuge. */
export function unloadCarryUp(state: WorldState, h: Human): boolean {
  if (!state.flood || !isCarrier(state, h)) return false;
  const village = villageOf(state, h);
  if (!village) return false;
  const refuge = refugeOf(state, village.settlement);
  if (!refuge) return false;
  const atRefuge = Math.max(Math.abs(h.x - refuge.x), Math.abs(h.y - refuge.y)) <= 2;
  const storage = [...finishedRefugeStorage(state, village.settlement, refuge), ...refugePiles(state, refuge)].filter(
    (s) => Math.max(Math.abs(h.x - s.x), Math.abs(h.y - s.y)) <= 2,
  );
  if (!atRefuge && storage.length === 0) return false;
  // A MOVE can be an unrelated walk, or someone else can finish stocking
  // while a carrier is on the way. Check the same target on arrival.
  const remaining = foodStillNeeded(state, village, refuge);
  if (remaining <= 0) return false;
  let total = 0;
  for (const slot of [...h.inventory]) {
    if (slot.qty <= 0 || !isFoodItem(slot.item)) continue;
    let qty = Math.min(slot.qty, remaining - total);
    while (qty > 0) {
      let target = storage.find((s) => storedTotal(s) < REFUGE_STORE);
      if (!target && atRefuge) {
        const pile = ensureRefugePile(state, refuge);
        if (pile) {
          storage.push(pile);
          target = pile;
        }
      }
      if (!target) break;
      const room = REFUGE_STORE - storedTotal(target);
      const moved = addToStorage(state, target, slot.item, Math.min(qty, room));
      if (moved <= 0) {
        storage.splice(storage.indexOf(target), 1);
        continue;
      }
      removeItem(h, slot.item as ItemKind, moved);
      qty -= moved;
      total += moved;
    }
  }
  if (total > 0) {
    const at = storage.find((s) => storedTotal(s) > 0) ?? storage[0] ?? null;
    emit(state, 'food.stored', { humanId: h.id, structureId: at?.id ?? null, qty: total });
    return true;
  }
  return false;
}

/** Called when a MOVE finishes: carriers unload at the end of the walk. */
export function arriveCarryUp(state: WorldState, h: Human): void {
  unloadCarryUp(state, h);
}

/**
 * C-REFUGE §3: gather or take up to ten units from a village store, walk to the
 * refuge, and put them down. Returns an action to start, or null when no carry
 * step is needed (the carrier may have just put food down, or has no way to).
 */
export function carryUpIntent(state: WorldState, h: Human): CarryIntent | null {
  const f = state.flood;
  if (!f || covered(state, h.x, h.y)) return null;
  const village = villageOf(state, h);
  if (!village) return null;
  const refuge = refugeOf(state, village.settlement);
  if (!refuge) return null;
  if (!isCarrier(state, h)) return null;
  const remaining = foodStillNeeded(state, village, refuge);
  if (remaining <= 0) return null;
  const stop = refugeStop(state, village.settlement, refuge);
  const carried = carriedFoodQty(h);
  const atStop = nearStop(state, h, stop) || Math.max(Math.abs(h.x - refuge.x), Math.abs(h.y - refuge.y)) <= 2;
  if (carried > 0 && atStop) {
    unloadCarryUp(state, h);
    return null;
  }
  if (carried > 0) {
    const tile = { kind: 'tile' as const, x: stop.x, y: stop.y };
    return { action: 'MOVE', target: tile };
  }
  // A village store has food: walk to it and take up to ten units.
  const store = villageStoreFor(state, village.settlement, h, 60);
  if (store) {
    if (Math.max(Math.abs(store.x - h.x), Math.abs(store.y - h.y)) <= 1) {
      const want = Math.min(10, remaining);
      withdrawFood(state, h, store, want);
      if (carriedFoodQty(h) > 0) {
        const tile = { kind: 'tile' as const, x: stop.x, y: stop.y };
        return { action: 'MOVE', target: tile };
      }
    } else {
      return { action: 'MOVE', target: { kind: 'tile', x: store.x, y: store.y } };
    }
  }
  // Otherwise gather or fish, then walk up.
  const wild = nearestReachableNode(state, h, FOOD_NODE_KINDS, 60);
  if (wild) return { action: 'FORAGE', target: { kind: 'node', id: wild.id } };
  if (h.knowledge.includes('FISHING')) {
    const fish = nearestReachableNode(state, h, ['fish'], 60);
    if (fish) return { action: 'FISH', target: { kind: 'node', id: fish.id } };
  }
  const field = state.structures
    .filter((s) => s.kind === 'field' && s.builtTick !== null && s.data.ripe === 1 && reachable(state, h, s.x, s.y))
    .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)) || a.id - b.id)[0];
  if (field) return { action: 'HARVEST', target: { kind: 'structure', id: field.id } };
  // No food source at hand: go back to the village for a look.
  const villageTile = { kind: 'tile' as const, x: village.settlement.x, y: village.settlement.y };
  if (Math.max(Math.abs(h.x - villageTile.x), Math.abs(h.y - villageTile.y)) > 2) return { action: 'MOVE', target: villageTile };
  return null;
}

/** Food carried in a person's basket, for reports and tests. */
export function carriedUnits(h: Human): number {
  return carriedFoodQty(h);
}
