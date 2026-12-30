import { forgetPaths } from '../humans/pathCache.js';
import { STRUCTURE_NAMES } from './names.js';
export { STRUCTURE_NAMES };
import { BIOMES, HIGH_HOUSE_CAPACITY, type CropStageView, type Discovery, type DoorRule, type PenHerdView, type RefugeView, type StructureView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { wholeStructure } from '../core/shapes.js';

/** ext: r5 C-FARMING — days from planting until a field is ripe (shared with crops.ts). */
export const FIELD_RIPEN_DAYS = 40;

export type StructureKind = 'fire_pit' | 'lean_to' | 'hut' | 'granary' | 'temple' | 'raft' | 'ship' | 'grave' | 'pile' | 'cairn' | 'workbench' | 'loom' | 'kiln' | 'shrine' | 'tomb' | 'dock' | 'field' | 'pen' | 'stockade' | 'tablet' | 'stele' | 'canal' | 'well' | 'high_house';

export interface StructureMaterial {
  item: string;
  qty: number;
}

export interface StructureState {
  id: number;
  kind: StructureKind;
  x: number;
  y: number;
  /** 0..100 */
  progress: number;
  condition: number;
  builtTick: number | null;
  builderId: number | null;
  litUntilTick: number | null;
  ownerId: number | null;
  /** generic per-kind counters (e.g. field growth) */
  data: Record<string, number>;
  /** ext: r2 C-PERSECUTION: items kept in the structure are lost when it burns */
  storage?: Array<{ item: string; qty: number }>;
  /** ext: r5 C-CONSTRUCTION — materials the site requires and what has been delivered. */
  required?: StructureMaterial[];
  delivered?: StructureMaterial[];
  /** ext: r6 C-REFUGE §4 — a finished great ship or high house: whom its door lets in, who came, who was sent away */
  refuge?: { rule: DoorRule; ownerId: number | null; helpers: number[]; guests: number[]; turnedAway: number[] };
}

export interface StructureDef {
  kind: StructureKind;
  work: number; // ticks of labour at skill 0
  needs: Array<{ item: string; qty: number }>;
  discovery: string | null;
  /** ext: r3 C-STRUCTURES — every knowledge required (discovery is the first) */
  requires?: Discovery[];
  shelter: boolean;
  fire: boolean;
  decayPerDay: number;
}

export const STRUCTURES: StructureKind[] = ['fire_pit', 'lean_to', 'hut', 'granary', 'temple', 'raft', 'ship', 'grave', 'pile', 'cairn', 'workbench', 'loom', 'kiln', 'shrine', 'tomb', 'dock', 'field', 'pen', 'stockade', 'tablet', 'stele', 'canal', 'well', 'high_house'];

export const STRUCTURE_DEFS: Record<StructureKind, StructureDef> = {
  fire_pit: { kind: 'fire_pit', work: 18, needs: [{ item: 'stone', qty: 3 }, { item: 'wood', qty: 2 }], discovery: 'FIRE', shelter: false, fire: true, decayPerDay: 0.2 },
  lean_to: { kind: 'lean_to', work: 6, needs: [{ item: 'wood', qty: 6 }, { item: 'reeds', qty: 4 }], discovery: 'SHELTER', shelter: true, fire: false, decayPerDay: 1 },
  granary: { kind: 'granary', work: 20, needs: [{ item: 'wood', qty: 10 }, { item: 'clay', qty: 10 }], discovery: 'POTTERY', requires: ['POTTERY', 'FARMING'], shelter: false, fire: false, decayPerDay: 0.2 },
  temple: { kind: 'temple', work: 120, needs: [{ item: 'stone', qty: 40 }, { item: 'wood', qty: 10 }], discovery: 'MASONRY', shelter: false, fire: false, decayPerDay: 0.05 },
  hut: { kind: 'hut', work: 30, needs: [{ item: 'wood', qty: 15 }, { item: 'reeds', qty: 10 }, { item: 'clay', qty: 6 }], discovery: 'HUT', shelter: true, fire: false, decayPerDay: 0.3 },
  raft: { kind: 'raft', work: 12, needs: [{ item: 'wood', qty: 8 }, { item: 'reeds', qty: 6 }], discovery: 'RAFT', shelter: false, fire: false, decayPerDay: 0.5 },
  ship: { kind: 'ship', work: 240, needs: [{ item: 'wood', qty: 80 }, { item: 'reeds', qty: 20 }], discovery: 'CARVING', requires: ['CARVING', 'RAFT'], shelter: false, fire: false, decayPerDay: 0.05 },
  grave: { kind: 'grave', work: 10, needs: [], discovery: null, shelter: false, fire: false, decayPerDay: 0 },
  pile: { kind: 'pile', work: 8, needs: [], discovery: null, shelter: false, fire: false, decayPerDay: 0.2 },
  cairn: { kind: 'cairn', work: 12, needs: [{ item: 'stone', qty: 4 }], discovery: null, shelter: false, fire: false, decayPerDay: 0 },
  workbench: { kind: 'workbench', work: 40, needs: [{ item: 'wood', qty: 6 }, { item: 'stone', qty: 3 }], discovery: 'STONE_TOOLS', shelter: false, fire: false, decayPerDay: 0.5 },
  loom: { kind: 'loom', work: 50, needs: [{ item: 'wood', qty: 6 }, { item: 'reeds', qty: 4 }], discovery: 'WEAVING', shelter: false, fire: false, decayPerDay: 0.5 },
  kiln: { kind: 'kiln', work: 60, needs: [{ item: 'clay', qty: 6 }, { item: 'stone', qty: 4 }], discovery: 'POTTERY', shelter: false, fire: false, decayPerDay: 0.4 },
  shrine: { kind: 'shrine', work: 10, needs: [{ item: 'stone', qty: 6 }], discovery: 'CARVING', shelter: false, fire: false, decayPerDay: 0.1 },
  tomb: { kind: 'tomb', work: 24, needs: [{ item: 'stone', qty: 12 }], discovery: 'TOMBS', shelter: false, fire: false, decayPerDay: 0.02 },
  dock: { kind: 'dock', work: 40, needs: [{ item: 'wood', qty: 8 }], discovery: 'RAFT', shelter: false, fire: false, decayPerDay: 0.8 },
  field: { kind: 'field', work: 6, needs: [], discovery: 'FARMING', shelter: false, fire: false, decayPerDay: 0 },
  pen: { kind: 'pen', work: 12, needs: [{ item: 'wood', qty: 12 }], discovery: 'DOMESTICATION', shelter: false, fire: false, decayPerDay: 0.3 },
  stockade: { kind: 'stockade', work: 80, needs: [{ item: 'wood', qty: 14 }], discovery: null, shelter: false, fire: false, decayPerDay: 0.3 },
  tablet: { kind: 'tablet', work: 6, needs: [{ item: 'clay', qty: 2 }], discovery: 'WRITING', shelter: false, fire: false, decayPerDay: 0.02 },
  stele: { kind: 'stele', work: 60, needs: [{ item: 'stone', qty: 6 }], discovery: 'MASONRY', shelter: false, fire: false, decayPerDay: 0 },
  canal: { kind: 'canal', work: 100, needs: [], discovery: 'FARMING', shelter: false, fire: false, decayPerDay: 0.2 },
  well: { kind: 'well', work: 12, needs: [], discovery: null, shelter: false, fire: false, decayPerDay: 0.1 },
  // ext: r6 C-REFUGE §3
  high_house: { kind: 'high_house', work: 2400, needs: [{ item: 'wood', qty: 120 }, { item: 'stone', qty: 40 }], discovery: 'HUT', shelter: true, fire: false, decayPerDay: 0.1 },
};
/** ext: r6 C-REFUGE §3: a ship (`data.great = 1`) that a village lives on while the water stands; written into the site when it is begun. */
export const GREAT_SHIP = { work: 3600, needs: [{ item: 'wood', qty: 200 }, { item: 'reeds', qty: 40 }] };

export function createStructure(state: WorldState, kind: StructureKind, x: number, y: number, builderId: number | null): StructureState {
  const id = ++state.counters.structure!;
  const s = wholeStructure({
    id,
    kind,
    x,
    y,
    progress: 0,
    condition: 100,
    builtTick: null,
    builderId,
    litUntilTick: null,
    ownerId: null,
    data: {},
  });
  state.structures.push(s);
  return s;
}

/** C-CONSTRUCTION: the materials a site or legacy structure requires (brush lean-tos need only wood 6). */
export function siteRequired(s: StructureState): StructureMaterial[] {
  if (s.required) return s.required;
  if (s.data.brush === 1) return [{ item: 'wood', qty: 6 }];
  const needs = STRUCTURE_DEFS[s.kind]?.needs ?? [];
  return needs.map((n) => ({ item: n.item, qty: n.qty }));
}

export function siteDeliveredQty(s: StructureState, item: string): number {
  return s.delivered?.find((d) => d.item === item)?.qty ?? 0;
}

/** C-CONSTRUCTION: required minus delivered, in required order. */
export function siteMissing(s: StructureState): StructureMaterial[] {
  const required = siteRequired(s);
  const missing: StructureMaterial[] = [];
  for (const req of required) {
    const got = s.builtTick !== null ? req.qty : siteDeliveredQty(s, req.item);
    if (got < req.qty) missing.push({ item: req.item, qty: req.qty - got });
  }
  return missing;
}

export function siteReady(s: StructureState): boolean {
  return s.builtTick !== null || siteMissing(s).length === 0;
}

/** ext: r2 P10.7: remember a burned/collapsed structure for the map overlay. */
export function recordBurnedStructure(
  state: WorldState,
  s: Pick<StructureState, 'id' | 'kind' | 'x' | 'y'>,
  targetId: number | null = null,
  by?: 'water' | 'quake',
): void {
  const log = (state.burnedStructures ??= []);
  if (log.some((b) => b.structureId === s.id)) return;
  log.push({ structureId: s.id, kind: s.kind, x: s.x, y: s.y, targetId, tick: state.tick, ...(by ? { by } : {}) });
  if (log.length > 60) state.burnedStructures = log.slice(-60);
}

const byTile = new WeakMap<WorldState['structures'], { length: number; at: Map<number, StructureState[]> }>();
/** Whoever moves something that was built says so here; only a ship on the water does. */
export function structureMoved(state: WorldState): void {
  byTile.delete(state.structures);
}
/** What stands on a tile, the oldest first. New buildings are added at the end, and a list from which some are gone is a new list. */
export function structureAt(state: WorldState, x: number, y: number, kind?: StructureKind): StructureState | undefined {
  const all = state.structures;
  let known = byTile.get(all);
  if (known?.length !== all.length) {
    byTile.set(all, (known = { length: all.length, at: new Map() }));
    for (const s of all) {
      const there = known.at.get(s.x * 4096 + s.y);
      if (there) there.push(s);
      else known.at.set(s.x * 4096 + s.y, [s]);
    }
  }
  const here = known.at.get(x * 4096 + y);
  return kind ? here?.find((s) => s.kind === kind) : here?.[0];
}

export function addProgress(state: WorldState, s: StructureState, amount: number, builderId: number | null): boolean {
  s.progress = Math.min(100, s.progress + amount);
  if (s.progress >= 100 && s.builtTick === null) {
    s.builtTick = state.tick;
    if (s.kind === 'raft') forgetPaths(state);
    s.builderId = builderId;
    return true;
  }
  return false;
}

export function structureDecayDaily(state: WorldState): void {
  for (const s of state.structures) {
    if (s.builtTick === null) continue;
    const def = STRUCTURE_DEFS[s.kind];
    if (!def || def.decayPerDay === 0) continue;
    const sheltered = s.kind === 'shrine' || s.kind === 'tomb' || s.kind === 'stele';
    if (!sheltered) s.condition = Math.max(0, s.condition - def.decayPerDay);
  }
  if (state.structures.some(s => s.kind === 'raft' && s.builtTick !== null && s.condition <= 0)) forgetPaths(state);
  state.structures = state.structures.filter(
    (s) => !(s.builtTick !== null && s.condition <= 0 && s.kind !== 'grave' && s.kind !== 'stele'),
  );
}

/** ext: r3 C-STRUCTURES — a ship carries up to 30 people when afloat. */
export const SHIP_CAPACITY = 30;

const SHIP_WATER_BIOMES = new Set(['river', 'ford', 'lake', 'shallows', 'ocean', 'marsh']);

/** ext: r3 C-STRUCTURES — whether water currently stands on this tile. */
export function waterReachesTile(state: WorldState, x: number, y: number): boolean {
  const map = state.map;
  if (!map) return false;
  if (x < 0 || y < 0 || x >= map.size || y >= map.size) return false;
  const i = y * map.size + x;
  const biome = BIOMES[map.biome[i]!] ?? 'ocean';
  if (SHIP_WATER_BIOMES.has(biome)) return true;
  const f = state.flood;
  if (!f || f.level < 0) return false;
  const elevation = Math.max(0, Math.min(255, Math.round((map.elevation[i] ?? 0) * 255)));
  return elevation <= f.level;
}

/** ext: r3 C-STRUCTURES: a built ship floats once water reaches its tile. */
export function shipsDaily(state: WorldState): void {
  for (const s of state.structures) {
    if (s.kind !== 'ship' || s.builtTick === null) continue;
    if (waterReachesTile(state, s.x, s.y)) {
      s.data.floating = 1;
      s.data.capacity = SHIP_CAPACITY;
    } else {
      s.data.floating = 0;
    }
  }
}

export const updateShips = shipsDaily;

/**
 * ext: r3 C-STRUCTURES — a portable tablet artifact decays 0.02% a day and is
 * lost when nothing remains of it.
 */
export function artifactDecayDaily(state: WorldState): void {
  for (const a of state.artifacts) {
    if (a.kind !== 'tablet') continue;
    const c = typeof a.condition === 'number' ? a.condition : 100;
    a.condition = Math.max(0, c - 0.02);
  }
  state.artifacts = state.artifacts.filter((a) => a.kind !== 'tablet' || (a.condition ?? 100) > 0);
}

function cropStageFor(s: StructureState, day: number | null): CropStageView {
  const plantedDay = typeof s.data.plantedDay === 'number' ? s.data.plantedDay : null;
  const ripe = s.data.ripe === 1;
  const tended = typeof s.data.tended === 'number' ? Math.max(0, Math.min(5, s.data.tended)) : 0;
  let stage: CropStageView['stage'] = plantedDay === null ? 'bare' : ripe ? 'ripe' : 'planted';
  let growth = plantedDay === null ? 0 : ripe ? 100 : 0;
  if (plantedDay !== null && day !== null && !ripe) {
    const elapsed = Math.max(0, day - plantedDay);
    growth = Math.max(0, Math.min(99, Math.round((elapsed / FIELD_RIPEN_DAYS) * 100)));
    stage = elapsed >= FIELD_RIPEN_DAYS ? 'ripe' : elapsed > 0 ? 'growing' : 'planted';
  }
  return {
    stage,
    plantedDay,
    readyDay: plantedDay === null ? null : plantedDay + FIELD_RIPEN_DAYS,
    tended,
    growth,
  };
}

function penHerdFor(s: StructureState, state: WorldState | undefined): PenHerdView {
  const owned = state ? state.herds.filter((h) => h.penId === s.id && h.size > 0) : [];
  return {
    herdId: owned.length > 0 ? owned[0]!.id : null,
    headCount: owned.reduce((sum, h) => sum + h.size, 0),
    herdedDay: typeof s.data.herdedDay === 'number' ? s.data.herdedDay : null,
    yieldDay: typeof s.data.herdYieldDay === 'number' ? s.data.herdYieldDay : null,
    cycles: typeof s.data.herdCount === 'number' ? s.data.herdCount : 0,
  };
}

export function structureView(s: StructureState, state?: WorldState): StructureView {
  const def = STRUCTURE_DEFS[s.kind];
  const required = siteRequired(s);
  const missing = siteMissing(s);
  const delivered = required.map((r) => ({ item: r.item, qty: s.builtTick !== null ? r.qty : Math.min(r.qty, siteDeliveredQty(s, r.item)) }));
  const stage: NonNullable<StructureView['stage']> =
    s.builtTick !== null ? (s.condition < 50 ? 'damaged' : 'built') : s.progress > 0 || delivered.some((d) => d.qty > 0) ? 'building' : 'site';
  const day = state ? Math.floor(state.tick / 144) : null;
  return {
    id: s.id,
    kind: s.kind,
    name: s.data.great === 1 ? 'Great Ship' : (STRUCTURE_NAMES[s.kind] ?? s.kind),
    x: s.x,
    y: s.y,
    progress: s.progress,
    condition: s.condition,
    ownerId: s.ownerId,
    builderId: s.builderId,
    builtTick: s.builtTick,
    litUntilTick: s.litUntilTick,
    stage,
    required,
    delivered,
    missing,
    workDone: Math.round(s.data.workTicks ?? (s.progress * (s.data.work ?? def?.work ?? 0)) / 100),
    workTotal: s.data.work ?? def?.work ?? 0,
    ...(s.storage && s.storage.length > 0 ? { storage: s.storage.map((x) => ({ item: x.item, qty: x.qty })) } : {}),
    ...(s.kind === 'ship' ? { floating: s.data.floating === 1, capacity: SHIP_CAPACITY } : {}),
    ...(s.kind === 'field' ? { crop: cropStageFor(s, day) } : {}),
    ...(s.kind === 'pen' ? { herd: penHerdFor(s, state) } : {}),
    ...(s.data.great === 1 ? { great: true } : {}),
    ...(s.refuge ? { refuge: refugeView(s, state) } : {}),
    ...(s.data.forVoice ? { forVoice: s.data.forVoice } : {}),
  };
}
function refugeView(s: StructureState, state?: WorldState): RefugeView {
  const { rule, ownerId, turnedAway } = s.refuge!;
  const inside = (state?.humans ?? []).filter((h) => h.alive && h.refugeId === s.id).map((h) => h.id);
  return { rule, ownerId, inside, capacity: s.kind === 'ship' ? SHIP_CAPACITY : HIGH_HOUSE_CAPACITY, turnedAway: turnedAway.length };
}

export const FIRE_TICKS = 6 * 6;
