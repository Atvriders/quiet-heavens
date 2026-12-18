import { tryRiverbedSighting, trySummitSighting } from '../metrics/awareness.js';
import { TICKS_PER_DAY, calendarAt, type SimEvent } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human } from './model.js';
import { ageOf, clamp100, round3, stageFor } from './model.js';
import { tickNeeds, checkDeath, moodOf, inShelter, nearFire, nearHotSpring, hasCloak, isAsleep, effectiveTemp } from './needs.js';
import { tickAction, isWaterTile, startAction, canStart } from './actions.js';
import { careTargetFor, decide, isNightTick, nearestNode, nearestWater } from './utility.js';
import { checkHabits } from './habits.js';
import { lifeDaily, kill, careTick } from './life.js';
import { pathFinderFor } from './path.js';
import { weatherDay } from '../weather/table.js';
import { tileTempC } from '../weather/now.js';
import { socialHourly } from '../social/relationships.js';
import { observeHourly, dailyTriggers, tryDiscover } from '../tech/discoveries.js';
import { structureDecayDaily } from '../build/basic.js';
import { illnessDaily, lightningFire } from './needs.js';
import { Rng } from '@qh/contracts';
import { recomputePeopleLexicon } from '../lexicon/coin.js';

export function finderFor(state: WorldState) {
  return pathFinderFor(state);
}

function walk(state: WorldState, h: Human, dest: [number, number]): boolean {
  const finder = finderFor(state);
  if (h.path === null || h.pathIndex >= h.path.length || h.path[h.path.length - 1]?.[0] !== dest[0] || h.path[h.path.length - 1]?.[1] !== dest[1]) {
    const found = finder.find([h.x, h.y], dest);
    if (!found) return false;
    h.path = found.tiles;
    h.pathIndex = 0;
  }
  const next = h.path[h.pathIndex];
  if (!next) return false;
  h.x = next[0];
  h.y = next[1];
  h.pathIndex += 1;
  if (h.pathIndex >= h.path.length) {
    h.path = null;
    h.pathIndex = 0;
  }
  return true;
}

function dayOf(state: WorldState) {
  const dayIndex = Math.floor(state.tick / TICKS_PER_DAY);
  return weatherDay(state, dayIndex);
}

/** One tick of one human (ascending-id iteration is the caller's job). */
export function humanTick(state: WorldState, h: Human): SimEvent[] {
  if (!h.alive) return [];
  const day = dayOf(state);
  const dayIndex = Math.floor(state.tick / TICKS_PER_DAY);
  const tempC = tileTempC(state, h.x, h.y, state.tick);
  const night = isNightTick(state.tick);
  const ctx = {
    tempC,
    inShelter: inShelter(state, h.x, h.y),
    nearFire: nearFire(state, h.x, h.y),
    nearHotSpring: nearHotSpring(state, h.x, h.y),
    hasCloak: hasCloak(h),
    asleep: isAsleep(h),
    isNight: night,
    storm: day.sky === 'storm',
  };
  if (ctx.storm) h.needs.safety = clamp100(h.needs.safety - 0.4);
  if (tempC < 0) h.needs.safety = clamp100(h.needs.safety - 0.1);
  tickNeeds(state, h, ctx);
  careTick(state, h);

  // Last-resort survival before anything else: thirst outranks habits and work.
  if (!h.action && h.needs.hydration < 30) {
    const w = nearestWater(state, h.x, h.y);
    if (w) {
      const far = Math.max(Math.abs(w[0] - h.x), Math.abs(w[1] - h.y)) > 1;
      startAction(state, h, 'DRINK', far ? { kind: 'tile', x: w[0], y: w[1] } : null);
    }
  }
  if (!h.action && h.needs.satiety < 20) {
    if (!startAction(state, h, 'EAT', null)) {
      const nf = nearestNode(state, ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs'], h.x, h.y, 60);
      if (nf) startAction(state, h, 'FORAGE', { kind: 'node', id: nf.id });
    }
  }
  if (!h.action) {
    const ward = careTargetFor(state, h);
    if (ward && startAction(state, h, 'CARE', { kind: 'human', id: ward.id })) {
      // care outranks habits and work
    }
  }
  if (!h.action) {
    const habit = checkHabits(state, h);
    if (habit && canStart(state, h, habit.kind, habit.target)) {
      startAction(state, h, habit.kind, habit.target);
    } else {
      decide(state, h);
    }
  }
  if (h.action) tickAction(state, h, (hh, to) => walk(state, hh, to));
  // C-AWARE: the two quiet chances — the dry riverbed and the peak.
  trySummitSighting(state, h);
  if (state.tick % 6 === 0) tryRiverbedSighting(state, h);
  h.mood = moodOf(h);
  if (h.action?.kind === 'SLEEP') {
    h.mood = round3(h.mood);
  }

  // illness daily roll (the crowdedness scan only matters on the daily tick)
  if (state.tick % TICKS_PER_DAY === 0) {
    const crowd = state.humans.filter((o) => o.alive && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 3).length;
    const rng = new Rng([...state.rng.life!] as [number, number, number, number]);
    illnessDaily(state, h, day, crowd, false, rng.next());
    state.rng.life = rng.s;
  }
  if (state.tick % 60 === 0) {
    lightningFire(state, day, new Rng([...state.rng.weather!] as [number, number, number, number]).next(), h.x, h.y);
  }

  const cause = checkDeath(state, h);
  if (cause) {
    kill(state, h, cause);
    const rng = new Rng([...state.rng.life!] as [number, number, number, number]);
    state.rng.life = rng.s;
  }
  void dayIndex;
  void effectiveTemp;
  void ageOf;
  void stageFor;
  void isWaterTile;
  return [];
}

/** Hourly: social drift, observation, vision. */
export function humansHourly(state: WorldState): void {
  socialHourly(state);
  const night = isNightTick(state.tick);
  const day = dayOf(state);
  for (const h of state.humans) {
    if (!h.alive) continue;
    observeHourly(state, h);
    if (night && !inShelter(state, h.x, h.y) && (h.needs.warmth < 40 || day.sky === 'rain' || day.sky === 'storm')) {
      tryDiscover(state, h, 'night', {});
    }
  }
}

/** Daily: life, decay, discoveries, LOD. */
export function humansDaily(state: WorldState, season: 'spring' | 'summer' | 'autumn' | 'winter'): SimEvent[] {
  lifeDaily(state);
  structureDecayDaily(state);
  const goats = state.herds.some((x) => x.kind === 'goat');
  for (const h of state.humans) {
    if (!h.alive) continue;
    dailyTriggers(state, h, season, goats && state.structures.some((s) => s.kind === 'pen'));
    // A plan is for one day (C-MIND PLAN expiry); the next dawn brings a new one.
    h.planSteps = [];
  }
  if (calendarAt(state.tick).dayIndex % 120 === 0) {
    for (const p of state.people) recomputePeopleLexicon(state, p.id);
  }
  // LOD is recomputed every game hour by the mind layer (C-LOD), not reset here.
  return [];
}

export { emit };
