import { Rng, START_MINUTE_OF_DAY, TICK_MINUTES, TICKS_PER_DAY, type ActionKind, type Discovery, type ItemKind } from '@qh/contracts';
import { structureAt } from '../build/basic.js';
import type { WorldState } from '../core/state.js';
import { reachable } from '../flood/level.js';
import { regardBetween } from '../social/relationships.js';
import { anyHumanWithin, forEachHumanWithin, rowOf, squareAt, Squares, stepAside } from '../social/spatial.js';
import { tileTempC } from '../weather/now.js';
import { carriedUnits, carryCapacity, countItem, foodUnits } from './items.js';
import { ageOf, stageFor, type Human, type TargetRef } from './model.js';
import { biomeNameOf, pathFinderFor } from './path.js';

/** C-DAYS (round 4): how people spend a day once nobody is hungry, thirsty, cold or tired. */

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

// --- §1 one clock --------------------------------------------------------------------------------------------------

/** Minute of the day, 0..1439, by the clock the player sees: the world begins at 06:00. */
export function minuteOfDay(tick: number): number {
  return (START_MINUTE_OF_DAY + tick * TICK_MINUTES) % 1440;
}

/** Bedtime, 21:00 to 06:00 in every season. */
export function isNightTick(tick: number): boolean {
  const minute = minuteOfDay(tick);
  return minute >= 21 * 60 || minute < 6 * 60;
}

/** Someone who has slept enough is up from 04:00, though it is still night. */
export function isUpEarly(state: WorldState, h: Human): boolean {
  const minute = minuteOfDay(state.tick);
  return minute >= 4 * 60 && minute < 6 * 60 && h.needs.energy >= 90;
}

/** Rested people get up between 05:30 and 06:50, the diligent first. By day, everyone gets up as soon as they are rested. */
export function sleepsOn(state: WorldState, h: Human): boolean {
  if (h.needs.energy < 95) return true;
  const minute = minuteOfDay(state.tick);
  const rises = 330 + Math.round((1 - h.traits.diligence) * 6) * 10 + (h.id % 3) * 10;
  return minute >= 21 * 60 || minute < rises;
}

// --- §2 going places -----------------------------------------------------------------------------------------------

/** Whoever goes out for the sake of going is back home by 18:00, when people sit together. */
export const HOME_BY = 18 * 60;
/** Whoever has gone out this often knows where they are; until then even the least curious look around the place they came to. */
export const LOOKED_AROUND = 2;
/** Too cold, below this many degrees, to go out for the sake of going. */
export const TOO_COLD_C = 5;

/** A walkable tile between `near` and `reach` tiles from (x, y) that they have not seen; null when a few tries find none. */
function tileAround(state: WorldState, h: Human, x: number, y: number, near: number, reach: number, ok: (tx: number, ty: number) => boolean = () => true): TargetRef | null {
  const finder = pathFinderFor(state);
  const rng = new Rng([...state.rng.utility!] as [number, number, number, number]);
  let found: TargetRef | null = null;
  for (let i = 0; i < 8 && !found; i++) {
    const tx = x + rng.int(-reach, reach);
    const ty = y + rng.int(-reach, reach);
    if (far({ x: tx, y: ty }, x, y) < near || !finder.passable(tx, ty) || !ok(tx, ty) || h.visited.includes(`${tx},${ty}`)) continue;
    found = { kind: 'tile', x: tx, y: ty };
  }
  state.rng.utility = rng.s;
  return found;
}

/** Somewhere they have not been, up to 12 tiles from home, as far as they can go and be back by 18:00; children stay within 6. */
export function somewhereNew(state: WorldState, h: Human): TargetRef | null {
  if (tileTempC(state, h.homeX, h.homeY, state.tick) < TOO_COLD_C) return null;
  const steps = (HOME_BY - minuteOfDay(state.tick)) / TICK_MINUTES - 6;
  const child = stageFor(ageOf(h, state.tick)) === 'child';
  const reach = Math.min(child ? 6 : 12, Math.floor(steps / 2));
  if (reach < 2) return null;
  return tileAround(state, h, h.homeX, h.homeY, Math.min(child ? 2 : 6, reach), reach, (tx, ty) => far(h, tx, ty) + far({ x: tx, y: ty }, h.homeX, h.homeY) <= steps);
}

/** A few steps from here. */
export function aFewSteps(state: WorldState, h: Human): TargetRef | null {
  return tileAround(state, h, h.x, h.y, 1, 4);
}

type Place = WorldState['nodes'][number];
const placeLists = new WeakMap<WorldState, { arr: WorldState['nodes']; len: number; at: Map<string, Place[]> }>();

/** Every node of a kind within 30 tiles of a home, nearest first. Nodes never move, so the list holds until one is added or lost. */
function placesNear(state: WorldState, kind: string, x: number, y: number): Place[] {
  let lists = placeLists.get(state);
  if (!lists || lists.arr !== state.nodes || lists.len !== state.nodes.length) {
    lists = { arr: state.nodes, len: state.nodes.length, at: new Map() };
    placeLists.set(state, lists);
  }
  const key = `${kind}:${x},${y}`;
  let list = lists.at.get(key);
  if (!list) {
    list = state.nodes.filter((n) => n.kind === kind && far(n, x, y) <= 30).sort((a, b) => far(a, x, y) - far(b, x, y) || a.id - b.id);
    if (lists.at.size > 2000) lists.at.clear();
    lists.at.set(key, list);
  }
  return list;
}

/**
 * One of the eight nearest places within 14 tiles of home that still hold enough to be worth the walk; not always the
 * nearest, nor the neighbour's: another one every six hours. Further away, and in the cold, the nearest.
 */
export function workPlace(state: WorldState, h: Human, g: Gathering): TargetRef | null {
  const places = placesNear(state, g.node, h.homeX, h.homeY);
  const first = (count: number, within: number, holding: number): Place[] => {
    const found: Place[] = [];
    for (const n of places) {
      if (found.length === count || far(n, h.homeX, h.homeY) > within) break;
      if (n.qty >= holding) found.push(n);
    }
    return found;
  };
  const worth = Math.min(4, g.enough(h));
  const reach = h.needs.warmth < 60 ? 10 : 30;
  const near = reach === 30 ? first(8, 14, worth) : [];
  const place = near[(h.id * 5 + Math.floor(state.tick / 36) * 3) % near.length] ?? first(1, reach, worth)[0] ?? first(1, reach, 0.01)[0];
  return place ? { kind: 'node', id: place.id } : null;
}

// --- §3 enough is enough ------------------------------------------------------------------------------------------

interface Gathering {
  kind: ActionKind;
  item: ItemKind;
  node: string;
  /** how much of it they have a use for */
  enough: (h: Human) => number;
  score: number;
}
const lacks = (h: Human, item: ItemKind): boolean => countItem(h, item) === 0;
const knows = (h: Human, d: Discovery): boolean => h.knowledge.includes(d);

/** What is worth gathering: what they burn, build and make things with, and no more than that. */
export const GATHERING: readonly Gathering[] = [
  { kind: 'GATHER_WOOD', item: 'wood', node: 'timber', enough: () => 8, score: 5 },
  // two to knock together or to throw; four for an inscription
  { kind: 'GATHER_STONE', item: 'stone', node: 'stone', enough: (h) => (knows(h, 'WRITING') ? 4 : 2), score: 8 },
  // while there is an edge to make, or to find out about
  { kind: 'GATHER_STONE', item: 'flint', node: 'flint', enough: (h) => (!knows(h, 'STONE_TOOLS') || lacks(h, 'stone_knife') || lacks(h, 'axe') || (knows(h, 'SPEAR') && lacks(h, 'spear')) ? 2 : 0), score: 4 },
  // four for a roof, six for a cloak; anyone can cut reeds, which is how basketry is found
  { kind: 'GATHER_REEDS', item: 'reeds', node: 'reeds', enough: (h) => (knows(h, 'WEAVING') && lacks(h, 'cloak') ? 6 : 4), score: 2 },
  // one lump of clay is enough to notice it; a potter keeps gathering until they have a pot
  { kind: 'GATHER_CLAY', item: 'clay', node: 'clay', enough: (h) => (knows(h, 'POTTERY') && lacks(h, 'pot') ? 3 : knows(h, 'FIRE') && !knows(h, 'POTTERY') ? 1 : 0), score: 1 },
];

/** Units of a day's food; there is always room for that much. */
const FOR_FOOD = 8;

/** What they can still take on beside a day's food, in hand or yet to be found. */
function spare(h: Human): number {
  const food = foodUnits(h);
  return carryCapacity(h) - (carriedUnits(h) - food) - Math.max(FOR_FOOD, food);
}

/** C-KINGDOM-R4: servants fetch wood and stone for the kingdom, whatever they have themselves. */
const forTheKingdom = (h: Human, item: ItemKind): boolean => h.status === 'servant' && (item === 'wood' || item === 'stone');

/** Worth a walk: all they lack of it in one go. Wood burns every evening, so for wood they go when half of it is gone. */
export function wantsMore(h: Human, g: Gathering): boolean {
  if (forTheKingdom(h, g.item)) return true;
  const have = countItem(h, g.item);
  const lack = g.enough(h) - have;
  if (g.item === 'wood') return have < 2 || (lack >= g.enough(h) / 2 && spare(h) >= 2);
  // Reeds and clay are small loads: keep a little in hand even when carrying food,
  // so construction and pottery do not deadlock behind a full pack.
  if (g.item === 'reeds' || g.item === 'clay') return lack > 0 && (spare(h) >= Math.min(lack, 2) || have < 2);
  return lack > 0 && spare(h) >= lack;
}

/** Who has walked all that way brings home what they still want of it, if there is that much and they can carry it. */
export function armful(h: Human, item: ItemKind, left: number, atLeast = 0): number {
  const least = item === 'wood' || item === 'reeds' ? 2 : 1;
  const enough = GATHERING.find((g) => g.item === item)?.enough(h) ?? least;
  const wanted = forTheKingdom(h, item) ? enough : Math.min(enough - countItem(h, item), spare(h));
  // C-CONSTRUCTION: a site's outstanding need is a reason to bring a full armful even when no personal use remains.
  const need = Math.max(wanted, atLeast);
  return Math.max(1, Math.min(Math.floor(left), Math.max(least, need)));
}

// --- §5 not the same thing all day --------------------------------------------------------------------------------

const VARIED: ReadonlySet<string> = new Set(['HUNT', 'FISH', 'GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY', 'CRAFT', 'EXPLORE', 'WANDER', 'SIT', 'SIT_BY_WATER', 'PLAY', 'TALK']);
/** How much less the same thing is worth each time it has been done today; one long walk a day is enough for most. */
export const SAME_AGAIN = 4;
export const ANOTHER_WALK = 12;

/** How often each of the things people tire of has been done since midnight. */
export function doneToday(state: WorldState, h: Human): Partial<Record<string, number>> {
  const midnight = state.tick - Math.floor(minuteOfDay(state.tick) / TICK_MINUTES);
  const done: Partial<Record<string, number>> = {};
  for (const a of h.recentActions) if (a.tick >= midnight && VARIED.has(a.kind)) done[a.kind] = (done[a.kind] ?? 0) + 1;
  return done;
}

// --- §6 company ---------------------------------------------------------------------------------------------------

/** The built fire pit nearest to someone's home, at most `range` tiles from it. */
export function hearthOf(state: WorldState, h: Human, range = 3): WorldState['structures'][number] | undefined {
  let best: WorldState['structures'][number] | undefined;
  let bestD = range + 1;
  const { structures } = state;
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i]!;
    if (s.kind !== 'fire_pit' || s.builtTick === null) continue;
    const d = far(s, h.homeX, h.homeY);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** From 17:00 until bedtime people sit together: round the nearest hearth within 12 tiles of home, else at home. */
export function eveningPlace(state: WorldState, h: Human): TargetRef {
  let hearth: WorldState['structures'][number] | undefined;
  let bestD = 13;
  for (const s of state.structures) {
    if (s.kind !== 'fire_pit' || s.builtTick === null) continue;
    if (!reachable(state, h, s.x, s.y)) continue;
    const d = far(s, h.homeX, h.homeY);
    if (d < bestD) {
      bestD = d;
      hearth = s;
    }
  }
  return hearth ? { kind: 'structure', id: hearth.id } : { kind: 'tile', x: h.homeX, y: h.homeY };
}

/** Someone awake within 12 tiles they have not talked to for three days: the nearest. */
export function someoneToVisit(state: WorldState, h: Human): TargetRef | null {
  return nearestTo(state, h, 12, (o) => {
    const last = regardBetween(state, h.id, o.id)?.lastTalkTick;
    return last === undefined || state.tick - last >= 3 * TICKS_PER_DAY;
  });
}

/** The nearest person of three or older who is awake and fits; of two as near, the elder number. */
export function nearestTo(state: WorldState, h: Human, radius: number, fits: (o: Human) => boolean): TargetRef | null {
  let best: Human | null = null;
  let bestD = Infinity;
  forEachHumanWithin(state, h, radius, (o) => {
    const d = far(o, h.x, h.y);
    if (d > bestD || (d === bestD && best !== null && o.id > best.id)) return;
    if (o.action?.kind === 'SLEEP' || ageOf(o, state.tick) < 3 || !fits(o)) return;
    if (!reachable(state, h, o.x, o.y)) return;
    best = o;
    bestD = d;
  });
  return best === null ? null : { kind: 'human', id: (best as Human).id };
}

/** Side of the squares in which singles are kept, in tiles. */
const SINGLES = 16;
interface Singles {
  tick: number;
  arr: WorldState['humans'];
  row: number;
  by: Squares;
}
const singles = new WeakMap<WorldState, Singles>();
/** The adults who had no partner when somebody first looked for one in this tick, and where they were: the men in the first half of the squares. */
function singlesNow(state: WorldState): Singles {
  let now = singles.get(state);
  if (now === undefined) singles.set(state, (now = { tick: -1, arr: state.humans, row: 0, by: new Squares() }));
  if (now.tick !== state.tick) {
    const { humans } = state;
    const row = rowOf(state, SINGLES);
    now.tick = state.tick;
    now.arr = humans;
    now.row = row;
    now.by.empty(2 * row * row, humans.length);
    for (let i = 0; i < humans.length; i++) {
      const h = humans[i]!;
      if (!h.alive || h.partnerId !== null || stageFor(ageOf(h, state.tick)) !== 'adult') continue;
      now.by.add(((h.sex === 'F' ? row : 0) + squareAt(h.x, SINGLES, row)) * row + squareAt(h.y, SINGLES, row), i);
    }
  }
  return now;
}

function closeKin(a: Human, b: Human): boolean {
  if (a.parents.includes(b.id) || b.parents.includes(a.id)) return true;
  return a.parents.some((p) => p !== null && b.parents.includes(p));
}

/** r7 C-LIKING: the single adult of the other sex they like best, unless they are close kin; every step of the way counts against it. */
export function fondestOf(state: WorldState, h: Human, radius: number): Human | null {
  const { by, arr, row } = singlesNow(state);
  const half = h.sex === 'F' ? 0 : row;
  // Somebody may have walked two steps since they were put into their square.
  const reach = radius + 2;
  const x1 = squareAt(h.x + reach, SINGLES, row);
  const y0 = squareAt(h.y - reach, SINGLES, row);
  const y1 = squareAt(h.y + reach, SINGLES, row);
  // Looking for a way costs far more than all the rest, so it is only looked for to the one they like best, and seldom to a second.
  let beyond: Set<number> | null = null;
  for (;;) {
    let best: Human | null = null;
    let most = -Infinity;
    for (let cx = squareAt(h.x - reach, SINGLES, row); cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        for (let i = by.first[(half + cx) * row + cy]!; i >= 0; i = by.next[i]!) {
          const o = arr[i]!;
          const way = far(o, h.x, h.y);
          if (way > radius || !o.alive || o.partnerId !== null || o.action?.kind === 'SLEEP') continue;
          const liked = (regardBetween(state, h.id, o.id)?.affinity ?? 0) - way;
          if (liked < most || (liked === most && best !== null && o.id > best.id) || beyond?.has(o.id) || closeKin(h, o)) continue;
          best = o;
          most = liked;
        }
      }
    }
    if (best === null || reachable(state, h, best.x, best.y)) return best;
    (beyond ??= new Set()).add(best.id);
  }
}

/** Another child within 10 tiles, or a few steps to run. */
export function somewhereToPlay(state: WorldState, h: Human): TargetRef | null {
  return nearestTo(state, h, 10, (o) => stageFor(ageOf(o, state.tick)) === 'child' && far(o, h.x, h.y) > 1) ?? aFewSteps(state, h);
}

// --- §7 side by side ----------------------------------------------------------------------------------------------

const AROUND: ReadonlyArray<readonly [number, number]> = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** Someone who settles down where another already stands, or on a hearth, takes a free tile beside them, or else on the other side of what they came for. */
export function standClear(state: WorldState, h: Human, around: [number, number] | null, reach: number): void {
  const grown = (o: Human) => ageOf(o, state.tick) >= 3;
  const hearth = (x: number, y: number) => structureAt(state, x, y, 'fire_pit') !== undefined;
  if (!(grown(h) && anyHumanWithin(state, h, 0, grown)) && !hearth(h.x, h.y)) return;
  const finder = pathFinderFor(state);
  const [hx, hy] = [h.x, h.y];
  for (const [cx, cy] of around === null ? [[hx, hy] as const] : [[hx, hy] as const, around]) {
    for (let i = 0; i < 8; i++) {
      const [dx, dy] = AROUND[(h.id + i) % 8]!;
      const [x, y] = [cx + dx, cy + dy];
      if (!finder.passable(x, y) || far({ x, y }, hx, hy) > 2 || (around !== null && far({ x, y }, around[0], around[1]) > Math.max(1, reach))) continue;
      if (hearth(x, y) || anyHumanWithin(state, { id:h.id, x, y }, 0, grown)) continue;
      return stepAside(state, h, x, y);
    }
  }
}

const WET: ReadonlySet<string> = new Set(['ford', 'river']);

/** What someone sets up stands on dry ground of its own: a roof where they are or else beside them, a fire beside them and never under anybody. */
export function openGround(state: WorldState, h: Human, what: 'roof' | 'fire'): [number, number] {
  const { biome, size } = state.map!;
  const free = (x: number, y: number) =>
    pathFinderFor(state).passable(x, y) && !WET.has(biomeNameOf(biome[y * size + x]!)) && structureAt(state, x, y) === undefined &&
    (what === 'roof' || !state.humans.some((o) => o.alive && ((o.homeX === x && o.homeY === y) || (o.x === x && o.y === y))));
  if (what === 'roof' && free(h.x, h.y)) return [h.x, h.y];
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = AROUND[(h.id + i) % 8]!;
    if (free(h.x + dx, h.y + dy)) return [h.x + dx, h.y + dy];
  }
  return [h.x, h.y];
}
