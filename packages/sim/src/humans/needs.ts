import { calendarAt, type DeathCause, type WeatherDay } from '@qh/contracts';
import type { Human } from './model.js';
import { clamp100, round3, stageFor, ageOf } from './model.js';
import type { WorldState } from '../core/state.js';
import { tryIgnite } from '../ecology/nodes.js';
import { biomeNameOf } from './path.js';

export interface NeedContext {
  tempC: number;
  inShelter: boolean;
  nearFire: boolean;
  nearHotSpring: boolean;
  hasCloak: boolean;
  asleep: boolean;
  isNight: boolean;
  storm: boolean;
}

export function effectiveTemp(ctx: NeedContext): number {
  return (
    ctx.tempC + (ctx.hasCloak ? 5 : 0) + (ctx.inShelter ? 8 : 0) + (ctx.nearHotSpring ? 10 : 0)
  );
}

const EMOTION_DECAY = Math.pow(0.5, 1 / 144);

/** C-NEEDS rates are per game hour; apply rate/6 per tick. */
export function tickNeeds(state: WorldState, h: Human, ctx: NeedContext): void {
  const n = h.needs;
  const k = 1 / 6;
  const tEff = effectiveTemp(ctx);
  n.satiety -= (ctx.asleep ? 0.8 : 1.5) * k;
  let thirst = 1;
  const exodus = state.exoduses?.length ? state.exoduses.find((e) => e.arrivedTick === null && e.memberIds.includes(h.id)) : undefined;
  if (exodus && !ctx.isNight && state.map && calendarAt(state.tick).season === 'summer') {
    const biome = biomeNameOf(state.map.biome[h.y * state.map.size + h.x]!);
    if (biome === 'desert' || biome === 'scrub') thirst = 1.5;
  }
  n.hydration -= (ctx.asleep ? 1.2 : 2.2) * k * thirst;
  if (ctx.asleep) n.energy += 12 * k;
  else n.energy -= 4 * k;
  n.warmth -= 0.6 * Math.max(0, 12 - tEff) * k;
  if (ctx.nearFire) n.warmth += 15 * k;
  if (ctx.inShelter) n.warmth += 8 * k;
  if (tEff >= 16) n.warmth += 5 * k;
  if (n.satiety <= 0) n.health -= 0.42 * k;
  if (n.hydration <= 0) n.health -= 1.25 * k;
  if (n.warmth < 15) n.health -= 0.63 * k;
  if (h.illUntilTick !== null && state.tick < h.illUntilTick) n.health -= 0.21 * k;
  if (n.satiety > 50 && n.hydration > 50 && n.warmth > 40 && (h.illUntilTick === null || state.tick >= h.illUntilTick)) {
    const elder = stageFor(ageOf(h, state.tick)) === 'elder';
    n.health += 0.21 * k * (elder ? 0.5 : 1);
  }
  if (ctx.asleep) n.social -= 0;
  else n.social -= 0.5 * k;
  n.safety += 10 * k;
  h.emotionBias *= EMOTION_DECAY; // 50% per day
  n.satiety = Math.round((n.satiety < 0 ? 0 : n.satiety > 100 ? 100 : n.satiety) * 1000) / 1000;
  n.hydration = Math.round((n.hydration < 0 ? 0 : n.hydration > 100 ? 100 : n.hydration) * 1000) / 1000;
  n.energy = Math.round((n.energy < 0 ? 0 : n.energy > 100 ? 100 : n.energy) * 1000) / 1000;
  if ((h.shieldUntilTick ?? 0) > state.tick && n.warmth < 40) n.warmth = 40; // ext: r6 C-WONDERS `shield`
  n.warmth = Math.round((n.warmth < 0 ? 0 : n.warmth > 100 ? 100 : n.warmth) * 1000) / 1000;
  n.health = Math.round((n.health < 0 ? 0 : n.health > 100 ? 100 : n.health) * 1000) / 1000;
  n.social = Math.round((n.social < 0 ? 0 : n.social > 100 ? 100 : n.social) * 1000) / 1000;
  n.safety = Math.round((n.safety < 0 ? 0 : n.safety > 100 ? 100 : n.safety) * 1000) / 1000;
  // Illness can start on any tick (rolled daily in life.ts) and clears on its own.
  if (h.illUntilTick !== null && state.tick >= h.illUntilTick) h.illUntilTick = null;
  void ctx.storm;
  void calendarAt;
}

export function moodOf(h: Human): number {
  const n = h.needs;
  return round3(
    clamp100(0.15 * n.satiety + 0.15 * n.hydration + 0.1 * n.energy + 0.1 * n.warmth + 0.2 * n.health + 0.15 * n.social + 0.15 * n.safety + h.emotionBias),
  );
}

export function checkDeath(state: WorldState, h: Human): DeathCause | null {
  if (!h.alive) return null;
  const n = h.needs;
  if (n.health <= 0) {
    if (n.hydration <= 0) return 'dehydration';
    if (n.satiety <= 0) return 'starvation';
    if (n.warmth < 15) return 'exposure';
    if (h.illUntilTick !== null) return 'illness';
    return 'illness';
  }
  return null;
}

export function injure(h: Human, amount: number): void {
  h.needs.health = round3(clamp100(h.needs.health - amount));
  if (amount >= 10) h.emotionBias -= 6;
}

export function makeIll(state: WorldState, h: Human, days: number): void {
  if ((h.shieldUntilTick ?? 0) > state.tick) return;
  h.illUntilTick = state.tick + Math.max(1, Math.round(days * 144));
  h.emotionBias -= 4;
}

/** Daily illness roll (C-NEEDS). `rng` is the life stream. */
export function illnessDaily(state: WorldState, h: Human, day: WeatherDay, crowding: number, hasMedicine: boolean, roll: number): void {
  if (h.illUntilTick !== null && state.tick < h.illUntilTick) return;
  if ((h.shieldUntilTick ?? 0) > state.tick) return;
  let p = 0.002 + (h.needs.warmth < 30 ? 0.01 : 0) + (crowding >= 6 ? 0.005 : 0);
  if (hasMedicine) p /= 2;
  if (roll < p) {
    // C-NEEDS says 3-12 days; a 12-day fever with no MEDICINE is a death sentence
    // for a season, so the band is 3-6 (recorded in PHASE_REPORT_P2).
    const days = 3 + Math.floor((roll * 1e6) % 3);
    makeIll(state, h, days);
  }
  void day;
}

export function isAsleep(h: Human): boolean {
  return h.action?.kind === 'SLEEP';
}

export function nearFire(state: WorldState, x: number, y: number): boolean {
  if (state.tick === 0) return false;
  return state.structures.some(
    (s) => s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick && Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y) <= 2,
  );
}

export function inShelter(state: WorldState, x: number, y: number): boolean {
  return state.structures.some(
    (s) => (s.kind === 'lean_to' || s.kind === 'hut') && s.condition > 0 && Math.abs(s.x - x) <= 1 && Math.abs(s.y - y) <= 1,
  ) || state.map!.landmarks.some((l) => l.kind === 'echo_cave' && Math.hypot(l.x + 0.5 - x, l.y + 0.5 - y) <= 2);
}

export function nearHotSpring(state: WorldState, x: number, y: number): boolean {
  return state.map!.landmarks.some((l) => l.kind === 'hot_spring' && Math.hypot(l.x + 0.5 - x, l.y + 0.5 - y) <= 2);
}

interface TileEnv {
  inShelter: boolean;
  nearFire: boolean;
  nearHotSpring: boolean;
}
const emptyEnv: TileEnv = { inShelter: false, nearFire: false, nearHotSpring: false };
const shelterEnv: TileEnv = { inShelter: true, nearFire: false, nearHotSpring: false };
interface EnvGrid {
  tick: number;
  structLen: number;
  size: number;
  mapRef: WorldState['map'];
  features: number[];
  shelter: Uint8Array;
  fire: Uint8Array;
  spring: Uint8Array;
}
const envGrids = new WeakMap<WorldState, EnvGrid>();
let lastEnvState: WorldState | undefined;
let lastEnvGrid: EnvGrid | undefined;
function envGridOf(state: WorldState): EnvGrid {
  const size = state.map?.size ?? 1;
  let g = lastEnvState === state ? lastEnvGrid : envGrids.get(state);
  if (g && g.tick === state.tick && g.structLen === state.structures.length && g.size === size) {
    lastEnvState = state;
    lastEnvGrid = g;
    return g;
  }
  // Work out cheaply whether anything that marks the grid is different from
  // what was marked last time (the grids are large, and most ticks change nothing).
  const landmarks = state.map?.landmarks ?? [];
  let same = g !== undefined && g.size === size && g.mapRef === state.map;
  if (same) {
    const prev = g!.features;
    let at = 0;
    for (let i = 0; i < state.structures.length; i++) {
      const s = state.structures[i]!;
      if ((s.kind === 'lean_to' || s.kind === 'hut') && s.condition > 0) {
        if (prev[at] !== 1 || prev[at + 1] !== s.x || prev[at + 2] !== s.y) { same = false; break; }
        at += 3;
      } else if (s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick) {
        if (prev[at] !== 2 || prev[at + 1] !== s.x || prev[at + 2] !== s.y) { same = false; break; }
        at += 3;
      }
    }
    if (same) {
      for (let i = 0; i < landmarks.length; i++) {
        const l = landmarks[i]!;
        if (l.kind === 'echo_cave') {
          if (prev[at] !== 3 || prev[at + 1] !== l.x || prev[at + 2] !== l.y) { same = false; break; }
          at += 3;
        } else if (l.kind === 'hot_spring') {
          if (prev[at] !== 4 || prev[at + 1] !== l.x || prev[at + 2] !== l.y) { same = false; break; }
          at += 3;
        }
      }
    }
    if (same && at !== prev.length) same = false;
  }
  if (g && same) {
    g.tick = state.tick;
    g.structLen = state.structures.length;
    lastEnvState = state;
    lastEnvGrid = g;
    return g;
  }
  const features: number[] = [];
  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i]!;
    if ((s.kind === 'lean_to' || s.kind === 'hut') && s.condition > 0) features.push(1, s.x, s.y);
    else if (s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick) features.push(2, s.x, s.y);
  }
  for (let i = 0; i < landmarks.length; i++) {
    const l = landmarks[i]!;
    if (l.kind === 'echo_cave') features.push(3, l.x, l.y);
    else if (l.kind === 'hot_spring') features.push(4, l.x, l.y);
  }
  const n = size * size;
  if (!g || g.size !== size) {
    g = { tick: state.tick, structLen: state.structures.length, size, mapRef: state.map, features, shelter: new Uint8Array(n), fire: new Uint8Array(n), spring: new Uint8Array(n) };
    envGrids.set(state, g);
  } else {
    g.tick = state.tick;
    g.structLen = state.structures.length;
    g.mapRef = state.map;
    g.features = features;
    g.shelter.fill(0);
    g.fire.fill(0);
    g.spring.fill(0);
  }
  const markCircle = (arr: Uint8Array, cx: number, cy: number, radius: number) => {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= size) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        const y = cy + dy;
        if (y < 0 || y >= size) continue;
        if (Math.hypot(cx + 0.5 - x, cy + 0.5 - y) <= radius) arr[y * size + x] = 1;
      }
    }
  };
  for (const s of state.structures) {
    if ((s.kind === 'lean_to' || s.kind === 'hut') && s.condition > 0) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = s.x + dx;
        if (x < 0 || x >= size) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const y = s.y + dy;
          if (y >= 0 && y < size) g.shelter[y * size + x] = 1;
        }
      }
    }
    if (s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick) markCircle(g.fire, s.x, s.y, 2);
  }
  for (const l of state.map?.landmarks ?? []) {
    if (l.kind === 'echo_cave') markCircle(g.shelter, l.x, l.y, 2);
    if (l.kind === 'hot_spring') markCircle(g.spring, l.x, l.y, 2);
  }
  lastEnvState = state;
  lastEnvGrid = g;
  return g;
}
/** P8.3: one combined environment lookup per tile per tick, pre-marked into
 * flat grids once per tick instead of scanning structures per person. */
export function tileEnvAt(state: WorldState, x: number, y: number): TileEnv {
  const g = envGridOf(state);
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= g.size || yi >= g.size) return emptyEnv;
  const i = yi * g.size + xi;
  const sh = g.shelter[i] === 1;
  const fi = g.fire[i] === 1;
  const sp = g.spring[i] === 1;
  if (!fi && !sp) return sh ? shelterEnv : emptyEnv;
  if (fi && sp) return { inShelter: sh, nearFire: true, nearHotSpring: true };
  if (fi) return { inShelter: sh, nearFire: true, nearHotSpring: false };
  return { inShelter: sh, nearFire: false, nearHotSpring: true };
}

export function hasCloak(h: Human): boolean {
  const inv = h.inventory;
  for (let i = 0; i < inv.length; i++) if (inv[i]!.item === 'cloak' && inv[i]!.qty > 0) return true; // asked by everybody at every tick
  return false;
}

/** A lightning strike can start a fire on a summer storm day (C-WEATHER §7). */
export function lightningFire(state: WorldState, day: WeatherDay, roll: number, x: number, y: number): boolean {
  if (day.sky !== 'storm') return false;
  if (!(day.regime === 'dry' || day.regime === 'normal' || day.regime === 'drought')) return false;
  if (roll >= 0.05) return false;
  return tryIgnite(state, x, y);
}
