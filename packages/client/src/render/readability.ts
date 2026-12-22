import type { Biome, SceneNode } from '@qh/contracts';
import type { XY } from './paint.js';

export function opacity(p: { x: number; y: number } | undefined, x: number, y: number, w: number, h: number) {
  return p && p.y < y && p.y > y - h && Math.abs(p.x - x) < w ? 0.26 : 1;
}
export function vegetation(kind: string, fill: SceneNode['fill']) {
  if (kind === 'timber') return (['stumps', 'thinned', 'forest'] as const)[fill];
  if (kind === 'fruit_tree' || kind === 'berry_bush') return (['stripped', 'few', 'laden'] as const)[fill];
  return (['cut', 'short', 'full'] as const)[fill];
}
export const cover = (w: number, h: number): XY => [Math.ceil(w / 3), Math.ceil(h / 3)];
export const reflections = (b: Biome | undefined) => b === 'ocean' || b === 'lake' || b === 'shallows';
export function facing(x: number, aim: XY | undefined, fallback: number) {
  return aim && Math.abs(aim[0] - x) > 1 ? Math.sign(aim[0] - x) : fallback;
}
export function families<T extends { id: number }>(
  list: T[],
  carer: (id: number) => number | null | undefined,
) {
  const present = new Set(list.map((p) => p.id)),
    riders = new Map<number, T[]>(),
    ground: T[] = [];
  for (const p of list) {
    const id = carer(p.id);
    if (id == null || !present.has(id) || id === p.id || carer(id) != null) ground.push(p);
    else {
      const group = riders.get(id) ?? [];
      group.push(p);
      riders.set(id, group);
    }
  }
  return { ground, riders };
}
/** Nearest available tile in deterministic rings. Reserve it for the rest of the herd. */
export function herdPlaces(
  x: number,
  y: number,
  count: number,
  size: number,
  taken: Set<number>,
  at: (i: number) => Biome,
) {
  const slots: number[] = [];
  x = Math.round(x);
  y = Math.round(y);
  function tryTile(u: number, v: number) {
    if (u < 0 || v < 0 || u >= size || v >= size || slots.length >= count) return;
    const i = v * size + u;
    if (taken.has(i) || ['ocean', 'shallows', 'lake', 'river', 'ford', 'marsh'].includes(at(i))) return;
    taken.add(i);
    slots.push(i);
  }
  tryTile(x, y);
  for (let r = 1; r < size && r <= 8 && slots.length < count; r++) {
    for (let i = -r; i < r; i++) {
      tryTile(x + i, y - r);
      tryTile(x + r, y + i);
      tryTile(x - i, y + r);
      tryTile(x - r, y - i);
    }
  }
  return slots;
}
