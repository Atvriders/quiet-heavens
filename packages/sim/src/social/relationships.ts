import { humanById } from '../core/humansIndex.js';
import { TICKS_PER_DAY, type RelationshipView } from '@qh/contracts';
import type { WorldState, RegardState, TieState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { clamp100, round3 } from '../humans/model.js';
import { emit } from '../core/events.js';
import { tellOfWater } from '../flood/warned.js';
import { between, drawnTo, drift, fewness, hearts, naturesOf, warmed } from './liking.js';
import { forEachPairWithin } from './spatial.js';
import { wholeRegard, wholeTie } from '../core/shapes.js';

const PAIR_STRIDE = 10_000_000;
function pairKey(from: number, to: number): number {
  return from * PAIR_STRIDE + to;
}
function unorderedKey(a: number, b: number): number {
  return a < b ? pairKey(a, b) : pairKey(b, a);
}

/**
 * O(1) regard/tie lookup: the arrays stay the source of truth (and the
 * snapshot format), with a map cache keyed by the array identity so a replaced
 * or restored array simply rebuilds.
 */
interface RegardCache {
  arr: RegardState[];
  map: Map<number, RegardState>;
  byFrom: Map<number, RegardState[]>;
  byTo: Map<number, RegardState[]>;
}
const regardIndex = new WeakMap<WorldState, RegardCache>();
let lastRegardState: WorldState | undefined;
let lastRegardCache: RegardCache | undefined;
function regardCacheOf(state: WorldState): RegardCache {
  if (lastRegardState === state && lastRegardCache && lastRegardCache.arr === state.regards) return lastRegardCache;
  const hit = regardIndex.get(state);
  if (hit && hit.arr === state.regards) return hit;
  const map = new Map<number, RegardState>();
  const byFrom = new Map<number, RegardState[]>();
  const byTo = new Map<number, RegardState[]>();
  for (const r of state.regards) {
    map.set(pairKey(r.from, r.to), r);
    const arr = byFrom.get(r.from) ?? [];
    arr.push(r);
    byFrom.set(r.from, arr);
    const back = byTo.get(r.to) ?? [];
    back.push(r);
    byTo.set(r.to, back);
  }
  const cache: RegardCache = { arr: state.regards, map, byFrom, byTo };
  regardIndex.set(state, cache);
  lastRegardState = state;
  lastRegardCache = cache;
  return cache;
}

function addRegard(state: WorldState, cache: RegardCache, r: RegardState): void {
  state.regards.push(r);
  cache.map.set(pairKey(r.from, r.to), r);
  const arr = cache.byFrom.get(r.from) ?? [];
  arr.push(r);
  cache.byFrom.set(r.from, arr);
  const back = cache.byTo.get(r.to) ?? [];
  back.push(r);
  cache.byTo.set(r.to, back);
  if (arr.length <= 6) bumpRelationshipText(state, r.from);
  // Keep a built respect index valid in O(1); default new regards add respect 0
  // but change the count denominator.
  const hit = respectIndex.get(state);
  if (hit && hit.arr === state.regards) {
    if (r.to < hit.counts.length) {
      hit.sums[r.to] = hit.sums[r.to]! + r.respect;
      hit.counts[r.to] = hit.counts[r.to]! + 1;
      hit.len = state.regards.length;
    } else {
      respectIndex.delete(state);
    }
  }
}

function regardMapOf(state: WorldState): Map<number, RegardState> {
  return regardCacheOf(state).map;
}

/** All regards from one person (O(1) lookup into the cache). */
export function regardsFrom(state: WorldState, from: number): RegardState[] {
  return regardCacheOf(state).byFrom.get(from) ?? [];
}
export function regardsTo(state: WorldState, to: number): RegardState[] {
  return regardCacheOf(state).byTo.get(to) ?? [];
}

/** Adds a new regard through the cache so the indexes stay current. */
export function addRegardFor(state: WorldState, from: number, to: number): RegardState {
  return getRegard(state, from, to);
}

const tieIndex = new WeakMap<WorldState, { arr: TieState[]; map: Map<number, TieState>; adj: Map<number, TieState[]> }>();
let lastTieState: WorldState | undefined;
let lastTieCache: { arr: TieState[]; map: Map<number, TieState>; adj: Map<number, TieState[]> } | undefined;
function tieCacheOf(state: WorldState): { arr: TieState[]; map: Map<number, TieState>; adj: Map<number, TieState[]> } {
  if (lastTieState === state && lastTieCache && lastTieCache.arr === state.ties) return lastTieCache;
  const hit = tieIndex.get(state);
  if (hit && hit.arr === state.ties) return hit;
  const map = new Map<number, TieState>();
  const adj = new Map<number, TieState[]>();
  for (const t of state.ties) {
    map.set(pairKey(t.a, t.b), t);
    const aa = adj.get(t.a) ?? [];
    aa.push(t);
    adj.set(t.a, aa);
    const ab = adj.get(t.b) ?? [];
    ab.push(t);
    adj.set(t.b, ab);
  }
  const cache = { arr: state.ties, map, adj };
  tieIndex.set(state, cache);
  lastTieState = state;
  lastTieCache = cache;
  return cache;
}
function tieMapOf(state: WorldState): Map<number, TieState> {
  return tieCacheOf(state).map;
}
export function tieNeighbors(state: WorldState, id: number): TieState[] {
  return tieCacheOf(state).adj.get(id) ?? [];
}

const rivalIndex = new WeakMap<WorldState, { arr: TieState[]; by: Map<number, TieState[]> }>();
export function setBond(state: WorldState, tie: TieState, bond: TieState['bond']): void {
  if (tie.bond === 'rival' || bond === 'rival') rivalIndex.delete(state);
  (tie as { bond: TieState['bond'] }).bond = bond;
}
/** Whom somebody has fallen out with. People have a hundred acquaintances and seldom a rival, and they are asked at every decision. */
export function rivalsOf(state: WorldState, id: number): readonly TieState[] {
  let known = rivalIndex.get(state);
  if (known?.arr !== state.ties) {
    rivalIndex.set(state, (known = { arr: state.ties, by: new Map() }));
    for (const t of state.ties) if (t.bond === 'rival') for (const who of [t.a, t.b]) known.by.set(who, [...(known.by.get(who) ?? []), t]);
  }
  return known.by.get(id) ?? [];
}

const textVersions = new WeakMap<WorldState, Map<number, number>>();
export function relationshipTextVersion(state: WorldState, id: number): number {
  return textVersions.get(state)?.get(id) ?? 0;
}
export function bumpRelationshipText(state: WorldState, id?: number): void {
  let m = textVersions.get(state);
  if (!m) {
    m = new Map();
    textVersions.set(state, m);
  }
  if (id === undefined) m.clear();
  else m.set(id, (m.get(id) ?? 0) + 1);
}

export function getRegardRaw(state: WorldState, from: number, to: number): RegardState {
  const cache = regardCacheOf(state);
  const key = pairKey(from, to);
  let r = cache.map.get(key);
  if (!r) {
    r = wholeRegard({ from, to, affinity: 0, trust: 50, respect: 0 });
    addRegard(state, cache, r);
  }
  return r;
}
export function getRegard(state: WorldState, from: number, to: number): RegardState {
  const r = getRegardRaw(state, from, to);
  // A caller may assign r.respect directly after this public lookup (tests,
  // mind deltas); drop the derived mean so the next respectOf sees it. Hot
  // internal paths use getRegardRaw to avoid pointless rebuilds.
  respectIndex.delete(state);
  return r;
}

export function ensureTie(state: WorldState, a: number, b: number): TieState {
  const x = a < b ? a : b;
  const y = a < b ? b : a;
  const map = tieMapOf(state);
  const key = pairKey(x, y);
  let t = map.get(key);
  if (!t) {
    t = wholeTie({ a: x, b: y, familiarity: 0, bond: 'none' });
    state.ties.push(t);
    map.set(key, t);
    const cache = tieCacheOf(state);
    const ax = cache.adj.get(x) ?? [];
    ax.push(t);
    cache.adj.set(x, ax);
    const ay = cache.adj.get(y) ?? [];
    ay.push(t);
    cache.adj.set(y, ay);
  }
  return t;
}

/** Does a tie exist between a and b (no creation)? */
export function tieBetween(state: WorldState, a: number, b: number): TieState | undefined {
  return tieMapOf(state).get(unorderedKey(a, b));
}

/** Does a directed regard exist from a to b (no creation)? */
export function regardBetween(state: WorldState, from: number, to: number): RegardState | undefined {
  return regardMapOf(state).get(pairKey(from, to));
}

export function getTie(state: WorldState, a: number, b: number): TieState {
  return ensureTie(state, a, b);
}

/** respectOf(X) = mean of others' respect toward X. */
interface RespectCache {
  arr: RegardState[];
  len: number;
  sums: Float64Array;
  counts: Int32Array;
}
const respectIndex = new WeakMap<WorldState, RespectCache>();

/** Respect changes are rare (prophecies, mind relationship changes): drop the cache. */
export function invalidateRespect(state: WorldState): void {
  respectIndex.delete(state);
}

/** After a raw lookup's respect is changed in place, keep a valid respect cache true without a rebuild. */
export function adjustRespect(state: WorldState, r: RegardState, before: number): void {
  const hit = respectIndex.get(state);
  if (!hit || hit.arr !== state.regards || hit.len !== state.regards.length) return;
  if (r.to < 0 || r.to >= hit.counts.length) return;
  hit.sums[r.to] = (hit.sums[r.to] ?? 0) + (r.respect - before);
}

export function respectOf(state: WorldState, id: number): number {
  let hit = respectIndex.get(state);
  if (!hit || hit.arr !== state.regards || hit.len !== state.regards.length) {
    // P8.3: flat typed arrays indexed by human id make a rebuild a cheap linear
    // pass even when the cache is dropped several times per game hour.
    let maxId = 0;
    for (let i = 0; i < state.regards.length; i++) {
      const t = state.regards[i]!.to;
      if (t > maxId) maxId = t;
    }
    const sums = new Float64Array(maxId + 1);
    const counts = new Int32Array(maxId + 1);
    for (let i = 0; i < state.regards.length; i++) {
      const r = state.regards[i]!;
      sums[r.to] = (sums[r.to] ?? 0) + r.respect;
      counts[r.to] = (counts[r.to] ?? 0) + 1;
    }
    hit = { arr: state.regards, len: state.regards.length, sums, counts };
    respectIndex.set(state, hit);
  }
  if (id < 0 || id >= hit.counts.length) return 0;
  const n = hit.counts[id]!;
  if (n === 0) return 0;
  return round3(hit.sums[id]! / n);
}

/**
 * C-SOCIAL drift: familiarity grows with proximity, affinity decays 1%/day
 * apart. Bonds are created for people who come near; far pairs with no bond
 * have nothing to decay. Maps keep the walk fast on large populations.
 */
interface PairCombo {
  tie: TieState;
  ra: RegardState;
  rb: RegardState;
  /** C-LIKING: what draws a to b and b to a ... */
  toB: number;
  toA: number;
  /** ... worked out for this state of things, and worked out again as soon as any of it has changed */
  times: number;
  partnerA: number | null;
  partnerB: number | null;
  houseA: number | null;
  houseB: number | null;
}
interface ComboStore {
  ties: TieState[];
  regards: RegardState[];
  maxId: number;
  stride: number;
  table: Array<PairCombo | null> | null;
  map: Map<number, PairCombo>;
}
const comboCache = new WeakMap<WorldState, ComboStore>();
function comboStoreOf(state: WorldState): ComboStore {
  const maxId = state.counters.human ?? 0;
  let hit = comboCache.get(state);
  if (!hit || hit.ties !== state.ties || hit.regards !== state.regards || hit.maxId !== maxId) {
    const stride = maxId > 0 && maxId <= 2048 ? maxId + 1 : 0;
    hit = {
      ties: state.ties,
      regards: state.regards,
      maxId,
      stride,
      table: stride > 0 ? new Array<PairCombo | null>(stride * stride).fill(null) : null,
      map: new Map(),
    };
    comboCache.set(state, hit);
  }
  return hit;
}

export function socialHourly(state: WorldState): void {
  const living = state.humans.filter((h) => h.alive);
  const midnight = state.tick % TICKS_PER_DAY === 0;
  // Midnight: affinity decays 1%/day for pairs further than 3 tiles apart.
  if (midnight) {
    const byId = new Map<number, Human>();
    for (const h of living) byId.set(h.id, h);
    for (const r of state.regards) {
      const a = byId.get(r.from);
      const b = byId.get(r.to);
      if (!a || !b) continue;
      if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) > 3) {
        r.affinity = round3(r.affinity * 0.99);
      }
    }
  }
  // Proximity: familiarity +1, affinity towards what draws them together (C-LIKING), household social +0.5.
  const tieMap = tieMapOf(state);
  const rc = regardCacheOf(state);
  const rmap = rc.map;
  const store = comboStoreOf(state);
  const table = store.table;
  const stride = store.stride;
  const few = fewness(living.length);
  const times = naturesOf(state) * 32 + few;
  const update = (a: Human, b: Human) => {
    if (a.id > b.id) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    const lo = a.id;
    const hi = b.id;
    const cell = table ? lo * stride + hi : 0;
    let combo: PairCombo | undefined = table ? (table[cell] ?? undefined) : store.map.get(pairKey(lo, hi));
    if (!combo) {
      const tk = pairKey(lo, hi);
      // r7: through ensureTie, so that tieNeighbors knows it as well; up to 2.1.1 only a reloaded world did.
      const tie = tieMap.get(tk) ?? ensureTie(state, lo, hi);
      const ka = pairKey(a.id, b.id);
      let ra = rmap.get(ka);
      if (!ra) {
        ra = wholeRegard({ from: a.id, to: b.id, affinity: 0, trust: 50, respect: 0 });
        addRegard(state, rc, ra);
      }
      const kb = pairKey(b.id, a.id);
      let rb = rmap.get(kb);
      if (!rb) {
        rb = wholeRegard({ from: b.id, to: a.id, affinity: 0, trust: 50, respect: 0 });
        addRegard(state, rc, rb);
      }
      combo = { tie, ra, rb, toB: 0, toA: 0, times: -1, partnerA: null, partnerB: null, houseA: null, houseB: null };
      if (table) table[cell] = combo;
      else store.map.set(tk, combo);
    }
    // C-QUARREL §2: while a quarrel is open, being near each other warms nobody.
    const tie = combo.tie;
    if (tie.quarrel) return;
    if (
      combo.times !== times || combo.partnerA !== a.partnerId || combo.partnerB !== b.partnerId || combo.houseA !== a.householdId ||
      combo.houseB !== b.householdId
    ) {
      const both = between(a, b, few);
      combo.toB = drawnTo(a, b, both, hearts(state, lo, hi));
      combo.toA = drawnTo(b, a, both, hearts(state, hi, lo));
      combo.times = times;
      combo.partnerA = a.partnerId;
      combo.partnerB = b.partnerId;
      combo.houseA = a.householdId;
      combo.houseB = b.householdId;
    }
    const { toA, toB } = combo;
    const ra = combo.ra;
    const rb = combo.rb;
    if (tie.familiarity >= 100 && ra.affinity === toB && rb.affinity === toA) {
      if (a.householdId === null || a.householdId !== b.householdId || (a.needs.social >= 100 && b.needs.social >= 100)) return;
    }
    const fam = tie.familiarity;
    if (fam < 100) {
      const nf = fam + 1 > 100 ? 100 : fam + 1;
      tie.familiarity = Math.round(nf * 1000) / 1000;
    }
    if (ra.affinity !== toB) ra.affinity = round3(drift(ra.affinity, toB));
    if (rb.affinity !== toA) rb.affinity = round3(drift(rb.affinity, toA));
    if (a.householdId !== null && a.householdId === b.householdId) {
      a.needs.social = clamp100(a.needs.social + 0.5);
      b.needs.social = clamp100(b.needs.social + 0.5);
    }
  };
  forEachPairWithin(state, living, 3, update);
}

/** C-DAYS §6: an hour in each other's company. What they say is the CONVERSE scene's. */
export function keepCompany(state: WorldState, a: Human, b: Human): void {
  const tie = ensureTie(state, a.id, b.id);
  tie.familiarity = round3(Math.min(100, tie.familiarity + 2));
  const rivals = tie.bond === 'rival';
  for (const [one, other] of [[a, b], [b, a]] as const) {
    one.needs.social = clamp100(one.needs.social + 15);
    const regard = getRegardRaw(state, one.id, other.id);
    // R5.5: reconciliation is slow but real; ordinary company also builds trust.
    regard.affinity = round3(rivals ? Math.min(100, regard.affinity + 4) : warmed(state, one, other, regard.affinity, 2));
    regard.trust = round3(Math.min(100, regard.trust + (rivals ? 3 : 0.5)));
    regard.lastTalkTick = state.tick;
  }
  if (rivals) {
    const ra = getRegardRaw(state, a.id, b.id);
    const rb = getRegardRaw(state, b.id, a.id);
    if (ra.affinity >= 0 && rb.affinity >= 0 && ra.trust >= 30 && rb.trust >= 30) {
      setBond(state, tie, tie.familiarity >= 30 ? 'friend' : 'none');
      a.recentMoments = [...a.recentMoments, `You and ${b.name} have made peace.`].slice(-8);
      b.recentMoments = [...b.recentMoments, `You and ${a.name} have made peace.`].slice(-8);
      emit(state, 'relationship.reconciled', { a: a.id, b: b.id, affinity: Math.min(ra.affinity, rb.affinity) });
    }
  }
  tellOfWater(state, a, b);
  tellOfWater(state, b, a);
}

/** R5.5: is a rival of this person standing nearby? Cooperation is cooler when one is. */
export function hasRivalNear(state: WorldState, h: Human, radius = 3): boolean {
  for (const tie of rivalsOf(state, h.id)) {
    const o = humanById(state, tie.a === h.id ? tie.b : tie.a);
    if (o?.alive && Math.abs(o.x - h.x) <= radius && Math.abs(o.y - h.y) <= radius) return true;
  }
  return false;
}

export function trustBetween(state: WorldState, from: number, to: number): number {
  return getRegardRaw(state, from, to).trust;
}

/** Relationship rows for the inspector. */
export function relationshipsFor(state: WorldState, h: Human): RelationshipView[] {
  return state.humans
    .filter((o) => o.id !== h.id && (regardBetween(state, h.id, o.id) !== undefined || o.parents.includes(h.id) || h.parents.includes(o.id) || h.partnerId === o.id))
    .map((o) => {
      const ra = getRegardRaw(state, h.id, o.id);
      const rb = getRegardRaw(state, o.id, h.id);
      const tie = getTie(state, h.id, o.id);
      let kin: RelationshipView['kin'] = 'none';
      if (h.partnerId === o.id) kin = 'partner';
      else if (h.parents.includes(o.id)) kin = 'parent';
      else if (o.parents.includes(h.id)) kin = 'child';
      else if (h.parents.some((p) => p !== null && o.parents.includes(p))) kin = 'sibling';
      return {
        otherId: o.id,
        otherName: o.name,
        kin,
        bond: tie.bond,
        affinity: ra.affinity,
        trust: ra.trust,
        respect: ra.respect,
        familiarity: tie.familiarity,
        towardMe: { affinity: rb.affinity, trust: rb.trust, respect: rb.respect },
        ...(tie.quarrel ? { quarrel: { cause: tie.quarrel.cause, sinceTick: tie.quarrel.tick } } : {}),
        alive: o.alive,
        deathTick: o.deathTick,
        deathCause: o.deathCause,
      };
    });
}
