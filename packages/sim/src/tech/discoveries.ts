import type { Discovery } from '@qh/contracts';
import { DISCOVERIES, Rng, TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human } from '../humans/model.js';
import { round3 } from '../humans/model.js';
import { firstHumanWithin } from '../social/spatial.js';
import { getRegardRaw, tieBetween } from '../social/relationships.js';
import { humanById } from '../core/humansIndex.js';
import { minuteOfDay } from '../humans/days.js';
import { teachingBonus } from '../build/effects.js';

export type TriggerKind =
  | 'flint'
  | 'stone'
  | 'night'
  | 'cook'
  | 'eat_raw'
  | 'hunt_fail'
  | 'drink'
  | 'reeds'
  | 'spring'
  | 'lean_to'
  | 'clay'
  | 'goat_days'
  | 'idle'
  | 'blocked_by_river'
  | 'storage'
  | 'care_sick'
  | 'sky'
  | 'idle_office'
  | 'winter'
  | 'devotees'
  | 'bury_respected';

export interface DiscoveryDef {
  discovery: Discovery;
  prereqs: Discovery[];
  requireAny?: boolean;
  trigger: TriggerKind;
  chance: number;
  /** which trait scales the chance: chance × (0.5 + trait) */
  trait: 'curiosity' | 'diligence' | 'pride' | null;
  note?: string;
}

export const DISCOVERY_DEFS: DiscoveryDef[] = [
  { discovery: 'FIRE', prereqs: [], trigger: 'flint', chance: 0.004, trait: 'curiosity' },
  { discovery: 'SHELTER', prereqs: [], trigger: 'night', chance: 0.04, trait: 'diligence' },
  { discovery: 'COOKING', prereqs: ['FIRE'], trigger: 'eat_raw', chance: 0.15, trait: 'curiosity' },
  { discovery: 'STONE_TOOLS', prereqs: [], trigger: 'flint', chance: 0.01, trait: 'curiosity' },
  { discovery: 'SPEAR', prereqs: ['STONE_TOOLS'], trigger: 'hunt_fail', chance: 0.05, trait: 'curiosity' },
  { discovery: 'FISHING', prereqs: [], trigger: 'drink', chance: 0.01, trait: 'curiosity' },
  { discovery: 'BASKETRY', prereqs: [], trigger: 'reeds', chance: 0.03, trait: 'curiosity' },
  { discovery: 'FARMING', prereqs: [], trigger: 'spring', chance: 0.02, trait: 'curiosity' },
  { discovery: 'HUT', prereqs: ['SHELTER', 'STONE_TOOLS'], trigger: 'lean_to', chance: 0.05, trait: 'curiosity' },
  { discovery: 'POTTERY', prereqs: ['FIRE'], trigger: 'clay', chance: 0.05, trait: 'curiosity' },
  { discovery: 'DOMESTICATION', prereqs: ['FARMING'], trigger: 'goat_days', chance: 0.02, trait: 'curiosity' },
  { discovery: 'CARVING', prereqs: ['STONE_TOOLS'], trigger: 'idle', chance: 0.01, trait: 'pride' },
  { discovery: 'RAFT', prereqs: ['STONE_TOOLS', 'BASKETRY'], requireAny: true, trigger: 'blocked_by_river', chance: 0.05, trait: 'curiosity' },
  { discovery: 'COUNTING', prereqs: [], trigger: 'storage', chance: 0.01, trait: 'curiosity' },
  { discovery: 'MEDICINE', prereqs: [], trigger: 'care_sick', chance: 0.03, trait: 'curiosity' },
  { discovery: 'ASTRONOMY', prereqs: ['FARMING', 'COUNTING'], trigger: 'sky', chance: 0.05, trait: 'curiosity' },
  { discovery: 'WRITING', prereqs: ['COUNTING'], trigger: 'idle_office', chance: 0.02, trait: 'curiosity' },
  { discovery: 'WEAVING', prereqs: ['BASKETRY'], trigger: 'winter', chance: 0.02, trait: 'curiosity' },
  { discovery: 'MASONRY', prereqs: ['CARVING'], trigger: 'devotees', chance: 0.02, trait: 'curiosity' },
  { discovery: 'TOMBS', prereqs: ['CARVING'], trigger: 'bury_respected', chance: 0.3, trait: 'curiosity' },
];

export function meetsPrerequisites(def: DiscoveryDef, knowledge: readonly Discovery[]): boolean {
  return def.requireAny ? def.prereqs.some((d) => knowledge.includes(d)) : def.prereqs.every((d) => knowledge.includes(d));
}

export function defsFor(trigger: TriggerKind): DiscoveryDef[] {
  return DISCOVERY_DEFS.filter((d) => d.trigger === trigger);
}

export function knowsAll(h: Human): Discovery[] {
  return h.knowledge;
}

export function grant(state: WorldState, h: Human, d: Discovery): boolean {
  if (h.knowledge.includes(d)) return false;
  h.knowledge.push(d);
  collective.get(state)?.clear();
  emit(state, 'human.discovered', { humanId: h.id, discovery: d, first: !state.humans.some((o) => o.alive && o.id !== h.id && o.knowledge.includes(d)) });
  return true;
}

/** The trigger every discovery's test situation uses (C-TECH). */
export function situationFor(trigger: TriggerKind): string {
  const map: Record<TriggerKind, string> = {
    flint: 'gather flint or craft with flint',
    stone: 'gather stone',
    night: 'a night outdoors with warmth < 40 or rain',
    cook: 'cook at a fire',
    eat_raw: 'eat raw meat or fish beside a fire',
    hunt_fail: 'a failed hunt',
    drink: 'drink or sit by water with fish',
    reeds: 'gather reeds',
    spring: 'a spring day in a settled household',
    lean_to: 'complete a lean-to while settled',
    clay: 'gather clay within 3 tiles of a fire',
    goat_days: 'goats near the settlement',
    idle: 'idle with stone or wood',
    blocked_by_river: 'a path blocked by the river while carrying wood',
    storage: 'manage 20 stored items',
    care_sick: 'care for the sick',
    sky: 'observe the sky on a night after 10 nights',
    idle_office: 'idle in office with a story',
    winter: 'a winter day with warmth < 30 and reeds',
    devotees: 'ten devotees of one deity',
    bury_respected: 'bury a person of mean respect >= 70',
  };
  return map[trigger];
}

export interface DiscoverContext {
  /** optional multiplier from mind ideas */
  idea?: Discovery;
  /** fixed extra days of idea boost */
  ideaDays?: number;
}

/**
 * Roll every discovery that this trigger can produce.
 * Chance is multiplied by (0.5 + trait) unless the def's trait is null.
 */
const DEFS_BY_TRIGGER = new Map<TriggerKind, typeof DISCOVERY_DEFS[number][]>();
for (const def of DISCOVERY_DEFS) {
  const list = DEFS_BY_TRIGGER.get(def.trigger);
  if (list) list.push(def);
  else DEFS_BY_TRIGGER.set(def.trigger, [def]);
}
export function tryDiscover(state: WorldState, h: Human, trigger: TriggerKind, ctx: DiscoverContext): Discovery | null {
  const rng = new Rng([...state.rng.discovery!] as [number, number, number, number]);
  const multiplier = state.discoveryChanceMultiplier ?? 1;
  let found: Discovery | null = null;
  for (const def of DEFS_BY_TRIGGER.get(trigger) ?? []) {
    if (h.knowledge.includes(def.discovery)) continue;
    if (!meetsPrerequisites(def, h.knowledge)) continue;
    let p = def.chance * (def.trait ? 0.5 + h.traits[def.trait] : 1);
    if (ctx.idea === def.discovery) p *= 5;
    p *= multiplier;
    if (rng.next() < p) {
      grant(state, h, def.discovery);
      found = def.discovery;
    }
  }
  state.rng.discovery = rng.s;
  void round3;
  return found;
}

// Share a union only while assembling the current batch of mind requests.
// Outside the batch, direct queries always reflect the living people now.
const collective = new WeakMap<WorldState, Map<number | undefined, Discovery[]>>();

export function withGroupKnowledge(state: WorldState, work: () => void): void {
  collective.set(state, new Map());
  try {
    work();
  } finally {
    collective.delete(state);
  }
}

export function groupKnowledge(state: WorldState, peopleId?: number): Discovery[] {
  const cache = collective.get(state);
  const known = cache?.get(peopleId);
  if (known) return known.slice();
  const set = new Set<Discovery>();
  for (const h of state.humans) {
    if (!h.alive || (peopleId !== undefined && h.peopleId !== peopleId)) continue;
    for (const d of h.knowledge) set.add(d);
    if (set.size === DISCOVERIES.length) break;
  }
  const result=[...set];
  cache?.set(peopleId, result);
  return result.slice();
}

/** Teaching: p = 0.5 + 0.3·curiosity of the one who learns (+0.2 parent → child) (C-ACTIONS). */
export function teachChance(teacher: Human, student: Human): number {
  const parent = student.parents.includes(teacher.id);
  return 0.5 + 0.3 * student.traits.curiosity + (parent ? 0.2 : 0);
}

export function tryTeach(state: WorldState, teacher: Human, student: Human): Discovery | null {
  const missing = teacher.knowledge.filter((d) => !student.knowledge.includes(d));
  if (missing.length === 0) return null;
  const rng = new Rng([...state.rng.discovery!] as [number, number, number, number]);
  const target = missing[Math.floor(rng.next() * missing.length)]!;
  // C-CONSTRUCTION: a stele, tablet, shrine or temple nearby helps the lesson.
  let p = teachChance(teacher, student) + teachingBonus(state, teacher);
  // C-FAMILY: a rival or distrusted teacher is not easily believed.
  const trustToTeacher = getRegardRaw(state, student.id, teacher.id).trust;
  const tie = tieBetween(state, teacher.id, student.id);
  if (trustToTeacher < 35 || tie?.bond === 'rival') p *= 0.35;
  const roll = rng.next();
  state.rng.discovery = rng.s;
  if (roll >= p) return null;
  grant(state, student, target);
  (student.discoveryTeachers ??= {})[target] = { teacherId: teacher.id, tick: state.tick };
  teacher.skills.speaking = Math.min(100, teacher.skills.speaking + 0.5);
  emit(state, 'human.taught', { from: teacher.id, to: student.id, discovery: target });
  return target;
}

// At most twenty discoveries. Use one mask per person for the hourly
// comparison, retaining the original order for a successful transfer.
const bits = new Map(DISCOVERIES.map((d, i) => [d, 1 << i]));
const masks = new WeakMap<Human, { tick: number; length: number; bits: number }>();
function mask(h: Human, tick: number): number {
  const cache = masks.get(h);
  if (cache && cache.tick === tick && cache.length === h.knowledge.length) return cache.bits;
  let value = 0;
  for (const d of h.knowledge) value |= bits.get(d) ?? 0;
  masks.set(h, { tick, length: h.knowledge.length, bits: value });
  return value;
}

/** Observation: watching a knowledgeable person act within 3 tiles transfers at p 0.02/hour. */
export function observeHourly(state: WorldState, watcher: Human): Discovery | null {
  if (watcher.action === null) return null;
  const missingMask=~mask(watcher,state.tick);
  const teacher = firstHumanWithin(
    state,
    watcher,
    3,
    (o) => o.action !== null && (mask(o,state.tick) & missingMask)!==0,
  );
  if (!teacher) return null;
  const rng = new Rng([...state.rng.discovery!] as [number, number, number, number]);
  const roll = rng.next();
  state.rng.discovery = rng.s;
  if (roll >= 0.02) return null;
  const missing = teacher.knowledge.filter((d) => !watcher.knowledge.includes(d));
  const d = missing[Math.floor(roll / 0.02 * missing.length)] ?? missing[0]!;
  grant(state, watcher, d);
  (watcher.discoveryTeachers ??= {})[d] = { teacherId: teacher.id, tick: state.tick };
  return d;
}

/** Skill gain: +0.01·(1 − skill) per successful use. */
export function gainSkill(h: Human, skill: keyof Human['skills']): void {
  h.skills[skill] = round3(h.skills[skill] + 0.01 * (1 - h.skills[skill] / 100) * 100 * 0.01);
}

/** What a household has put by: all that its members carry, since there is no storehouse yet. */
function storesOf(state: WorldState, h: Human): number {
  const members = (h.householdId === null ? undefined : state.households.find((x) => x.id === h.householdId))?.memberIds ?? [h.id];
  let stored = 0;
  for (const id of members) {
    const m = id === h.id ? h : humanById(state, id);
    if (m?.alive) {
      const inv = m.inventory;
      for (let k = 0; k < inv.length; k++) {
        stored += inv[k]!.qty;
        if (stored >= 20) return stored;
      }
    }
  }
  return stored;
}

/** Ten living people devoted to one of the same deities this person follows. */
export function deityWithTenDevotees(state: WorldState, h: Human): boolean {
  for (const d of h.belief.devotions) {
    if (d.devotion < 0.25) continue;
    let count = 0;
    for (const o of state.humans) {
      if (!o.alive) continue;
      if (o.belief.devotions.some((x) => x.deityId === d.deityId && x.devotion >= 0.25)) count++;
      if (count >= 10) return true;
    }
  }
  return false;
}

/** Daily triggers that have no action call site (spring, winter, storage...). */
export function dailyTriggers(state: WorldState, h: Human, season: 'spring' | 'summer' | 'autumn' | 'winter', goatsNear: boolean): void {
  if (season === 'spring') tryDiscover(state, h, 'spring', {});
  // C-TECH WEAVING: a cold winter day with reeds; a shelter still leaves hands cold in the open.
  if (season === 'winter' && h.needs.warmth < 60 && h.inventory.some((i) => i.item === 'reeds')) tryDiscover(state, h, 'winter', {});
  if (goatsNear) tryDiscover(state, h, 'goat_days', {});
  if (storesOf(state, h) >= 20) tryDiscover(state, h, 'storage', {});
  // C-TECH MASONRY: ten devotees of one deity.
  if (deityWithTenDevotees(state, h)) tryDiscover(state, h, 'devotees', {});
  // C-DAYS §9: idle is whoever sat about in the daytime; at midnight, when this is rolled, everybody is asleep.
  const idle = h.action === null || h.recentActions.some((a) => a.kind === 'SIT' && a.tick >= state.tick - TICKS_PER_DAY && minuteOfDay(a.tick) < 17 * 60);
  if (idle && (h.inventory.some((i) => i.item === 'stone' || i.item === 'wood'))) tryDiscover(state, h, 'idle', {});
  // C-TECH WRITING: holding a story of importance >= 8, idle with stone or clay
  // (the mind's `idea` gives the x5 boost). Any settled story-keeper can invent
  // it; messengers, priests and elders remain the usual first bearers.
  if (idle) {
    const holdsWeighty = state.stories.some((st) => st.importance >= 8 && st.versions.some((v) => v.holderId === h.id));
    const hasStoneOrClay = h.inventory.some((i) => i.qty > 0 && (i.item === 'stone' || i.item === 'clay'));
    if (holdsWeighty && hasStoneOrClay) tryDiscover(state, h, 'idle_office', {});
  }
}
