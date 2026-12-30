import { Rng, TICKS_PER_DAY, type ActionKind, type ItemKind, type QuarrelCause } from '@qh/contracts';
import { emit } from '../core/events.js';
import { humanById } from '../core/humansIndex.js';
import type { WorldState } from '../core/state.js';
import { addItemForce, foodUnits, NUTRITION, removeItem } from '../humans/items.js';
import { ageOf, type Human } from '../humans/model.js';
import { forEachPairWithin } from './spatial.js';
import { getRegardRaw, regardBetween, setBond, tieBetween, tieNeighbors } from './relationships.js';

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

/** What `x` could be angry with `y` about right now, or null. The first true cause counts. */
export function causeOf(state: WorldState, x: Human, y: Human): QuarrelCause | null {
  if (x.needs.satiety < 50 && foodUnits(x) === 0 && foodUnits(y) >= 4) return 'food';
  if (x.partnerId !== null && x.partnerId !== y.id) {
    const own = tieBetween(state, x.id, x.partnerId);
    if (own?.pangTick !== undefined && own.pangOver === y.id && state.tick - own.pangTick < THREE_DAYS) return 'love';
  }
  if (x.partnerId === null && y.partnerId === null && x.sex === y.sex) {
    for (const t of tieNeighbors(state, x.id)) {
      const z = humanById(state, t.a === x.id ? t.b : t.a);
      if (!z?.alive || z.id === y.id || z.id === x.id || z.sex === x.sex || z.partnerId !== null || ageOf(z, state.tick) < 16) continue;
      if ((regardBetween(state, x.id, z.id)?.affinity ?? 0) >= 25 && (regardBetween(state, y.id, z.id)?.affinity ?? 0) >= 25) return 'love';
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

/** Once an hour: who falls out now, with a grudge that sends them to say it. */
export function quarrelsHourly(state: WorldState): void {
  const now = state.tick;
  const today = dayOf(now);
  const calm = (h: Human): boolean => now - (h.quarrelTick ?? -Infinity) >= FIVE_DAYS;
  const grown = state.humans.filter((h) =>
    h.alive && ageOf(h, now) >= 16 && !(h.action && LEFT_ALONE.has(h.action.kind)) && !h.forcedAction && calm(h),
  );
  const pairs: Array<[Human, Human]> = [];
  forEachPairWithin(state, grown, 3, (a, b) => pairs.push(a.id < b.id ? [a, b] : [b, a]));
  pairs.sort((p, q) => p[0].id - q[0].id || p[1].id - q[1].id);
  for (const [a, b] of pairs) {
    // Cheap to dear: the people's day, the five days of each, the ten days of the tie, then the cause.
    if (state.quarrelDay?.[a.peopleId] === today || state.quarrelDay?.[b.peopleId] === today) continue;
    if (!calm(a) || !calm(b)) continue;
    if (a.forcedAction || b.forcedAction) continue;
    const tie = tieBetween(state, a.id, b.id);
    if (!tie || tie.familiarity < 10 || tie.quarrel) continue;
    if (tie.quarrelTick !== undefined && now - tie.quarrelTick < TEN_DAYS) continue;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const cause = causeOf(state, x, y);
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
