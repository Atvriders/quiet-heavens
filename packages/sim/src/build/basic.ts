import type { StructureView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

export type StructureKind = 'fire_pit' | 'lean_to' | 'hut' | 'granary' | 'temple' | 'raft' | 'grave' | 'pile' | 'cairn' | 'workbench' | 'loom' | 'kiln' | 'shrine' | 'tomb' | 'dock' | 'field' | 'pen' | 'stockade' | 'tablet' | 'stele' | 'canal' | 'well';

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
}

export interface StructureDef {
  kind: StructureKind;
  work: number; // ticks of labour at skill 0
  needs: Array<{ item: string; qty: number }>;
  discovery: string | null;
  shelter: boolean;
  fire: boolean;
  decayPerDay: number;
}

export const STRUCTURES: StructureKind[] = ['fire_pit', 'lean_to', 'hut', 'granary', 'temple', 'raft', 'grave', 'pile', 'cairn', 'workbench', 'loom', 'kiln', 'shrine', 'tomb', 'dock', 'field', 'pen', 'stockade', 'tablet', 'stele', 'canal', 'well'];

export const STRUCTURE_DEFS: Record<StructureKind, StructureDef> = {
  fire_pit: { kind: 'fire_pit', work: 18, needs: [{ item: 'stone', qty: 3 }, { item: 'wood', qty: 2 }], discovery: 'FIRE', shelter: false, fire: true, decayPerDay: 0.2 },
  lean_to: { kind: 'lean_to', work: 6, needs: [{ item: 'wood', qty: 6 }, { item: 'reeds', qty: 4 }], discovery: 'SHELTER', shelter: true, fire: false, decayPerDay: 1 },
  granary: { kind: 'granary', work: 20, needs: [{ item: 'wood', qty: 10 }, { item: 'clay', qty: 10 }], discovery: 'POTTERY', shelter: false, fire: false, decayPerDay: 0.2 },
  temple: { kind: 'temple', work: 120, needs: [{ item: 'stone', qty: 40 }, { item: 'wood', qty: 10 }], discovery: 'MASONRY', shelter: false, fire: false, decayPerDay: 0.05 },
  hut: { kind: 'hut', work: 30, needs: [{ item: 'wood', qty: 15 }, { item: 'reeds', qty: 10 }, { item: 'clay', qty: 6 }], discovery: 'HUT', shelter: true, fire: false, decayPerDay: 0.3 },
  raft: { kind: 'raft', work: 12, needs: [{ item: 'wood', qty: 8 }, { item: 'reeds', qty: 6 }], discovery: 'RAFT', shelter: false, fire: false, decayPerDay: 0.5 },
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
  tablet: { kind: 'tablet', work: 20, needs: [{ item: 'clay', qty: 2 }], discovery: 'WRITING', shelter: false, fire: false, decayPerDay: 0.1 },
  stele: { kind: 'stele', work: 60, needs: [{ item: 'stone', qty: 6 }], discovery: 'MASONRY', shelter: false, fire: false, decayPerDay: 0 },
  canal: { kind: 'canal', work: 100, needs: [], discovery: 'FARMING', shelter: false, fire: false, decayPerDay: 0.2 },
  well: { kind: 'well', work: 12, needs: [], discovery: null, shelter: false, fire: false, decayPerDay: 0.1 },
};

export function createStructure(state: WorldState, kind: StructureKind, x: number, y: number, builderId: number | null): StructureState {
  const id = ++state.counters.structure!;
  const s: StructureState = {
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
  };
  state.structures.push(s);
  return s;
}

/** ext: r2 P10.7: remember a burned/collapsed structure for the map overlay. */
export function recordBurnedStructure(
  state: WorldState,
  s: Pick<StructureState, 'id' | 'kind' | 'x' | 'y'>,
  targetId: number | null = null,
): void {
  const log = (state.burnedStructures ??= []);
  if (log.some((b) => b.structureId === s.id)) return;
  log.push({ structureId: s.id, kind: s.kind, x: s.x, y: s.y, targetId, tick: state.tick });
  if (log.length > 60) state.burnedStructures = log.slice(-60);
}

export function structureAt(state: WorldState, x: number, y: number, kind?: StructureKind): StructureState | undefined {
  return state.structures.find((s) => s.x === x && s.y === y && (kind ? s.kind === kind : true));
}

export function addProgress(state: WorldState, s: StructureState, amount: number, builderId: number | null): boolean {
  s.progress = Math.min(100, s.progress + amount);
  if (s.progress >= 100 && s.builtTick === null) {
    s.builtTick = state.tick;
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
  state.structures = state.structures.filter(
    (s) => !(s.builtTick !== null && s.condition <= 0 && s.kind !== 'grave' && s.kind !== 'stele'),
  );
}

export function structureView(s: StructureState): StructureView {
  return {
    id: s.id,
    kind: s.kind,
    name: STRUCTURE_NAMES[s.kind] ?? s.kind,
    x: s.x,
    y: s.y,
    progress: s.progress,
    condition: s.condition,
    ownerId: s.ownerId,
  };
}

export const FIRE_TICKS = 6 * 6;

export const STRUCTURE_NAMES: Partial<Record<StructureKind, string>> = {
  fire_pit: 'Fire Pit', lean_to: 'Lean-to', hut: 'Hut', raft: 'Raft', grave: 'Grave',
  pile: 'Pile', cairn: 'Cairn', workbench: 'Workbench', loom: 'Loom', kiln: 'Kiln',
  shrine: 'Shrine', tomb: 'Tomb', dock: 'Dock', field: 'Field', pen: 'Pen',
  stockade: 'Stockade', tablet: 'Tablet', stele: 'Stele', canal: 'Canal', well: 'Well',
};
