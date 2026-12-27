import { FOOD_NODE_KINDS } from '../core/nodesIndex.js';
import { covered, floodKey, onPiece, pieceAt } from '../flood/level.js';
import { carryUpIntent, greatWorkIntent } from '../flood/works.js';
import { summitOf } from '../metrics/summit.js';
import { requireBonus } from '../covenant/checker.js';
import { nearestWork, workSites } from './work.js';
import type { ItemKind } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human, PlanStep } from './model.js';
import { clamp01, clamp100, fullNeeds, freshBelief, freshSkills, freshTraits, NAME_RE, round3, stageFor, ageOf, type TargetRef } from './model.js';
import { nearbyGame, canReachTarget, hasBuildingToDo, hasDiscovery, NODE_FOR_ITEM, startAction, targetTile, waterAccessTiles } from './actions.js';
import { activeSiteFor, ensureDesiredSite, gatheringActionFor, placeForMaterial } from '../build/sites.js';
import { siteMissing } from '../build/basic.js';
import { canEat, hasSeed, nearestFoodStore } from '../farm/economy.js';
import {
  aFewSteps, ANOTHER_WALK, doneToday, eveningPlace, GATHERING, hearthOf, HOME_BY, isNightTick, isUpEarly, LOOKED_AROUND, minuteOfDay, nearestTo, SAME_AGAIN, someoneToVisit,
  somewhereNew, somewhereToPlay, TOO_COLD_C, wantsMore, workPlace,
} from './days.js';
import { Rng } from '@qh/contracts';
import { addItem } from './items.js';
import { bestFood, foodUnits } from './items.js';
import { countItem } from './items.js';
import { anyHumanWithin } from '../social/spatial.js';
import { getRegardRaw, hasRivalNear, tieBetween, tieNeighbors } from '../social/relationships.js';
import { ritualSiteFor } from '../religion/worship.js';
import { humanById, livingCount } from '../core/humansIndex.js';
import { waterRevision } from '../facts/water.js';
import { tileTempC } from '../weather/now.js';

export { isNightTick, minuteOfDay };

interface Derived {
  water: Array<[number, number]>;
  waterSorted?: boolean;
}

const derivedCache = new Map<string, Derived>();

function derived(state: WorldState): Derived {
  const key = `${state.map!.size}:${state.map!.seed}:${waterRevision(state)}:${floodKey(state)}`;
  const hit = derivedCache.get(key);
  if (hit) return hit;
  if (derivedCache.size > 200) derivedCache.clear();
  const d: Derived = { water: waterAccessTiles(state) };
  derivedCache.set(key, d);
  return d;
}

const waterCaches = new WeakMap<WorldState, Map<string, [number, number] | null>>();
export function nearestWater(state: WorldState, x: number, y: number): [number, number] | null {
  let cache = waterCaches.get(state);
  if (!cache) {
    cache = new Map();
    waterCaches.set(state, cache);
  }
  const key = `${x}:${y}:${waterRevision(state)}:${floodKey(state)}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  let best: [number, number] | null = null;
  let bestD = Infinity;
  const water = derived(state).water;
  const piece = pieceAt(state, x, y);
  for (let i = 0; i < water.length; i++) {
    const w = water[i]!;
    if (piece !== -1 && pieceAt(state, w[0], w[1]) !== piece) continue;
    const dx = w[0] - x;
    const dy = w[1] - y;
    const d = dx < 0 ? (dy < 0 ? (-dx > -dy ? -dx : -dy) : (-dx > dy ? -dx : dy)) : (dy < 0 ? (dx > -dy ? dx : -dy) : (dx > dy ? dx : dy));
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  if (cache.size > 20000) cache.clear();
  cache.set(key, best);
  return best;
}

const nodeLists = new WeakMap<WorldState, { arr: WorldState['nodes']; len: number; lists: Map<string, WorldState['nodes']> }>();
const kindsKeys = new WeakMap<object, string>();
function kindsKeyOf(kinds: readonly string[]): string {
  let k = kindsKeys.get(kinds as object);
  if (k === undefined) {
    k = kinds.length === 1 ? kinds[0]! : kinds.join('|');
    kindsKeys.set(kinds as object, k);
  }
  return k;
}
function nodesOfKinds(state: WorldState, kinds: readonly string[]): WorldState['nodes'] {
  let hit = nodeLists.get(state);
  if (!hit || hit.arr !== state.nodes || hit.len !== state.nodes.length) {
    hit = { arr: state.nodes, len: state.nodes.length, lists: new Map() };
    nodeLists.set(state, hit);
  }
  const key = kindsKeyOf(kinds);
  let list = hit.lists.get(key);
  if (!list) {
    list = state.nodes.filter((n) => kinds.includes(n.kind));
    hit.lists.set(key, list);
  }
  return list;
}
interface NearestHit { tick: number; node: { id: number; x: number; y: number; qty: number } | null }
const nearestCache = new WeakMap<WorldState, { arr: WorldState['nodes']; map: Map<string, Map<number, NearestHit>> }>();
export { FOOD_NODE_KINDS };
const FISH_NODE_KINDS: readonly string[] = ['fish'];
const TIMBER_NODE_KINDS: readonly string[] = ['timber'];
const STONE_NODE_KINDS: readonly string[] = ['stone', 'flint'];
const REED_NODE_KINDS: readonly string[] = ['reeds'];
const CLAY_NODE_KINDS: readonly string[] = ['clay'];
export function nearestNode(state: WorldState, kinds: readonly string[], x: number, y: number, maxDist = Infinity): { id: number; x: number; y: number; qty: number } | null {
  let cache = nearestCache.get(state);
  if (!cache || cache.arr !== state.nodes) {
    cache = { arr: state.nodes, map: new Map() };
    nearestCache.set(state, cache);
  }
  const kindsKey = kindsKeyOf(kinds);
  const groupKey = kindsKey + '|' + maxDist + '|' + floodKey(state);
  let group = cache.map.get(groupKey);
  if (!group) {
    group = new Map();
    cache.map.set(groupKey, group);
  }
  const xi = Math.round(x);
  const yi = Math.round(y);
  const key = (xi + 512) * 1024 + (yi + 512);
  const hit = group.get(key);
  if (hit) {
    const age = state.tick - hit.tick;
    if (hit.node && hit.node.qty > 0 && age <= 288) return hit.node;
    if (hit.node === null && age <= 12) return null;
  }
  const list = nodesOfKinds(state, kinds);
  let best: { id: number; x: number; y: number; qty: number } | null = null;
  let bestD = maxDist;
  const piece = pieceAt(state, xi, yi);
  for (let i = 0; i < list.length; i++) {
    const n = list[i]!;
    if (n.qty <= 0 || (piece !== -1 && ((n.kind !== 'fish' && covered(state, n.x, n.y)) || !onPiece(state, piece, n.x, n.y)))) continue;
    const dx = n.x - xi;
    const dy = n.y - yi;
    const d = dx < 0 ? (dy < 0 ? (-dx > -dy ? -dx : -dy) : (-dx > dy ? -dx : dy)) : (dy < 0 ? (dx > -dy ? dx : -dy) : (dx > dy ? dx : dy));
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  if (group.size > 8000) group.clear();
  group.set(key, { tick: state.tick, node: best });
  return best;
}

export function nearestHuman(state: WorldState, h: Human, filter: (o: Human) => boolean, maxDist = Infinity): Human | null {
  let best: Human | null = null;
  let bestD = maxDist;
  for (const o of state.humans) {
    if (o.id === h.id || !o.alive || !filter(o)) continue;
    const d = Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

export function nearestLitFire(state: WorldState, h: Human): { id: number; x: number; y: number } | null {
  let best: { id: number; x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const s of workSites(state,'fire_pit')) {
    if (s.kind !== 'fire_pit' || s.litUntilTick === null || s.litUntilTick <= state.tick) continue;
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/** C-SURVIVAL §6: the nearer of a lit fire and a roof. A fire may be up to 6 tiles further, because it warms faster. */
export function warmPlace(state: WorldState, h: Human): TargetRef | null {
  const far = (t: TargetRef | null) => {
    const at = t ? targetTile(state, t, h) : null;
    return at ? Math.max(Math.abs(at[0] - h.x), Math.abs(at[1] - h.y)) : Infinity;
  };
  const fire = nearestLitFire(state, h);
  const byFire: TargetRef | null = fire ? { kind: 'structure', id: fire.id } : null;
  const roof = nearestShelter(state, h);
  return byFire && far(byFire) <= far(roof) + 6 ? byFire : roof;
}

export interface DecisionTrace {
  kind: string;
  score: number;
}

export interface DecideOptions {
  /** test hook: force the emergency threshold behaviour */
  emergencyOverride?: 'drink' | 'eat' | 'warm' | 'sleep' | 'flee' | null;
  night?: boolean;
}

const W: Record<string, Partial<Record<string, number>>> = {
  DRINK: { hydration: 1.2 },
  EAT: { satiety: 1.2 },
  FORAGE: { satiety: 0.9 },
  HUNT: { satiety: 0.9 },
  FISH: { satiety: 0.9 },
  SLEEP: { energy: 1.0 },
  REST: { energy: 0.4 },
  WARM: { warmth: 1.0 },
  MAKE_FIRE: { warmth: 1.0 },
  BUILD: { warmth: 1.0 },
  TALK: { social: 0.8 },
  PLAY: { social: 0.8 },
  FLEE: { safety: 1.5 },
};

const NEEDS_OF = new Map(Object.entries(W).map(([kind, needs]) => [kind, Object.entries(needs) as Array<[keyof Human['needs'], number]>]));

function urg(v: number): number {
  return ((100 - v) / 100) ** 2 * 100;
}

/** Nearest place that counts as shelter: a built lean-to/hut or the echo cave. */
export function nearestShelter(state: WorldState, h: Human): TargetRef | null {
  let best: TargetRef | null = null;
  let bestD = Infinity;
  for (const s of state.structures) {
    if ((s.kind !== 'lean_to' && s.kind !== 'hut') || s.condition <= 0) continue;
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = { kind: 'structure', id: s.id };
    }
  }
  for (const l of state.map!.landmarks) {
    if (l.kind !== 'echo_cave') continue;
    const d = Math.max(Math.abs(l.x - h.x), Math.abs(l.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = { kind: 'tile', x: l.x, y: l.y };
    }
  }
  return best;
}

/** Targets must be walkable, or the person would retry the same failure every tick. */
export function reachable(state: WorldState, h: Human, target: TargetRef | null): boolean {
  return canReachTarget(state, h, 'MOVE', target);
}

function companionNear(state: WorldState, h: Human, radius = 3): boolean {
  return anyHumanWithin(state, h, radius, () => true);
}

// --- C-DAYS §4: plans are followed ---------------------------------------------------------------------------------

/** The minute from which each part of the day counts. */
const FROM: Record<PlanStep['when'], number> = { any: 0, morning: 6 * 60, midday: 11 * 60, afternoon: 14 * 60, evening: 17 * 60, night: 21 * 60 };

/**
 * The plan's steps in their order, each from its part of the day on and to its own target. A step they cannot do is
 * dropped, and so is the day's work that is left at 18:00.
 */
function followPlan(state: WorldState, h: Human, night: boolean): boolean {
  for (let i = 0; i < h.planSteps.length; i++) {
    const step = h.planSteps[i]!;
    if (step.fate) continue;
    if (step.when === 'night' ? !night : !night && minuteOfDay(state.tick) < FROM[step.when]) return false; // not yet
    const tooLate = step.when !== 'any' && (night ? step.when !== 'night' : step.when !== 'evening' && minuteOfDay(state.tick) >= HOME_BY);
    const awake = step.action === 'SLEEP' && !night && h.needs.energy >= 40;
    const target = aimOf(state, h, step.action, step.target);
    if (!tooLate && !awake && !tooFarInTheCold(state, h, target) && startAction(state, h, step.action, target)) {
      step.fate = 'begun';
      // The action carries the plan step so success/failure updates the real fate.
      if (h.action) (h.action.data ??= {}).planIndex = i;
      return true;
    }
    step.fate = 'dropped';
  }
  return false;
}

/** Things done with what one carries: they need no place, whatever the mind names. */
const ANYWHERE: ReadonlySet<string> = new Set(['EAT', 'CRAFT', 'REST', 'CARVE', 'WRITE', 'PROPHESY', 'OBSERVE_SKY', 'PRAY', 'MAKE_FIRE']);

/** Where to do what the mind has decided on: at what it named, if that is there; else at what fits best. */
function aimOf(state: WorldState, h: Human, action: PlanStep['action'], named: TargetRef | null): TargetRef | null {
  if (!named || ANYWHERE.has(action)) return guessTarget(state, h, action);
  if (named.kind === 'human') return named.id !== undefined && humanById(state, named.id)?.alive ? named : guessTarget(state, h, action);
  if (named.kind !== 'resourceKind') return named;
  const node = nearestNode(state, NODE_FOR_ITEM[named.id as ItemKind] ?? [named.id], h.x, h.y, 60);
  return node ? { kind: 'node', id: node.id } : guessTarget(state, h, action);
}

/** Nobody walks more than ten tiles from home in the cold because a plan says so. */
function tooFarInTheCold(state: WorldState, h: Human, target: TargetRef | null): boolean {
  const at = target ? targetTile(state, target, h) : null;
  if (!at || Math.max(Math.abs(at[0] - h.homeX), Math.abs(at[1] - h.homeY)) <= 10) return false;
  return h.needs.warmth < 60 || tileTempC(state, h.homeX, h.homeY, state.tick) < TOO_COLD_C;
}

const burials = new WeakMap<WorldState, { tick: number; any: boolean }>();
function unburied(state: WorldState): boolean {
  let entry = burials.get(state);
  if (!entry || entry.tick !== state.tick) {
    entry = {
      tick: state.tick,
      any: state.humans.some((o) => !o.alive && !o.laidToRest && o.deathCause !== null),
    };
    burials.set(state, entry);
  }
  return entry.any;
}

/** Short household routines in large villages. Followed people always use full
 * scoring. Plans, care and survival have already had first choice. Stagger the
 * routine by household member so neighbours still make independent decisions. */
function routine(state: WorldState, h: Human, night: boolean, minute: number): boolean {
  const n = h.needs;
  if (n.satiety < 67 && bestFood(h)) return startAction(state, h, 'EAT', null);
  if (n.hydration < 65) {
    const w = nearestWater(state, h.x, h.y);
    if (w) return startAction(state, h, 'DRINK', { kind: 'tile', x: w[0], y: w[1] });
  }
  if (night) return startAction(state, h, 'SLEEP', bedFor(state, h));
  if (minute >= 17 * 60) return startAction(state, h, 'SIT', eveningPlace(state, h));
  if (n.energy < 45) return startAction(state, h, 'REST', null);
  if (stageFor(ageOf(h, state.tick)) === 'child') return startAction(state, h, 'PLAY', somewhereToPlay(state, h));
  if (h.knowledge.includes('FARMING') && workSites(state, 'field').length) {
    for (const job of ['HARVEST', 'PLANT', 'TEND'] as const) {
      const target = guessTarget(state, h, job);
      if (target && startAction(state, h, job, target)) return true;
    }
  }
  const site = activeSiteFor(state, h, 14);
  if (site) {
    const missing = siteMissing(site);
    if (!missing.length || missing.some((m) => countItem(h, m.item as ItemKind) > 0)) {
      if (startAction(state, h, 'BUILD', { kind: 'structure', id: site.id })) return true;
    }
    for (const m of missing) {
      const g = GATHERING.find((g) => g.item === m.item);
      if (!g) continue;
      const target = workPlace(state, h, g);
      if (target && startAction(state, h, g.kind, target)) return true;
    }
  }
  if (n.social < 65) {
    const friend = someoneToVisit(state, h);
    if (friend && startAction(state, h, 'TALK', friend)) return true;
  }
  if (startAction(state, h, 'CRAFT', null)) return true;
  // Gather what we need near home, otherwise look at the full set of choices.
  for (const g of GATHERING) {
    if (!wantsMore(h, g)) continue;
    const place = workPlace(state, h, g);
    if (place && startAction(state, h, g.kind, place)) return true;
  }
  if (h.traits.curiosity > 0.5 && minute < 15 * 60) {
    const dest = somewhereNew(state, h);
    if (dest && startAction(state, h, 'EXPLORE', dest)) return true;
  }
  return startAction(state, h, 'SIT', null);
}

/**
 * Layer 1 (C-UTILITY). Returns true when an action was started.
 * Emergencies are checked first, in contract order, and only they interrupt.
 */
export function decide(state: WorldState, h: Human, opts: DecideOptions = {}): boolean {
  if (!h.alive || h.action) return false;
  const n = h.needs;
  const night = opts.night ?? (isNightTick(state.tick) && !isUpEarly(state, h));
  const minute = minuteOfDay(state.tick);
  const stage = stageFor(ageOf(h, state.tick));

  // Forced decision (Layer 2 hook) — plans and minds use this.
  if (h.forcedAction) {
    const kind = h.forcedAction;
    const target = aimOf(state, h, kind, h.forcedTarget ?? null);
    h.forcedAction = null;
    delete h.forcedTarget;
    if (!tooFarInTheCold(state, h, target) && startAction(state, h, kind, target)) return true;
  }

  const emergency = (kind: Parameters<typeof tryEmergency>[2]) => tryEmergency(state, h, kind);
  if (opts.emergencyOverride) return emergency(opts.emergencyOverride);

  // 1. FLEE
  const threat = n.safety < 30 && state.herds.find((x) => x.kind === 'wolf' && Math.max(Math.abs(x.x - h.x), Math.abs(x.y - h.y)) <= 3);
  if (threat && n.safety < 30) {
    h.needs.safety = clamp100(h.needs.safety - 20);
    if (startAction(state, h, 'FLEE', { kind: 'tile', x: h.x, y: h.y })) return true;
  }
  // 2. DRINK
  if (n.hydration < 15 && emergency('drink')) return true;
  // 3. EAT or FORAGE
  if (n.satiety < 10 && emergency('eat')) return true;
  // 4. WARM or shelter
  if (n.warmth < 15 && emergency('warm')) return true;
  // 5. SLEEP
  if (n.energy < 5 && emergency('sleep')) return true;

  // Survival tier before work: keep a food stock, drink early, sleep at night.
  const foodStock = foodUnits(h);
  if (n.hydration < 45) {
    const w = nearestWater(state, h.x, h.y);
    if (w && startAction(state, h, 'DRINK', Math.max(Math.abs(w[0] - h.x), Math.abs(w[1] - h.y)) <= 1 ? null : { kind: 'tile', x: w[0], y: w[1] })) return true;
  }
  if (n.satiety < 35 || foodStock < 3) {
    if (n.satiety < 35) {
      if (bestFood(h) && startAction(state, h, 'EAT', null)) return true;
      if (canEat(state, h, null) && startAction(state, h, 'EAT', null)) return true;
      const source = nearestFoodStore(state, h, 20);
      if (source && startAction(state, h, 'EAT', { kind: 'structure', id: source.structure.id })) return true;
    }
    const nf =
      nearestNode(state, FOOD_NODE_KINDS, h.homeX, h.homeY, 20) ??
      nearestNode(state, FOOD_NODE_KINDS, h.x, h.y, 80);
    if (nf && startAction(state, h, 'FORAGE', { kind: 'node', id: nf.id })) return true;
  }
  if (n.warmth < 40) {
    const place = warmPlace(state, h);
    if (place && reachable(state, h, place) && startAction(state, h, 'WARM', place)) return true;
  }
  // Bootstrap a shelter when the cold is a daily problem (SHELTER known).
  if (n.warmth < 75 && h.knowledge.includes('SHELTER') && !state.structures.some((st) => (st.kind === 'lean_to' || st.kind === 'hut') && Math.max(Math.abs(st.x - h.homeX), Math.abs(st.y - h.homeY)) <= 12)) {
    if (countItem(h, 'wood') < 6 && startAction(state, h, 'GATHER_WOOD', null)) return true;
    if (startAction(state, h, 'BUILD', null)) return true;
  }
  // Convalesce by the fire while health recovers.
  if (n.health < 45) {
    // C-SURVIVAL §10: health only comes back above 50 food and 50 water, so eat and drink past that first.
    if (n.satiety < 65) {
      if (bestFood(h) && startAction(state, h, 'EAT', null)) return true;
      const source = nearestFoodStore(state, h, 20);
      if (source && startAction(state, h, 'EAT', { kind: 'structure', id: source.structure.id })) return true;
      if (canEat(state, h, null) && startAction(state, h, 'EAT', null)) return true;
      const nf = nearestNode(state, FOOD_NODE_KINDS, h.x, h.y, 20);
      if (nf && startAction(state, h, 'FORAGE', { kind: 'node', id: nf.id })) return true;
    }
    if (n.hydration < 65) {
      const w = nearestWater(state, h.x, h.y);
      if (w && startAction(state, h, 'DRINK', Math.max(Math.abs(w[0] - h.x), Math.abs(w[1] - h.y)) <= 1 ? null : { kind: 'tile', x: w[0], y: w[1] })) return true;
    }
    const place = warmPlace(state, h);
    if (place && startAction(state, h, 'WARM', place)) return true;
  }
  // Come home before dark, or as soon as it turns cold, rather than sleeping out.
  if ((minute >= 16 * 60 || minute < 6 * 60 || n.warmth < 55) && Math.max(Math.abs(h.homeX - h.x), Math.abs(h.homeY - h.y)) > 5) {
    if (startAction(state, h, 'MOVE', { kind: 'tile', x: h.homeX, y: h.homeY })) return true;
  }
  if (night && n.energy < 60 && startAction(state, h, 'SLEEP', bedFor(state, h))) return true;

  // C-REFUGE §3: the village's great work goes before all other work in the day.
  if (state.flood) {
    if (!night && minute >= 6 * 60 && minute < 17 * 60) {
      const great = greatWorkIntent(state, h);
      if (great && startAction(state, h, great.action, great.target)) return true;
    }
    // Those who chose carry_up bring food up; the builders join them when done.
    if (!night) {
      const carry = carryUpIntent(state, h);
      if (carry && startAction(state, h, carry.action, carry.target)) return true;
    }
  }

  if (followPlan(state, h, night)) return true;

  if(livingCount(state)>80 && h.lod==='BACKGROUND' && (Math.floor(state.tick/6)+h.id)%4!==0 && routine(state,h,night,minute)) return true;

  // Non-emergency: score candidate actions.
  const rng = new Rng([...state.rng.utility!] as [number, number, number, number]);
  const r = rng.next();
  state.rng.utility = rng.s;

  // C-DAYS §5: from 17:00 people come together. By day, whatever they have already done today is worth less each time.
  const evening = !night && minute >= 17 * 60;
  const done = doneToday(state, h);
  type Kind = Parameters<typeof startAction>[2];
  const candidates: Array<{ kind: Kind; target: TargetRef | null | (() => TargetRef | null); score: number }> = [];
  /** A target that takes some looking for is a function, called only when this is what they would do next; null means there is none. */
  const push = (kind: Kind, target: TargetRef | null | (() => TargetRef | null), score: number) => {
    // startAction checks the chosen candidate, including its resolved target.
    const again = evening && kind === 'SIT' ? 0 : (kind === 'EXPLORE' ? ANOTHER_WALK : SAME_AGAIN) * (done[kind] ?? 0);
    // Reachability is checked lazily in the selection loop (startAction), so
    // an idle person pays for one path search instead of one per candidate.
    candidates.push({ kind, target, score: score - again + requireBonus(state, h, kind) });
  };

  const weightOf = (kind: string, extra = 0): number => {
    let score = extra;
    for (const [need, w] of NEEDS_OF.get(kind) ?? []) score += w * urg(n[need]);
    return score;
  };

  const workBonus = h.traits.diligence * 25;
  const water = nearestWater(state, h.x, h.y);
  const waterFar = water ? Math.max(Math.abs(water[0] - h.x), Math.abs(water[1] - h.y)) : Infinity;
  if (water) push('DRINK', { kind: 'tile', x: water[0], y: water[1] }, weightOf('DRINK') - 2 * waterFar);
  if (bestFood(h)) push('EAT', null, weightOf('EAT'));
  else {
    const source = nearestFoodStore(state, h, 22);
    if (source) {
      const d = Math.max(Math.abs(source.structure.x - h.x), Math.abs(source.structure.y - h.y));
      push('EAT', { kind: 'structure', id: source.structure.id }, weightOf('EAT', 4) - d * 0.8);
    } else if (canEat(state, h, null)) {
      push('EAT', null, weightOf('EAT', -4));
    }
  }
  const foodNode = nearestNode(state, FOOD_NODE_KINDS, h.x, h.y, Infinity);
  if (foodNode) push('FORAGE', { kind: 'node', id: foodNode.id }, weightOf('FORAGE', -2 * Math.max(Math.abs(foodNode.x - h.x), Math.abs(foodNode.y - h.y)) * 0.2));
  const workHour = minute < 17 * 60;
  if (!night && workHour) {
    // A hunt is worthwhile when a wild herd passes close and the household needs food.
    if (n.satiety < 80 && !countItem(h, 'meat') && !countItem(h, 'cooked_meat') && nearbyGame(state, h)) {
      const opportunity = h.traits.courage * 10 + (countItem(h, 'spear') > 0 ? 6 : 0);
      push('HUNT', null, workBonus * 0.5 + weightOf('HUNT', opportunity));
    }
    if (hasDiscovery(h, 'FISHING')) {
      const fishNode = nearestNode(state, FISH_NODE_KINDS, h.x, h.y, 40);
      if (fishNode) {
        const distance = Math.max(Math.abs(h.x - fishNode.x), Math.abs(h.y - fishNode.y));
        push('FISH', { kind: 'node', id: fishNode.id }, workBonus * 0.5 + weightOf('FISH', -2 - 0.4 * distance));
      }
    }
  }
  push('SLEEP', night ? bedFor(state, h) : null, weightOf('SLEEP', night ? 40 : -30));
  push('REST', null, weightOf('REST', night ? -10 : 0));

  const fire = nearestLitFire(state, h);
  if (fire) push('WARM', { kind: 'structure', id: fire.id }, weightOf('WARM') - 2 * Math.max(Math.abs(fire.x - h.x), Math.abs(fire.y - h.y)));
  if (!fire && n.warmth < 70) {
    const shelter = nearestShelter(state, h);
    if (shelter) push('WARM', shelter, weightOf('WARM') - 2 * Math.max(Math.abs((shelter as { x: number }).x - h.x), Math.abs((shelter as { y: number }).y - h.y)) * 0.5);
  }
  const pit = workSites(state,'fire_pit').find((s) => s.kind === 'fire_pit' && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 6);
  if (pit) push('MAKE_FIRE', { kind: 'structure', id: pit.id }, weightOf('MAKE_FIRE', -5));

  // Company, play and looking around.
  if (!night) {
    push('TALK', () => someoneToVisit(state, h), weightOf('TALK', h.traits.sociability * 25 - 4));
    // R5.5: the soft-hearted sometimes try to make peace with a rival.
    if (h.traits.empathy > 0.3) {
      let rival: Human | null = null;
      let bestDistance = Infinity;
      for (const tie of tieNeighbors(state, h.id)) {
        if (tie.bond !== 'rival') continue;
        const otherId = tie.a === h.id ? tie.b : tie.a;
        const o = humanById(state, otherId);
        if (!o || !o.alive || o.id === h.id) continue;
        const aff = getRegardRaw(state, h.id, o.id).affinity;
        if (aff <= -60) continue;
        const d = Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y));
        if (d > 10) continue;
        if (d < bestDistance || (d === bestDistance && (rival === null || o.id < rival.id))) {
          rival = o;
          bestDistance = d;
        }
      }
      if (rival) {
        push('TALK', { kind: 'human', id: rival.id }, 6 + h.traits.empathy * 8 - bestDistance * 0.4);
      }
    }
    // R5.4/R5.5: single adults court eligible neighbours and bond when trust allows.
    if (stage === 'adult' && h.partnerId === null && minute < 18 * 60) {
      const match = nearestTo(state,h,16,o=>
          o.partnerId === null && o.sex !== h.sex && stageFor(ageOf(o,state.tick))==='adult' &&
          !o.parents.includes(h.id) && !h.parents.includes(o.id) && !h.parents.some(p=>p!==null && o.parents.includes(p)));
      const eligible = match?.kind==='human' && match.id!==undefined ? humanById(state,match.id) : null;
      if (eligible) {
        const tie = tieBetween(state, h.id, eligible.id);
        const affinity = getRegardRaw(state, h.id, eligible.id).affinity;
        const back = getRegardRaw(state, eligible.id, h.id).affinity;
        const dist = Math.max(Math.abs(eligible.x - h.x), Math.abs(eligible.y - h.y));
        if ((tie?.familiarity ?? 0) >= 45 && affinity >= 50 && back >= 50) {
          push('BOND', { kind: 'human', id: eligible.id }, weightOf('BOND', 24 + h.traits.sociability * 10) - dist * 0.3);
        } else {
          push('COURT', { kind: 'human', id: eligible.id }, weightOf('COURT', 10 + h.traits.sociability * 12) - dist * 0.5);
        }
      }
    }
    // R5.4: migration is a rare response to crowding or a restless nature.
    if (stage === 'adult' && h.traits.curiosity > 0.55 && minute < 12 * 60 && (h.actionCounts.MIGRATE ?? 0) === 0) {
      const crowd = state.humans.filter((o) => o.alive && Math.max(Math.abs(o.homeX - h.homeX), Math.abs(o.homeY - h.homeY)) <= 10).length;
      if (crowd >= 12 && h.traits.curiosity > 0.55) {
        push('MIGRATE', () => somewhereNew(state, h), h.traits.curiosity * 6);
      }
    }
    // R5.4: a nearby active or pending mob can draw in someone already angry at its target.
    const mobInciter = state.pendingMob ? state.humans.find((o) => o.id === state.pendingMob!.inciterId && o.alive) : undefined;
    if (mobInciter && stage !== 'infant' && !state.pendingMob!.joined.includes(h.id)) {
      const target = state.humans.find((o) => o.id === state.pendingMob!.targetId);
      if (target && getRegardRaw(state, h.id, mobInciter.id).affinity - getRegardRaw(state, h.id, target.id).affinity > 20) {
        push('JOIN_MOB', { kind: 'human', id: mobInciter.id }, 12 + h.traits.courage * 10);
      }
    }
    // R5.4: climbing a summit or old road is a curiosity-driven outing.
    if (minute < 14 * 60 && h.traits.curiosity > 0.35 && stage !== 'child') {
      const [sx, sy] = summitOf(state);
      if (Math.max(Math.abs(sx - h.x), Math.abs(sy - h.y)) <= 6) push('CLIMB', { kind: 'tile', x: sx, y: sy }, h.traits.curiosity * 10);
    }
    if (minute < 15 * 60 && Math.min(n.satiety, n.hydration, n.energy, n.warmth) > 60) {
      push('EXPLORE', () => somewhereNew(state, h), h.traits.curiosity * 30 + ((h.actionCounts.EXPLORE ?? 0) < LOOKED_AROUND ? 45 : 0));
    }
    if (evening) push('SIT', eveningPlace(state, h), 26 + h.traits.sociability * 8);
    else push('SIT', null, companionNear(state, h) ? 5 + h.traits.sociability * 10 : 2);
    if (water && waterFar <= 12) push('SIT_BY_WATER', { kind: 'tile', x: water[0], y: water[1] }, 4 + h.traits.curiosity * 6);
    push('WANDER', () => aFewSteps(state, h), 4);
  }
  if (stage === 'infant') push('PLAY', null, weightOf('PLAY', h.traits.sociability * 10));
  if (stage === 'child') push('PLAY', () => somewhereToPlay(state, h), weightOf('PLAY', h.traits.sociability * 10 + 12));
  if (night && state.weatherTable.length > 0) push('OBSERVE_SKY', null, h.traits.curiosity * 20 + 10);

  // Work: gathering until there is enough, making what they lack, a roof where one is missing.
  // C-CONSTRUCTION: an adult near home starts the next needed structure; everyone
  // then feeds and builds the active site before starting another.
  if (!night && workHour && stage === 'adult' && Math.max(Math.abs(h.homeX - h.x), Math.abs(h.homeY - h.y)) <= 5) {
    ensureDesiredSite(state, h);
  }
  const site = !night && workHour ? activeSiteFor(state, h, livingCount(state)>80 ? 18 : 34) : null;
  if (!night && workHour && site) {
    const missing = siteMissing(site);
    // R5.5: working beside a rival is less appealing.
    const rivalryPenalty = hasRivalNear(state, h, 4) ? 12 : 0;
    if (missing.length === 0) {
      push('BUILD', { kind: 'structure', id: site.id }, workBonus * 0.7 + 8 - rivalryPenalty);
    } else {
      if (missing.some((m) => countItem(h, m.item as ItemKind) > 0)) {
        push('BUILD', { kind: 'structure', id: site.id }, workBonus * 0.7 + 10 - rivalryPenalty);
      }
      const pick = missing[(Math.floor(state.tick / 144) + h.id) % missing.length]!;
      const gatherKind = gatheringActionFor(pick.item);
      const place = placeForMaterial(state, h, pick.item);
      if (gatherKind && place?.kind === 'node' && typeof place.id === 'number') {
        push(gatherKind, place, workBonus * 0.7 + 7);
      }
    }
  }
  if (!night && workHour) {
    push('REPAIR', () => guessTarget(state,h,'REPAIR'), workBonus * 0.5 + 4 - (hasRivalNear(state, h, 4) ? 8 : 0));
  }
  // P7.1 C-MESSENGER: the messenger spreads the word.
  if (state.messengerId === h.id) push('PREACH', null, workBonus + 8);
  if (!night && minute < 18 * 60) {
    for (const g of GATHERING) {
      if (!wantsMore(h, g)) continue;
      const short = g.item === 'wood' && countItem(h, 'wood') < 2 ? 15 : 0;
      // C-TECH: do not let a busy construction queue starve first discoveries.
      const tech =
        g.item === 'flint' && (!hasDiscovery(h, 'STONE_TOOLS') || !hasDiscovery(h, 'FIRE'))
          ? 10
          : g.item === 'reeds' && !hasDiscovery(h, 'BASKETRY')
            ? 8
            : g.item === 'clay' && hasDiscovery(h, 'FIRE') && !hasDiscovery(h, 'POTTERY')
              ? 6
              : 0;
      push(g.kind, () => workPlace(state, h, g), workBonus + g.score + short + tech);
    }
  }
  push('CRAFT', null, workBonus + 3);
  if (!night && workHour && hasBuildingToDo(state, h)) push('BUILD', null, workBonus + (n.warmth < 75 ? 10 : 0));

  // Fields: plant, tend and harvest, and herd penned goats, once discovered.
  if (!night && workHour && workSites(state,'field').length) {
    const empty = nearestWork(state, h, (f) => f.kind === 'field' && f.builtTick !== null && f.data.plantedDay === undefined && f.data.ripe !== 1, 'PLANT');
    const today = Math.floor(state.tick / 144);
    const growing = nearestWork(state, h, (f) => f.kind === 'field' && f.builtTick !== null && typeof f.data.plantedDay === 'number' && f.data.ripe !== 1 && f.data.tendedDay !== today, 'TEND');
    const ripe = nearestWork(state, h, (f) => f.kind === 'field' && f.builtTick !== null && f.data.ripe === 1, 'HARVEST');
    if (hasDiscovery(h, 'FARMING') && empty && hasSeed(state, h)) {
      push('PLANT', { kind: 'structure', id: empty.id }, workBonus + 14);
    } else if (hasDiscovery(h, 'FARMING') && empty) {
      const wild = nearestNode(state, ['wild_grain'], h.x, h.y, 60);
      if (wild) push('FORAGE', { kind: 'node', id: wild.id }, workBonus + 16);
    }
    if (growing) push('TEND', { kind: 'structure', id: growing.id }, workBonus * 0.5 + 5);
    if (ripe) push('HARVEST', { kind: 'structure', id: ripe.id }, workBonus + 22);
  }
  if (!night && minute < 15 * 60 && hasDiscovery(h, 'DOMESTICATION') && state.herds.some((x) => x.kind === 'goat' && x.size > 0)) {
    const day = Math.floor(state.tick / 144);
    const pen = nearestWork(state, h, (s) => s.kind === 'pen' && s.builtTick !== null && s.data.herdedDay !== day, 'HERD');
    if (pen) push('HERD', { kind: 'structure', id: pen.id }, workBonus * 0.6 + 6);
  }
  if (!night && workHour && hasDiscovery(h, 'COOKING') && state.structures.some((s) => s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick)) {
    const cookFire = nearestWork(state, h, (s) => s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick, null);
    if (cookFire && (countItem(h, 'meat') > 0 || countItem(h, 'fish') > 0)) push('COOK', { kind: 'structure', id: cookFire.id }, workBonus + 10);
  }
  if (!night && workHour && hasDiscovery(h, 'CARVING') && countItem(h, 'stone_knife') > 0 && (countItem(h, 'stone') >= 4 || countItem(h, 'wood') >= 4)) {
    // One idol gives a people its first god. After that carving is a decision of the mind, not a daily chore.
    const hasGod = state.deities.some((d) => d.peopleId === h.peopleId) || state.artifacts.some((a) => a.kind === 'idol' && a.deityId === null);
    // An idol takes hours. Until it is done nobody else of the same people begins one as a chore.
    const begun = () => state.humans.some((o) => o.alive && o.id !== h.id && o.peopleId === h.peopleId && o.action?.kind === 'CARVE');
    if (!hasGod && !begun()) push('CARVE', null, workBonus + 2);
  }
  const corpse = !unburied(state) || night || stage==='child' || stage==='infant' ? undefined : state.humans
    .filter((o) => !o.alive && !o.laidToRest && o.deathCause !== null && !state.structures.some((st) => st.kind === 'grave' && st.data.bodyId === o.id))
    .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)))[0];
  if (!night && corpse && stage !== 'child' && stage !== 'infant') {
    push('BURY', { kind: 'tile', x: corpse.x, y: corpse.y }, workBonus + 18 - Math.max(Math.abs(corpse.x - h.x), Math.abs(corpse.y - h.y)));
  }
  if (!night && workHour && h.knowledge.length > 0 && stage !== 'child' && stage !== 'infant') {
    push('TEACH', () => nearestTo(state, h, 8, (o) => ageOf(o, state.tick) >= 6 && h.knowledge.some((d) => !o.knowledge.includes(d))), workBonus * 0.5);
  }

  for (const c of candidates) c.score += (night && !['SLEEP', 'WARM'].includes(c.kind) ? -20 : 0) + r * 2;
  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates) {
    if (typeof c.target !== 'function') {
      if (startAction(state, h, c.kind, c.target)) return true;
      continue;
    }
    const target = c.target();
    if (target && startAction(state, h, c.kind, target)) return true;
  }
  return startAction(state, h, 'WANDER', null);
}

/** Where to lie down: under the nearest roof, or else by a burning fire, at most 12 tiles away; otherwise where they are. */
function bedFor(state: WorldState, h: Human): TargetRef | null {
  const close = (t: TargetRef | null): boolean => {
    const at = t ? targetTile(state, t, h) : null;
    return at !== null && Math.max(Math.abs(at[0] - h.x), Math.abs(at[1] - h.y)) <= 12;
  };
  const roof = nearestShelter(state, h);
  if (close(roof)) return roof;
  const fire = nearestLitFire(state, h);
  const byFire: TargetRef | null = fire ? { kind: 'structure', id: fire.id } : null;
  return close(byFire) ? byFire : null;
}

function guessTarget(state: WorldState, h: Human, kind: Parameters<typeof startAction>[2]): TargetRef | null {
  if (kind === 'DRINK' || kind === 'SIT_BY_WATER') {
    const w = nearestWater(state, h.x, h.y);
    return w ? { kind: 'tile', x: w[0], y: w[1] } : null;
  }
  if (kind === 'FORAGE') {
    const n = nearestNode(state, FOOD_NODE_KINDS, h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_WOOD') {
    const n = nearestNode(state, TIMBER_NODE_KINDS, h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_STONE') {
    const n = nearestNode(state, STONE_NODE_KINDS, h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_REEDS') {
    const n = nearestNode(state, REED_NODE_KINDS, h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_CLAY') {
    const n = nearestNode(state, CLAY_NODE_KINDS, h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'WARM' || kind === 'TEND_FIRE') {
    const f = nearestLitFire(state, h);
    return f ? { kind: 'structure', id: f.id } : null;
  }
  if (kind === 'MAKE_FIRE') {
    const hearth = hearthOf(state, h);
    return hearth ? { kind: 'structure', id: hearth.id } : null;
  }
  if (kind === 'HUNT') {
    const herd = nearbyGame(state, h);
    return herd ? { kind: 'tile', x: Math.floor(herd.x), y: Math.floor(herd.y) } : null;
  }
  if (kind === 'FISH') {
    const n = nearestNode(state, FISH_NODE_KINDS, h.x, h.y, 40);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'EAT') {
    const source = nearestFoodStore(state, h, 22);
    return source ? { kind: 'structure', id: source.structure.id } : null;
  }
  if (kind === 'COOK') {
    const fire = nearestLitFire(state, h);
    return fire ? { kind: 'structure', id: fire.id } : null;
  }
  if (kind === 'PLANT') {
    const field = nearestWork(state, h, (s) => s.kind === 'field' && s.builtTick !== null && typeof s.data.plantedDay !== 'number', 'PLANT');
    return field ? { kind: 'structure', id: field.id } : null;
  }
  if (kind === 'TEND') {
    const field = nearestWork(state, h, (s) => s.kind === 'field' && s.builtTick !== null && typeof s.data.plantedDay === 'number' && s.data.ripe !== 1, 'TEND');
    return field ? { kind: 'structure', id: field.id } : null;
  }
  if (kind === 'HARVEST') {
    const field = nearestWork(state, h, (s) => s.kind === 'field' && s.builtTick !== null && s.data.ripe === 1, 'HARVEST');
    return field ? { kind: 'structure', id: field.id } : null;
  }
  if (kind === 'HERD') {
    const pen = nearestWork(state, h, (s) => s.kind === 'pen' && s.builtTick !== null, 'HERD');
    return pen ? { kind: 'structure', id: pen.id } : null;
  }
  if (kind === 'CARE') {
    const ward = careTargetFor(state, h);
    return ward ? { kind: 'human', id: ward.id } : null;
  }
  if (kind === 'BURY') {
    const body = state.humans.find((o) => !o.alive && !o.laidToRest && o.deathCause !== null && !state.structures.some((st) => st.kind === 'grave' && st.data.bodyId === o.id));
    return body ? { kind: 'tile', x: body.x, y: body.y } : null;
  }
  if (kind === 'REPAIR') {
    const s = nearestWork(state, h, (x) => x.builtTick !== null && x.condition > 0 && x.condition < 85, 'REPAIR');
    return s ? { kind: 'structure', id: s.id } : null;
  }
  if (kind === 'CLIMB') {
    const [x, y] = summitOf(state);
    return { kind: 'tile', x, y };
  }
  if (kind === 'CROSS') {
    const ford = state.map!.fords[0];
    return ford ? { kind: 'tile', x: ford[0], y: ford[1] } : null;
  }
  if (kind === 'MIGRATE') {
    const target = somewhereNew(state, h);
    return target ?? { kind: 'tile', x: h.homeX + 8, y: h.homeY };
  }
  if (kind === 'JOIN_MOB') {
    const inciter = state.pendingMob ? state.humans.find((o) => o.id === state.pendingMob!.inciterId) : state.mobs.flatMap((m) => m.memberIds).map((id) => state.humans.find((o) => o.id === id)).find((o) => o?.alive);
    return inciter ? { kind: 'human', id: inciter.id } : null;
  }
  if (kind === 'WORSHIP' || kind === 'OFFER') {
    const site = ritualSiteFor(state, h, 10);
    return site ? { kind: 'tile', x: site.x, y: site.y } : null;
  }
  if (kind === 'TALK') return someoneToVisit(state, h) ?? nearestTo(state, h, 12, () => true);
  if (kind === 'TEACH') return nearestTo(state, h, 12, (o) => ageOf(o, state.tick) >= 6 && h.knowledge.some((d) => !o.knowledge.includes(d)));
  if (kind === 'EXPLORE') return somewhereNew(state, h) ?? aFewSteps(state, h);
  if (kind === 'WANDER') return aFewSteps(state, h);
  if (kind === 'PLAY') return somewhereToPlay(state, h);
  if (kind === 'SLEEP') return bedFor(state, h);
  if (kind === 'SIT') return minuteOfDay(state.tick) >= 17 * 60 ? eveningPlace(state, h) : null;
  return null;
}

/** C-ACTIONS: thirst, hunger or cold wakes a sleeper once it is an emergency, if there is something they can do about it. */
export function wakeInEmergency(state: WorldState, h: Human): void {
  const n = h.needs;
  const kind = n.hydration < 15 ? 'drink' : n.satiety < 10 ? 'eat' : n.warmth < 15 ? 'warm' : null;
  if (kind === null) return;
  const asleep = h.action;
  h.action = null;
  if (!tryEmergency(state, h, kind)) h.action = asleep;
}

function tryEmergency(state: WorldState, h: Human, kind: 'drink' | 'eat' | 'warm' | 'sleep' | 'flee'): boolean {
  if (kind === 'drink') {
    const w = nearestWater(state, h.x, h.y);
    if (w) {
      if (Math.max(Math.abs(w[0] - h.x), Math.abs(w[1] - h.y)) <= 1) return startAction(state, h, 'DRINK', null);
      return startAction(state, h, 'DRINK', { kind: 'tile', x: w[0], y: w[1] });
    }
    return false;
  }
  if (kind === 'eat') {
    if (bestFood(h)) return startAction(state, h, 'EAT', null);
    if (canEat(state, h, null)) return startAction(state, h, 'EAT', null);
    const source = nearestFoodStore(state, h, 30);
    if (source) return startAction(state, h, 'EAT', { kind: 'structure', id: source.structure.id });
    const n = nearestNode(state, FOOD_NODE_KINDS, h.x, h.y, 60);
    if (n) return startAction(state, h, 'FORAGE', { kind: 'node', id: n.id });
    return false;
  }
  if (kind === 'warm') {
    const place = warmPlace(state, h);
    const at = place ? targetTile(state, place, h) : null;
    const near = at !== null && Math.max(Math.abs(at[0] - h.x), Math.abs(at[1] - h.y)) <= 10;
    if (near) return startAction(state, h, 'WARM', place);
    // Too far from any warm place: light a fire here if we know how and hold wood.
    if (h.knowledge.includes('FIRE') && countItem(h, 'wood') > 0) {
      if (startAction(state, h, 'MAKE_FIRE', null)) return true;
    }
    return place ? startAction(state, h, 'WARM', place) : false;
  }
  if (kind === 'sleep') return startAction(state, h, 'SLEEP', null);
  return startAction(state, h, 'FLEE', null);
}

/**
 * The neediest small child of this person, if any needs tending.
 * Checked before habits: a habit must never starve a baby.
 */
const youngChildCache = new WeakMap<WorldState, { tick: number; arr: WorldState['humans']; len: number; young: Human[] }>();

export function careTargetFor(state: WorldState, h: Human): Human | null {
  const stage = stageFor(ageOf(h, state.tick));
  if (stage === 'infant' || stage === 'child') return null;
  // P8.3: scan for infants once per tick, not once per idle adult.
  let cache = youngChildCache.get(state);
  if (!cache || cache.tick !== state.tick || cache.arr !== state.humans || cache.len !== state.humans.length) {
    const young: Human[] = [];
    for (const o of state.humans) {
      if (o.alive && ageOf(o, state.tick) < 3) young.push(o);
    }
    cache = { tick: state.tick, arr: state.humans, len: state.humans.length, young };
    youngChildCache.set(state, cache);
  }
  // C-SURVIVAL §8: your own household's small children first, wherever they are; a neighbour's only close by and badly off.
  const needy = cache.young.filter((o) => {
    if (o.id === h.id) return false;
    const low = Math.min(o.needs.hydration, o.needs.satiety);
    const own = h.children.includes(o.id) || (h.householdId !== null && o.householdId === h.householdId);
    const d = Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y));
    const kinOrFriend =
      h.parents.includes(o.id) ||
      o.parents.includes(h.id) ||
      h.parents.some((p) => p !== null && o.parents.includes(p)) ||
      state.ties.some((t) => ((t.a === h.id && t.b === o.id) || (t.a === o.id && t.b === h.id)) && t.bond === 'friend');
    if (own) return low < 70;
    if (kinOrFriend) return low < 55 && d <= 12;
    return low < 40 && d <= 8;
  });
  if (needy.length === 0) return null;
  needy.sort((a, b) => a.needs.hydration + a.needs.satiety - (b.needs.hydration + b.needs.satiety));
  return needy[0] ?? null;
}

export interface CreateHumanOptions {
  name: string;
  sex: 'F' | 'M';
  traits?: Partial<import('@qh/contracts').Traits>;
  surprise?: boolean;
  ageYears?: number;
  x: number;
  y: number;
}

export function buildHuman(state: WorldState, opts: CreateHumanOptions): Human {
  if (!NAME_RE.test(opts.name)) throw new Error('invalid_input');
  const id = ++state.counters.human!;
  const ageYears = opts.ageYears ?? 18;
  if (ageYears < 16 || ageYears > 40) throw new Error('invalid_input');
  const rng = new Rng([...state.rng.humans!] as [number, number, number, number]);
  const traits = freshTraits();
  for (const key of Object.keys(traits) as Array<keyof typeof traits>) {
    if (opts.traits?.[key] !== undefined) traits[key] = clamp01(opts.traits[key]!);
    else if (opts.surprise) traits[key] = round3(rng.next());
  }
  state.rng.humans = rng.s;
  const skin = Math.floor(rng.next() * 6);
  const hair = Math.floor(rng.next() * 6);
  const hairStyle = Math.floor(rng.next() * 6);
  const clothingHue = Math.floor(rng.next() * 360);
  state.rng.humans = rng.s;
  const h: Human = {
    id,
    name: opts.name,
    sex: opts.sex,
    birthTick: state.tick - Math.round(ageYears * 17280),
    generation: 1,
    parents: [null, null],
    partnerId: null,
    children: [],
    peopleId: state.people[0]?.id ?? 1,
    householdId: null,
    appearance: { skin, hair, hairStyle, clothingHue },
    traits,
    needs: fullNeeds(),
    mood: 65,
    emotionBias: 0,
    x: opts.x,
    y: opts.y,
    action: null,
    path: null,
    pathIndex: 0,
    inventory: [],
    itemSources: {},
    ruleKeeps: [],
    knowledge: [],
    skills: freshSkills(),
    roles: [],
    influence: 0,
    roleActs: {},
    lod: 'BACKGROUND',
    planSteps: [],
    forcedAction: null,
    belief: freshBelief(),
    alive: true,
    deathTick: null,
    deathCause: null,
    illUntilTick: null,
    conceivedTick: null,
    pregnantUntilTick: null,
    postpartumUntilTick: null,
    carerId: null,
    followingId: null,
    homeX: opts.x,
    homeY: opts.y,
    recentActions: [],
    actionCounts: {},
    visited: [],
    lastUnderRoofTick: null,
    bondsTestedDay: null,
    lifeSummary: '',
    recentMoments: [],
    mind: { planDebt: 0, reflectDebt: 0, lastPlanTick: null, lastReflectTick: null },
    lexicon: {},
    heardWords: {},
    privateWords: {},
    lexiconLearned: false,
    recentLines: [],
  };
  return h;
}

export { addItem, emit };
