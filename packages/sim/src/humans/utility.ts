import { requireBonus } from '../covenant/checker.js';
import { TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human } from './model.js';
import { clamp01, clamp100, fullNeeds, freshBelief, freshSkills, freshTraits, NAME_RE, round3, stageFor, ageOf, type TargetRef } from './model.js';
import { canReachTarget, canStart, startAction, targetTile, waterAccessTiles } from './actions.js';
import { Rng } from '@qh/contracts';
import { addItem } from './items.js';
import { bestFood } from './items.js';
import { countItem } from './items.js';

interface Derived {
  water: Array<[number, number]>;
  waterSorted?: boolean;
}

const derivedCache = new Map<string, Derived>();

function derived(state: WorldState): Derived {
  const key = `${state.map!.size}:${state.map!.seed}`;
  const hit = derivedCache.get(key);
  if (hit) return hit;
  const d: Derived = { water: waterAccessTiles(state) };
  derivedCache.set(key, d);
  return d;
}

export function nearestWater(state: WorldState, x: number, y: number): [number, number] | null {
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (const [wx, wy] of derived(state).water) {
    const d = Math.max(Math.abs(wx - x), Math.abs(wy - y));
    if (d < bestD) {
      bestD = d;
      best = [wx, wy];
    }
  }
  return best;
}

// kind-filtered node lists keep state.nodes order (same tie-breaking) but skip
// the thousands of unrelated nodes on big maps.
const nodeKindsIndex = new WeakMap<WorldState, { arr: WorldState['nodes']; len: number; byKey: Map<string, WorldState['nodes']> }>();
function nodesOfKinds(state: WorldState, kinds: string[]): WorldState['nodes'] {
  let hit = nodeKindsIndex.get(state);
  if (!hit || hit.arr !== state.nodes || hit.len !== state.nodes.length) {
    const byKey = new Map<string, WorldState['nodes']>();
    const kindSet = new Set<string>();
    for (const n of state.nodes) kindSet.add(n.kind);
    for (const k of kindSet) byKey.set(k, state.nodes.filter((n) => n.kind === k));
    hit = { arr: state.nodes, len: state.nodes.length, byKey };
    nodeKindsIndex.set(state, hit);
  }
  const key = [...kinds].sort().join('|');
  const cached = hit.byKey.get(key);
  if (cached) return cached;
  const list = state.nodes.filter((n) => kinds.includes(n.kind));
  hit.byKey.set(key, list);
  return list;
}

export function nearestNode(state: WorldState, kinds: string[], x: number, y: number, maxDist = Infinity): { id: number; x: number; y: number; qty: number } | null {
  let best: { id: number; x: number; y: number; qty: number } | null = null;
  let bestD = maxDist;
  for (const n of nodesOfKinds(state, kinds)) {
    if (n.qty <= 0) continue;
    const d = Math.max(Math.abs(n.x - x), Math.abs(n.y - y));
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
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
  for (const s of state.structures) {
    if (s.kind !== 'fire_pit' || s.litUntilTick === null || s.litUntilTick <= state.tick) continue;
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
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

function urg(v: number): number {
  return ((100 - v) / 100) ** 2 * 100;
}

/** Is it night by the clock (21:00–06:00)? */
/** Game minute of the day, 0..1430. */
export function minuteOfDay(tick: number): number {
  return (tick % TICKS_PER_DAY) * 10;
}

export function isNightTick(tick: number): boolean {
  const minute = (tick % TICKS_PER_DAY) * 10;
  return minute >= 21 * 60 || minute < 6 * 60;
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

function conversationReady(state: WorldState, h: Human): boolean {
  const other = state.humans.find((o) => o.id !== h.id && o.alive && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 3);
  if (!other) return false;
  const ra = state.regards.find((r) => r.from === h.id && r.to === other.id);
  return !ra || ra.lastTalkTick === undefined || state.tick - ra.lastTalkTick >= 3 * 144;
}

/** Targets must be walkable, or the person would retry the same failure every tick. */
export function reachable(state: WorldState, h: Human, target: TargetRef | null): boolean {
  return canReachTarget(state, h, 'MOVE', target);
}

function companionNear(state: WorldState, h: Human, radius = 3): boolean {
  return state.humans.some((o) => o.id !== h.id && o.alive && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= radius);
}

function planBonus(h: Human, kind: string): number {
  if (h.planSteps.length === 0) return 0;
  const today = h.planSteps;
  if (today[0]?.action === kind) return 25;
  if (today.slice(1).some((s) => s.action === kind)) return 10;
  return 0;
}

/**
 * Layer 1 (C-UTILITY). Returns true when an action was started.
 * Emergencies are checked first, in contract order, and only they interrupt.
 */
export function decide(state: WorldState, h: Human, opts: DecideOptions = {}): boolean {
  if (!h.alive || h.action) return false;
  const n = h.needs;
  const night = opts.night ?? isNightTick(state.tick);
  const stage = stageFor(ageOf(h, state.tick));

  // Forced decision (Layer 2 hook) — plans and minds use this.
  if (h.forcedAction) {
    const kind = h.forcedAction;
    h.forcedAction = null;
    const target = guessTarget(state, h, kind);
    if (canStart(state, h, kind, target) && startAction(state, h, kind, target)) return true;
  }

  const emergency = (kind: Parameters<typeof tryEmergency>[2]) => tryEmergency(state, h, kind);
  if (opts.emergencyOverride) return emergency(opts.emergencyOverride);

  // 1. FLEE
  const threat = state.herds.find((x) => x.kind === 'wolf' && Math.max(Math.abs(x.x - h.x), Math.abs(x.y - h.y)) <= 3);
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
  const foodStock = h.inventory.reduce((sum, i) => sum + i.qty, 0);
  if (n.hydration < 45) {
    const w = nearestWater(state, h.x, h.y);
    if (w && startAction(state, h, 'DRINK', Math.max(Math.abs(w[0] - h.x), Math.abs(w[1] - h.y)) <= 1 ? null : { kind: 'tile', x: w[0], y: w[1] })) return true;
  }
  if (n.satiety < 35 || foodStock < 3) {
    if (bestFood(h) && n.satiety < 35 && startAction(state, h, 'EAT', null)) return true;
    const nf =
      nearestNode(state, ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs'], h.homeX, h.homeY, 20) ??
      nearestNode(state, ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs'], h.x, h.y, 30) ??
      nearestNode(state, ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs'], h.x, h.y, 80);
    if (nf && startAction(state, h, 'FORAGE', { kind: 'node', id: nf.id })) return true;
  }
  if (n.warmth < 40) {
    const f = nearestLitFire(state, h);
    if (f && reachable(state, h, { kind: 'structure', id: f.id }) && startAction(state, h, 'WARM', { kind: 'structure', id: f.id })) return true;
    const sh = nearestShelter(state, h);
    if (sh && reachable(state, h, sh) && startAction(state, h, 'WARM', sh)) return true;
  }
  // Bootstrap a shelter when the cold is a daily problem (SHELTER known).
  if (n.warmth < 75 && h.knowledge.includes('SHELTER') && !state.structures.some((st) => st.kind === 'lean_to' || st.kind === 'hut')) {
    if (countItem(h, 'wood') < 4 && startAction(state, h, 'GATHER_WOOD', null)) return true;
    if (countItem(h, 'reeds') < 2 && startAction(state, h, 'GATHER_REEDS', null)) return true;
    if (startAction(state, h, 'BUILD', null)) return true;
  }
  // Convalesce by the fire while health recovers.
  if (n.health < 45) {
    const f = nearestLitFire(state, h);
    if (f && startAction(state, h, 'WARM', { kind: 'structure', id: f.id })) return true;
    const sh = nearestShelter(state, h);
    if (sh && startAction(state, h, 'WARM', sh)) return true;
  }
  // Come home before dark, or as soon as it turns cold, rather than sleeping out.
  if ((minuteOfDay(state.tick) >= 16 * 60 || n.warmth < 55) && Math.max(Math.abs(h.homeX - h.x), Math.abs(h.homeY - h.y)) > 5) {
    if (startAction(state, h, 'MOVE', { kind: 'tile', x: h.homeX, y: h.homeY })) return true;
  }
  if (night && n.energy < 60) {
    const bed = nearestShelter(state, h);
    const bedTile = bed ? targetTile(state, bed, h) : null;
    const near = bedTile && Math.max(Math.abs(bedTile[0] - h.x), Math.abs(bedTile[1] - h.y)) <= 12;
    if (startAction(state, h, 'SLEEP', near ? bed : null)) return true;
  }

  // P6.3: a planned PROPHESY (armed by the Murmur's idea hint) is spoken once needs allow.
  if (h.planSteps[0]?.action === 'PROPHESY' && canStart(state, h, 'PROPHESY', null)) {
    if (startAction(state, h, 'PROPHESY', null)) return true;
  }

  // Non-emergency: score candidate actions.
  const rng = new Rng([...state.rng.utility!] as [number, number, number, number]);
  const r = rng.next();
  state.rng.utility = rng.s;

  const candidates: Array<{ kind: Parameters<typeof startAction>[2]; target: TargetRef | null; score: number }> = [];
  const push = (kind: Parameters<typeof startAction>[2], target: TargetRef | null, score: number) => {
    if (!canStart(state, h, kind, target)) return;
    // Reachability is checked lazily in the selection loop (startAction), so
    // an idle person pays for one path search instead of one per candidate.
    candidates.push({ kind, target, score: score + requireBonus(state, h, kind) });
  };

  const weightOf = (kind: string, extra = 0): number => {
    let score = extra;
    const needs = W[kind];
    if (needs) for (const [need, w] of Object.entries(needs)) score += w! * urg(n[need as keyof typeof n]!);
    return score;
  };

  const water = nearestWater(state, h.x, h.y);
  if (water) push('DRINK', { kind: 'tile', x: water[0], y: water[1] }, weightOf('DRINK') - 2 * Math.max(Math.abs(water[0] - h.x), Math.abs(water[1] - h.y)));
  if (bestFood(h)) push('EAT', null, weightOf('EAT'));
  const foodNode = nearestNode(state, ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs'], h.x, h.y, Infinity);
  if (foodNode) push('FORAGE', { kind: 'node', id: foodNode.id }, weightOf('FORAGE', -2 * Math.max(Math.abs(foodNode.x - h.x), Math.abs(foodNode.y - h.y)) * 0.2));
  if (countItem(h, 'spear') > 0) {
    const herd = state.herds.find((x) => x.kind !== 'wolf' && x.size > 0);
    if (herd) push('HUNT', { kind: 'tile', x: herd.x, y: herd.y }, weightOf('HUNT', h.traits.courage * 10));
  }
  const bedShelter = night ? nearestShelter(state, h) : null;
  const bedTileRaw = bedShelter ? targetTile(state, bedShelter, h) : null;
  const bed = bedTileRaw && Math.max(Math.abs(bedTileRaw[0] - h.x), Math.abs(bedTileRaw[1] - h.y)) <= 12 ? bedShelter : null;
  push('SLEEP', bed, weightOf('SLEEP', night ? 40 : -30));
  push('REST', null, weightOf('REST', night ? -10 : 0));

  const fire = nearestLitFire(state, h);
  if (fire) push('WARM', { kind: 'structure', id: fire.id }, weightOf('WARM') - 2 * Math.max(Math.abs(fire.x - h.x), Math.abs(fire.y - h.y)));
  if (!fire && n.warmth < 70) {
    const shelter = nearestShelter(state, h);
    if (shelter) push('WARM', shelter, weightOf('WARM') - 2 * Math.max(Math.abs((shelter as { x: number }).x - h.x), Math.abs((shelter as { y: number }).y - h.y)) * 0.5);
  }
  const pit = state.structures.find((s) => s.kind === 'fire_pit' && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 6);
  if (pit) push('MAKE_FIRE', { kind: 'structure', id: pit.id }, weightOf('MAKE_FIRE', -5));
  const talkReady = companionNear(state, h) && conversationReady(state, h);
  push('TALK', null, talkReady ? weightOf('TALK', 10 * h.traits.sociability + h.traits.sociability * 15) : -50);
  push('PLAY', null, stage === 'infant' || stage === 'child' ? weightOf('PLAY', 10 * h.traits.sociability) : -50);
  push('EXPLORE', null, n.satiety > 60 && n.hydration > 60 && n.energy > 60 ? h.traits.curiosity * 30 : -10);
  push('OBSERVE_SKY', null, night && state.weatherTable.length > 0 ? h.traits.curiosity * 20 + 10 : -100);
  push('WANDER', null, 4);
  // work actions
  const workBonus = h.traits.diligence * 25;
  // In the cold, keep work close to home; in good weather the whole valley is open.
  const workRadius = n.warmth < 60 ? 10 : 30;
  const timber = nearestNode(state, ['timber'], h.homeX, h.homeY, workRadius);
  // P7.1 C-MESSENGER: the messenger spreads the word.
  if (state.messengerId === h.id) push('PREACH', null, workBonus + 8);
  if (timber) push('GATHER_WOOD', { kind: 'node', id: timber.id }, workBonus + 5 + (countItem(h, 'wood') < 2 ? 15 : 0));
  const stone = nearestNode(state, ['stone', 'flint'], h.homeX, h.homeY, workRadius);
  if (stone) push('GATHER_STONE', { kind: 'node', id: stone.id }, workBonus + 8);
  const reeds = nearestNode(state, ['reeds'], h.homeX, h.homeY, workRadius);
  if (reeds) push('GATHER_REEDS', { kind: 'node', id: reeds.id }, workBonus + 2);
  const clays = nearestNode(state, ['clay'], h.x, h.y, 30);
  if (clays) push('GATHER_CLAY', { kind: 'node', id: clays.id }, workBonus + 1);
  push('CRAFT', null, workBonus + 3);
  push('BUILD', null, workBonus + (n.warmth < 50 ? 10 : 0));
  push('SIT', null, -20);
  push('SIT_BY_WATER', water ? { kind: 'tile', x: water[0], y: water[1] } : null, -30);

  for (const c of candidates) c.score += planBonus(h, c.kind) + (night && !['SLEEP', 'WARM', 'TALK'].includes(c.kind) ? -20 : 0) + r * 2;
  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates) {
    if (c.score <= -90) continue;
    if (startAction(state, h, c.kind, c.target)) return true;
  }
  return startAction(state, h, 'WANDER', null);
}

function guessTarget(state: WorldState, h: Human, kind: Parameters<typeof startAction>[2]): TargetRef | null {
  if (kind === 'DRINK' || kind === 'SIT_BY_WATER') {
    const w = nearestWater(state, h.x, h.y);
    return w ? { kind: 'tile', x: w[0], y: w[1] } : null;
  }
  if (kind === 'FORAGE') {
    const n = nearestNode(state, ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs'], h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_WOOD') {
    const n = nearestNode(state, ['timber'], h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_STONE') {
    const n = nearestNode(state, ['stone', 'flint'], h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_REEDS') {
    const n = nearestNode(state, ['reeds'], h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'GATHER_CLAY') {
    const n = nearestNode(state, ['clay'], h.x, h.y, 60);
    return n ? { kind: 'node', id: n.id } : null;
  }
  if (kind === 'WARM' || kind === 'TEND_FIRE') {
    const f = nearestLitFire(state, h);
    return f ? { kind: 'structure', id: f.id } : null;
  }
  return null;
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
    const n = nearestNode(state, ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs'], h.x, h.y, 60);
    if (n) return startAction(state, h, 'FORAGE', { kind: 'node', id: n.id });
    return false;
  }
  if (kind === 'warm') {
    const f = nearestLitFire(state, h);
    if (f) return startAction(state, h, 'WARM', { kind: 'structure', id: f.id });
    // Build a fire if we know how and hold wood+stone; otherwise shelter.
    if (h.knowledge.includes('FIRE') && countItem(h, 'wood') > 0) {
      if (startAction(state, h, 'MAKE_FIRE', null)) return true;
    }
    const shelter = nearestShelter(state, h);
    if (shelter) return startAction(state, h, 'WARM', shelter);
    return false;
  }
  if (kind === 'sleep') return startAction(state, h, 'SLEEP', null);
  return startAction(state, h, 'FLEE', null);
}

/**
 * The neediest small child of this person, if any needs tending.
 * Checked before habits: a habit must never starve a baby.
 */
export function careTargetFor(state: WorldState, h: Human): Human | null {
  const stage = stageFor(ageOf(h, state.tick));
  if (stage === 'infant' || stage === 'child') return null;
  const household = state.households.find((hh) => hh.id === h.householdId);
  void household;
  return (
    state.humans
      .filter((o) => o.alive && o.id !== h.id && ageOf(o, state.tick) < 3 && (o.needs.hydration < 70 || o.needs.satiety < 70))
      .sort((a, b) => a.needs.hydration + a.needs.satiety - (b.needs.hydration + b.needs.satiety))[0] ?? null
  );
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
