import { Rng, TICKS_PER_DAY, TICK_MINUTES, calendarAt } from '@qh/contracts';
import { WARMUP_START, weatherDay } from '../weather/table.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { canStart, startAction } from '../humans/actions.js';
import { getRegardRaw, getTie, ensureTie } from '../social/relationships.js';
import { ageOf } from '../humans/model.js';
import { listenersFor, versionOf } from '../story/stories.js';
import { maxDevotion, devotionTo } from '../religion/devotion.js';
import { ritualSiteFor } from '../religion/worship.js';
import { OFFERING_FOODS, offeringMultiplier } from '../religion/offerings.js';
import { ANCESTOR_RESPECT, tombFor } from '../religion/ancestors.js';
import { respectOf } from '../social/relationships.js';
import { isPriest } from '../religion/priests.js';
import { hasStoryToWrite } from '../writing/inscribe.js';
import { hasReadInscription } from '../writing/read.js';
import { canDefend, isKinOfTarget } from '../mob/defend.js';
import { PREACH_RADIUS } from '../ages/follow.js';
import { countItem } from '../humans/items.js';
import { hearthOf, minuteOfDay } from '../humans/days.js';
import { anyHumanWithin, firstHumanWithin } from '../social/spatial.js';
import { humanById } from '../core/humansIndex.js';
import { nearestWork } from './work.js';
import { takeAlong } from '../metrics/showing.js';
import { summitOf } from '../metrics/summit.js';

export interface ActionChoice {
  kind: import('@qh/contracts').ActionKind;
  target: import('../humans/model.js').TargetRef | null;
}

export interface HabitDef {
  id: string;
  /** [startMinute, endMinute) of the game day */
  window?: [number, number];
  /** several separate [startMinute, endMinute) windows (C-HABITS worship) */
  windows?: Array<[number, number]>;
  /** "per day" / "per window" habits roll once per period, not per check */
  oncePer?: 'day' | 'window';
  when: (state: WorldState, h: Human) => boolean;
  chance: (state: WorldState, h: Human) => number;
  act: (state: WorldState, h: Human) => ActionChoice | null;
}

export const HABITS: HabitDef[] = [];

export function registerHabit(def: HabitDef): void {
  const existing = HABITS.findIndex((h) => h.id === def.id);
  if (existing >= 0) HABITS[existing] = def;
  else HABITS.push(def);
}

export function registeredHabitIds(): string[] {
  return HABITS.map((h) => h.id);
}

/** The clock the player sees (C-DAYS §1). */
export const minuteOf = minuteOfDay;

function inWindow(minute: number, w: [number, number]): boolean {
  if (w[0] <= w[1]) return minute >= w[0] && minute < w[1];
  return minute >= w[0] || minute < w[1];
}

function litFireWithin(state: WorldState, h: Human, radius: number) {
  return state.structures.find(
    (s) => s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= radius,
  );
}

function anyWithin(state: WorldState, h: Human, radius: number, filter: (o: Human) => boolean = () => true): Human | null {
  return state.humans.find((o) => o.id !== h.id && o.alive && filter(o) && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= radius) ?? null;
}

const CLEAR_SKY = new Set(['clear', 'partly_cloudy']);

function skyToday(state: WorldState): string {
  const day = calendarAt(state.tick).dayIndex;
  // the table is indexed by dayIndex - WARMUP_START; a linear find would scan
  // tens of thousands of rows after a long era
  const row = state.weatherTable[day - WARMUP_START];
  return row?.sky ?? 'clear';
}

// --- evening tales ----------------------------------------------------------
// C-HABITS: 18:00-21:00, at a lit fire, with a listener within 3 tiles who lacks
// a story the teller holds (importance >= 6) or holds it at lower fidelity.
registerHabit({
  id: 'evening_tales',
  window: [18 * 60, 21 * 60],
  when: (state, h) =>
    litFireWithin(state, h, 2) !== undefined &&
    state.stories.some(
      (s) => s.importance >= 6 && versionOf(s, h.id) !== undefined && listenersFor(state, h, s, 3).length > 0,
    ),
  chance: () => 0.25,
  act: () => ({ kind: 'TELL_STORY', target: null }),
});


/** The holy place within ten tiles, to walk to (C-HABITS). */
function siteTile(state: WorldState, h: Human): ActionChoice['target'] {
  const site = ritualSiteFor(state, h, 10);
  return site ? { kind: 'tile', x: site.x, y: site.y } : null;
}

// --- worship (C-HABITS) -----------------------------------------------------
// devotion >= 0.3, a site within 10 tiles, 07:00-09:00 or 17:00-19:00; one roll
// per window at 0.5 * devotion.
registerHabit({
  id: 'worship',
  windows: [[7 * 60, 9 * 60], [17 * 60, 19 * 60]],
  oncePer: 'window',
  when: (state, h) => {
    const top = maxDevotion(h);
    return top !== null && top.devotion >= 0.3 && ritualSiteFor(state, h, 10) !== null;
  },
  chance: (_state, h) => 0.5 * (maxDevotion(h)?.devotion ?? 0),
  act: (state, h) => ({ kind: 'WORSHIP', target: siteTile(state, h) }),
});

// --- offering (C-HABITS) ----------------------------------------------------
// devotion >= 0.4 to a deity, holds food, that deity's site within 10 tiles.
registerHabit({
  id: 'offering',
  oncePer: 'day',
  when: (state, h) => {
    const top = maxDevotion(h);
    if (!top || top.devotion < 0.4) return false;
    if (!h.inventory.some((i) => i.qty > 0 && (OFFERING_FOODS as readonly string[]).includes(i.item))) return false;
    const site = ritualSiteFor(state, h, 10);
    return site !== null && site.deityId === top.deityId;
  },
  chance: (state, h) => {
    const top = maxDevotion(h);
    return top ? 0.1 * offeringMultiplier(state, h.id, top.deityId) : 0.1;
  },
  act: (state, h) => ({ kind: 'OFFER', target: siteTile(state, h) }),
});

// --- ancestor prayer (C-HABITS) ---------------------------------------------
// kin of an entombed person with respectOf >= 70, the tomb within 10 tiles.
const ancestorTombFor = (state: WorldState, h: Human) => {
  for (const id of [h.partnerId, ...h.parents, ...h.children]) {
    if (id === null || id === undefined) continue;
    const o = humanById(state, id);
    if (!o || o.alive) continue;
    if (respectOf(state, o.id) < ANCESTOR_RESPECT) continue;
    const tomb = tombFor(state, o.id);
    if (tomb !== null && Math.max(Math.abs(tomb.x - h.x), Math.abs(tomb.y - h.y)) <= 10) return tomb;
  }
  return null;
};
registerHabit({
  id: 'ancestor_prayer',
  oncePer: 'day',
  when: (state, h) => ancestorTombFor(state, h) !== null,
  chance: () => 0.1,
  act: (state, h) => {
    const tomb = ancestorTombFor(state, h);
    return tomb ? { kind: 'PRAY', target: { kind: 'structure', id: tomb.id } } : null;
  },
});

// --- night watch -----------------------------------------------------------
registerHabit({
  id: 'night_watch',
  window: [20 * 60 + 30, 20 * 60 + 40],
  oncePer: 'day',
  when: (state, h) =>
    h.traits.curiosity >= 0.4 &&
    h.needs.energy >= 40 &&
    CLEAR_SKY.has(skyToday(state)),
  chance: (state, h) => 0.3 * h.traits.curiosity + (h.knowledge.includes('ASTRONOMY') ? 0.3 : 0),
  act: () => ({ kind: 'OBSERVE_SKY', target: null }),
});

// --- cooking ---------------------------------------------------------------
registerHabit({
  id: 'cooking',
  window: [6 * 60, 20 * 60],
  when: (state, h) =>
    h.knowledge.includes('COOKING') &&
    h.needs.satiety < 80 &&
    (h.inventory.some((i) => i.item === 'meat' || i.item === 'fish')) &&
    litFireWithin(state, h, 6) !== undefined,
  chance: () => 0.6,
  act: (state, h) => {
    const fire = litFireWithin(state, h, 6);
    return fire ? { kind: 'COOK', target: { kind: 'structure', id: fire.id } } : null;
  },
});

// --- upkeep ----------------------------------------------------------------
registerHabit({
  id: 'upkeep',
  when: (state, h) =>
    state.structures.some((s) => s.builtTick !== null && s.condition < 50 && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 8),
  chance: (_state, h) => 0.3 * h.traits.diligence,
  act: (state, h) => {
    const s = nearestWork(state, h, (o) => o.builtTick !== null && o.condition > 0 && o.condition < 50 && Math.max(Math.abs(o.x-h.x),Math.abs(o.y-h.y)) <= 8, 'REPAIR');
    return s ? { kind: 'REPAIR', target: { kind: 'structure', id: s.id } } : null;
  },
});

// --- keeping the fire ------------------------------------------------------
registerHabit({
  id: 'keeping_fire',
  window: [18 * 60, 6 * 60],
  // C-SURVIVAL §7: your own hearth, not the first one in the world; and where there is none, light one.
  // C-DAYS §6: people who know fire sit round one from the first evening, not only once they are cold.
  when: (state, h) => {
    if (countItem(h, 'wood') < 1) return false;
    const pit = hearthOf(state, h);
    if (pit) return pit.litUntilTick === null || pit.litUntilTick - state.tick < 12;
    return (h.needs.warmth < 80 || hearthOf(state, h, 12) === undefined) && canStart(state, h, 'MAKE_FIRE', null);
  },
  chance: () => 0.8,
  act: (state, h) => {
    const pit = hearthOf(state, h);
    return pit
      ? { kind: 'TEND_FIRE', target: { kind: 'structure', id: pit.id } }
      : { kind: 'MAKE_FIRE', target: { kind: 'tile', x: h.homeX, y: h.homeY } };
  },
});

// --- grief -----------------------------------------------------------------
const deadKinOf = (state: WorldState, h: Human): Human | null => {
  for (const id of [h.partnerId, ...h.parents, ...h.children]) {
    if (id === null || id === undefined) continue;
    const o = humanById(state, id);
    if (o && !o.alive && o.deathTick !== null && state.tick - o.deathTick <= TICKS_PER_DAY) return o;
  }
  return null;
};
registerHabit({
  id: 'grief',
  when: (state, h) => deadKinOf(state, h) !== null,
  chance: () => 1,
  // C-HABITS: bury the body, and mourn once beside the grave.
  act: (state, h) => {
    const body = deadKinOf(state, h);
    if (!body) return null;
    const target = { kind: 'tile' as const, x: body.x, y: body.y };
    const buried = state.structures.some((s) => s.kind === 'grave' && s.data.bodyId === body.id);
    if (!buried && canStart(state, h, 'BURY', target)) return { kind: 'BURY', target };
    return h.recentActions.some((a) => a.kind === 'MOURN' && a.tick >= body.deathTick!) ? null : { kind: 'MOURN', target };
  },
});

// --- quarrel ---------------------------------------------------------------
registerHabit({
  id: 'quarrel',
  when: (state, h) =>
    h.mood < 40 && anyHumanWithin(state, h, 2, (o) => getRegardRaw(state, h.id, o.id).affinity < -20),
  chance: () => 0.05,
  act: (state, h) => {
    const other = firstHumanWithin(state, h, 2, (o) => getRegardRaw(state, h.id, o.id).affinity < -20);
    if (!other) return null;
    const rng = new Rng([...state.rng.utility!] as [number, number, number, number]);
    const escalate = rng.next() < 0.1 * (1 - h.traits.empathy);
    state.rng.utility = rng.s;
    return { kind: escalate ? 'FIGHT' : 'ARGUE', target: { kind: 'human', id: other.id } };
  },
});

// --- curiosity -------------------------------------------------------------
registerHabit({
  id: 'curiosity',
  when: (state, h) =>
    h.traits.curiosity >= 0.6 &&
    state.map!.landmarks.some((l) => Math.max(Math.abs(l.x - h.x), Math.abs(l.y - h.y)) <= 3),
  chance: () => 0.02,
  act: (state, h) => {
    const l = state.map!.landmarks.find((o) => Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 3);
    return l ? { kind: 'INSPECT', target: { kind: 'landmark', id: l.id } } : null;
  },
});

// --- teaching --------------------------------------------------------------
/** A child, brother or sister of six or older within three tiles who does not know something they know. */
const pupilNear = (state: WorldState, h: Human): Human | null =>
  firstHumanWithin(
    state,
    h,
    3,
    (o) =>
      ageOf(o, state.tick) >= 6 &&
      (h.children.includes(o.id) || o.parents.some((p) => p !== null && (h.parents.includes(p) || p === h.id))) &&
      h.knowledge.some((d) => !o.knowledge.includes(d)),
  ) ?? null;
registerHabit({
  id: 'teaching',
  when: (state, h) =>
    h.knowledge.length > 0 && (h.children.length > 0 || h.parents.some((p) => p !== null)) && pupilNear(state, h) !== null,
  chance: () => 0.1,
  act: (state, h) => {
    const pupil = pupilNear(state, h);
    return pupil ? { kind: 'TEACH', target: { kind: 'human', id: pupil.id } } : null;
  },
});

// --- herding (dormant until DOMESTICATION) ----------------------------------
registerHabit({
  id: 'herding',
  window: [6 * 60, 15 * 60],
  oncePer: 'day',
  when: (state, h) => {
    const day = Math.floor(state.tick / 144);
    return (
      h.knowledge.includes('DOMESTICATION') &&
      state.herds.some((x) => x.kind === 'goat' && x.size > 0) &&
      state.structures.some((s) => s.kind === 'pen' && s.builtTick !== null && s.data.herdedDay !== day)
    );
  },
  chance: (_state, h) => 0.2 + 0.3 * h.traits.diligence,
  act: (state, h) => {
    const day = Math.floor(state.tick / 144);
    const pen = nearestWork(state, h, (s) => s.kind === 'pen' && s.builtTick !== null && s.data.herdedDay !== day, 'HERD');
    return pen ? { kind: 'HERD', target: { kind: 'structure', id: pen.id } } : null;
  },
});

// --- climbing to look ------------------------------------------------------
// ext: r6 C-SUMMIT §3 and §4: on a clear day, at the hour that brings them there about eleven. Whoever has seen the sign goes far more often.
const signsSeen = (h: Human): number => Number(h.belief.sightings.sky !== null) + Number(h.belief.sightings.riverbed !== null);
registerHabit({
  id: 'climbing_to_look',
  window: [6 * 60 + 30, 14 * 60],
  oncePer: 'day',
  when: (state, h) => {
    if (h.belief.sightings.summit !== null || (h.traits.curiosity < 0.5 && signsSeen(h) === 0) || ageOf(h, state.tick) < 12) return false;
    if (Math.min(h.needs.satiety, h.needs.hydration, h.needs.energy, h.needs.warmth, h.needs.health) < 40 || skyToday(state) !== 'clear') return false;
    const [x, y] = summitOf(state);
    const minutes = Math.max(Math.abs(x - h.x), Math.abs(y - h.y)) * 13;
    const now = minuteOf(state.tick);
    return now + minutes >= 10.5 * 60 && now + minutes <= 14 * 60;
  },
  chance: (_state, h) => [0.01, 0.1, 0.35][signsSeen(h)]!,
  act: (state, h) => {
    const [x, y] = summitOf(state);
    const target = { kind: 'tile' as const, x, y };
    takeAlong(state, h, target);
    return { kind: 'CLIMB', target };
  },
});

// --- checking a told fact (C-HABITS, C-REVELATION) --------------------------
// Holds a pending told fact about an object within 30 tiles or a buried tile;
// one roll at 08:00, 0.3; go there, then BREAK, DIG or INSPECT as the fact needs.
function factCheckFor(state: WorldState, h: Human): ActionChoice | null {
  for (const pending of h.belief.pendingFacts) {
    const fact = state.facts.find((f) => f.id === pending.factId);
    if (!fact || fact.revealed || fact.revealBy === 'TIME') continue;
    const o = fact.object;
    if (o.kind === 'tile') {
      if (o.x === undefined || o.y === undefined) continue;
      const target = { kind: 'tile' as const, x: o.x, y: o.y };
      return fact.revealBy === 'DIG' ? { kind: 'DIG', target } : { kind: 'INSPECT', target };
    }
    let coords: [number, number] | null = null;
    let target: ActionChoice['target'] = null;
    if (o.kind === 'node') {
      const n = state.nodes.find((x) => x.id === o.id);
      if (n) { coords = [n.x, n.y]; target = { kind: 'node', id: n.id }; }
    } else if (o.kind === 'artifact') {
      const a = state.artifacts.find((x) => x.id === o.id);
      if (a) { coords = [a.x, a.y]; target = { kind: 'artifact', id: a.id }; }
    } else if (o.kind === 'structure') {
      const s = state.structures.find((x) => x.id === o.id);
      if (s) { coords = [s.x, s.y]; target = { kind: 'structure', id: s.id }; }
    }
    if (!coords || !target) continue;
    if (Math.max(Math.abs(coords[0] - h.x), Math.abs(coords[1] - h.y)) > 30) continue;
    const kind = fact.revealBy === 'BREAK' ? 'BREAK' : fact.revealBy === 'DIG' ? 'DIG' : 'INSPECT';
    return { kind, target };
  }
  return null;
}
registerHabit({
  id: 'checking_a_told_fact',
  window: [8 * 60, 8 * 60 + 10],
  oncePer: 'day',
  when: (state, h) => factCheckFor(state, h) !== null,
  chance: () => 0.3,
  act: (state, h) => factCheckFor(state, h),
});

// --- preaching (C-HABITS, C-MESSENGER) --------------------------------------
// The messenger, with >= 3 people within 6 tiles; one roll at 09:00, 0.5.
registerHabit({
  id: 'preaching',
  window: [9 * 60, 9 * 60 + 10],
  oncePer: 'day',
  when: (state, h) =>
    state.messengerId === h.id &&
    state.humans.filter(
      (o) =>
        o.alive &&
        o.id !== h.id &&
        ageOf(o, state.tick) >= 12 &&
        Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= PREACH_RADIUS,
    ).length >= 3,
  chance: () => 0.5,
  act: () => ({ kind: 'PREACH', target: null }),
});

// --- drought prophecy (C-HABITS, C-RELIGION) --------------------------------
// A priest, in a drought >= 10 days old; 0.1 per day; PROPHESY "rain within 3
// days" (checked against the table).
registerHabit({
  id: 'drought_prophecy',
  oncePer: 'day',
  when: (state, h) => {
    if (!(h.roles.includes('priest') || state.deities.some((d) => isPriest(state, h, d.id)))) return false;
    const today = calendarAt(state.tick).dayIndex;
    for (let k = 0; k < 10; k++) {
      if (weatherDay(state, today - k).regime !== 'drought') return false;
    }
    return true;
  },
  chance: () => 0.1,
  act: () => ({ kind: 'PROPHESY', target: null }),
});

// --- hunch prophecy (C-HABITS, C-MURMUR proxy) ------------------------------
// Holds a Murmur weather hunch (armed by a perceived weather whisper); 0.6 the
// next day; PROPHESY the hunch.
registerHabit({
  id: 'hunch_prophecy',
  oncePer: 'day',
  when: (state, h) => {
    if (h.proxyIdea === undefined) return false;
    const today = calendarAt(state.tick).dayIndex;
    return state.murmur.whispers.some(
      (w) => w.targetId === h.id && w.perceived && w.tactic === 'weather' && w.day === today - 1,
    );
  },
  chance: () => 0.6,
  act: (_state, h) => {
    h.proxyIdea = undefined;
    return { kind: 'PROPHESY', target: null };
  },
});

// --- scribing (C-HABITS, C-STORY) -------------------------------------------
// Knows WRITING, holds a story of importance >= 8 that isn't written near them yet, carries stone or clay,
// 08:00-16:00; 0.05 per day; WRITE.
registerHabit({
  id: 'scribing',
  window: [8 * 60, 16 * 60],
  oncePer: 'day',
  when: (state, h) =>
    h.knowledge.includes('WRITING') &&
    (countItem(h, 'stone') >= 4 || countItem(h, 'clay') >= 2) &&
    hasStoryToWrite(state, h),
  chance: () => 0.05,
  act: () => ({ kind: 'WRITE', target: null }),
});

// --- reading (C-HABITS, C-STORY) --------------------------------------------
// Knows WRITING, within 2 tiles of an inscription they haven't read; 0.5.
function unreadInscriptionNear(state: WorldState, h: Human): WorldState['artifacts'][number] | null {
  return (
    state.artifacts.find(
      (a) =>
        (a.kind === 'tablet' || a.kind === 'stele') &&
        typeof a.text === 'string' &&
        a.text.length > 0 &&
        a.storyId !== undefined &&
        state.stories.some((s) => s.id === a.storyId) &&
        Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) <= 2 &&
        !hasReadInscription(state, h, a),
    ) ?? null
  );
}
registerHabit({
  id: 'reading',
  when: (state, h) => h.knowledge.includes('WRITING') && unreadInscriptionNear(state, h) !== null,
  chance: () => 0.5,
  act: (state, h) => {
    const a = unreadInscriptionNear(state, h);
    return a ? { kind: 'READ', target: { kind: 'artifact', id: a.id } } : null;
  },
});

// --- incitement (C-HABITS, C-MOB) -------------------------------------------
// A priest whose prophecy failed in the last 3 days, with a non-devotee
// preacher (the messenger) within 10 tiles; 0.2 per day; INCITE against them.
function inciteTargetFor(state: WorldState, h: Human): Human | null {
  const priestDeities = state.deities.filter((d) => isPriest(state, h, d.id)).map((d) => d.id);
  if (priestDeities.length === 0) return null;
  const failedRecently = state.prophecies.some(
    (p) =>
      p.claimantId === h.id &&
      p.resolved &&
      p.fulfilled === false &&
      state.tick >= p.dueTick &&
      state.tick - p.dueTick <= 3 * TICKS_PER_DAY,
  );
  if (!failedRecently) return null;
  const preacher = state.messengerId !== null ? humanById(state, state.messengerId) : undefined;
  if (!preacher || preacher.id === h.id) return null;
  if (Math.max(Math.abs(preacher.x - h.x), Math.abs(preacher.y - h.y)) > 10) return null;
  if (!priestDeities.some((id) => devotionTo(preacher, id) < 0.3)) return null;
  return preacher;
}
registerHabit({
  id: 'incitement',
  oncePer: 'day',
  when: (state, h) => inciteTargetFor(state, h) !== null,
  chance: () => 0.2,
  act: (state, h) => {
    const preacher = inciteTargetFor(state, h);
    return preacher ? { kind: 'INCITE', target: { kind: 'human', id: preacher.id } } : null;
  },
});

// --- defence (C-HABITS, C-MOB) ----------------------------------------------
// A kin or friend is the target of a mob within 6 tiles; 0.5*courage +
// 0.3*[kin]; DEFEND.
function defenceFor(state: WorldState, h: Human): { target: Human; kin: boolean } | null {
  for (const mob of state.mobs) {
    if (!mob.active) continue;
    const target = humanById(state, mob.targetId);
    if (!target || target.id === h.id) continue;
    if (Math.max(Math.abs(target.x - h.x), Math.abs(target.y - h.y)) > 6) continue;
    const kin = isKinOfTarget(state, h, target);
    if (!kin) {
      const mine = getRegardRaw(state, h.id, target.id);
      const theirs = getRegardRaw(state, target.id, h.id);
      const tie = getTie(state, h.id, target.id);
      const friend = mine.affinity >= 50 && theirs.affinity >= 50 && tie.familiarity >= 40;
      if (!friend) continue;
    }
    if (!canDefend(state, h, target)) continue;
    return { target, kin };
  }
  return null;
}
registerHabit({
  id: 'defence',
  when: (state, h) => defenceFor(state, h) !== null,
  chance: (state, h) => {
    const d = defenceFor(state, h);
    return d ? 0.5 * h.traits.courage + (d.kin ? 0.3 : 0) : 0;
  },
  act: (state, h) => {
    const d = defenceFor(state, h);
    return d ? { kind: 'DEFEND', target: { kind: 'human', id: d.target.id } } : null;
  },
});

/** C-DAYS §9: a roll that falls on one moment (a window of one tick) waits this many minutes for someone who is busy then. */
const WAITS_MINUTES = 120;
/** Check habits at a decision point. Returns the chosen action, applying the roll. */
const activeHabitsCache = new WeakMap<WorldState, { tick: number; list: Array<{ habit: (typeof HABITS)[number]; windowStart: number | undefined }> }>();
export function checkHabits(state: WorldState, h: Human): ActionChoice | null {
  let active = activeHabitsCache.get(state);
  if (!active || active.tick !== state.tick) {
    const minute = minuteOf(state.tick);
    const list: Array<{ habit: (typeof HABITS)[number]; windowStart: number | undefined }> = [];
    for (const habit of HABITS) {
      if (habit.window) {
        const [from, to] = habit.window;
        if (inWindow(minute, [from, to - from === TICK_MINUTES ? to + WAITS_MINUTES : to])) list.push({ habit, windowStart: from });
      } else if (habit.windows) {
        const matched = habit.windows.find((w) => inWindow(minute, w));
        if (matched) list.push({ habit, windowStart: matched[0] });
      } else {
        list.push({ habit, windowStart: undefined });
      }
    }
    active = { tick: state.tick, list };
    activeHabitsCache.set(state, active);
  }
  let rng: Rng | null = null;
  let chosen: ActionChoice | null = null;
  for (const entry of active.list) {
    const habit = entry.habit;
    const windowStart = entry.windowStart;
    if (!habit.when(state, h)) continue;
    const p = Math.min(1, habit.chance(state, h));
    if (habit.oncePer) {
      const day = Math.floor((36 + state.tick) / TICKS_PER_DAY);
      const period = habit.oncePer === 'window' ? `${day}:${windowStart ?? 0}` : `${day}`;
      const slot = `${h.id}:${habit.id}`;
      const prev = state.habitRolls[slot];
      if (prev && prev.key === period) {
        if (!prev.ok) continue;
      } else {
        rng ??= new Rng([...state.rng.utility!] as [number, number, number, number]);
        const ok = rng.next() < p;
        state.habitRolls[slot] = { key: period, ok };
        if (!ok) continue;
      }
    } else {
      rng ??= new Rng([...state.rng.utility!] as [number, number, number, number]);
      if (rng.next() >= p) continue;
    }
    const act = habit.act(state, h);
    if (!act) continue;
    if (!canStart(state, h, act.kind, act.target)) continue;
    // C-DAYS §9: one roll, one act: whoever has done it is done with it until the next day (or window).
    const rolled = state.habitRolls[`${h.id}:${habit.id}`];
    if (habit.oncePer && rolled) rolled.ok = false;
    chosen = act;
    break;
  }
  if (rng) state.rng.utility = rng.s;
  return chosen;
}

export { ensureTie, getTie, startAction, anyWithin };
