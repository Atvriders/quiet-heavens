import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';

/**
 * The people of a list by the square they stand in. Every square knows its first and its last one, and everybody knows who
 * comes next in the same square, in the order in which they were put there. Only numbers, and always the same tables: this
 * is made anew at every tick.
 */
export class Squares {
  /** place in the list of the first one in each square, or -1 */
  first = new Int32Array(0);
  /** ... and of the next one after each, or -1 */
  next = new Int32Array(0);
  /** the squares with somebody in them, in the order in which the first one came there; only `n` of them count */
  used = new Int32Array(0);
  n = 0;
  private last = new Int32Array(0);

  empty(squares: number, people: number): this {
    if (this.first.length < squares) {
      this.first = new Int32Array(squares).fill(-1);
      this.last = new Int32Array(squares);
    } else for (let i = 0; i < this.n; i++) this.first[this.used[i]!] = -1;
    this.n = 0;
    if (this.next.length < people) {
      this.next = new Int32Array(people + 64);
      this.used = new Int32Array(2 * people + 128);
    }
    return this;
  }
  add(square: number, who: number): void {
    this.next[who] = -1;
    if (this.first[square]! >= 0) this.next[this.last[square]!] = who;
    else {
      this.first[square] = who;
      if (this.n === this.used.length) {
        const more = new Int32Array(2 * this.n);
        more.set(this.used);
        this.used = more;
      }
      this.used[this.n++] = square;
    }
    this.last[square] = who;
  }
  take(square: number, who: number): void {
    let before = -1;
    for (let i = this.first[square]!; i >= 0; before = i, i = this.next[i]!) {
      if (i !== who) continue;
      if (before < 0) this.first[square] = this.next[who]!;
      else this.next[before] = this.next[who]!;
      if (this.last[square] === who) this.last[square] = before;
      return;
    }
  }
}

/** So many squares there are in a row on this map, with one more on each side for whoever looks beyond the edge. */
export const rowOf = (state: WorldState, side: number): number => Math.floor((state.map?.size ?? 512) / side) + 3;
export function squareAt(at: number, side: number, row: number): number {
  const c = Math.floor(at / side) + 1;
  return c < 0 ? 0 : c >= row ? row - 1 : c;
}

interface Grid {
  tick: number;
  arr: WorldState['humans'];
  len: number;
  row: number;
  by: Squares;
}

const GRID_CELL = 3;
const grids = new WeakMap<WorldState, Grid>();
const isNow = (grid: Grid, state: WorldState): boolean => grid.tick === state.tick && grid.arr === state.humans && grid.len === state.humans.length;
let lastGridState: WorldState | undefined;
let lastGrid: Grid | undefined;

function gridOf(state: WorldState): Grid {
  let grid = lastGridState === state ? lastGrid : grids.get(state);
  if (grid !== undefined && isNow(grid, state)) {
    lastGridState = state;
    lastGrid = grid;
    return grid;
  }
  if (grid === undefined) grids.set(state, (grid = { tick: 0, arr: state.humans, len: 0, row: 0, by: new Squares() }));
  const { humans } = state;
  const row = rowOf(state, GRID_CELL);
  grid.tick = state.tick;
  grid.arr = humans;
  grid.len = humans.length;
  grid.row = row;
  grid.by.empty(row * row, humans.length);
  for (let i = 0; i < humans.length; i++) {
    const o = humans[i]!;
    if (o.alive) grid.by.add(squareAt(o.x, GRID_CELL, row) * row + squareAt(o.y, GRID_CELL, row), i);
  }
  lastGridState = state;
  lastGrid = grid;
  return grid;
}

/** C-DAYS §7: somebody takes the tile beside them. Whoever looks for a place later in the same tick sees them there. */
export function stepAside(state: WorldState, h: Human, x: number, y: number): void {
  const { by, row } = gridOf(state);
  const who = state.humans.indexOf(h);
  const cx = squareAt(h.x, GRID_CELL, row);
  const cy = squareAt(h.y, GRID_CELL, row);
  // They may have walked a step since the index was made, so it can still have them in a cell next to this one.
  for (let i = Math.max(0, cx - 1); i <= Math.min(row - 1, cx + 1); i++) for (let j = Math.max(0, cy - 1); j <= Math.min(row - 1, cy + 1); j++) by.take(i * row + j, who);
  h.x = x | 0;
  h.y = y | 0;
  by.add(squareAt(x, GRID_CELL, row) * row + squareAt(y, GRID_CELL, row), who);
}

/** Visit living humans within Chebyshev `radius` of h (excluding h). */
export function forEachHumanWithin(
  state: WorldState,
  h: Human,
  radius: number,
  fn: (o: Human) => void,
): void {
  const { by, row, arr } = gridOf(state);
  const x1 = squareAt(h.x + radius, GRID_CELL, row);
  const y0 = squareAt(h.y - radius, GRID_CELL, row);
  const y1 = squareAt(h.y + radius, GRID_CELL, row);
  for (let cx = squareAt(h.x - radius, GRID_CELL, row); cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      for (let i = by.first[cx * row + cy]!; i >= 0; i = by.next[i]!) {
        const o = arr[i]!;
        if (o.id === h.id || !o.alive) continue;
        const dx = o.x - h.x;
        const dy = o.y - h.y;
        if ((dx < 0 ? -dx : dx) <= radius && (dy < 0 ? -dy : dy) <= radius) fn(o);
      }
    }
  }
}

/**
 * r7: for the diary, which must not change anything. The index is made at its first use in a tick and then stays, so whoever
 * asks first decides how everybody else sees their neighbours. This one uses the index when it is there and else looks at
 * everybody.
 */
export function lookAround(state: WorldState, h: Human, radius: number, fn: (o: Human) => void): void {
  const hit = grids.get(state);
  if (hit !== undefined && isNow(hit, state)) return forEachHumanWithin(state, h, radius, fn);
  for (const o of state.humans) if (o !== h && o.alive && Math.abs(o.x - h.x) <= radius && Math.abs(o.y - h.y) <= radius) fn(o);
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
  h: Pick<Human,'id'|'x'|'y'>,
  radius: number,
  pred: (o: Human) => boolean,
): boolean {
  const { by, row, arr } = gridOf(state);
  const x1 = squareAt(h.x + radius, GRID_CELL, row);
  const y0 = squareAt(h.y - radius, GRID_CELL, row);
  const y1 = squareAt(h.y + radius, GRID_CELL, row);
  for (let cx = squareAt(h.x - radius, GRID_CELL, row); cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      for (let i = by.first[cx * row + cy]!; i >= 0; i = by.next[i]!) {
        const o = arr[i]!;
        if (o.id === h.id || !o.alive) continue;
        const dx = o.x - h.x;
        const dy = o.y - h.y;
        if ((dx < 0 ? -dx : dx) <= radius && (dy < 0 ? -dy : dy) <= radius && pred(o)) return true;
      }
    }
  }
  return false;
}

let spare: Squares | null = null;

/**
 * P8.3: visit each unordered pair of living humans within Chebyshev `radius`
 * once, using a spatial hash instead of an O(n²) scan. `humans` may already be
 * filtered (alive only is still re-checked here).
 */
export function forEachPairWithin(state: WorldState, humans: readonly Human[], radius: number, fn: (a: Human, b: Human) => void): void {
  const side = Math.max(1, radius);
  const row = rowOf(state, side);
  const by = (spare ?? new Squares()).empty(row * row, humans.length);
  spare = null; // `fn` may come here again
  for (let i = 0; i < humans.length; i++) {
    const h = humans[i]!;
    if (h.alive) by.add(squareAt(h.x, side, row) * row + squareAt(h.y, side, row), i);
  }
  const { first, next, used } = by;
  // Same-cell pairs once.
  for (let c = 0; c < by.n; c++) {
    for (let i = first[used[c]!]!; i >= 0; i = next[i]!) {
      const a = humans[i]!;
      for (let j = next[i]!; j >= 0; j = next[j]!) {
        const b = humans[j]!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if ((dx < 0 ? -dx : dx) <= radius && (dy < 0 ? -dy : dy) <= radius) fn(a, b);
      }
    }
  }
  // Neighbouring cells once (4 forward offsets cover all 8 neighbours).
  for (let c = 0; c < by.n; c++) {
    const square = used[c]!;
    const cx = Math.floor(square / row);
    const cy = square - cx * row;
    for (let k = 0; k < 4; k++) {
      // right, below, and across the two corners between and above them
      const ox = k === 1 ? cx : cx + 1;
      const oy = k === 0 ? cy : k === 3 ? cy - 1 : cy + 1;
      if (ox >= row || oy < 0 || oy >= row) continue;
      const other = first[ox * row + oy]!;
      if (other < 0) continue;
      for (let i = first[square]!; i >= 0; i = next[i]!) {
        const a = humans[i]!;
        for (let j = other; j >= 0; j = next[j]!) {
          const b = humans[j]!;
          const dx = a.x - b.x;
        const dy = a.y - b.y;
        if ((dx < 0 ? -dx : dx) <= radius && (dy < 0 ? -dy : dy) <= radius) fn(a, b);
        }
      }
    }
  }
  spare = by;
}
