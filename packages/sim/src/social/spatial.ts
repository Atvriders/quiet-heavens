import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';

interface Grid {
  tick: number;
  arr: WorldState['humans'];
  len: number;
  cells: Map<number, Human[]>;
}

const GRID_CELL = 3;
const grids = new WeakMap<WorldState, Grid>();
const cellKey = (cx: number, cy: number) => cx * 4096 + cy;

function gridOf(state: WorldState): Grid {
  const hit = grids.get(state);
  if (hit && hit.tick === state.tick && hit.arr === state.humans && hit.len === state.humans.length) return hit;
  const cells = new Map<number, Human[]>();
  for (const o of state.humans) {
    if (!o.alive) continue;
    const k = cellKey(Math.floor(o.x / GRID_CELL), Math.floor(o.y / GRID_CELL));
    const arr = cells.get(k);
    if (arr) arr.push(o);
    else cells.set(k, [o]);
  }
  const g: Grid = { tick: state.tick, arr: state.humans, len: state.humans.length, cells };
  grids.set(state, g);
  return g;
}

/** Visit living humans within Chebyshev `radius` of h (excluding h). */
export function forEachHumanWithin(
  state: WorldState,
  h: Human,
  radius: number,
  fn: (o: Human) => void,
): void {
  const grid = gridOf(state);
  const x0 = Math.floor((h.x - radius) / GRID_CELL);
  const x1 = Math.floor((h.x + radius) / GRID_CELL);
  const y0 = Math.floor((h.y - radius) / GRID_CELL);
  const y1 = Math.floor((h.y + radius) / GRID_CELL);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      const arr = grid.cells.get(cellKey(cx, cy));
      if (!arr) continue;
      for (const o of arr) {
        if (o.id === h.id || !o.alive) continue;
        if (Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= radius) fn(o);
      }
    }
  }
}

/** Lowest-id matching neighbour in radius (same order as state.humans.find). */
export function firstHumanWithin(
  state: WorldState,
  h: Human,
  radius: number,
  pred: (o: Human) => boolean,
): Human | null {
  let best: Human | null = null;
  forEachHumanWithin(state, h, radius, (o) => {
    if ((best === null || o.id < best.id) && pred(o)) best = o;
  });
  return best;
}

export function anyHumanWithin(
  state: WorldState,
  h: Human,
  radius: number,
  pred: (o: Human) => boolean,
): boolean {
  const grid = gridOf(state);
  const x0 = Math.floor((h.x - radius) / GRID_CELL);
  const x1 = Math.floor((h.x + radius) / GRID_CELL);
  const y0 = Math.floor((h.y - radius) / GRID_CELL);
  const y1 = Math.floor((h.y + radius) / GRID_CELL);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      const arr = grid.cells.get(cellKey(cx, cy));
      if (!arr) continue;
      for (const o of arr) {
        if (o.id === h.id || !o.alive) continue;
        if (Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= radius && pred(o)) return true;
      }
    }
  }
  return false;
}

/**
 * P8.3: visit each unordered pair of living humans within Chebyshev `radius`
 * once, using a spatial hash instead of an O(n²) scan. `humans` may already be
 * filtered (alive only is still re-checked here).
 */
export function forEachPairWithin(
  state: WorldState,
  humans: readonly Human[],
  radius: number,
  fn: (a: Human, b: Human) => void,
): void {
  void state;
  const cell = Math.max(1, radius);
  const cells = new Map<number, Human[]>();
  for (const h of humans) {
    if (!h.alive) continue;
    const k = cellKey(Math.floor(h.x / cell), Math.floor(h.y / cell));
    const arr = cells.get(k);
    if (arr) arr.push(h);
    else cells.set(k, [h]);
  }
  // Same-cell pairs once.
  for (const arr of cells.values()) {
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i]!;
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j]!;
        if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= radius) fn(a, b);
      }
    }
  }
  // Neighbouring cells once (4 forward offsets cover all 8 neighbours).
  const offsets: Array<[number, number]> = [[1, 0], [0, 1], [1, 1], [1, -1]];
  for (const [k, arr] of cells) {
    const cx = Math.floor(k / 4096);
    const cy = k - cx * 4096;
    for (const [dx, dy] of offsets) {
      const other = cells.get(cellKey(cx + dx, cy + dy));
      if (!other) continue;
      for (const a of arr) {
        for (const b of other) {
          if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= radius) fn(a, b);
        }
      }
    }
  }
}
