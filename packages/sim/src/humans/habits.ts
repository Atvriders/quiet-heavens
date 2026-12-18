import { Rng, TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { canStart, startAction } from '../humans/actions.js';
import { getRegard, getTie, ensureTie } from '../social/relationships.js';
import { ageOf } from '../humans/model.js';
import { listenersFor, versionOf } from '../story/stories.js';
import { maxDevotion } from '../religion/devotion.js';
import { ritualSiteFor } from '../religion/worship.js';
import { OFFERING_FOODS } from '../religion/offerings.js';
import { ANCESTOR_RESPECT, tombFor } from '../religion/ancestors.js';
import { respectOf } from '../social/relationships.js';

export interface ActionChoice {
  kind: import('@qh/contracts').ActionKind;
  target: import('../humans/model.js').TargetRef | null;
}

export interface HabitDef {
  id: string;
  /** [startMinute, endMinute) of the game day */
  window?: [number, number];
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

export function minuteOf(tick: number): number {
  return (tick % TICKS_PER_DAY) * 10;
}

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
  const day = Math.floor(state.tick / TICKS_PER_DAY);
  const row = state.weatherTable.find((w) => w.dayIndex === day);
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


// --- worship (C-HABITS) -----------------------------------------------------
// devotion >= 0.3, a site within 10 tiles, 07:00-09:00 or 17:00-19:00; one roll
// per window at 0.5 * devotion.
registerHabit({
  id: 'worship_morning',
  window: [7 * 60, 9 * 60],
  oncePer: 'window',
  when: (state, h) => {
    const top = maxDevotion(h);
    return top !== null && top.devotion >= 0.3 && ritualSiteFor(state, h, 10) !== null;
  },
  chance: (_state, h) => 0.5 * (maxDevotion(h)?.devotion ?? 0),
  act: () => ({ kind: 'WORSHIP', target: null }),
});
registerHabit({
  id: 'worship_evening',
  window: [17 * 60, 19 * 60],
  oncePer: 'window',
  when: (state, h) => {
    const top = maxDevotion(h);
    return top !== null && top.devotion >= 0.3 && ritualSiteFor(state, h, 10) !== null;
  },
  chance: (_state, h) => 0.5 * (maxDevotion(h)?.devotion ?? 0),
  act: () => ({ kind: 'WORSHIP', target: null }),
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
  chance: () => 0.1,
  act: () => ({ kind: 'OFFER', target: null }),
});

// --- ancestor prayer (C-HABITS) ---------------------------------------------
// kin of an entombed person with respectOf >= 70, the tomb within 10 tiles.
registerHabit({
  id: 'ancestor_prayer',
  oncePer: 'day',
  when: (state, h) =>
    state.humans.some((o) => {
      if (o.alive) return false;
      if (!(h.partnerId === o.id || h.parents.includes(o.id) || h.children.includes(o.id))) return false;
      if (respectOf(state, o.id) < ANCESTOR_RESPECT) return false;
      const tomb = tombFor(state, o.id);
      return tomb !== null && Math.max(Math.abs(tomb.x - h.x), Math.abs(tomb.y - h.y)) <= 10;
    }),
  chance: () => 0.1,
  act: (state, h) => {
    for (const o of state.humans) {
      if (o.alive) continue;
      if (!(h.partnerId === o.id || h.parents.includes(o.id) || h.children.includes(o.id))) continue;
      if (respectOf(state, o.id) < ANCESTOR_RESPECT) continue;
      const tomb = tombFor(state, o.id);
      if (tomb && Math.max(Math.abs(tomb.x - h.x), Math.abs(tomb.y - h.y)) <= 10) {
        return { kind: 'PRAY', target: { kind: 'structure', id: tomb.id } };
      }
    }
    return null;
  },
});

// --- night watch -----------------------------------------------------------
registerHabit({
  id: 'night_watch',
  window: [20 * 60 + 30, 20 * 60 + 40],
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
  when: (state, h) =>
    h.knowledge.includes('COOKING') &&
    h.needs.satiety < 80 &&
    (h.inventory.some((i) => i.item === 'meat' || i.item === 'fish')) &&
    litFireWithin(state, h, 6) !== undefined,
  chance: () => 1,
  act: () => ({ kind: 'COOK', target: null }),
});

// --- upkeep ----------------------------------------------------------------
registerHabit({
  id: 'upkeep',
  when: (state, h) =>
    state.structures.some((s) => s.builtTick !== null && s.condition < 50 && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 8),
  chance: (_state, h) => 0.3 * h.traits.diligence,
  act: (state) => {
    const s = state.structures.find((o) => o.builtTick !== null && o.condition < 50);
    return s ? { kind: 'REPAIR', target: { kind: 'structure', id: s.id } } : null;
  },
});

// --- keeping the fire ------------------------------------------------------
registerHabit({
  id: 'keeping_fire',
  window: [18 * 60, 6 * 60],
  when: (state, h) => {
    const pit = state.structures.find((s) => s.kind === 'fire_pit' && s.builtTick !== null);
    const low = !pit || pit.litUntilTick === null || pit.litUntilTick - state.tick < 12;
    return low && h.inventory.some((i) => i.item === 'wood');
  },
  chance: () => 0.8,
  act: () => ({ kind: 'TEND_FIRE', target: null }),
});

// --- grief -----------------------------------------------------------------
registerHabit({
  id: 'grief',
  when: (state, h) =>
    state.humans.some(
      (o) =>
        !o.alive &&
        o.deathTick !== null &&
        state.tick - o.deathTick <= TICKS_PER_DAY &&
        (h.partnerId === o.id || h.parents.includes(o.id) || h.children.includes(o.id)),
    ),
  chance: () => 1,
  act: (state, h) => {
    const body = state.humans.find(
      (o) => !o.alive && o.deathTick !== null && (h.partnerId === o.id || h.parents.includes(o.id) || h.children.includes(o.id)),
    );
    return body ? { kind: 'BURY', target: { kind: 'tile', x: body.x, y: body.y } } : { kind: 'MOURN', target: null };
  },
});

// --- quarrel ---------------------------------------------------------------
registerHabit({
  id: 'quarrel',
  when: (state, h) => {
    if (h.mood >= 40) return false;
    const other = state.humans.find((o) => {
      if (o.id === h.id || !o.alive) return false;
      if (Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) > 2) return false;
      return getRegard(state, h.id, o.id).affinity < -20;
    });
    return other !== undefined;
  },
  chance: () => 0.05,
  act: (state, h) => {
    const other = state.humans.find(
      (o) => o.id !== h.id && o.alive && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 2 && getRegard(state, h.id, o.id).affinity < -20,
    );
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
registerHabit({
  id: 'teaching',
  when: (state, h) =>
    h.knowledge.length > 0 &&
    state.humans.some(
      (o) =>
        o.id !== h.id &&
        o.alive &&
        ageOf(o, state.tick) >= 6 &&
        Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 3 &&
        (h.children.includes(o.id) || o.parents.some((p) => p !== null && (h.parents.includes(p) || p === h.id))) &&
        h.knowledge.some((d) => !o.knowledge.includes(d)),
    ),
  chance: () => 0.1,
  act: (state, h) => {
    const student = state.humans.find(
      (o) =>
        o.id !== h.id &&
        o.alive &&
        Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 3 &&
        (h.children.includes(o.id) || o.parents.includes(h.id) === false) &&
        h.knowledge.some((d) => !o.knowledge.includes(d)),
    );
    return student ? { kind: 'TEACH', target: { kind: 'human', id: student.id } } : null;
  },
});

// --- herding (dormant until DOMESTICATION) ----------------------------------
registerHabit({
  id: 'herding',
  when: (_state, h) =>
    h.knowledge.includes('DOMESTICATION') && _state.structures.some((s) => s.kind === 'pen'),
  chance: (_state, h) => 0.2 + 0.3 * h.traits.diligence,
  act: () => ({ kind: 'HERD', target: null }),
});

// --- climbing to look ------------------------------------------------------
registerHabit({
  id: 'climbing_to_look',
  when: (state, h) => {
    if (h.traits.curiosity < 0.5) return false;
    const [px, py] = state.map!.peak;
    return Math.max(Math.abs(px - h.x), Math.abs(py - h.y)) <= 6;
  },
  chance: () => 0.03,
  act: () => ({ kind: 'CLIMB', target: null }),
});

/** Check habits at a decision point. Returns the chosen action, applying the roll. */
export function checkHabits(state: WorldState, h: Human): ActionChoice | null {
  const minute = minuteOf(state.tick);
  const rng = new Rng([...state.rng.utility!] as [number, number, number, number]);
  let chosen: ActionChoice | null = null;
  for (const habit of HABITS) {
    if (habit.window && !inWindow(minute, habit.window)) continue;
    if (!habit.when(state, h)) continue;
    const p = Math.min(1, habit.chance(state, h));
    if (habit.oncePer) {
      const day = Math.floor((36 + state.tick) / TICKS_PER_DAY);
      const period = habit.oncePer === 'window' ? `${day}:${habit.window?.[0] ?? 0}` : `${day}`;
      const slot = `${h.id}:${habit.id}`;
      const prev = state.habitRolls[slot];
      if (prev && prev.key === period) {
        if (!prev.ok) continue;
      } else {
        const ok = rng.next() < p;
        state.habitRolls[slot] = { key: period, ok };
        if (!ok) continue;
      }
    } else if (rng.next() >= p) continue;
    const act = habit.act(state, h);
    if (!act) continue;
    if (!canStart(state, h, act.kind, act.target)) continue;
    chosen = act;
    break;
  }
  state.rng.utility = rng.s;
  return chosen;
}

export { ensureTie, getTie, startAction, anyWithin };
