import { Rng, TICKS_PER_DAY, type ActionKind, type ItemKind, type QuarrelCause } from '@qh/contracts';
import { emit } from '../core/events.js';
import { humanById } from '../core/humansIndex.js';
import type { WorldState } from '../core/state.js';
import { addItemForce, foodUnits, NUTRITION, removeItem } from '../humans/items.js';
import { ageOf, type Human } from '../humans/model.js';
import { forEachPairWithin } from './spatial.js';
import { getRegardRaw, regardBetween, regardsFrom, setBond, tieBetween } from './relationships.js';

/**
 * C-QUARREL (round 7): people fall out for a reason, make up, and sometimes
 * remain rivals. Every random draw uses the social stream and every walk over
 * people or ties is in ascending id.
 */

const CHANCE: Readonly<Record<QuarrelCause, number>> = { food: 0.03, love: 0.2, work: 0.12, voice: 0.1 };
const LEFT_ALONE = new Set<ActionKind>(['SLEEP', 'FLEE', 'BURY', 'CARE', 'DEFEND', 'MOURN']);
const BUILDING = new Set<ActionKind>(['BUILD']);
const FOR_BUILDING = new Set<ActionKind>(['BUILD', 'REPAIR', 'GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY']);
const WORK = new Set<ActionKind>([
  'BUILD', 'REPAIR', 'GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY',
  'FORAGE', 'HUNT', 'FISH', 'HARVEST', 'PLANT', 'CRAFT', 'COOK', 'HERD', 'CARVE', 'TEACH', 'CARE', 'BURY', 'MAKE_FIRE', 'WRITE', 'TEND_FIRE',
]);
const FIVE_DAYS = 5 * TICKS_PER_DAY;
const TEN_DAYS = 10 * TICKS_PER_DAY;
const TWENTY_DAYS = 20 * TICKS_PER_DAY;
const THREE_DAYS = 3 * TICKS_PER_DAY;
const AN_HOUR = 6;
const NOON = 12 * 60;
const GRUDGE_TICKS = 12;

const dayOf = (tick: number): number => Math.floor((tick + 36) / TICKS_PER_DAY);
const round3 = (x: number): number => Math.round(x * 1000) / 1000;
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const healthy = (state: WorldState, h: Human): boolean => h.illUntilTick === null || h.illUntilTick <= state.tick;
const roll = (state: WorldState): number => {
  const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
  const v = rng.next();
  state.rng.social = rng.s;
  return v;
};
const did = (h: Human, from: number, acts: ReadonlySet<ActionKind>): boolean =>
  (h.diary?.days ?? []).some((d) => d.day >= from && d.deeds.some((x) => acts.has(x.act)));

/** Per-hour cache of whom each free person likes enough for jealousy. */
type FondCache = Map<number, readonly number[]>;
const NO_FOND: readonly number[] = [];
function fondOf(state: WorldState, x: Human, cache: FondCache): readonly number[] {
  if (cache.has(x.id)) return cache.get(x.id)!;
  const list: number[] = [];
  for (const r of regardsFrom(state, x.id)) {
    if (r.affinity < 25) continue;
    const z = humanById(state, r.to);
    if (!z?.alive || z.id === x.id || z.sex === x.sex || z.partnerId !== null || ageOf(z, state.tick) < 16 || !tieBetween(state, x.id, z.id)) continue;
    list.push(z.id);
  }
  const out = list.length ? list : NO_FOND;
  cache.set(x.id, out);
  return out;
}

/** What `x` could be angry with `y` about right now, or null. The first true cause counts. */
export function causeOf(state: WorldState, x: Human, y: Human, cache?: FondCache): QuarrelCause | null {
  if (x.needs.satiety < 50 && foodUnits(x) === 0 && foodUnits(y) >= 4) return 'food';
  if (x.partnerId !== null && x.partnerId !== y.id) {
    const own = tieBetween(state, x.id, x.partnerId);
    if (own?.pangTick !== undefined && own.pangOver === y.id && state.tick - own.pangTick < THREE_DAYS) return 'love';
  }
  if (x.partnerId === null && y.partnerId === null && x.sex === y.sex) {
    if (cache) {
      const xs = fondOf(state, x, cache);
      const ys = fondOf(state, y, cache);
      const [small, big] = xs.length <= ys.length ? [xs, ys] : [ys, xs];
      for (const z of small) if (big.includes(z) && z !== y.id && z !== x.id) return 'love';
    } else {
      for (const r of regardsFrom(state, x.id)) {
        if (r.affinity < 25) continue;
        const z = humanById(state, r.to);
        if (!z?.alive || z.id === y.id || z.id === x.id || z.sex === x.sex || z.partnerId !== null || ageOf(z, state.tick) < 16) continue;
        if (!tieBetween(state, x.id, z.id)) continue;
        if ((regardBetween(state, y.id, z.id)?.affinity ?? 0) >= 25) return 'love';
      }
    }
  }
  const minute = ((state.tick + 36) % TICKS_PER_DAY) * 10;
  const today = dayOf(state.tick);
  if (
    minute >= NOON && x.peopleId === y.peopleId && healthy(state, y) && y.needs.energy > 40 &&
    !(y.action && WORK.has(y.action.kind)) &&
    did(x, today - 1, BUILDING) && !did(y, today - 3, FOR_BUILDING) && !did(y, today, WORK)
  ) return 'work';
  const trust = [x.belief.trustInVoice, y.belief.trustInVoice];
  if (x.belief.heardVoice && Math.max(...trust) >= 0.7 && Math.min(...trust) <= 0.25) {
    const last = Math.max(
      regardBetween(state, x.id, y.id)?.lastTalkTick ?? -Infinity,
      regardBetween(state, y.id, x.id)?.lastTalkTick ?? -Infinity,
    );
    if (state.tick - last <= AN_HOUR) return 'voice';
  }
  return null;
}

interface HourFacts {
  today: number;
  minute: number;
  foodNo: Uint8Array;
  foodYes: Uint8Array;
  pangTo: Int32Array;
  /** bit 0: worked out; bit 1: built yesterday; bit 2: no building work in three days; bit 3: no work today */
  did: Uint8Array;
  fond: Array<readonly number[] | undefined>;
}

function didFactOf(h: Human, today: number): number {
  let built = false, forBuilding = false, worked = false;
  for (const d of h.diary?.days ?? []) {
    if (d.day < today - 3) continue;
    const buildDay = d.day >= today - 1;
    const todayPage = d.day >= today;
    const deeds = d.deeds;
    for (let i = 0; i < deeds.length; i++) {
      const act = deeds[i]!.act;
      if (!built && buildDay && act === 'BUILD') built = true;
      if (!forBuilding && FOR_BUILDING.has(act)) forBuilding = true;
      if (!worked && todayPage && WORK.has(act)) worked = true;
      if (built && forBuilding && worked) break;
    }
  }
  return 1 | (built ? 2 : 0) | (forBuilding ? 0 : 4) | (worked ? 0 : 8);
}

function factOf(f: HourFacts, state: WorldState, h: Human): number {
  let fact = f.did[h.id]!;
  if ((fact & 1) === 0) {
    fact = didFactOf(h, f.today);
    f.did[h.id] = fact;
  }
  return fact;
}

function fondOfMemo(state: WorldState, x: Human, memo: Array<readonly number[] | undefined>): readonly number[] {
  const hit = memo[x.id];
  if (hit !== undefined) return hit;
  const list: number[] = [];
  const rs = regardsFrom(state, x.id);
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i]!;
    if (r.affinity < 25) continue;
    const z = humanById(state, r.to);
    if (!z?.alive || z.id === x.id || z.sex === x.sex || z.partnerId !== null || ageOf(z, state.tick) < 16 || !tieBetween(state, x.id, z.id)) continue;
    list.push(z.id);
  }
  const out = list.length ? list : NO_FOND;
  memo[x.id] = out;
  return out;
}

function causeFast(state: WorldState, x: Human, y: Human, f: HourFacts): QuarrelCause | null {
  if (f.foodNo[x.id] && f.foodYes[y.id]) return 'food';
  if (x.partnerId !== null && x.partnerId !== y.id && f.pangTo[x.id] === y.id) return 'love';
  if (x.partnerId === null && y.partnerId === null && x.sex === y.sex) {
    const xs = fondOfMemo(state, x, f.fond);
    for (let i = 0; i < xs.length; i++) {
      const z = xs[i]!;
      if (z === y.id || z === x.id) continue;
      if ((regardBetween(state, y.id, z)?.affinity ?? 0) >= 25) return 'love';
    }
  }
  if (
    f.minute >= NOON && x.peopleId === y.peopleId && healthy(state, y) && y.needs.energy > 40 &&
    !(y.action && WORK.has(y.action.kind))
  ) {
    if ((factOf(f, state, x) & 2) !== 0 && (factOf(f, state, y) & 12) === 12) return 'work';
  }
  if (x.belief.heardVoice) {
    const trust = [x.belief.trustInVoice, y.belief.trustInVoice];
    if (Math.max(...trust) >= 0.7 && Math.min(...trust) <= 0.25) {
      const last = Math.max(
        regardBetween(state, x.id, y.id)?.lastTalkTick ?? -Infinity,
        regardBetween(state, y.id, x.id)?.lastTalkTick ?? -Infinity,
      );
      if (state.tick - last <= AN_HOUR) return 'voice';
    }
  }
  return null;
}

let qCap = 0;
let qFoodNo = new Uint8Array(0);
let qFoodYes = new Uint8Array(0);
let qPangTo = new Int32Array(0);
let qDid = new Uint8Array(0);
let qFond: Array<readonly number[] | undefined> = [];

/** Once an hour: who falls out now, with a grudge that sends them to say it. */
export function quarrelsHourly(state: WorldState): void {
  const now = state.tick;
  const today = dayOf(now);
  const minute = ((now + 36) % TICKS_PER_DAY) * 10;
  const calm = (h: Human): boolean => now - (h.quarrelTick ?? -Infinity) >= FIVE_DAYS;
  const grown = state.humans.filter((h) =>
    h.alive && ageOf(h, now) >= 16 && !(h.action && LEFT_ALONE.has(h.action.kind)) && !h.forcedAction && calm(h) &&
    state.quarrelDay?.[h.peopleId] !== today,
  );
  if (grown.length < 2) return;
  const size = (state.counters.human ?? 0) + 1;
  if (qCap < size) {
    qCap = Math.max(size, qCap * 2 + 64);
    qFoodNo = new Uint8Array(qCap);
    qFoodYes = new Uint8Array(qCap);
    qPangTo = new Int32Array(qCap);
    qDid = new Uint8Array(qCap);
    qFond = new Array(qCap);
  } else {
    qFoodNo.fill(0, 0, size);
    qFoodYes.fill(0, 0, size);
    qPangTo.fill(0, 0, size);
    qDid.fill(0, 0, size);
    qFond.fill(undefined, 0, size);
  }
  qPangTo.fill(-1, 0, size);
  let anyFoodNo = false;
  for (const h of grown) {
    if (h.needs.satiety < 50 && foodUnits(h) === 0) { qFoodNo[h.id] = 1; anyFoodNo = true; }
    if (h.partnerId !== null) {
      const own = tieBetween(state, h.id, h.partnerId);
      if (own?.pangTick !== undefined && now - own.pangTick < THREE_DAYS && own.pangOver !== undefined) qPangTo[h.id] = own.pangOver;
    }
  }
  if (anyFoodNo) {
    for (const h of grown) if (foodUnits(h) >= 4) qFoodYes[h.id] = 1;
  }
  const pairs: Array<[Human, Human, NonNullable<ReturnType<typeof tieBetween>>]> = [];
  forEachPairWithin(state, grown, 3, (a0, b0) => {
    const a = a0.id < b0.id ? a0 : b0;
    const b = a0.id < b0.id ? b0 : a0;
    const tie = tieBetween(state, a.id, b.id);
    if (tie && tie.familiarity >= 10) pairs.push([a, b, tie]);
  });
  pairs.sort((p, q) => p[0].id - q[0].id || p[1].id - q[1].id);
  const facts: HourFacts = { today, minute, foodNo: qFoodNo, foodYes: qFoodYes, pangTo: qPangTo, did: qDid, fond: qFond };
  for (const [a, b, tie] of pairs) {
    // Cheap to dear: the people's day, the five days of each, the ten days of the tie, then the cause.
    if (state.quarrelDay?.[a.peopleId] === today || state.quarrelDay?.[b.peopleId] === today) continue;
    if (!calm(a) || !calm(b)) continue;
    if (a.forcedAction || b.forcedAction) continue;
    if (tie.quarrel) continue;
    if (tie.quarrelTick !== undefined && now - tie.quarrelTick < TEN_DAYS) continue;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const cause = causeFast(state, x, y, facts);
      if (!cause) continue;
      const chance = CHANCE[cause] * (1.2 - x.traits.empathy) * (x.mood < 40 ? 2 : 1);
      if (roll(state) >= chance) continue;
      x.grudge = { id: y.id, cause, untilTick: now + GRUDGE_TICKS };
      x.forcedAction = 'ARGUE';
      x.forcedTarget = { kind: 'human', id: y.id };
      state.quarrelDay ??= {};
      state.quarrelDay[x.peopleId] = today;
      state.quarrelDay[y.peopleId] = today;
      break;
    }
  }
}

/** Once a day: the kinder one walks over to make up; after twenty days it simply ends, and may become a rivalry. */
export function quarrelsDaily(state: WorldState): void {
  const now = state.tick;
  const today = dayOf(now);
  for (const tie of state.ties) {
    if (!tie.quarrel) continue;
    const a = humanById(state, tie.a);
    const b = humanById(state, tie.b);
    if (!a?.alive || !b?.alive) {
      tie.quarrel = undefined;
      if (a && a.peaceWith === tie.b) a.peaceWith = undefined;
      if (b && b.peaceWith === tie.a) b.peaceWith = undefined;
      continue;
    }
    if (now - tie.quarrel.tick >= TWENTY_DAYS) {
      tie.quarrel = undefined;
      if (a.peaceWith === b.id) a.peaceWith = undefined;
      if (b.peaceWith === a.id) b.peaceWith = undefined;
      const ra = getRegardRaw(state, a.id, b.id);
      const rb = getRegardRaw(state, b.id, a.id);
      const least = Math.min(ra.affinity, rb.affinity);
      if (least <= -10 && tie.bond !== 'partner' && tie.bond !== 'rival') {
        setBond(state, tie, 'rival');
        emit(state, 'relationship.rivals', { a: a.id, b: b.id, affinity: least, trust: Math.min(ra.trust, rb.trust) });
      }
      continue;
    }
    // From the next morning on.
    if (today <= dayOf(tie.quarrel.tick)) continue;
    if (!healthy(state, a) || !healthy(state, b) || far(a, b) > 24) continue;
    const ra = getRegardRaw(state, a.id, b.id);
    const rb = getRegardRaw(state, b.id, a.id);
    const least = Math.min(ra.affinity, rb.affinity);
    const kinder = a.traits.empathy >= b.traits.empathy ? a : b;
    const other = kinder === a ? b : a;
    const close = tie.bond === 'friend' || tie.bond === 'partner' || a.householdId === b.householdId ||
      a.parents.includes(b.id) || b.parents.includes(a.id) || a.parents.some((p) => p !== null && b.parents.includes(p));
    const chance = (0.05 + 0.25 * Math.max(a.traits.empathy, b.traits.empathy) + (close ? 0.2 : 0)) * (least < 0 ? 0.3 : 1);
    if (roll(state) < chance) {
      kinder.peaceWith = other.id;
      kinder.forcedAction = 'TALK';
      kinder.forcedTarget = { kind: 'human', id: other.id };
    }
  }
}

/** Make peace between two people, give back what the quarrel took, and after food bring one unit to eat. */
export function makePeace(state: WorldState, a: Human, b: Human): void {
  const tie = tieBetween(state, a.id, b.id);
  if (!tie) return;
  if (!a.alive || !b.alive) {
    tie.quarrel = undefined;
    return;
  }
  const cause = tie.quarrel?.cause;
  const ra = getRegardRaw(state, a.id, b.id);
  const rb = getRegardRaw(state, b.id, a.id);
  ra.affinity = Math.min(100, round3(ra.affinity + 12));
  rb.affinity = Math.min(100, round3(rb.affinity + 12));
  ra.trust = Math.min(100, round3(ra.trust + 8));
  rb.trust = Math.min(100, round3(rb.trust + 8));
  tie.quarrel = undefined;
  if (a.grudge?.id === b.id) a.grudge = undefined;
  if (b.grudge?.id === a.id) b.grudge = undefined;
  if (a.peaceWith === b.id) a.peaceWith = undefined;
  if (b.peaceWith === a.id) b.peaceWith = undefined;
  emit(state, 'relationship.reconciled', { a: a.id, b: b.id, affinity: Math.min(ra.affinity, rb.affinity) });
  if (cause === 'food') {
    const slot = a.inventory.find((s) => !s.relic && s.qty > 0 && (NUTRITION[s.item as ItemKind] ?? 0) > 0);
    if (slot) {
      const item = slot.item as ItemKind;
      removeItem(a, item, 1);
      addItemForce(state, b, item, 1);
      emit(state, 'food.shared', { fromId: a.id, toId: b.id, item, qty: 1 });
    }
  }
}

/** A human id's tie, exported for tests and views that need the open quarrel without walking all ties. */
export function openQuarrel(state: WorldState, humanId: number, otherId: number): { cause: QuarrelCause; sinceTick: number } | undefined {
  const q = tieBetween(state, humanId, otherId)?.quarrel;
  return q ? { cause: q.cause, sinceTick: q.tick } : undefined;
}
