import type { ItemKind } from '@qh/contracts';
import type { HouseholdState, WorldState } from '../core/state.js';
import { ageOf, type Human } from '../humans/model.js';
import { addItemForce, removeItem } from '../humans/items.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { getRegardRaw } from '../social/relationships.js';

/** ext: r5 C-SOCIETY — goods people are willing to trade, and how much they keep back. */
export const TRADE_GOODS: readonly ItemKind[] = [
  'berries', 'fruit', 'grain', 'roots', 'meat', 'fish', 'eggs', 'milk',
  'wood', 'stone', 'flint', 'reeds', 'clay', 'pot', 'basket', 'stone_knife', 'axe', 'spear', 'cloak',
];
const FOOD: ReadonlySet<string> = new Set([
  'berries', 'fruit', 'grain', 'porridge', 'roots', 'meat', 'cooked_meat', 'fish', 'cooked_fish', 'eggs', 'milk',
]);
export const LOCAL_TRADE_RADIUS = 18;
export const CROSS_SETTLEMENT_TRADE_RADIUS = 30;
const MAX_LOCAL_TRADES = 8;
const MAX_CROSS_TRADES = 4;

function reserveFor(item: string): number {
  return FOOD.has(item) ? 14 : 5;
}

function livingMembers(state: WorldState, hh: HouseholdState): Human[] {
  return hh.memberIds
    .map((id) => state.humans.find((h) => h.id === id && h.alive))
    .filter((h): h is Human => h !== undefined);
}

function representative(state: WorldState, hh: HouseholdState): Human | null {
  const adults = livingMembers(state, hh).filter((h) => ageOf(h, state.tick) >= 16);
  const pool = adults.length > 0 ? adults : livingMembers(state, hh);
  return pool.sort((a, b) => b.skills.speaking - a.skills.speaking || a.id - b.id)[0] ?? null;
}

function stocksFor(state: WorldState, members: readonly Human[]): Map<ItemKind, number> {
  const stocks = new Map<ItemKind, number>();
  for (const h of members) {
    for (const slot of h.inventory) {
      if (!TRADE_GOODS.includes(slot.item as ItemKind) || slot.qty <= 0) continue;
      stocks.set(slot.item as ItemKind, (stocks.get(slot.item as ItemKind) ?? 0) + slot.qty);
    }
  }
  // Shared stores owned by the household (or standing at its home) count as its goods.
  const homes = members.map((h) => ({ x: h.homeX, y: h.homeY }));
  for (const s of state.structures) {
    if (s.builtTick === null || !s.storage || s.storage.length === 0) continue;
    const owned = s.ownerId !== null && members.some((h) => h.id === s.ownerId);
    const atHome = s.kind === 'granary' || s.kind === 'pile'
      ? homes.some((p) => Math.max(Math.abs(p.x - s.x), Math.abs(p.y - s.y)) <= 6)
      : false;
    if (!owned && !atHome) continue;
    for (const slot of s.storage) {
      if (!TRADE_GOODS.includes(slot.item as ItemKind) || slot.qty <= 0) continue;
      stocks.set(slot.item as ItemKind, (stocks.get(slot.item as ItemKind) ?? 0) + slot.qty);
    }
  }
  return stocks;
}

function transferOut(members: readonly Human[], item: ItemKind): boolean {
  for (const h of members) if (removeItem(h, item, 1)) return true;
  return false;
}

function transferIn(member: Human, item: ItemKind, state: WorldState): void {
  addItemForce(state, member, item, 1);
}

function refreshTradeSets(stocks: Map<ItemKind, number>): { surplus: ItemKind[]; short: ItemKind[] } {
  const surplus: ItemKind[] = [];
  const short: ItemKind[] = [];
  for (const item of TRADE_GOODS) {
    const qty = stocks.get(item) ?? 0;
    if (qty >= reserveFor(item) + 3) surplus.push(item);
    else if (qty <= Math.floor(reserveFor(item) / 2)) short.push(item);
  }
  return { surplus, short };
}

function bestPair(
  a: { surplus: ItemKind[]; short: ItemKind[] },
  b: { surplus: ItemKind[]; short: ItemKind[] },
): { giveA: ItemKind; giveB: ItemKind } | null {
  for (const giveA of a.surplus) {
    if (!b.short.includes(giveA)) continue;
    for (const giveB of b.surplus) {
      if (giveA === giveB || !a.short.includes(giveB)) continue;
      return { giveA, giveB };
    }
  }
  return null;
}

function rememberTrade(state: WorldState, a: Human, b: Human, giveA: ItemKind, giveB: ItemKind): void {
  const ra = getRegardRaw(state, a.id, b.id);
  const rb = getRegardRaw(state, b.id, a.id);
  ra.affinity = Math.min(100, ra.affinity + 1.5);
  ra.trust = Math.min(100, ra.trust + 1);
  rb.affinity = Math.min(100, rb.affinity + 1.5);
  rb.trust = Math.min(100, rb.trust + 1);
  emitMemoryWrite(state, a.id, {
    kind: 'conversation', text: `Traded ${giveA} to ${b.name} for ${giveB}.`, importance: 3, core: false,
    people: [b.id], tags: ['trade'],
  });
  emitMemoryWrite(state, b.id, {
    kind: 'conversation', text: `Traded ${giveB} to ${a.name} for ${giveA}.`, importance: 3, core: false,
    people: [a.id], tags: ['trade'],
  });
}

interface TradeHouse {
  hh: HouseholdState;
  rep: Human;
  members: Human[];
  stocks: Map<ItemKind, number>;
  surplus: ItemKind[];
  short: ItemKind[];
}

function housesOf(state: WorldState, peopleId?: number): TradeHouse[] {
  const out: TradeHouse[] = [];
  for (const hh of state.households) {
    if (peopleId !== undefined && hh.peopleId !== peopleId) continue;
    const members = livingMembers(state, hh);
    const rep = representative(state, hh);
    if (!rep || members.length === 0) continue;
    const stocks = stocksFor(state, members);
    const sets = refreshTradeSets(stocks);
    // A household with nothing to spare or nothing it lacks cannot trade today.
    if (sets.surplus.length === 0 || sets.short.length === 0) continue;
    out.push({ hh, rep, members, stocks, ...sets });
  }
  return out.sort((a, b) => a.hh.id - b.hh.id);
}

/** Local barter between neighbouring households of the same people. */
export function exchangeLocal(state: WorldState): number {
  let trades = 0;
  const traded = new Set<number>();
  const peopleIds = [...new Set(state.households.map((h) => h.peopleId))].sort((a, b) => a - b);
  for (const peopleId of peopleIds) {
    const houses = housesOf(state, peopleId);
    for (let i = 0; i < houses.length && trades < MAX_LOCAL_TRADES; i++) {
      const a = houses[i]!;
      if (traded.has(a.hh.id)) continue;
      for (let j = i + 1; j < houses.length && trades < MAX_LOCAL_TRADES; j++) {
        const b = houses[j]!;
        if (traded.has(b.hh.id)) continue;
        if (Math.max(Math.abs(a.rep.homeX - b.rep.homeX), Math.abs(a.rep.homeY - b.rep.homeY)) > LOCAL_TRADE_RADIUS) continue;
        // Hostile neighbours do not trade.
        const rab = state.regards.find((r) => r.from === a.rep.id && r.to === b.rep.id);
        if (rab && (rab.affinity <= -20 || rab.trust < 20)) continue;
        const pair = bestPair(a, b);
        if (!pair) continue;
        if (!transferOut(a.members, pair.giveA)) continue;
        if (!transferOut(b.members, pair.giveB)) {
          transferIn(a.rep, pair.giveA, state); // restore A on failed exchange
          continue;
        }
        transferIn(b.rep, pair.giveA, state);
        transferIn(a.rep, pair.giveB, state);
        a.stocks.set(pair.giveA, (a.stocks.get(pair.giveA) ?? 0) - 1);
        b.stocks.set(pair.giveA, (b.stocks.get(pair.giveA) ?? 0) + 1);
        b.stocks.set(pair.giveB, (b.stocks.get(pair.giveB) ?? 0) - 1);
        a.stocks.set(pair.giveB, (a.stocks.get(pair.giveB) ?? 0) + 1);
        Object.assign(a, refreshTradeSets(a.stocks));
        Object.assign(b, refreshTradeSets(b.stocks));
        traded.add(a.hh.id);
        traded.add(b.hh.id);
        emit(state, 'trade.exchange', {
          fromHouseholdId: a.hh.id, toHouseholdId: b.hh.id, fromItem: pair.giveA, toItem: pair.giveB,
          fromQty: 1, toQty: 1, peopleA: a.hh.peopleId, peopleB: b.hh.peopleId,
          x: Math.floor((a.rep.homeX + b.rep.homeX) / 2), y: Math.floor((a.rep.homeY + b.rep.homeY) / 2),
        });
        rememberTrade(state, a.rep, b.rep, pair.giveA, pair.giveB);
        trades += 1;
        break;
      }
    }
  }
  return trades;
}

function settlementRepresentative(state: WorldState, settlementId: number): { rep: Human; members: Human[] } | null {
  const st = state.settlements.find((s) => s.id === settlementId);
  if (!st) return null;
  const members = state.humans.filter(
    (h) => h.alive && h.peopleId === st.peopleId && Math.max(Math.abs(h.homeX - st.x), Math.abs(h.homeY - st.y)) <= 12,
  );
  const adults = members.filter((h) => ageOf(h, state.tick) >= 16);
  const rep = (adults.length > 0 ? adults : members).sort((a, b) => b.skills.speaking - a.skills.speaking || a.id - b.id)[0] ?? null;
  return rep ? { rep, members } : null;
}

function activeDispute(state: WorldState, a: number, b: number): boolean {
  const low = Math.min(a, b), high = Math.max(a, b);
  return (state.territorialDisputes ?? []).some(
    (d) => d.resolvedTick === null && Math.min(d.aPeopleId, d.bPeopleId) === low && Math.max(d.aPeopleId, d.bPeopleId) === high,
  );
}

function recordTradeLink(state: WorldState, aSettlementId: number, bSettlementId: number, aPeopleId: number, bPeopleId: number): void {
  const links = (state.tradeLinks ??= []);
  const low = Math.min(aSettlementId, bSettlementId), high = Math.max(aSettlementId, bSettlementId);
  const found = links.find((l) => Math.min(l.aSettlementId, l.bSettlementId) === low && Math.max(l.aSettlementId, l.bSettlementId) === high);
  if (found) {
    found.lastTick = state.tick;
    found.exchanges += 1;
    return;
  }
  links.push({
    id: links.length + 1, aSettlementId, bSettlementId, aPeopleId, bPeopleId,
    firstTick: state.tick, lastTick: state.tick, exchanges: 1,
  });
}

/** Trade between settlements of different peoples within reach, unless they are in a territorial dispute. */
export function exchangeCrossSettlement(state: WorldState): number {
  let trades = 0;
  const settlements = [...state.settlements].sort((a, b) => a.id - b.id);
  for (let i = 0; i < settlements.length && trades < MAX_CROSS_TRADES; i++) {
    const sa = settlements[i]!;
    const a = settlementRepresentative(state, sa.id);
    if (!a) continue;
    for (let j = i + 1; j < settlements.length && trades < MAX_CROSS_TRADES; j++) {
      const sb = settlements[j]!;
      if (sa.peopleId === sb.peopleId) continue;
      if (Math.max(Math.abs(sa.x - sb.x), Math.abs(sa.y - sb.y)) > CROSS_SETTLEMENT_TRADE_RADIUS) continue;
      if (activeDispute(state, sa.peopleId, sb.peopleId)) continue;
      const b = settlementRepresentative(state, sb.id);
      if (!b) continue;
      const stocksA = stocksFor(state, a.members);
      const stocksB = stocksFor(state, b.members);
      const setsA = refreshTradeSets(stocksA);
      const setsB = refreshTradeSets(stocksB);
      if (setsA.surplus.length === 0 || setsA.short.length === 0 || setsB.surplus.length === 0 || setsB.short.length === 0) continue;
      const pair = bestPair(setsA, setsB);
      if (!pair) continue;
      if (!transferOut(a.members, pair.giveA)) continue;
      if (!transferOut(b.members, pair.giveB)) {
        transferIn(a.rep, pair.giveA, state);
        continue;
      }
      transferIn(b.rep, pair.giveA, state);
      transferIn(a.rep, pair.giveB, state);
      const hhA = a.rep.householdId ?? 0;
      const hhB = b.rep.householdId ?? 0;
      emit(state, 'trade.exchange', {
        fromHouseholdId: hhA, toHouseholdId: hhB, fromItem: pair.giveA, toItem: pair.giveB,
        fromQty: 1, toQty: 1, peopleA: sa.peopleId, peopleB: sb.peopleId,
        x: Math.floor((sa.x + sb.x) / 2), y: Math.floor((sa.y + sb.y) / 2),
        crossSettlement: true, crossPeople: true,
      });
      recordTradeLink(state, sa.id, sb.id, sa.peopleId, sb.peopleId);
      rememberTrade(state, a.rep, b.rep, pair.giveA, pair.giveB);
      trades += 1;
    }
  }
  return trades;
}

/** Daily exchange: conditional on real surplus, proximity, trust/peace; no trade happens without goods. */
export function exchangeDaily(state: WorldState): number {
  return exchangeLocal(state) + exchangeCrossSettlement(state);
}
