import { FLOOD_SIZES, FLOOD_WATER_BIOMES, TICKS_PER_DAY, calendarAt, underWater, type FloodPhase, type FloodSize, type FloodView, type GreatWaterChoice, type WarnedBy } from '@qh/contracts';
import type { TileMapState, WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf, forgetPaths } from '../humans/path.js';
import { breakNoFloodPromises } from '../creator/promises.js';
import { voiceSure, warn } from './warned.js';

/** ext: r6 C-FLOOD: the great water. The ticks are fixed when it is called; `level` follows from them. */
export interface FloodState {
  size: FloodSize;
  calledTick: number;
  riseTick: number;
  highTick: number;
  fallTick: number;
  endTick: number;
  /** part of the way to the crest that it stood at when it began to fall (below 1 when it was sent back early) */
  top: number;
  phase: FloodPhase;
  /** height now on the scale of `StaticMap.elevation`; −1 while no land is covered */
  level: number;
  crest: number;
  /** goes up whenever the covered tiles change */
  revision: number;
  /** tiles that can be walked although they are covered (`dry_way`), and until when */
  way: Array<[number, number]>;
  wayUntilTick: number;
  /** where people lived before they left for higher ground */
  homes: Record<number, [number, number]>;
  /** fishing places along the edge, taken away with the water */
  fishIds: number[];
  lost: number;
  /** where everybody was when it began to fall: `flood.over`, the story and the history tell of that */
  turn?: FloodView['counts'];
  /** ext: r6 C-REFUGE §1 — those who know of it, and what they have decided to do */
  warned?: Record<number, { tick: number; by: WarnedBy; fromId: number | null; sure: number; choice: GreatWaterChoice | null; decidedSure?: number }>;
  /** ext: r6 C-REFUGE §2 — how many great-water decisions were asked today, and unanswered ones */
  decisionAsks?: { day: number; count: number };
  decisionPending?: Record<number, { requestId: string; deadlineTick: number; chances: Record<string, number> }>;
  /** ext: r6 C-REFUGE §3 — work and material units given to each great work by each person */
  works?: Record<number, { by: Record<number, number> }>;
}
/** Land that was covered grows twice as fast until then. */
export interface SiltState { crest: number; untilTick: number }

const WATER = new Set<string>(FLOOD_WATER_BIOMES);
interface Heights { bytes: Uint8Array; land: Uint8Array; sorted: Uint8Array }
const known = new WeakMap<TileMapState, Heights>();
/** Heights as `StaticMap.elevation` gives them, which tiles are land, and the heights of all land in order. */
export function heightsOf(state: WorldState): Heights {
  const map = state.map!;
  let hit = known.get(map);
  if (!hit) {
    const bytes = Uint8Array.from(map.elevation, (e) => Math.max(0, Math.min(255, Math.round(e * 255))));
    const land = Uint8Array.from(map.biome, (b) => (WATER.has(biomeNameOf(b)) ? 0 : 1));
    hit = { bytes, land, sorted: bytes.filter((_, i) => land[i] === 1).sort() };
    known.set(map, hit);
  }
  return hit;
}

/** the height that covers this share of the land */
export function heightFor(state: WorldState, share: number): number {
  const { sorted } = heightsOf(state);
  return share <= 0 || sorted.length === 0 ? -1 : sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]!;
}
export function phaseAt(f: FloodState, tick: number): FloodPhase {
  return tick < f.riseTick ? 'waiting' : tick < f.highTick ? 'rising' : tick < f.fallTick ? 'high' : 'falling';
}
export function levelAt(state: WorldState, f: FloodState, tick: number): number {
  if (tick <= f.riseTick || tick >= f.endTick) return -1;
  const part = tick < f.fallTick ? Math.min(1, (tick - f.riseTick) / (f.highTick - f.riseTick)) : f.top * (1 - (tick - f.fallTick) / (f.endTick - f.fallTick));
  return heightFor(state, FLOOD_SIZES[f.size].share * part);
}

const wayKeys = new WeakMap<FloodState['way'], Set<number>>();
function onWay(f: FloodState, i: number, size: number): boolean {
  if (f.way.length === 0) return false;
  let keys = wayKeys.get(f.way);
  if (!keys) wayKeys.set(f.way, (keys = new Set(f.way.map(([x, y]) => y * size + x))));
  return keys.has(i);
}
/** ext: r6 C-FLOOD §2: is this tile of land under the great water? */
export function covered(state: WorldState, x: number, y: number): boolean {
  const f = state.flood;
  if (!f || f.level < 0) return false;
  const { size } = state.map!;
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  const i = y * size + x;
  const { bytes, land } = heightsOf(state);
  return land[i] === 1 && underWater(bytes[i]!, f.level) && !onWay(f, i, size);
}
/** Land is covered now, so a trek or a new village has to wait. */
export const waterStands = (state: WorldState): boolean => (state.flood?.level ?? -1) >= 0;
/** For the path finder: 0 dry, 1 can be waded, 2 too deep, 3 a way through the water. */
export function coverOf(state: WorldState): Uint8Array | null {
  const f = state.flood;
  if (!f || f.level < 0) return null;
  const { size } = state.map!;
  const { bytes, land } = heightsOf(state);
  return bytes.map((h, i) => (onWay(f, i, size) ? 3 : land[i] === 0 || h > f.level ? 0 : f.level - h <= 2 ? 1 : 2));
}
/** Part of the key of every cache that depends on where the water is. Two worlds on the same island may differ in it. */
export const floodKey = (state: WorldState): string => (state.flood && state.flood.level >= 0 ? `${state.flood.level}${state.flood.way.length ? `w${state.flood.revision}` : ''}` : '');

/** What the last great water left on doors, ships and people does not hold for this one. */
function forgetLastFlood(state: WorldState): void {
  for (const h of state.humans) {
    h.doorTurnedAway = undefined;
    h.doorGoalId = undefined;
  }
  for (const s of state.structures) {
    if (s.refuge) Object.assign(s.refuge, { guests: [], turnedAway: [] });
    delete s.data.afloat;
    delete s.data.landedTick;
  }
}
export function callFlood(state: WorldState, size: FloodSize, waitDays: number): void {
  forgetLastFlood(state);
  const { riseDays, highDays, fallDays, share } = FLOOD_SIZES[size];
  const untilSix = (TICKS_PER_DAY - ((calendarAt(state.tick).minuteOfDay - 360 + 1440) % 1440) / 10) % TICKS_PER_DAY;
  const riseTick = state.tick + untilSix + (waitDays - (untilSix > 0 ? 1 : 0)) * TICKS_PER_DAY;
  const highTick = riseTick + riseDays * TICKS_PER_DAY;
  const fallTick = highTick + highDays * TICKS_PER_DAY;
  state.flood = { size, calledTick: state.tick, riseTick, highTick, fallTick, endTick: fallTick + fallDays * TICKS_PER_DAY, top: 1, phase: 'waiting', level: -1, crest: heightFor(state, share), revision: 1, way: [], wayUntilTick: 0, homes: {}, fishIds: [], lost: 0 };
  emit(state, 'flood.called', { size, riseTick });
  breakNoFloodPromises(state);
  const heardLimit = 120 * TICKS_PER_DAY;
  for (const [id, tick] of Object.entries(state.heardOfWater ?? {})) {
    if (state.tick - tick > heardLimit) continue;
    const h = state.humans.find((o) => o.id === Number(id) && o.alive);
    if (h) warn(state, h, 'voice', null, voiceSure(h));
  }
}
/** Whoever moved uphill lives again where they lived before, and nobody is on the way to a door any more. */
export function homesBack(state: WorldState): void {
  for (const h of state.humans) {
    const home = state.flood!.homes[h.id];
    if (home && h.alive) [h.homeX, h.homeY] = home;
    h.doorGoalId = undefined;
  }
}
/** `low_water`: called off while it waits; later it falls from where it stands and is gone after three days. */
export function sendBack(state: WorldState): void {
  const f = state.flood!;
  if (f.phase === 'waiting') {
    // In the last twelve hours the first have left already.
    homesBack(state);
    delete state.flood;
    emit(state, 'flood.over', { days: 0, lost: 0, aboard: 0, inside: 0, high: 0 });
    return;
  }
  if (f.phase === 'falling') {
    f.endTick = Math.min(f.endTick, state.tick + 3 * TICKS_PER_DAY);
    return;
  }
  f.top = Math.min(1, (state.tick - f.riseTick) / (f.highTick - f.riseTick));
  f.highTick = Math.min(f.highTick, state.tick);
  f.fallTick = state.tick;
  f.endTick = state.tick + 3 * TICKS_PER_DAY;
  forgetPaths(state);
}

interface Pieces { key: string; of: Int32Array; sizes: number[] }
const pieces = new WeakMap<WorldState, Pieces>();
/** ext: r6 C-FLOOD §5: the numbers of the pieces of land that can be walked, −1 for what can't be. */
export function landPieces(state: WorldState, dry: (i: number) => boolean, key: string): Pieces {
  const hit = pieces.get(state);
  if (hit?.key === key) return hit;
  const { size } = state.map!;
  const of = new Int32Array(size * size).fill(-1);
  const sizes: number[] = [];
  for (let s = 0; s < of.length; s++) {
    if (of[s] !== -1 || !dry(s)) continue;
    const id = sizes.length;
    let n = 0;
    const open = [s];
    of[s] = id;
    while (open.length > 0) {
      const i = open.pop()!;
      n++;
      const x = i % size;
      const y = (i - x) / size;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(size - 1, y + 1); ny++)
        for (let nx = Math.max(0, x - 1); nx <= Math.min(size - 1, x + 1); nx++) {
          const j = ny * size + nx;
          if (of[j] !== -1 || !dry(j)) continue;
          of[j] = id;
          open.push(j);
        }
    }
    sizes.push(n);
  }
  const made = { key, of, sizes };
  pieces.set(state, made);
  return made;
}
/** The piece somebody stands on; −1 without a great water, so that nothing is left out then. */
export function pieceAt(state: WorldState, x: number, y: number): number {
  const f = state.flood;
  if (!f || f.level < 0) return -1;
  const { size } = state.map!;
  if (x < 0 || y < 0 || x >= size || y >= size) return -1;
  const cover = coverFor(state);
  return landPieces(state, (i) => cover.walk[i] === 1, cover.key).of[Math.round(y) * size + Math.round(x)]!;
}
const walks = new WeakMap<WorldState, { key: string; walk: Uint8Array }>();
function coverFor(state: WorldState): { key: string; walk: Uint8Array } {
  const key = floodKey(state);
  const hit = walks.get(state);
  if (hit?.key === key) return hit;
  const cover = coverOf(state)!;
  const { land } = heightsOf(state);
  const made = { key, walk: Uint8Array.from(land, (l, i) => (cover[i] === 3 || (cover[i] !== 2 && (l === 1 || biomeNameOf(state.map!.biome[i]!) === 'ford')) ? 1 : 0)) };
  walks.set(state, made);
  return made;
}
/** True when something at (x, y), or a tile next to it, is on this piece. */
export function onPiece(state: WorldState, piece: number, x: number, y: number): boolean {
  if (piece === -1) return true;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (pieceAt(state, x + dx, y + dy) === piece) return true;
  return false;
}

/** ext: r6 C-FLOOD §5: can this person reach a place, staying on their own piece of dry land? */
export function reachable(state: WorldState, h: Human, x: number, y: number): boolean {
  if (h.refugeId) {
    const ship = state.structures.find((s) => s.id === h.refugeId && s.kind === 'ship');
    if (ship) return x === ship.x && y === ship.y;
  }
  if (!state.flood || state.flood.level < 0) return true;
  const cover = coverFor(state);
  const { size } = state.map!;
  const { of } = landPieces(state, (i) => cover.walk[i] === 1, cover.key);
  const at = (px: number, py: number): number =>
    px < 0 || py < 0 || px >= size || py >= size ? -1 : of[Math.round(py) * size + Math.round(px)]!;
  const piece = at(h.x, h.y);
  if (piece === -1) return true;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) === piece) return true;
  return false;
}
