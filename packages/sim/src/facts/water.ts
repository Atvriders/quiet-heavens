import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import { createStructure, type StructureState } from '../build/basic.js';
import type { Human } from '../humans/model.js';
import { workSites } from '../humans/work.js';

/** C-EXODUS/C-REVELATION: the written water-fact text. */
export const WATER_FACT_TEXT = 'water lies under the rock; dig at the foot of its noon shadow';

export function revealedWaterAt(state: WorldState, x: number, y: number): boolean {
  return state.facts.some(
    (f) =>
      f.kind === 'water' &&
      f.revealed &&
      f.object.kind === 'tile' &&
      f.object.x === x &&
      f.object.y === y,
  );
}

export function builtWellAt(state: WorldState, x: number, y: number): StructureState | undefined {
  return state.structures.find(
    (s) => s.kind === 'well' && s.builtTick !== null && s.x === x && s.y === y,
  );
}

/** Every tile that is a permanent water source: revealed hidden water + built wells. */
export function waterSourceTiles(state: WorldState): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (const f of state.facts) {
    if (f.kind !== 'water' || !f.revealed || f.object.kind !== 'tile') continue;
    const x = f.object.x;
    const y = f.object.y;
    if (x === undefined || y === undefined) continue;
    const key = `${x}:${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([x, y]);
  }
  for (const s of state.structures) {
    if (s.kind !== 'well' || s.builtTick === null) continue;
    const key = `${s.x}:${s.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([s.x, s.y]);
  }
  return out;
}

export function isWaterSource(state: WorldState, x: number, y: number): boolean {
  return waterSourceTiles(state).some(([sx, sy]) => sx === x && sy === y);
}

const hidden = new WeakMap<WorldState, { facts: WorldState['facts']; len: number; water: WorldState['facts'] }>();
/** Another number for every other set of wells and revealed springs: the caches of water access and nearest water hold as long as it stays. */
export function waterRevision(state: WorldState): number {
  // Asked at every step of everybody, so only the few facts about water are looked at.
  let known = hidden.get(state);
  if (known === undefined || known.facts !== state.facts || known.len !== state.facts.length) {
    hidden.set(state, (known = { facts: state.facts, len: state.facts.length, water: state.facts.filter((f) => f.kind === 'water') }));
  }
  let n = 0;
  for (let i = 0; i < known.water.length; i++) if (known.water[i]!.revealed) n = (n * 31 + 2 * known.water[i]!.id + 1) | 0;
  const wells = workSites(state, 'well');
  for (let i = 0; i < wells.length; i++) if (wells[i]!.builtTick !== null) n = (n * 31 + 2 * wells[i]!.id) | 0;
  return n;
}

/** C-STRUCTURES: a well can be built on a revealed water tile. */
export function canBuildWellAt(state: WorldState, x: number, y: number): boolean {
  if (!revealedWaterAt(state, x, y)) return false;
  return builtWellAt(state, x, y) === undefined;
}

/** Build/completion helper used by exodus arrival and tests. */
export function buildWellAt(
  state: WorldState,
  builder: Human | null,
  x: number,
  y: number,
): StructureState | null {
  if (!revealedWaterAt(state, x, y)) return null;
  let well = state.structures.find((s) => s.kind === 'well' && s.x === x && s.y === y);
  if (!well) {
    well = createStructure(state, 'well', x, y, builder?.id ?? null);
    well.ownerId = builder?.id ?? null;
  }
  if (well.builtTick === null) {
    well.progress = 100;
    well.builtTick = state.tick;
    well.builderId = builder?.id ?? null;
    well.condition = 100;
    emit(state, 'structure.built', { structureId: well.id, kind: 'well', x, y });
  }
  return well;
}
