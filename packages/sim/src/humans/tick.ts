import { carriedBefore, noteDeed } from '../talk/diary.js';
import { errandStep, type Gained } from '../talk/errands.js';
import { floodTick } from '../flood/flood.js';
import { doorStep } from '../flood/door.js';
import { aboardStep } from '../flood/aboard.js';
import { tryRiverbedSighting, trySummitSighting } from '../metrics/awareness.js';
import { TICKS_PER_DAY, calendarAt, type SimEvent } from '@qh/contracts';
import { dreamed, inspectAfterLight } from '../creator/wonders.js';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human } from './model.js';
import { ageOf, clamp100, stageFor } from './model.js';
import { tickNeeds, checkDeath, moodOf, tileEnvAt, hasCloak, isAsleep, effectiveTemp, type NeedContext } from './needs.js';
import { tickAction, isWaterTile, startAction } from './actions.js';
import { careTargetFor, decide, isNightTick, nearestNode, nearestWater, wakeInEmergency, FOOD_NODE_KINDS } from './utility.js';
import { checkHabits } from './habits.js';
import { lifeDaily, kill, careTick } from './life.js';
import { pathFinderFor } from './path.js';
import { weatherDay } from '../weather/table.js';

import { socialHourly } from '../social/relationships.js';
import { quarrelsDaily, quarrelsHourly } from '../social/quarrel.js';
import { observeHourly, dailyTriggers, tryDiscover } from '../tech/discoveries.js';
import { structureDecayDaily } from '../build/basic.js';
import { abandonStaleSites } from '../build/sites.js';
import { structureAuraDaily } from '../build/effects.js';
import { foodEconomyDaily } from '../farm/economy.js';
import { familyDaily } from '../family/family.js';
import { updateCreatorPromisesDaily } from '../creator/promises.js';
import { illnessDaily, lightningFire } from './needs.js';
import { Rng } from '@qh/contracts';
import { recomputePeopleLexicon } from '../lexicon/coin.js';

export function finderFor(state: WorldState) {
  return pathFinderFor(state);
}

function walk(h: Human, dest: [number, number], state: WorldState): boolean {
  const finder = finderFor(state);
  if (h.path === null || h.pathIndex >= h.path.length || h.path[h.path.length - 1]?.[0] !== dest[0] || h.path[h.path.length - 1]?.[1] !== dest[1]) {
    const found = finder.find([h.x, h.y], dest);
    if (!found) return false;
    h.path = found.tiles;
    h.pathIndex = 0;
  }
  const next = h.path[h.pathIndex];
  if (!next) return false;
  h.x = next[0] | 0;
  h.y = next[1] | 0;
  h.pathIndex += 1;
  if (h.pathIndex >= h.path.length) {
    h.path = null;
    h.pathIndex = 0;
  }
  return true;
}

const dayCache = new WeakMap<WorldState, { tick: number; day: ReturnType<typeof weatherDay> }>();
let lastDayState: WorldState | undefined;
let lastDayHit: { tick: number; day: ReturnType<typeof weatherDay> } | undefined;
function dayOf(state: WorldState) {
  const hit = lastDayState === state ? lastDayHit : dayCache.get(state);
  if (hit && hit.tick === state.tick) {
    lastDayState = state;
    lastDayHit = hit;
    return hit.day;
  }
  const day = weatherDay(state, calendarAt(state.tick).dayIndex);
  const made = { tick: state.tick, day };
  dayCache.set(state, made);
  lastDayState = state;
  lastDayHit = made;
  return day;
}
interface TempCache { tick: number; mean: number; meadowElev: number; size: number; phase: number; lastIdx: number; lastTemp: number; }
const tempCaches = new WeakMap<WorldState, TempCache>();
let lastTempState: WorldState | undefined;
let lastTempCache: TempCache | undefined;
function tempAt(state: WorldState, x: number, y: number): number {
  let cache = lastTempState === state ? lastTempCache : tempCaches.get(state);
  if (!cache || cache.tick !== state.tick) {
    const cal = calendarAt(state.tick);
    const day = weatherDay(state, cal.dayIndex);
    const map = state.map;
    const size = map?.size ?? 1;
    const meadowElev = map ? (map.elevation[map.meadow[1] * size + map.meadow[0]] ?? 0.3) : 0.3;
    const phase = Math.cos(((cal.minuteOfDay - 900) / 1440) * 2 * Math.PI) * 4.5;
    cache = { tick: state.tick, mean: (day.tMinC + day.tMaxC) / 2, meadowElev, size, phase, lastIdx: -1, lastTemp: 0 };
    tempCaches.set(state, cache);
  }
  lastTempState = state;
  lastTempCache = cache;
  const idx = Math.round(y) * cache.size + Math.round(x);
  if (cache.lastIdx === idx) return cache.lastTemp;
  const map = state.map;
  const elev = map ? (map.elevation[idx] ?? 0) : 0;
  const atTile = cache.mean - 10 * Math.max(0, elev - cache.meadowElev) - 4 * cache.meadowElev;
  const value = Math.round((atTile + cache.phase) * 10) / 10;
  cache.lastIdx = idx;
  cache.lastTemp = value;
  return value;
}
const sharedNeedCtx: NeedContext = {
  tempC: 0, inShelter: false, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false,
};

/** One tick of one human (ascending-id iteration is the caller's job). */
const EMPTY_EVENTS: SimEvent[] = [];
let tickFlagsAt = -1;
let tickIsHour = false;
let tickIsDay = false;
let tickIsMinute60 = false;
let tickIsNight = false;

export function humanTick(state: WorldState, h: Human): SimEvent[] {
  if (!h.alive) return EMPTY_EVENTS;
  if (state.tick !== tickFlagsAt) {
    tickFlagsAt = state.tick;
    tickIsHour = state.tick % 6 === 0;
    tickIsDay = state.tick % TICKS_PER_DAY === 0;
    tickIsMinute60 = state.tick % 60 === 0;
    tickIsNight = isNightTick(state.tick);
  }
  if (h.cameForLight && calendarAt(state.tick).minuteOfDay === 0) h.cameForLight = undefined;
  if (h.shownBy !== undefined && calendarAt(state.tick).minuteOfDay === 0) h.shownBy = undefined;
  const day = dayOf(state);
  const tempC = tempAt(state, h.x, h.y);
  const night = tickIsNight;
  const env = tileEnvAt(state, h.x, h.y);
  const ctx = sharedNeedCtx;
  ctx.tempC = tempC;
  ctx.inShelter = env.inShelter;
  ctx.nearFire = env.nearFire;
  ctx.nearHotSpring = env.nearHotSpring;
  // Everybody at every tick: nobody looks for a cloak where it is warm enough without one (C-NEEDS: from 16 degrees on).
  ctx.hasCloak = false;
  if (effectiveTemp(ctx) < 16) ctx.hasCloak = hasCloak(h);
  ctx.asleep = isAsleep(h);
  ctx.isNight = night;
  ctx.storm = day.sky === 'storm';
  if (ctx.storm) h.needs.safety = clamp100(h.needs.safety - 0.4);
  if (tempC < 0) h.needs.safety = clamp100(h.needs.safety - 0.1);
  tickNeeds(state, h, ctx);
  if (state.tick - h.birthTick < 6 * 120 * TICKS_PER_DAY) careTick(state, h);

  // ext: r6 C-REFUGE §6: aboard a ship or inside a high house.
  let aboardMode: 0 | 1 | 2 = 0;
  if (state.flood || h.refugeId || h.houseGuestId) {
    aboardMode = aboardStep(state, h);
    if (aboardMode === 2) return EMPTY_EVENTS;
  }
  // ext: r6 C-REFUGE §5: the door is tried before floodTick sends them up.
  let doorMode: 0 | 1 | 2 = 0;
  if (state.flood && aboardMode !== 1) {
    doorMode = doorStep(state, h);
    if (doorMode === 2) return EMPTY_EVENTS;
  }
  // ext: r6 C-FLOOD §6
  if (state.flood && aboardMode !== 1 && doorMode !== 1 && floodTick(state, h, (x, y) => {
    h.action = null;
    h.path = null;
    h.pathIndex = 0;
    startAction(state, h, 'FLEE', { kind: 'tile', x, y });
  })) {
    if (state.config.kind !== 'haven' && h.needs.health <= 0) {
      kill(state, h, 'drowning');
    }
    return EMPTY_EVENTS;
  }
  // C-ACTIONS: only an emergency wakes a sleeper.
  if (h.action?.kind === 'SLEEP' && tickIsHour) wakeInEmergency(state, h);

  if(!h.action) chooseAction(state,h);
  const sleepingSince = h.action?.kind === 'SLEEP' ? h.action.startedTick : null;
  // r7 C-DIARY: only in the last moment of a piece of work. This function is the busiest of all, so nothing is called for nothing.
  const carried = h.action !== null && h.action.durationTicks <= 1 ? carriedBefore(h) : null;
  const outcome = h.action ? tickAction(state, h, walk) : null;
  let gained: Gained | null = null;
  if (outcome !== null && outcome.completed) gained = noteDeed(state, h, outcome, carried);
  if (h.errand !== undefined) errandStep(state, h, outcome, gained);
  if (outcome?.completed && outcome.kind === 'SLEEP' && sleepingSince !== null && state.tick - sleepingSince >= 12) dreamed(state, h);
  if (outcome?.completed && outcome.kind === 'EXPLORE') inspectAfterLight(state, h);
  if (outcome?.completed && outcome.kind === 'INSPECT') h.cameForLight = undefined;
  // C-AWARE: the two quiet chances — the dry riverbed and the peak.
  if (tickIsHour) {
    trySummitSighting(state, h);
    tryRiverbedSighting(state, h);
  }
  h.mood = moodOf(h);


  // illness daily roll (the crowdedness scan only matters on the daily tick)
  if (tickIsDay) {
    let crowd = 0;
    for (const o of state.humans) if (o.alive && Math.abs(o.x - h.x) <= 3 && Math.abs(o.y - h.y) <= 3) crowd += 1;
    const rng = new Rng([...state.rng.life!] as [number, number, number, number]);
    illnessDaily(state, h, day, crowd, false, rng.next());
    state.rng.life = rng.s;
  }
  if (tickIsMinute60 && state.config.kind !== 'haven') {
    lightningFire(state, day, new Rng([...state.rng.weather!] as [number, number, number, number]).next(), h.x, h.y);
  }

  // C-HAVEN: no death — the faithful dead live on in their haven.
  if (state.config.kind !== 'haven') {
    const cause = checkDeath(state, h);
    if (cause) {
      kill(state, h, cause);
      const rng = new Rng([...state.rng.life!] as [number, number, number, number]);
      state.rng.life = rng.s;
    }
  }
  void ageOf;
  void stageFor;
  void isWaterTile;
  return EMPTY_EVENTS;
}

/** Hourly: social drift, observation, vision. */
export function humansHourly(state: WorldState): void {
  socialHourly(state);
  quarrelsHourly(state);
  const night = isNightTick(state.tick);
  const day = dayOf(state);
  for (const h of state.humans) {
    if (!h.alive) continue;
    observeHourly(state, h);
    if (night && !tileEnvAt(state, h.x, h.y).inShelter && (h.needs.warmth < 40 || day.sky === 'rain' || day.sky === 'storm')) {
      tryDiscover(state, h, 'night', {});
    }
  }
}

/** Daily: life, decay, discoveries, LOD. */
export function humansDaily(state: WorldState, season: 'spring' | 'summer' | 'autumn' | 'winter'): SimEvent[] {
  lifeDaily(state);
  structureDecayDaily(state);
  abandonStaleSites(state);
  structureAuraDaily(state);
  foodEconomyDaily(state);
  for (const h of state.humans) {
    if (!h.alive) continue;
    // C-TECH DOMESTICATION: goats living near the settlement, not goats already penned.
    const goatsNear = state.herds.some(
      (x) => x.kind === 'goat' && x.size > 0 && Math.max(Math.abs(x.x - h.homeX), Math.abs(x.y - h.homeY)) <= 24,
    );
    dailyTriggers(state, h, season, goatsNear);
    // A plan is for one day (C-MIND PLAN expiry); the next dawn brings a new one.
    h.planSteps = [];
  }
  // C-CONVERSATION: promises left unkept become broken promises people remember.
  updateCreatorPromisesDaily(state);
  // C-FAMILY: households, remembrance, inherited beliefs, education, drama and
  // children's plans happen after the day's plan slots were cleared above.
  familyDaily(state);
  quarrelsDaily(state);
  if (calendarAt(state.tick).dayIndex % 120 === 0) {
    for (const p of state.people) recomputePeopleLexicon(state, p.id);
  }
  // LOD is recomputed every game hour by the mind layer (C-LOD), not reset here.
  return [];
}

export { emit };

function chooseAction(state: WorldState, h: Human): void {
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
      const nf = nearestNode(state, FOOD_NODE_KINDS, h.x, h.y, 60);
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
    if (!habit || !startAction(state, h, habit.kind, habit.target)) decide(state, h);
  }
}
