import { TICKS_PER_DAY, underWater, type FloodView } from '@qh/contracts';
import { STRUCTURE_DEFS, recordBurnedStructure, type StructureState } from '../build/basic.js';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { invalidateNodeGrid } from '../core/nodesIndex.js';
import { forgetPaths } from '../humans/path.js';
import type { Human } from '../humans/model.js';
import { summitOf } from '../metrics/summit.js';
import { rememberAfterFlood } from './after.js';
import { covered, heightsOf, homesBack, levelAt, phaseAt } from './level.js';
import { waterMoment } from './moments.js';
import { wholeNode } from '../core/shapes.js';

const WILD = new Set(['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs', 'reeds', 'wonder_tree']);
const STAYS = new Set(['grave', 'stele', 'field', 'ship', 'raft', 'well', 'canal']);
const SILT_DAYS = 60;
/** hours ahead that people and animals see the water coming, and the hours that a place must stay dry to be worth going to */
const AHEAD = 12 * 6;
/** Where somebody just stands is left later: water to drink and fish are always at the edge, which is the next land to go under. */
const AT_THE_EDGE = 2 * 6;
const STAY_DRY = 36 * 6;
const SWIM_COST = 8;

/** Once an hour: the level, and what it takes from the land. */
export function floodHourly(state: WorldState): void {
  const f = state.flood;
  if (!f) return;
  if (state.tick >= f.endTick) {
    finish(state);
    return;
  }
  const phase = phaseAt(f, state.tick);
  if (phase !== f.phase) {
    f.phase = phase;
    // Later the ships have landed and the first are at home again.
    if (phase === 'falling') f.turn = floodCounts(state);
    emit(state, 'flood.phase', { phase });
  }
  const level = levelAt(state, f, state.tick);
  if (f.way.length > 0 && state.tick >= f.wayUntilTick) moved(state, { way: [] });
  if (level !== f.level) {
    moved(state, { level });
    takeFromLand(state);
    moveFish(state);
  }
  if (f.level < 0) return;
  wear(state);
  for (const herd of state.herds) if (!herd.domesticated || covered(state, Math.floor(herd.x), Math.floor(herd.y))) uphill(state, herd);
}

function moved(state: WorldState, change: Partial<Pick<NonNullable<WorldState['flood']>, 'level' | 'way'>>): void {
  Object.assign(state.flood!, change);
  state.flood!.revision += 1;
  forgetPaths(state);
}
function takeFromLand(state: WorldState): void {
  for (const n of state.nodes) if (WILD.has(n.kind) && covered(state, n.x, n.y)) n.qty = 0;
  state.fires = state.fires.filter((o) => !covered(state, o.x, o.y));
  for (const s of state.structures) {
    if (s.kind === 'ship' || !covered(state, s.x, s.y)) continue;
    s.storage = [];
    s.litUntilTick = null;
    if (s.kind === 'field') {
      delete s.data.plantedDay;
      s.data.ripe = 0;
    }
  }
}
/** Every fifth tile along the edge, on the water side. */
function moveFish(state: WorldState): void {
  const f = state.flood!;
  const old = new Set(f.fishIds);
  const { size } = state.map!;
  state.nodes = state.nodes.filter((n) => !old.has(n.id));
  f.fishIds = [];
  let id = Math.max(0, ...state.nodes.map((n) => n.id));
  let edge = 0;
  if (f.level >= 0)
    for (let y = 1; y < size - 1; y++)
      for (let x = 1; x < size - 1; x++) {
        if (!wet(state, x, y) || (wet(state, x + 1, y) && wet(state, x - 1, y) && wet(state, x, y + 1) && wet(state, x, y - 1)) || edge++ % 5 !== 0) continue;
        state.nodes.push(wholeNode({ id: ++id, kind: 'fish', x, y, qty: 8, max: 8 }));
        f.fishIds.push(id);
      }
  invalidateNodeGrid(state);
}
const wet = (state: WorldState, x: number, y: number): boolean => heightsOf(state).land[y * state.map!.size + x] === 0 || covered(state, x, y);

const ofStone = (s: StructureState): boolean => {
  const items = STRUCTURE_DEFS[s.kind].needs.map((n) => n.item);
  return items.includes('stone') && !items.some((i) => ['wood', 'reeds', 'clay'].includes(i));
};
function wear(state: WorldState): void {
  for (const s of state.structures) if (s.builtTick !== null && !STAYS.has(s.kind) && covered(state, s.x, s.y)) s.condition -= (ofStone(s) ? 2 : 10) / 24;
  const gone = state.structures.filter((s) => s.condition <= 0 && s.builtTick !== null && !STAYS.has(s.kind) && covered(state, s.x, s.y));
  if (gone.length === 0) return;
  const told = new Set<number>();
  for (const s of gone) {
    recordBurnedStructure(state, s, null, 'water');
    for (const [id, [x, y]] of Object.entries(state.flood!.homes)) {
      const humanId = Number(id);
      if (told.has(humanId) || x !== s.x || y !== s.y) continue;
      told.add(humanId);
      emit(state, 'home.lost', { humanId, x, y });
      const h = state.humans.find((o) => o.id === humanId);
      if (h) waterMoment(state, 'home_lost', h);
    }
  }
  state.structures = state.structures.filter((s) => !gone.includes(s));
}
function uphill(state: WorldState, herd: WorldState['herds'][number]): void {
  const f = state.flood!;
  const { size } = state.map!;
  const { bytes, land } = heightsOf(state);
  const soon = levelAt(state, f, state.tick + AHEAD);
  for (let step = 0; step < 3; step++) {
    const x = Math.floor(herd.x);
    const y = Math.floor(herd.y);
    let best = y * size + x;
    if (land[best] === 1 && bytes[best]! > soon) break;
    const from = best;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(size - 1, y + 1); ny++)
      for (let nx = Math.max(0, x - 1); nx <= Math.min(size - 1, x + 1); nx++) {
        const i = ny * size + nx;
        if (land[i] === 1 && (land[best] === 0 || bytes[i]! > bytes[best]!)) best = i;
      }
    if (best === from) break;
    herd.x = (best % size) + 0.5;
    herd.y = Math.floor(best / size) + 0.5;
  }
  if (!covered(state, Math.floor(herd.x), Math.floor(herd.y))) return;
  const others = state.herds.reduce((n, o) => n + (o !== herd && o.kind === herd.kind ? o.size : 0), 0);
  herd.size = Math.max(others >= 2 ? 0 : 2 - others, Math.floor(herd.size * 0.8));
}

function finish(state: WorldState): void {
  const f = state.flood!;
  homesBack(state);
  const { aboard, inside, high } = f.turn ?? floodCounts(state);
  const days = Math.round((state.tick - f.riseTick) / TICKS_PER_DAY);
  const lost = f.lost;
  moved(state, { level: -1, way: [] });
  moveFish(state);
  delete state.flood;
  state.silt = { crest: f.crest, untilTick: state.tick + SILT_DAYS * TICKS_PER_DAY };
  emit(state, 'flood.over', { days, lost, aboard, inside, high });
  if (days > 0) rememberAfterFlood(state, { lost, aboard, inside, high });
}
/** ext: r6 C-FLOOD §9: twice the growth where the water stood. */
export const siltGrowth = (state: WorldState, x: number, y: number): number =>
  state.silt && state.tick < state.silt.untilTick && underWater(heightsOf(state).bytes[y * state.map!.size + x]!, state.silt.crest) ? 2 : 1;

function dryNear(state: WorldState, x: number, y: number, above: number): [number, number] | null {
  const { size } = state.map!;
  const { bytes, land } = heightsOf(state);
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < bytes.length; i++) {
    if (land[i] === 0 || bytes[i]! <= above) continue;
    const d = Math.max(Math.abs((i % size) - x), Math.abs(Math.floor(i / size) - y));
    if (d < bestD) [best, bestD] = [i, d];
  }
  return best < 0 ? null : [best % size, Math.floor(best / size)];
}
/** The place is looked up once per home and hour; whole households go together. */
const refuges = new WeakMap<WorldState, { key: string; at: Map<string, [number, number] | null> }>();
function refugeFor(state: WorldState, x: number, y: number, knowsSummit = false): [number, number] | null {
  const f = state.flood!;
  const key = `${Math.floor(state.tick / 6)}`;
  let hit = refuges.get(state);
  if (hit?.key !== key) refuges.set(state, (hit = { key, at: new Map() }));
  const at = `${x}:${y}:${knowsSummit ? 1 : 0}`;
  if (!hit.at.has(at)) {
    let dest: [number, number] | null = null;
    if (knowsSummit) {
      const [sx, sy] = summitOf(state);
      const { size } = state.map!;
      const { bytes } = heightsOf(state);
      const i = sy * size + sx;
      if (!underWater(bytes[i]!, f.crest) && Math.max(Math.abs(sx - x), Math.abs(sy - y)) <= 60) dest = [sx, sy];
    }
    dest ??= dryNear(state, x, y, Math.max(levelAt(state, f, state.tick + STAY_DRY), levelAt(state, f, state.tick + AHEAD))) ?? dryNear(state, x, y, levelAt(state, f, state.tick + AHEAD));
    hit.at.set(at, dest);
  }
  return hit.at.get(at)!;
}
function householdOf(state: WorldState, h: Human): Human[] {
  if (h.householdId === null) return [h];
  const household = state.households.find((x) => x.id === h.householdId);
  if (!household) return [h];
  return household.memberIds.map((id) => state.humans.find((o) => o.id === id)).filter((o): o is Human => o !== undefined && o.alive);
}

/** Every tick for everybody: leave in time, or swim. True when the tick was spent in the water. */
export function floodTick(state: WorldState, h: Human, flee: (x: number, y: number) => void): boolean {
  const f = state.flood;
  if (!f || state.tick < f.riseTick - AHEAD) return false;
  if (covered(state, h.x, h.y) && f.level - heightsOf(state).bytes[h.y * state.map!.size + h.x]! > 2) {
    swim(state, h);
    return true;
  }
  if ((state.tick + h.id) % 3 !== 0) return false;
  const { bytes, land } = heightsOf(state);
  const { size } = state.map!;
  const soon = levelAt(state, f, state.tick + AHEAD);
  const low = (x: number, y: number, level = soon): boolean => land[y * size + x] === 1 && underWater(bytes[y * size + x]!, level);
  if (low(h.homeX, h.homeY)) {
    const members = householdOf(state, h);
    const to = refugeFor(state, h.homeX, h.homeY, members.some((m) => m.knowsSummit === true));
    if (to) {
      for (const m of members) {
        // The first people of a world are one household wherever they were set down. Whose home stays dry to the end stays there.
        if (!low(m.homeX, m.homeY, f.crest)) continue;
        f.homes[m.id] ??= [m.homeX, m.homeY];
        [m.homeX, m.homeY] = to;
      }
    }
  } else if (f.phase === 'falling' && f.homes[h.id] && !low(...f.homes[h.id]!) && !covered(state, ...f.homes[h.id]!)) {
    [h.homeX, h.homeY] = f.homes[h.id]!;
    delete f.homes[h.id];
  }
  if (h.action?.kind !== 'FLEE' && low(h.x, h.y, levelAt(state, f, state.tick + AT_THE_EDGE))) {
    const to = refugeFor(state, h.x, h.y);
    if (to) flee(...to);
  }
  return false;
}
function swim(state: WorldState, h: Human): void {
  const { size } = state.map!;
  const { bytes } = heightsOf(state);
  if ((h.shieldUntilTick ?? 0) <= state.tick) h.needs.health = Math.max(0, h.needs.health - SWIM_COST);
  let best = h.y * size + h.x;
  for (let ny = Math.max(0, h.y - 1); ny <= Math.min(size - 1, h.y + 1); ny++)
    for (let nx = Math.max(0, h.x - 1); nx <= Math.min(size - 1, h.x + 1); nx++) if (bytes[ny * size + nx]! > bytes[best]!) best = ny * size + nx;
  h.x = (best % size) | 0;
  h.y = (best / size) | 0;
  h.action = null;
  h.path = null;
  h.pathIndex = 0;
}

export function floodCounts(state: WorldState): FloodView['counts'] {
  const f = state.flood!;
  const counts = { aboard: 0, inside: 0, high: 0, home: 0, lost: f.lost };
  for (const h of state.humans) {
    if (!h.alive) continue;
    const refuge = h.refugeId ? state.structures.find((s) => s.id === h.refugeId) : undefined;
    counts[refuge ? (refuge.kind === 'ship' ? 'aboard' : 'inside') : f.homes[h.id] ? 'high' : 'home']++;
  }
  return counts;
}
export function floodView(state: WorldState): FloodView | null {
  const f = state.flood;
  if (!f) return null;
  const { size, phase, calledTick, riseTick, highTick, fallTick, endTick, level, crest, way } = f;
  return { size, phase, calledTick, riseTick, highTick, fallTick, endTick, level, crest, way: [...way], warned: state.humans.filter((h) => h.alive && f.warned?.[h.id]).length, counts: floodCounts(state) };
}
