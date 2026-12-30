import { workSites } from '../humans/work.js';
import { reachable } from '../flood/level.js';
import { activeGreatSiteFor, isGreatSite } from '../flood/works.js';
import type { Discovery, ItemKind } from '@qh/contracts';
import { TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human, TargetRef } from '../humans/model.js';
import { stageFor, ageOf } from '../humans/model.js';
import { carriedUnits, carryCapacity, countItem, removeItem } from '../humans/items.js';
import { biomeNameOf } from '../humans/path.js';
import { emit } from '../core/events.js';
import {
  STRUCTURE_DEFS,
  createStructure,
  structureAt,
  siteMissing,
  siteRequired,
  siteDeliveredQty,
  type StructureKind,
  type StructureMaterial,
  type StructureState,
} from './basic.js';

const WET = new Set(['ocean', 'shallows', 'lake', 'river', 'ford', 'marsh']);
const MOUNTAIN = new Set(['mountain', 'peak']);
const WATER = new Set(['river', 'lake', 'shallows', 'ford']);

export interface SitePlacement {
  x: number;
  y: number;
  /** used for tombs that belong to a specific grave */
  bodyId?: number;
}

function biomeAt(state: WorldState, x: number, y: number): string | null {
  const map = state.map;
  if (!map) return null;
  if (x < 0 || y < 0 || x >= map.size || y >= map.size) return null;
  return biomeNameOf(map.biome[y * map.size + x]!);
}

function freeTile(state: WorldState, x: number, y: number, opts: { avoidMountain?: boolean; mustTouchWater?: boolean; water?: boolean } = {}): boolean {
  const b = biomeAt(state, x, y);
  if (b === null) return false;
  if (opts.water) {
    if (!WATER.has(b)) return false;
    return structureAt(state, x, y) === undefined;
  }
  if (WET.has(b)) return false;
  if (opts.avoidMountain && MOUNTAIN.has(b)) return false;
  if (structureAt(state, x, y) !== undefined) return false;
  if (opts.mustTouchWater) {
    const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const touches = dirs.some(([dx, dy]) => {
      const wb = biomeAt(state, x + dx, y + dy);
      return wb !== null && WATER.has(wb);
    });
    if (!touches) return false;
  }
  return true;
}

/** Deterministic spiral of free dry tiles near a centre. */
export function openSiteLocation(state: WorldState, cx: number, cy: number, radius = 6, opts: { avoidMountain?: boolean; mustTouchWater?: boolean } = {}): [number, number] | null {
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  for (let r = 0; r <= radius; r++) {
    const ring: Array<[number, number]> = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        ring.push([ix + dx, iy + dy]);
      }
    }
    ring.sort((a, b) => (a[0] - ix) ** 2 + (a[1] - iy) ** 2 - ((b[0] - ix) ** 2 + (b[1] - iy) ** 2) || a[1] - b[1] || a[0] - b[0]);
    for (const [x, y] of ring) {
      if (freeTile(state, x, y, opts)) return [x, y];
    }
  }
  return null;
}

/** Nearest water tile beside walkable dry land, within radius of home. */
export function waterSiteLocation(state: WorldState, cx: number, cy: number, radius = 20): [number, number] | null {
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  const found: Array<{ x: number; y: number; d: number; score: number }> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = ix + dx;
      const y = iy + dy;
      if (!freeTile(state, x, y, { water: true })) continue;
      const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const touchesLand = dirs.some(([ax, ay]) => {
        const ab = biomeAt(state, x + ax, y + ay);
        return ab !== null && !WET.has(ab);
      });
      if (!touchesLand) continue;
      const b = biomeAt(state, x, y);
      // Prefer river/lake over marsh/ford for boats.
      const score = (b === 'river' ? 0 : b === 'lake' ? 1 : b === 'shallows' ? 3 : 4);
      found.push({ x, y, d: dx * dx + dy * dy, score });
    }
  }
  found.sort((a, b) => a.score - b.score || a.d - b.d || a.y - b.y || a.x - b.x);
  const hit = found[0];
  return hit ? [hit.x, hit.y] : null;
}

function revealedWaterNear(state: WorldState, cx: number, cy: number, radius = 20): [number, number] | null {
  let best: [number, number] | null = null;
  let bestD = radius * radius + 1;
  for (const f of state.facts) {
    if (f.kind !== 'water' || !f.revealed || f.object.kind !== 'tile') continue;
    const x = f.object.x;
    const y = f.object.y;
    if (typeof x !== 'number' || typeof y !== 'number') continue;
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = [x, y];
    }
  }
  return best;
}

function knows(h: Human, d: Discovery): boolean {
  return h.knowledge.includes(d);
}

function nearStructures(state: WorldState, h: Human, kind: StructureKind, radius: number): StructureState[] {
  return workSites(state,kind).filter(
    (s) => s.kind === kind && Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= radius,
  );
}

function builtNear(state: WorldState, h: Human, kind: StructureKind, radius: number): StructureState[] {
  return nearStructures(state, h, kind, radius).filter((s) => s.builtTick !== null && s.condition > 0);
}

function populationNear(state: WorldState, h: Human, radius = 14): number {
  let n = 0;
  const { humans } = state;
  for (let i = 0; i < humans.length; i++) {
    const o = humans[i]!;
    if (o.alive && Math.abs(o.homeX - h.homeX) <= radius && Math.abs(o.homeY - h.homeY) <= radius) n++;
  }
  return n;
}

function devoteesNear(state: WorldState, h: Human, radius = 24): number {
  let n = 0;
  for (const o of state.humans) {
    if (!o.alive) continue;
    if (Math.max(Math.abs(o.homeX - h.homeX), Math.abs(o.homeY - h.homeY)) > radius) continue;
    if (o.belief.devotions.some((d) => d.devotion >= 0.25)) n++;
  }
  return n;
}

function waterNearHome(state: WorldState, h: Human, radius = 18): boolean {
  if (!state.map) return false;
  const ix = Math.round(h.homeX);
  const iy = Math.round(h.homeY);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const b = biomeAt(state, ix + dx, iy + dy);
      if (b !== null && WATER.has(b)) return true;
    }
  }
  return false;
}

function goatNear(state: WorldState, h: Human, radius = 26): boolean {
  return state.herds.some(
    (herd) => herd.kind === 'goat' && herd.size > 0 && Math.max(Math.abs(herd.x - h.homeX), Math.abs(herd.y - h.homeY)) <= radius,
  );
}

function wolfNear(state: WorldState, h: Human, radius = 32): boolean {
  return state.herds.some(
    (herd) => herd.kind === 'wolf' && herd.size > 0 && Math.max(Math.abs(herd.x - h.homeX), Math.abs(herd.y - h.homeY)) <= radius,
  );
}

function graveNeedingTomb(state: WorldState, h: Human): StructureState | undefined {
  return state.structures.find(
    (s) =>
      s.kind === 'grave' &&
      s.builtTick !== null &&
      s.data.bodyId !== undefined &&
      Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 24 &&
      !state.structures.some((t) => t.kind === 'tomb' && t.data.bodyId === s.data.bodyId),
  );
}

/** A grave near home without a tomb and without a cairn beside it. A cairn is laid within 5 tiles of its grave. */
function graveNeedingCairn(state: WorldState, h: Human): StructureState | undefined {
  const near = (a: StructureState, b: StructureState): boolean => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 6;
  return state.structures.find(
    (s) =>
      s.kind === 'grave' &&
      s.builtTick !== null &&
      Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 24 &&
      !state.structures.some((t) => (t.kind === 'cairn' && near(t, s)) || (t.kind === 'tomb' && t.data.bodyId === s.data.bodyId)),
  );
}

function canPlanGranary(h: Human): boolean {
  return STRUCTURE_DEFS.granary.requires!.every((d) => knows(h, d));
}

/** The next structure this settlement needs, or null when it already has one or an active site. */
export function desiredConstruction(state: WorldState, h: Human): StructureKind | null {
  if (!h.alive) return null;
  const adult = stageFor(ageOf(h, state.tick)) === 'adult';
  if (!adult) return null;
  // One live project at a time per settlement: finish what was started first.
  const active = state.structures.some(
    (s) => s.builtTick === null && Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 24,
  );
  if (active) return null;

  const pop = populationNear(state, h);
  const fieldsWanted = Math.max(1, Math.floor(pop / 6));
  // Shelter first: one roof shelters about five people. Let the historical
  // shelterPlan build brush lean-tos until everyone has a roof; once a lean-to
  // exists, a HUT settlement upgrades to a real hut.
  const roofs = state.structures.filter(
    (s) => (s.kind === 'lean_to' || s.kind === 'hut') && s.condition > 0 && Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 8,
  ).length;
  if (roofs * 5 < pop && (knows(h, 'SHELTER') || knows(h, 'HUT'))) {
    if (knows(h, 'HUT') && builtNear(state, h, 'lean_to', 12).length > 0) return 'hut';
    return null;
  }

  if (knows(h, 'FARMING') && nearStructures(state, h, 'field', 14).length < fieldsWanted) return 'field';
  if (knows(h, 'STONE_TOOLS') && nearStructures(state, h, 'workbench', 14).length === 0) return 'workbench';
  if (knows(h, 'DOMESTICATION') && goatNear(state, h) && nearStructures(state, h, 'pen', 18).length === 0) return 'pen';
  if (canPlanGranary(h) && nearStructures(state, h, 'granary', 16).length === 0) return 'granary';
  if (knows(h, 'POTTERY') && nearStructures(state, h, 'granary', 16).length > 0 && nearStructures(state, h, 'kiln', 12).length === 0) return 'kiln';
  if (knows(h, 'WEAVING') && nearStructures(state, h, 'loom', 12).length === 0) return 'loom';
  if (
    knows(h, 'CARVING') &&
    nearStructures(state, h, 'shrine', 14).length === 0 &&
    (state.deities.length > 0 || state.artifacts.some((a) => a.kind === 'idol'))
  ) {
    return 'shrine';
  }
  if (
    knows(h, 'HUT') &&
    nearStructures(state, h, 'hut', 12).length < Math.max(1, Math.floor(pop / 5)) &&
    (builtNear(state, h, 'lean_to', 12).length > 0 || pop >= 2)
  ) {
    return 'hut';
  }
  if (knows(h, 'RAFT') && waterNearHome(state, h) && nearStructures(state, h, 'raft', 18).length === 0) return 'raft';
  if (knows(h, 'RAFT') && builtNear(state, h, 'raft', 18).length > 0 && nearStructures(state, h, 'dock', 18).length === 0) return 'dock';
  if (
    knows(h, 'CARVING') &&
    knows(h, 'RAFT') &&
    waterNearHome(state, h) &&
    nearStructures(state, h, 'ship', 22).length === 0 &&
    (builtNear(state, h, 'dock', 18).length > 0 || builtNear(state, h, 'raft', 18).length > 0)
  ) {
    return 'ship';
  }
  if (knows(h, 'COUNTING') && nearStructures(state, h, 'pile', 14).length === 0) return 'pile';
  if (knows(h, 'WRITING') && state.stories.length > 0 && nearStructures(state, h, 'tablet', 12).length === 0) return 'tablet';
  if (knows(h, 'MASONRY') && state.stories.length > 0 && nearStructures(state, h, 'stele', 14).length === 0) return 'stele';
  if (
    knows(h, 'MASONRY') &&
    nearStructures(state, h, 'temple', 18).length === 0 &&
    (state.deities.length > 0 || devoteesNear(state, h) >= 10 || builtNear(state, h, 'shrine', 18).length > 0)
  ) {
    return 'temple';
  }
  if (
    pop >= 8 &&
    (wolfNear(state, h) || (state.mobs?.length ?? 0) > 0 || (state.kingdoms?.length ?? 0) > 0) &&
    nearStructures(state, h, 'stockade', 18).length === 0
  ) {
    return 'stockade';
  }
  if (knows(h, 'STONE_TOOLS') && graveNeedingCairn(state, h)) return 'cairn';
  if (knows(h, 'TOMBS') && graveNeedingTomb(state, h) && nearStructures(state, h, 'tomb', 16).length === 0) return 'tomb';
  if (revealedWaterNear(state, h.homeX, h.homeY) !== null && nearStructures(state, h, 'well', 12).length === 0) return 'well';
  if (knows(h, 'FARMING') && builtNear(state, h, 'field', 16).length > 0 && waterNearHome(state, h) && nearStructures(state, h, 'canal', 14).length === 0) {
    return 'canal';
  }
  return null;
}

function locationFor(state: WorldState, h: Human, kind: StructureKind): SitePlacement | null {
  const home = h.homeX;
  const homeY = h.homeY;
  if (kind === 'well') {
    const at = revealedWaterNear(state, home, homeY);
    return at ? { x: at[0], y: at[1] } : null;
  }
  if (kind === 'tomb') {
    const grave = graveNeedingTomb(state, h);
    const loc = openSiteLocation(state, grave?.x ?? home, grave?.y ?? homeY, 4);
    return loc ? { x: loc[0], y: loc[1], bodyId: grave?.data.bodyId } : null;
  }
  if (kind === 'raft' || kind === 'dock') {
    const loc = waterSiteLocation(state, home, homeY, 22);
    return loc ? { x: loc[0], y: loc[1] } : null;
  }
  if (kind === 'ship') {
    const loc = openSiteLocation(state, home, homeY, 8, { mustTouchWater: true }) ?? openSiteLocation(state, home, homeY, 6);
    return loc ? { x: loc[0], y: loc[1] } : null;
  }
  if (kind === 'canal') {
    const loc = openSiteLocation(state, home, homeY, 12, { mustTouchWater: true });
    return loc ? { x: loc[0], y: loc[1] } : null;
  }
  if (kind === 'cairn') {
    const grave = graveNeedingCairn(state, h);
    const loc = openSiteLocation(state, grave?.x ?? home, grave?.y ?? homeY, 5);
    return loc ? { x: loc[0], y: loc[1] } : null;
  }
  const loc = openSiteLocation(state, home, homeY, kind === 'field' ? 7 : 6, { avoidMountain: kind === 'field' });
  return loc ? { x: loc[0], y: loc[1] } : null;
}

/** Create a material-aware construction site (never a finished structure). */
export function planSite(state: WorldState, h: Human, kind: StructureKind, placement?: SitePlacement): StructureState | null {
  if (kind === 'grave' || kind === 'fire_pit' || (kind === 'granary' && !canPlanGranary(h))) return null;
  const loc = placement ?? locationFor(state, h, kind);
  if (!loc) return null;
  if (placement === undefined && structureAt(state, loc.x, loc.y) !== undefined) return null;
  const s = createStructure(state, kind, loc.x, loc.y, h.id);
  s.required = STRUCTURE_DEFS[kind].needs.map((n) => ({ item: n.item, qty: n.qty }));
  s.delivered = [];
  s.data.plannedTick = state.tick;
  if (loc.bodyId !== undefined) s.data.bodyId = loc.bodyId;
  emit(state, 'structure.planned', { structureId: s.id, kind, x: s.x, y: s.y, required: s.required });
  return s;
}

export function ensureDesiredSite(state: WorldState, h: Human): StructureState | null {
  const kind = desiredConstruction(state, h);
  return kind ? planSite(state, h, kind) : null;
}

/** An unfinished site near this person's settlement, preferring one they can deliver to now. */
export function activeSiteFor(state: WorldState, h: Human, radius = 34): StructureState | null {
  if (state.flood) {
    const great = activeGreatSiteFor(state, h);
    if (great) return great;
  }
  let best: StructureState | null = null;
  let bestScore = Infinity;
  for (const s of workSites(state,'pending')) {
    if (s.builtTick !== null || s.progress >= 100) continue;
    if (!reachable(state, h, s.x, s.y)) continue;
    const d = Math.min(
      Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)),
      Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)),
    );
    if (d > radius) continue;
    const missing = siteMissing(s);
    const carries = missing.some((m) => countItem(h, m.item as ItemKind) > 0);
    const score = d - (carries ? 24 : 0) + (s.progress > 0 ? -3 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** The greatest shortfall for one material among active sites near this person's home. */
export function siteShortfall(state: WorldState, h: Human, item: string): number {
  let best = 0;
  for (const s of workSites(state,'pending')) {
    if (s.builtTick !== null || s.progress >= 100) continue;
    if (Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) > 34) continue;
    const m = siteMissing(s).find((x) => x.item === item);
    // A great work's outstanding need can exceed a basket; an oversized armful
    // would be refused at the basket while still emptying the node.
    const room = isGreatSite(s) ? Math.max(1, carryCapacity(h) - carriedUnits(h)) : Infinity;
    if (m && m.qty > best) best = Math.min(m.qty, room);
  }
  return best;
}

/** Move carried materials into a site. Returns the number of units delivered. */
export function depositToSite(state: WorldState, s: StructureState, h: Human): number {
  const missing = siteMissing(s);
  let total = 0;
  for (const m of missing) {
    if (m.item !== 'wood' && m.item !== 'stone' && m.item !== 'reeds' && m.item !== 'clay') continue;
    const have = countItem(h, m.item as ItemKind);
    if (have <= 0) continue;
    const qty = Math.min(have, m.qty);
    removeItem(h, m.item as ItemKind, qty);
    const slot = s.delivered?.find((d) => d.item === m.item);
    if (slot) slot.qty += qty;
    else (s.delivered ??= []).push({ item: m.item, qty });
    total += qty;
  }
  if (total > 0) {
    s.data.lastDeliveredTick = state.tick;
    emit(state, 'structure.delivered', { structureId: s.id, kind: s.kind, builderId: h.id, qty: total });
  }
  return total;
}

export type GatheringKind = 'GATHER_WOOD' | 'GATHER_STONE' | 'GATHER_REEDS' | 'GATHER_CLAY';
const GATHER_FOR: Record<string, GatheringKind> = {
  wood: 'GATHER_WOOD',
  stone: 'GATHER_STONE',
  reeds: 'GATHER_REEDS',
  clay: 'GATHER_CLAY',
};
const NODE_FOR: Record<string, string[]> = {
  wood: ['timber'],
  stone: ['stone', 'flint'],
  reeds: ['reeds'],
  clay: ['clay'],
};

export function gatheringActionFor(item: string): GatheringKind | null {
  return GATHER_FOR[item] ?? null;
}

export function placeForMaterial(state: WorldState, h: Human, item: string, radius = 60): TargetRef | null {
  const kinds = NODE_FOR[item];
  if (!kinds) return null;
  let best: WorldState['nodes'][number] | null = null;
  let bestD = radius;
  for (const n of state.nodes) {
    if (!kinds.includes(n.kind) || n.qty <= 0) continue;
    if (!reachable(state, h, n.x, n.y)) continue;
    const d = Math.max(Math.abs(n.x - h.x), Math.abs(n.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best ? { kind: 'node', id: best.id } : null;
}

/** Abandon sites nobody has worked on or delivered to for a long time. */
export function abandonStaleSites(state: WorldState, maxDays = 180): number {
  const cutoff = state.tick - maxDays * TICKS_PER_DAY;
  const stale = state.structures.filter((s) => {
    if (s.builtTick !== null) return false;
    const planned = s.data.plannedTick;
    if (typeof planned !== 'number' || planned >= cutoff) return false;
    const last = Math.max(planned, s.data.lastDeliveredTick ?? planned);
    return last < cutoff && (s.progress === 0 || isGreatSite(s));
  });
  if (stale.length === 0) return 0;
  const ids = new Set(stale.map((s) => s.id));
  state.structures = state.structures.filter((s) => !ids.has(s.id));
  for (const s of stale) emit(state, 'structure.abandoned', { structureId: s.id, kind: s.kind, x: s.x, y: s.y });
  return stale.length;
}

export function siteSummary(s: StructureState): { required: StructureMaterial[]; delivered: StructureMaterial[]; missing: StructureMaterial[] } {
  const required = siteRequired(s);
  const delivered = required.map((r) => ({ item: r.item, qty: Math.min(r.qty, siteDeliveredQty(s, r.item)) }));
  return { required, delivered, missing: siteMissing(s) };
}
