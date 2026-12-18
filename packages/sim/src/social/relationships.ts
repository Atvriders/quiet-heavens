import type { RelationshipView } from '@qh/contracts';
import type { WorldState, RegardState, TieState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { clamp100, round3 } from '../humans/model.js';
import { emit } from '../core/events.js';
import { lexOf } from '../lexicon/coin.js';
import { renderNative } from '../lexicon/render.js';

/**
 * O(1) regard/tie lookup: the arrays stay the source of truth (and the
 * snapshot format), with a map cache keyed by the array identity so a replaced
 * or restored array simply rebuilds.
 */
interface RegardCache {
  arr: RegardState[];
  map: Map<string, RegardState>;
  byFrom: Map<number, RegardState[]>;
}
const regardIndex = new WeakMap<WorldState, RegardCache>();
function regardCacheOf(state: WorldState): RegardCache {
  const hit = regardIndex.get(state);
  if (hit && hit.arr === state.regards) return hit;
  const map = new Map<string, RegardState>();
  const byFrom = new Map<number, RegardState[]>();
  for (const r of state.regards) {
    map.set(`${r.from}|${r.to}`, r);
    const arr = byFrom.get(r.from) ?? [];
    arr.push(r);
    byFrom.set(r.from, arr);
  }
  const cache: RegardCache = { arr: state.regards, map, byFrom };
  regardIndex.set(state, cache);
  return cache;
}

function addRegard(state: WorldState, cache: RegardCache, r: RegardState): void {
  state.regards.push(r);
  cache.map.set(`${r.from}|${r.to}`, r);
  const arr = cache.byFrom.get(r.from) ?? [];
  arr.push(r);
  cache.byFrom.set(r.from, arr);
}

function regardMapOf(state: WorldState): Map<string, RegardState> {
  return regardCacheOf(state).map;
}

/** All regards from one person (O(1) lookup into the cache). */
export function regardsFrom(state: WorldState, from: number): RegardState[] {
  return regardCacheOf(state).byFrom.get(from) ?? [];
}

/** Adds a new regard through the cache so the indexes stay current. */
export function addRegardFor(state: WorldState, from: number, to: number): RegardState {
  return getRegard(state, from, to);
}

const tieIndex = new WeakMap<WorldState, { arr: TieState[]; map: Map<string, TieState> }>();
function tieMapOf(state: WorldState): Map<string, TieState> {
  const hit = tieIndex.get(state);
  if (hit && hit.arr === state.ties) return hit.map;
  const map = new Map<string, TieState>();
  for (const t of state.ties) map.set(`${t.a}|${t.b}`, t);
  tieIndex.set(state, { arr: state.ties, map });
  return map;
}

export function getRegard(state: WorldState, from: number, to: number): RegardState {
  const cache = regardCacheOf(state);
  const key = `${from}|${to}`;
  let r = cache.map.get(key);
  if (!r) {
    r = { from, to, affinity: 0, trust: 50, respect: 0 };
    addRegard(state, cache, r);
  }
  // Callers mutate the returned record in place (respect, affinity...): treat
  // any mutable lookup as a potential change and drop the derived respect sum.
  respectIndex.delete(state);
  return r;
}

export function ensureTie(state: WorldState, a: number, b: number): TieState {
  const x = a < b ? a : b;
  const y = a < b ? b : a;
  const map = tieMapOf(state);
  const key = `${x}|${y}`;
  let t = map.get(key);
  if (!t) {
    t = { a: x, b: y, familiarity: 0, bond: 'none' };
    state.ties.push(t);
    map.set(key, t);
  }
  return t;
}

/** Does a tie exist between a and b (no creation)? */
export function tieBetween(state: WorldState, a: number, b: number): TieState | undefined {
  const x = a < b ? a : b;
  const y = a < b ? b : a;
  return tieMapOf(state).get(`${x}|${y}`);
}

/** Does a directed regard exist from a to b (no creation)? */
export function regardBetween(state: WorldState, from: number, to: number): RegardState | undefined {
  return regardMapOf(state).get(`${from}|${to}`);
}

export function getTie(state: WorldState, a: number, b: number): TieState {
  return ensureTie(state, a, b);
}

/** respectOf(X) = mean of others' respect toward X. */
const respectIndex = new WeakMap<WorldState, { arr: RegardState[]; len: number; sums: Map<number, number>; counts: Map<number, number> }>();

/** Respect changes are rare (prophecies, mind relationship changes): drop the cache. */
export function invalidateRespect(state: WorldState): void {
  respectIndex.delete(state);
}

export function respectOf(state: WorldState, id: number): number {
  let hit = respectIndex.get(state);
  if (!hit || hit.arr !== state.regards || hit.len !== state.regards.length) {
    const sums = new Map<number, number>();
    const counts = new Map<number, number>();
    for (const r of state.regards) {
      sums.set(r.to, (sums.get(r.to) ?? 0) + r.respect);
      counts.set(r.to, (counts.get(r.to) ?? 0) + 1);
    }
    hit = { arr: state.regards, len: state.regards.length, sums, counts };
    respectIndex.set(state, hit);
  }
  const n = hit.counts.get(id) ?? 0;
  if (n === 0) return 0;
  return round3((hit.sums.get(id) ?? 0) / n);
}

/**
 * C-SOCIAL drift: familiarity grows with proximity, affinity decays 1%/day
 * apart. Bonds are created for people who come near; far pairs with no bond
 * have nothing to decay. Maps keep the walk fast on large populations.
 */
export function socialHourly(state: WorldState): void {
  const living = state.humans.filter((h) => h.alive);
  const tieMap = tieMapOf(state);
  const regardCache = regardCacheOf(state);
  const regardMap = regardCache.map;
  const tieOf = (a: number, b: number): TieState => {
    const x = a < b ? a : b;
    const y = a < b ? b : a;
    const key = `${x}|${y}`;
    let t = tieMap.get(key);
    if (!t) {
      t = { a: x, b: y, familiarity: 0, bond: 'none' };
      state.ties.push(t);
      tieMap.set(key, t);
    }
    return t;
  };
  const regardOf = (from: number, to: number): RegardState => {
    const key = `${from}|${to}`;
    let r = regardMap.get(key);
    if (!r) {
      r = { from, to, affinity: 0, trust: 50, respect: 0 };
      addRegard(state, regardCache, r);
    }
    return r;
  };
  const midnight = state.tick % 144 === 0;
  for (const a of living)
    for (const b of living) {
      if (b.id <= a.id) continue;
      const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      if (d <= 3) {
        const tie = tieOf(a.id, b.id);
        tie.familiarity = round3(Math.min(100, tie.familiarity + 1));
        const ra = regardOf(a.id, b.id);
        const rb = regardOf(b.id, a.id);
        ra.affinity = round3(Math.min(100, ra.affinity + 0.5));
        rb.affinity = round3(Math.min(100, rb.affinity + 0.5));
        if (a.householdId !== null && a.householdId === b.householdId) {
          a.needs.social = clamp100(a.needs.social + 0.5);
          b.needs.social = clamp100(b.needs.social + 0.5);
        }
      } else if (midnight) {
        const x = a.id < b.id ? a.id : b.id;
        const y = a.id < b.id ? b.id : a.id;
        const ra = regardMap.get(`${a.id}|${b.id}`);
        const rb = regardMap.get(`${b.id}|${a.id}`);
        if (ra) ra.affinity = round3(ra.affinity * 0.99);
        if (rb) rb.affinity = round3(rb.affinity * 0.99);
        if (!tieMap.has(`${x}|${y}`)) continue;
      }
    }
}

export interface ConversationResult {
  spoke: boolean;
  social: number;
  familiarity: number;
}

/** Simplified Eco template conversation (C-SOCIAL): social +15, familiarity +2. */
export function tryConversation(state: WorldState, a: Human, b: Human): ConversationResult {
  const tie = ensureTie(state, a.id, b.id);
  const ra = getRegard(state, a.id, b.id);
  if (ra.lastTalkTick !== undefined && state.tick - ra.lastTalkTick < 3 * 144) {
    return { spoke: false, social: 0, familiarity: 0 };
  }
  ra.lastTalkTick = state.tick;
  getRegard(state, b.id, a.id).lastTalkTick = state.tick;
  tie.familiarity = round3(Math.min(100, tie.familiarity + 2));
  a.needs.social = clamp100(a.needs.social + 15);
  b.needs.social = clamp100(b.needs.social + 15);
  const ra2 = getRegard(state, a.id, b.id);
  const rb2 = getRegard(state, b.id, a.id);
  ra2.affinity = round3(Math.min(100, ra2.affinity + 2));
  rb2.affinity = round3(Math.min(100, rb2.affinity + 2));
  const english = `The river is high today, ${b.name}.`;
  emit(state, 'speech', {
    speakerId: a.id,
    toIds: [b.id],
    english,
    native: renderNative(english, lexOf(state, a), [a.name, b.name]),
  });
  return { spoke: true, social: 15, familiarity: 2 };
}

/** Relationship rows for the inspector. */
export function relationshipsFor(state: WorldState, h: Human): RelationshipView[] {
  return state.humans
    .filter((o) => o.id !== h.id && (state.regards.some((r) => r.from === h.id && r.to === o.id) || o.parents.includes(h.id) || h.parents.includes(o.id) || h.partnerId === o.id))
    .map((o) => {
      const ra = getRegard(state, h.id, o.id);
      const rb = getRegard(state, o.id, h.id);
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
      };
    });
}
