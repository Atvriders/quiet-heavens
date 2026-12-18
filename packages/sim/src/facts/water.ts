import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import { createStructure, type StructureState } from '../build/basic.js';
import type { Human } from '../humans/model.js';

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

/** Cheap cache version for water access / nearest-water caches. */
export function waterRevision(state: WorldState): number {
  let n = 0;
  for (const f of state.facts) if (f.kind === 'water' && f.revealed) n += 1;
  for (const s of state.structures) if (s.kind === 'well' && s.builtTick !== null) n += 1;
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
