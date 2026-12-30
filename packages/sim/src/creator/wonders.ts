import {
  BIOME_MOVE_COST, DREAMS, DREAM_PICTURES, FLOOD_SIZES, FLOOD_WAIT_DAYS, Rng, TICKS_PER_DAY, WONDERS, WONDER_IDS, WONDER_MAX_REACTIONS, WONDER_SIGHT_TILES, calendarAt,
  type FloodSize, type WonderId, type WonderRefusal, type WonderRequest,
} from '@qh/contracts';
import { callFlood, covered, floodKey, landPieces, pieceAt, sendBack } from '../flood/level.js';
import { sightHourly, warn } from '../flood/warned.js';
import { recordBurnedStructure, structureAt } from '../build/basic.js';
import { emit } from '../core/events.js';
import { invalidateNodeGrid, nodesGrew } from '../core/nodesIndex.js';
import type { WonderNotice, WorldState } from '../core/state.js';
import { tryIgnite } from '../ecology/nodes.js';
import { WATER_FACT_TEXT } from '../facts/water.js';
import { revealFact } from '../facts/reveal.js';
import { biomeNameOf, forgetPaths, pathFinderFor } from '../humans/path.js';
import { conceive } from '../humans/life.js';
import { ageOf, type Human, type TargetRef } from '../humans/model.js';
import { startAction } from '../humans/actions.js';
import { darkNoonSighting } from '../metrics/awareness.js';
import { worldFaith } from '../metrics/faith.js';
import { takeAlong } from '../metrics/showing.js';
import { summitOf } from '../metrics/summit.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { noteDream } from '../talk/diary.js';
import { createMindRequest } from '../mind/triggers.js';
import { getRegardRaw } from '../social/relationships.js';
import { DISCOVERY_DEFS, grant, meetsPrerequisites } from '../tech/discoveries.js';
import { weatherNow } from '../weather/now.js';
import { rewriteWeather, weatherDay } from '../weather/table.js';
import { heraldAcceptChance } from './herald.js';
import { recordIntervention } from './interventions.js';
import { answerMatchingPrayers } from './prayers.js';
import { resolvePromisesForMiracle } from './promises.js';
import { wonderFor } from '../talk/deals.js';
import { wholeNode } from '../core/shapes.js';

/** ext: r6 C-WONDERS: the reason a wonder is refused; `Sim` turns it into a SimError of the same name. */
export class WonderError extends Error {
  constructor(readonly code: WonderRefusal) {
    super(code);
  }
}
const refuse = (code: WonderRefusal): never => {
  throw new WonderError(code);
};

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);
const DAY = TICKS_PER_DAY;
const HOUR = 6;
const HABIT_DAYS = 30;
/** the tick at which the clock shows `hour` next, on this day or a later one */
const nextAt = (state: WorldState, hour: number, from = state.tick): number => {
  const minutes = calendarAt(from).minuteOfDay;
  const wait = Math.ceil((((hour * 60 - minutes) % 1440) + 1440) % 1440 / 10);
  return from + wait;
};
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const roll = (state: WorldState, stream: string): (() => number) => {
  const rng = new Rng([...state.rng[stream]!] as [number, number, number, number]);
  return () => {
    const n = rng.next();
    state.rng[stream] = rng.s;
    return n;
  };
};

interface Act { target: Human | null; x: number; y: number; req: WonderRequest }
/** Does it, or says why it can't be done. When people can see it only later, it returns the tick of that. */
type Doing = (state: WorldState, act: Act) => void | number;

const free = (state: WorldState, x: number, y: number): boolean => !structureAt(state, x, y) && !state.nodes.some((n) => n.x === x && n.y === y);
function addNode(state: WorldState, kind: string, x: number, y: number, qty: number): void {
  state.nodes.push(wholeNode({ id: Math.max(0, ...state.nodes.map((n) => n.id)) + 1, kind, x, y, qty, max: qty }));
  invalidateNodeGrid(state);
}
const homesOf = (state: WorldState): Array<{ x: number; y: number }> => [...new Map(state.humans.filter((h) => h.alive).map((h) => [`${h.homeX}:${h.homeY}`, { x: h.homeX, y: h.homeY }])).values()];

const DO: Partial<Record<WonderId, Doing>> = {
  rain(state) {
    const day = calendarAt(state.tick).dayIndex + 1;
    rewriteWeather(state, day, day, (d) => Object.assign(d, { sky: 'rain', precipMm: 15, override: 'miracle_rain' }));
    return nextAt(state, 8, nextAt(state, 0, state.tick + 1));
  },
  calm(state) {
    const day = calendarAt(state.tick).dayIndex;
    rewriteWeather(state, day, day, (d) => Object.assign(d, { sky: 'cloudy', windStrength: 0, override: 'miracle_calm' }));
  },
  storm(state) {
    const day = calendarAt(state.tick).dayIndex;
    rewriteWeather(state, day, day + 1, (d) => Object.assign(d, { sky: 'storm', precipMm: 30, windStrength: 3, override: 'miracle_storm' }));
  },
  dry_spell(state) {
    const day = calendarAt(state.tick).dayIndex;
    rewriteWeather(state, day + 1, day + 30, (d) => Object.assign(d, { regime: 'drought', sky: 'clear', precipMm: 0, windStrength: 0, override: 'miracle_dry' }));
    return state.tick + 5 * DAY;
  },
  dark_noon(state) {
    const from = nextAt(state, 11);
    state.darkHours = { from, until: from + 3 * HOUR };
    return from + HOUR;
  },
  guiding_light(state, { x, y }) {
    (state.lights ??= []).push({ x, y, untilTick: nextAt(state, 5, nextAt(state, 20)) + 4 * DAY });
    return nextAt(state, 21);
  },
  rainbow(state) {
    const hour = calendarAt(state.tick).hour;
    const from = hour >= 6 && hour < 17 ? state.tick : nextAt(state, 8);
    state.rainbowHours = { from, until: nextAt(state, 19, from) };
    return from;
  },
  spring(state, { x, y }) {
    if (!free(state, x, y)) refuse('place_taken');
    const id = Math.max(0, ...state.facts.map((f) => f.id)) + 1;
    state.facts.push({ id, object: { kind: 'tile', x, y }, kind: 'water', text: WATER_FACT_TEXT, revealBy: 'DIG', revealed: true, revealedTick: state.tick });
    addNode(state, 'spring', x, y, 1);
  },
  high_water(state, { req }) {
    if (!FLOOD_SIZE_NAMES.includes(req.size!) || !FLOOD_WAIT_DAYS.includes(req.waitDays as 10)) return refuse('bad_choice');
    if (state.flood) return refuse('flood_running');
    callFlood(state, req.size!, req.waitDays!);
    return state.flood!.riseTick + 2 * HOUR;
  },
  low_water(state) {
    if (!state.flood) return refuse('no_flood');
    sendBack(state);
  },
  dry_way(state, { target }) {
    if (state.flood && state.flood.level >= 0) return openWay(state, target);
    state.dryRiverUntilTick = state.tick + DAY;
    forgetPaths(state);
  },
  bless_harvest(state, { target }) {
    const day = calendarAt(state.tick).dayIndex;
    state.harvestBlessing = { peopleId: target?.peopleId ?? null, untilDay: day + (30 - (day % 30)) };
  },
  plenty(state, { x, y }) {
    const wild = new Set(['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'reeds', 'eggs', 'fish', 'wonder_tree']);
    for (const n of state.nodes) {
      if (!wild.has(n.kind) || far(n, { x, y }) > 8) continue;
      n.qty = n.max;
      n.burnedUntilDay = undefined;
    }
    nodesGrew(state);
  },
  wonder_tree(state, { x, y }) {
    if (!free(state, x, y)) refuse('place_taken');
    addNode(state, 'wonder_tree', x, y, 12);
  },
  call_herd(state, { x, y }) {
    const wild = state.herds.filter((h) => h.kind !== 'wolf' && !h.domesticated && h.size > 0);
    let herd = wild.sort((a, b) => far(a, { x, y }) - far(b, { x, y }) || a.id - b.id)[0];
    if (!herd) {
      herd = { id: Math.max(0, ...state.herds.map((h) => h.id)) + 1, kind: 'deer', x: x + 0.5, y: y + 0.5, size: 2, state: 'graze', lastKillTick: null, lastDrinkTick: state.tick };
      state.herds.push(herd);
    }
    herd.drawnTo = { x, y, untilTick: state.tick + 5 * DAY };
    return state.tick + Math.ceil(Math.max(0, far(herd, { x, y }) - 5) / 3) * HOUR;
  },
  turn_wolves(state) {
    const homes = homesOf(state);
    const map = state.map!;
    const packs = state.herds.filter((h) => h.kind === 'wolf' && homes.some((p) => far(p, h) <= 25));
    if (packs.length === 0) return;
    // the farthest places first, and only then the question whether the pack can walk there: a path to every tile froze a large map for seconds
    const places: Array<{ x: number; y: number; d: number }> = [];
    for (let i = 0; i < map.biome.length; i++) {
      if (BIOME_MOVE_COST[biomeNameOf(map.biome[i]!)] === null) continue;
      const at = { x: i % map.size, y: Math.floor(i / map.size) };
      places.push({ ...at, d: Math.min(30, ...homes.map((p) => far(p, at))) });
    }
    places.sort((a, b) => b.d - a.d || a.y - b.y || a.x - b.x);
    const from: [number, number] = [Math.floor(packs[0]!.x), Math.floor(packs[0]!.y)];
    const paths = pathFinderFor(state);
    const best = places.find((p) => paths.find(from, [p.x, p.y])) ?? { x: map.meadow[0], y: map.meadow[1] };
    for (const pack of packs) pack.drawnTo = { x: best.x, y: best.y, untilTick: state.tick + 20 * DAY };
  },
  lightning(state, { x, y }) {
    tryIgnite(state, x, y);
    for (const s of [...state.structures]) if (s.x === x && s.y === y && !['grave', 'stele', 'field'].includes(s.kind)) damage(state, s, 60);
    for (const a of state.artifacts.filter((o) => o.kind === 'idol' && o.x === x && o.y === y)) {
      state.artifacts = state.artifacts.filter((o) => o.id !== a.id);
      const deity = (a as { deityId?: number | null }).deityId ?? null;
      for (const h of state.humans) if (h.alive && deity !== null && h.belief.devotions.some((d) => d.deityId === deity && d.devotion > 0.3)) {
        h.belief.devotions = h.belief.devotions.map((d) => (d.deityId === deity ? { ...d, devotion: d.devotion * 0.7 } : d));
        h.belief.doubts = [...h.belief.doubts, 'Our god could not protect its own image.'].slice(-8);
      }
    }
  },
  quake(state, { x, y }) {
    const next = roll(state, 'misc');
    for (const s of [...state.structures]) if (s.builtTick !== null && far(s, { x, y }) <= 10 && !['grave', 'stele', 'field'].includes(s.kind)) damage(state, s, 20 + next() * 20, 'quake');
    for (const kind of ['stone', 'clay']) {
      for (let tries = 0; tries < 60; tries++) {
        const nx = x + Math.floor(next() * 13) - 6;
        const ny = y + Math.floor(next() * 13) - 6;
        if (!onLand(state, nx, ny) || !free(state, nx, ny)) continue;
        addNode(state, kind, nx, ny, 10);
        break;
      }
    }
    const buried = state.facts.find((f) => !f.revealed && f.kind === 'buried' && f.object.x !== undefined && far({ x: f.object.x, y: f.object.y! }, { x, y }) <= 10);
    if (buried) revealFact(state, null, { kind: 'tile', x: buried.object.x!, y: buried.object.y! });
  },
  heal(state, act) {
    act.target ??= state.humans.find((h) => h.alive && h.illUntilTick !== null) ?? state.humans.filter((h) => h.alive && h.needs.health < 60).sort((a, b) => a.needs.health - b.needs.health)[0] ?? null;
    if (!act.target) return refuse('not_possible');
    act.target.needs.health = 100;
    act.target.illUntilTick = null;
  },
  bless_child(state, { target }) {
    const partner = state.humans.find((h) => h.id === target!.partnerId && h.alive);
    const mother = target!.sex === 'F' ? target! : partner;
    const father = target!.sex === 'F' ? partner : target!;
    if (!mother || !father || mother.sex !== 'F' || father.sex !== 'M' || state.config.kind === 'haven') return refuse('not_possible');
    const [m, f] = [ageOf(mother, state.tick), ageOf(father, state.tick)];
    if (m < 16 || m >= 46 || f < 16 || f >= 66 || mother.pregnantUntilTick !== null) return refuse('not_possible');
    conceive(state, mother, father);
  },
  open_eyes(state, { target }) {
    const def = DISCOVERY_DEFS.find((d) => !target!.knowledge.includes(d.discovery) && meetsPrerequisites(d, target!.knowledge));
    if (!def) return refuse('not_possible');
    grant(state, target!, def.discovery);
  },
  dream(state, { target, req }) {
    if (!DREAM_PICTURES.includes(req.picture!)) return refuse('bad_choice');
    if (req.picture === 'lost_one' && !lostOne(state, target!)) return refuse('not_possible');
    target!.dreamWaiting = req.picture;
    target!.dreamDueTick = nextAt(state, 10, nextAt(state, 0));
    return state.tick;
  },
  shield(state, { target }) {
    target!.shieldUntilTick = state.tick + 10 * DAY;
  },
};

const FLOOD_SIZE_NAMES = Object.keys(FLOOD_SIZES) as FloodSize[];
/** ext: r6 C-FLOOD §8: three tiles wide, from the chosen person (or the largest group on a smaller piece) to the nearest larger piece. */
function openWay(state: WorldState, target: Human | null): void {
  const f = state.flood!;
  const { size } = state.map!;
  pieceAt(state, 0, 0);
  const { of, sizes } = landPieces(state, () => false, floodKey(state));
  const largest = sizes.indexOf(Math.max(...sizes));
  const people = state.humans.filter((h) => h.alive && pieceAt(state, h.x, h.y) !== -1);
  const crowd = new Map<number, Human[]>();
  for (const h of people) {
    const p = pieceAt(state, h.x, h.y);
    if (p !== largest) crowd.set(p, [...(crowd.get(p) ?? []), h]);
  }
  const from = target && pieceAt(state, target.x, target.y) !== largest ? target : [...crowd.values()].sort((a, b) => b.length - a.length)[0]?.[0];
  if (!from) return refuse('not_possible');
  const mine = sizes[pieceAt(state, from.x, from.y)] ?? 0;
  let goal = -1;
  let goalD = Infinity;
  for (let i = 0; i < of.length; i++) {
    if (of[i] === -1 || sizes[of[i]!]! <= mine) continue;
    const d = Math.max(Math.abs((i % size) - from.x), Math.abs(Math.floor(i / size) - from.y));
    if (d < goalD) [goal, goalD] = [i, d];
  }
  if (goal < 0) return refuse('not_possible');
  const [gx, gy] = [goal % size, Math.floor(goal / size)];
  const way = new Map<number, [number, number]>();
  for (let k = 0; k <= goalD; k++) {
    const cx = Math.round(from.x + ((gx - from.x) * k) / goalD);
    const cy = Math.round(from.y + ((gy - from.y) * k) / goalD);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const [x, y] = [cx + dx, cy + dy];
      if (x >= 0 && y >= 0 && x < size && y < size && of[y * size + x] === -1) way.set(y * size + x, [x, y]);
    }
  }
  f.way = [...way.values()];
  f.wayUntilTick = state.tick + DAY;
  f.revision += 1;
  forgetPaths(state);
}

/** The dead relative they were closest to, else the dead friend with affinity from 40 on. */
function lostOne(state: WorldState, h: Human): Human | null {
  const kin = [h.partnerId, ...h.parents, ...h.children];
  const relative = state.humans.filter((o) => !o.alive && kin.includes(o.id)).sort((a, b) => (b.deathTick ?? 0) - (a.deathTick ?? 0))[0];
  if (relative) return relative;
  return (
    state.humans
      .filter((o) => !o.alive && o.id !== h.id && getRegardRaw(state, h.id, o.id).affinity >= 40)
      .sort((a, b) => getRegardRaw(state, h.id, b.id).affinity - getRegardRaw(state, h.id, a.id).affinity || a.id - b.id)[0] ?? null
  );
}
function damage(state: WorldState, s: WorldState['structures'][number], by: number, cause?: 'quake'): void {
  s.condition -= by;
  if (s.condition > 0 || s.builtTick === null) return;
  recordBurnedStructure(state, s, null, cause);
  state.structures = state.structures.filter((o) => o !== s);
}
export function onLand(state: WorldState, x: number, y: number): boolean {
  const map = state.map!;
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < map.size && y < map.size && !WATER.has(biomeNameOf(map.biome[y * map.size + x]!));
}

/** ext: r6 C-WONDERS §1 and §2: everything but the vows, which `Sim.performWonder` checks before it. */
export function performWonder(state: WorldState, req: WonderRequest): void {
  if (!WONDER_IDS.includes(req.kind)) refuse('bad_kind');
  const def = WONDERS[req.kind];
  const target = typeof req.targetId === 'number' ? (state.humans.find((h) => h.id === req.targetId && h.alive) ?? null) : null;
  if (def.target === 'person' && !target) refuse('needs_person');
  if (def.target === 'tile' && !onLand(state, req.x as number, req.y as number)) refuse('needs_place');
  const act: Act = { target: def.target === 'none' || def.target === 'tile' ? null : target, x: req.x ?? -1, y: req.y ?? -1, req };
  const faithBefore = Math.round(worldFaith(state) * 10) / 10;
  const seenAt = DO[req.kind]!(state, act) ?? state.tick;

  const targetId = act.target?.id ?? null;
  const place = def.target === 'tile' ? { x: act.x, y: act.y } : null;
  const prayersAnswered = answerMatchingPrayers(state, req.kind, targetId);
  const promisesKept = resolvePromisesForMiracle(state, req.kind, targetId);
  const notice: WonderNotice = { tick: seenAt, kind: req.kind, targetId, x: place?.x ?? null, y: place?.y ?? null };
  const seen = seers(state, notice);
  emit(state, 'miracle', { kind: req.kind, targetId, ...(place ?? {}), witnesses: seen.length, prayersAnswered, promisesKept });
  recordIntervention(state, req.kind, targetId ?? 0, { targetId, place, witnesses: seen.length, prayersAnswered, promisesKept, faithBefore });
  wonderFor(state, req.kind, seen);
  // A dream is seen at the end of the next sleep (or its 10:00 fallback), not now.
  if (req.kind === 'dream') return;
  if (seenAt <= state.tick) react(state, notice);
  else (state.wonderNotices ??= []).push(notice);
}

function seers(state: WorldState, { kind, targetId, x, y }: WonderNotice): Human[] {
  const alive = state.humans.filter((h) => h.alive && ageOf(h, state.tick) >= 3);
  const target = alive.find((h) => h.id === targetId);
  if (WONDERS[kind].seen === 'one') return target ? [target] : [];
  const at = target ?? (x !== null && y !== null ? { x, y } : null);
  return WONDERS[kind].seen === 'near' || target ? alive.filter((h) => at !== null && far(h, at) <= WONDER_SIGHT_TILES) : alive;
}

const LOD_ORDER = { FOCAL: 0, ACTIVE: 1, BACKGROUND: 2 } as const;
/** ext: r6 C-WONDERS §4 and §5: a few think about it, everybody remembers it. */
function react(state: WorldState, notice: WonderNotice): void {
  const def = WONDERS[notice.kind];
  const uses = ((state.wonderUses ??= {})[notice.kind] ??= []);
  while (uses.length > 0 && state.tick - uses[0]! > HABIT_DAYS * DAY) uses.shift();
  const weight = 0.5 ** uses.length;
  uses.push(state.tick);
  const target = state.humans.find((h) => h.id === notice.targetId);
  const text = def.event.replace('{name}', target?.name ?? 'Somebody');
  const at = target ?? (notice.x === null ? null : { x: notice.x, y: notice.y! });
  const people = seers(state, notice).sort((a, b) =>
    Number(b === target) - Number(a === target) || LOD_ORDER[a.lod] - LOD_ORDER[b.lod] || (at ? far(a, at) - far(b, at) : 0) || a.id - b.id);
  const thinking = Math.ceil(WONDER_MAX_REACTIONS * weight);
  people.forEach((h, i) => {
    h.emotionBias = Math.max(-20, Math.min(20, h.emotionBias + (def.harsh ? -6 : 6) * weight));
    if (def.harsh) h.needs.safety = Math.max(0, h.needs.safety - 25 * weight);
    if (h.belief.heardVoice) h.belief.trustInVoice = Math.min(1, h.belief.trustInVoice + 0.02 * weight);
    if (i < thinking) createMindRequest(state, 'REACT', [h], { eventText: text, salience: 9 }, { priority: 0 });
    else emitMemoryWrite(state, h.id, { kind: 'observation', text, importance: 7, core: false, tags: ['wonder', notice.kind] });
  });
}

/** Every tick: what was done and can now be seen. */
export function wondersTick(state: WorldState): void {
  if (state.wonderNotices?.some((n) => n.tick <= state.tick)) {
    const due = state.wonderNotices.filter((n) => n.tick <= state.tick);
    state.wonderNotices = state.wonderNotices.filter((n) => n.tick > state.tick);
    for (const n of due) react(state, n);
  }
  if (state.dryRiverUntilTick !== undefined && state.tick >= state.dryRiverUntilTick) {
    delete state.dryRiverUntilTick;
    forgetPaths(state);
  }
  if (state.tick % HOUR === 0) wondersHourly(state);
}

function wondersHourly(state: WorldState): void {
  const { hour, dayIndex } = calendarAt(state.tick);
  const people = state.humans.filter((h) => h.alive);
  sightHourly(state, (x, y) => covered(state, x, y));
  const outside = (h: Human): boolean => h.action?.kind !== 'SLEEP' && ageOf(h, state.tick) >= 5;
  const today = weatherDay(state, dayIndex);
  if (today.override === 'miracle_storm') {
    for (const s of [...state.structures]) {
      if (s.builtTick === null) continue;
      if (s.kind === 'lean_to') damage(state, s, 25 / 24);
      else if (s.kind === 'hut') damage(state, s, 10 / 24);
    }
  }
  if (state.darkHours && state.tick === state.darkHours.from + HOUR) for (const h of people) if (outside(h)) darkNoonSighting(state, h);
  if (state.rainbowHours && state.tick >= state.rainbowHours.from && state.tick < state.rainbowHours.from + HOUR) {
    for (const h of people) {
      if (!outside(h)) continue;
      h.emotionBias = Math.min(20, h.emotionBias + 10);
      h.needs.safety = Math.min(100, h.needs.safety + 20);
    }
  }
  if (hour === 7 && state.lights?.length) {
    state.lights = state.lights.filter((l) => l.untilTick > state.tick - 2 * HOUR);
    const next = roll(state, 'misc');
    let going = 0;
    for (const light of state.lights)
      for (const h of people) {
        if (going >= 8 || h.traits.curiosity < 0.4 || ageOf(h, state.tick) < 16 || far(h, light) > 40 || Math.min(h.needs.satiety, h.needs.hydration, h.needs.energy, h.needs.warmth) < 40) continue;
        if (next() >= 0.25 * h.traits.curiosity) continue;
        h.forcedAction = 'EXPLORE';
        h.forcedTarget = { kind: 'tile', x: light.x, y: light.y };
        h.cameForLight = { x: light.x, y: light.y };
        going++;
      }
  }
  for (const h of people) {
    if (!h.dreamWaiting) continue;
    if (h.action?.kind === 'SLEEP') continue;
    if (h.dreamDueTick === undefined ? hour === 6 : state.tick >= h.dreamDueTick) dreamed(state, h);
  }
  for (const h of people) seekSignHourly(state, h);
}

/** ext: r6 C-WONDERS: the dream is told and reacted to in the same tick, at the end of sleep or at the 10:00 fallback. */
export function dreamed(state: WorldState, h: Human): void {
  const picture = h.dreamWaiting;
  if (!picture) return;
  h.dreamWaiting = undefined;
  h.dreamDueTick = undefined;
  const lost = picture === 'lost_one' ? lostOne(state, h) : null;
  const told = DREAMS[picture].text.replace('{name}', lost?.name ?? 'Somebody');
  noteDream(state, h, told);
  emitMemoryWrite(state, h.id, {
    kind: 'dream',
    text: told,
    importance: 8,
    core: true,
    tags: ['wonder', 'dream', picture],
  });
  react(state, { tick: state.tick, kind: 'dream', targetId: h.id, x: null, y: null });
  if (picture === 'high_ground') {
    h.knowsSummit = true;
    h.forcedAction = 'CLIMB';
    const [x, y] = summitOf(state);
    h.forcedTarget = { kind: 'tile', x, y };
    takeAlong(state, h, h.forcedTarget);
  } else if (picture === 'rising_water') {
    h.needs.safety = Math.max(0, h.needs.safety - 20);
    warn(state, h, 'dream', null, 0.5 + 0.3 * h.belief.trustInVoice);
  }
  else if (picture === 'ship') {
    const ideaText = 'build a ship';
    createMindRequest(
      state,
      'DECIDE',
      [h],
      {
        decision: 'accept_idea',
        questionText: `An idea came to you in the night: '${ideaText}'. Will you act on it?`,
        options: [
          { id: 'act', label: 'act' },
          { id: 'ignore', label: 'ignore' },
        ],
        ideaText,
        acceptChance: heraldAcceptChance(state, h, ideaText),
      },
      { priority: 1 },
    );
  } else if (picture === 'sign_place') {
    h.seeking = { untilTick: state.tick + 5 * DAY };
    h.seekingDay = undefined;
  } else if (picture === 'lost_one') h.emotionBias = Math.min(20, h.emotionBias + 20);
  else if (picture === 'peace') {
    h.needs.safety = 100;
    h.emotionBias = Math.min(20, h.emotionBias + 10);
  }
}

/** ext: r6 C-WONDERS: once a day a dream of the sign sends somebody to an unseen place where it can be seen. */
function seekSignHourly(state: WorldState, h: Human): void {
  const seeking = h.seeking;
  if (!seeking) return;
  const cal = calendarAt(state.tick);
  if (state.tick > seeking.untilTick) {
    const seen = h.belief.sightings;
    if (seen.sky === null && seen.riverbed === null && seen.summit === null) seeking.untilTick = state.tick + DAY;
    else {
      h.seeking = undefined;
      return;
    }
  }
  const day = cal.dayIndex;
  if (h.seekingDay === day || h.forcedAction || h.action?.kind === 'SLEEP') return;
  const today = weatherDay(state, day);
  const now = cal.minuteOfDay;
  if (h.belief.sightings.summit === null && today.sky === 'clear') {
    const [sx, sy] = summitOf(state);
    const minutes = Math.max(Math.abs(sx - h.x), Math.abs(sy - h.y)) * 13;
    if (now + minutes <= 14 * 60) {
      if (now + minutes >= 10.5 * 60) {
        h.forcedAction = 'CLIMB';
        h.forcedTarget = { kind: 'tile', x: sx, y: sy };
        takeAlong(state, h, h.forcedTarget);
        h.seekingDay = day;
      }
      return;
    }
  }
  if (h.belief.sightings.riverbed === null && weatherNow(state).day.riverLevel < 0.25) {
    const stones = state.map?.riverbedSigil ?? [];
    const distance = (p: [number, number]): number => Math.max(Math.abs(p[0] - h.x), Math.abs(p[1] - h.y));
    const target = [...stones].sort((a, b) => distance(a) - distance(b) || a[1] - b[1] || a[0] - b[0])[0];
    if (target) {
      h.forcedAction = 'EXPLORE';
      h.forcedTarget = { kind: 'tile', x: target[0], y: target[1] };
      takeAlong(state, h, h.forcedTarget);
      h.seekingDay = day;
      return;
    }
  }
  if (h.belief.sightings.sky === null && cal.isNight && today.sky === 'clear') {
    h.forcedAction = 'OBSERVE_SKY';
    h.forcedTarget = null;
    h.seekingDay = day;
  }
}

/** ext: r6 C-WONDERS: after the walk a guiding light caused ends near it, inspect what lies there. */
export function inspectAfterLight(state: WorldState, h: Human): boolean {
  const light = h.cameForLight;
  if (!light || far(h, light) > 3 || h.action) return false;
  const hidden = (n: WorldState['nodes'][number]): boolean =>
    state.facts.some(
      (f) =>
        !f.revealed &&
        ((f.object.kind === 'node' && f.object.id === n.id) ||
          (f.object.kind === 'tile' && f.object.x === n.x && f.object.y === n.y)),
    );
  const stone = state.nodes
    .filter((n) => n.kind === 'stone' && far(n, light) <= 3 && hidden(n))
    .sort((a, b) => far(a, light) - far(b, light) || a.id - b.id)[0];
  const landmark = (state.map?.landmarks ?? [])
    .filter((l) => far(l, light) <= 3)
    .sort((a, b) => far(a, light) - far(b, light) || a.id.localeCompare(b.id))[0];
  const targets: TargetRef[] = [];
  if (stone) targets.push({ kind: 'node', id: stone.id });
  if (landmark) targets.push({ kind: 'landmark', id: landmark.id });
  targets.push({ kind: 'tile', x: light.x, y: light.y });
  for (const target of targets) if (startAction(state, h, 'INSPECT', target)) return true;
  return false;
}
