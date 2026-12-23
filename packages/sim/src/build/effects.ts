import type { ItemKind } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { clamp100 } from '../humans/model.js';
import type { StructureKind, StructureState } from './basic.js';

export function builtNear(state: WorldState, kind: StructureKind, x: number, y: number, radius = 4): StructureState | undefined {
  return state.structures.find(
    (s) =>
      s.kind === kind &&
      s.builtTick !== null &&
      s.condition > 0 &&
      Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) <= radius,
  );
}

export function hasBuilt(state: WorldState, kind: StructureKind): boolean {
  return state.structures.some((s) => s.kind === kind && s.builtTick !== null && s.condition > 0);
}

export function workbenchNear(state: WorldState, h: Human): boolean {
  return builtNear(state, 'workbench', h.x, h.y, 4) !== undefined;
}

export function loomNear(state: WorldState, h: Human): boolean {
  return builtNear(state, 'loom', h.x, h.y, 4) !== undefined;
}

export function kilnNear(state: WorldState, h: Human): boolean {
  return builtNear(state, 'kiln', h.x, h.y, 4) !== undefined;
}

export function granaryNear(state: WorldState, h: Human, radius = 6): boolean {
  return builtNear(state, 'granary', h.x, h.y, radius) !== undefined;
}

export function dockNear(state: WorldState, h: Human, radius = 5): boolean {
  return builtNear(state, 'dock', h.x, h.y, radius) !== undefined || builtNear(state, 'raft', h.x, h.y, radius) !== undefined;
}

export function penNear(state: WorldState, h: Human, radius = 8): StructureState | undefined {
  return builtNear(state, 'pen', h.x, h.y, radius);
}

export function canalNearField(state: WorldState, field: { x?: number; y?: number }): boolean {
  if (typeof field.x !== 'number' || typeof field.y !== 'number') return false;
  return builtNear(state, 'canal', field.x, field.y, 4) !== undefined;
}

export function stockadeNear(state: WorldState, h: Human, radius = 12): boolean {
  return builtNear(state, 'stockade', h.x, h.y, radius) !== undefined || builtNear(state, 'stockade', h.homeX, h.homeY, radius) !== undefined;
}

/** C-CONSTRUCTION: workbenches, looms and kilns shorten the crafting stint for the work they serve. */
export function craftTicksFor(state: WorldState, h: Human, item: ItemKind, base: number): number {
  let ticks = base;
  if (workbenchNear(state, h)) ticks -= 4;
  if (item === 'cloak' && loomNear(state, h)) ticks -= 4;
  if (item === 'pot' && kilnNear(state, h)) ticks -= 4;
  return Math.max(4, ticks);
}

/** C-CONSTRUCTION: a kiln fires an extra pot from the same clay. */
export function craftBonusFor(state: WorldState, h: Human, item: ItemKind): number {
  if (item === 'pot' && kilnNear(state, h)) return 1;
  return 0;
}

/** C-CONSTRUCTION: a built stele, tablet or temple helps teaching and memory nearby. */
export function teachingBonus(state: WorldState, teacher: Human): number {
  let bonus = 0;
  if (builtNear(state, 'stele', teacher.x, teacher.y, 8)) bonus += 0.1;
  if (builtNear(state, 'tablet', teacher.x, teacher.y, 8)) bonus += 0.05;
  if (builtNear(state, 'temple', teacher.x, teacher.y, 10)) bonus += 0.1;
  if (builtNear(state, 'shrine', teacher.x, teacher.y, 8)) bonus += 0.05;
  return bonus;
}

/** Daily auras from built structures: shelter from a stockade, calm at a cairn, devotion at a shrine or temple. */
export function structureAuraDaily(state: WorldState): void {
  const built = state.structures.filter((s) => s.builtTick !== null && s.condition > 0);
  if (built.length === 0) return;
  for (const h of state.humans) {
    if (!h.alive) continue;
    const near = (kind: StructureKind, r: number) =>
      built.some((s) => s.kind === kind && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= r);
    if (near('stockade', 14) || built.some((s) => s.kind === 'stockade' && Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 14)) {
      h.needs.safety = clamp100(h.needs.safety + 8);
    }
    if (near('cairn', 10)) {
      h.emotionBias = Math.min(20, h.emotionBias + 1);
      h.needs.safety = clamp100(h.needs.safety + 2);
    }
    if (near('shrine', 10) || near('temple', 14)) {
      h.belief.faith = Math.min(100, h.belief.faith + 0.05);
      h.needs.social = clamp100(h.needs.social + 2);
    }
    if (near('tomb', 10)) {
      h.emotionBias = Math.min(20, h.emotionBias + 0.5);
    }
  }
}
