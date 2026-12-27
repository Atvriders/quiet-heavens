import { calendarAt } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { coverOf } from '../flood/level.js';
import { weatherDay } from '../weather/table.js';
import { finders, walkFinders } from './pathCache.js';
export { forgetPaths } from './pathCache.js';
export interface PathResult {
  tiles: Array<[number, number]>;
  cost: number;
}

const BIOME_NAMES = ['ocean', 'shallows', 'beach', 'grass', 'forest', 'dense_forest', 'scrub', 'desert', 'hills', 'mountain', 'peak', 'river', 'ford', 'lake', 'marsh'] as const;
const BIOME_MOVE_COST: Record<string, number | null> = {
  ocean: null, shallows: null, beach: 1.2, grass: 1, forest: 1.4, dense_forest: 1.8, scrub: 1.2,
  desert: 1.5, hills: 1.6, mountain: 2.5, peak: 4, river: null, ford: 2, lake: null, marsh: 2.2,
};

/** 8-direction A* with C-WORLDGEN move costs; fords close above the flood level. */
export class PathFinder {
  private cache = new Map<number, PathResult | null>();
  private size: number;
  /** 0 blocked (water/lake), 1 land, 2 ford, 3 river (only with a raft) */
  private base: Uint8Array;
  private costGrid: Float32Array;
  private diagGrid: Float32Array;
  private rafMask: Uint8Array;
  private rafCount = 0;
  private passDry: Uint8Array | null = null;
  private passFlood: Uint8Array | null = null;
  private passForRaf = -1;
  private heapN: Int32Array;
  private heapF: Float32Array;
  private blockedMask: Uint8Array;
  // Reusable A* workspaces with a generation stamp (no per-call clearing).
  private g: Float32Array;
  private came: Int32Array;
  private seenGen: Uint32Array;
  private closedGen: Uint32Array;
  private gen = 0;

  constructor(
    size: number,
    biome: Uint8Array,
    private riverLevel: () => number,
    rafTiles: Set<string>,
    blocked: Set<string>,
    /** ext: r6 C-WONDERS `dry_way`: the river can be crossed like a ford */
    private dryRiver = false,
    /** ext: r6 C-FLOOD: 0 dry, 1 can be waded, 2 too deep, 3 a way through the water */
    cover: Uint8Array | null = null,
    /** C-FLOOD: a flood world keeps both directions' routes computed, never reversed */
    public readonly deterministic = false,
  ) {
    this.size = size;
    const n = size * size;
    this.base = new Uint8Array(n);
    this.costGrid = new Float32Array(n);
    this.diagGrid = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const name = BIOME_NAMES[biome[i]!] ?? 'ocean';
      let kind = 1;
      if (name === 'river' && this.dryRiver) kind = 2;
      else if (name === 'ocean' || name === 'shallows' || name === 'lake' || name === 'river') {
        kind = name === 'river' ? 3 : 0;
      } else if (name === 'ford') {
        kind = 2;
      }
      if (cover && cover[i]! > 0) kind = cover[i] === 2 ? 0 : 1;
      this.base[i] = kind;
      const c = cover?.[i] === 3 ? 1 : (BIOME_MOVE_COST[name] ?? (name === 'river' ? BIOME_MOVE_COST.ford! : 1)) * (cover?.[i] === 1 ? 3 : 1);
      this.costGrid[i] = c;
      this.diagGrid[i] = c * Math.SQRT2;
    }
    this.rafMask = new Uint8Array(n);
    this.blockedMask = new Uint8Array(n);
    const mark = (set: Set<string>, mask: Uint8Array) => {
      for (const key of set) {
        const comma = key.indexOf(',');
        if (comma < 0) continue;
        const x = Number(key.slice(0, comma));
        const y = Number(key.slice(comma + 1));
        if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size) {
          mask[y * size + x] = 1;
        }
      }
    };
    mark(rafTiles, this.rafMask);
    for (let i = 0; i < n; i++) if (this.rafMask[i]) this.rafCount += 1;
    mark(blocked, this.blockedMask);
    this.g = new Float32Array(n);
    this.came = new Int32Array(n);
    this.seenGen = new Uint32Array(n);
    this.closedGen = new Uint32Array(n);
    this.heapN = new Int32Array(Math.max(64, n * 2));
    this.heapF = new Float32Array(Math.max(64, n * 2));
  }

  private cacheKey(from: [number, number], to: [number, number]): number {
    const n = this.size * this.size;
    const a = from[1] * this.size + from[0];
    const b = to[1] * this.size + to[0];
    return (a * n + b) * 4096 + (this.riverLevel() > 0.85 ? 1 : 0) + (this.rafCount > 2040 ? 4094 : this.rafCount * 2);
  }

  find(from: [number, number], to: [number, number]): PathResult | null {
    const key = this.cacheKey(from, to);
    if (this.cache.has(key)) return this.cache.get(key) ?? null;
    if (this.deterministic) {
      // Equal-cost A* ties depend on direction, and a reopened world starts with
      // an empty cache: never return the opposite direction's route.
      const route = this.compute(from, to);
      if (this.cache.size >= 20000) {
        const oldest = this.cache.keys().next().value as number | undefined;
        if (oldest !== undefined) this.cache.delete(oldest);
      }
      this.cache.set(key, route);
      return route;
    }
    // Walking is reversible and costs are symmetric; reuse the opposite route.
    const reverseKey = this.cacheKey(to, from);
    if (this.cache.has(reverseKey)) {
      const back = this.cache.get(reverseKey) ?? null;
      // Stored routes leave out the start tile and include the goal, so the
      // opposite route drops its own start and ends on the new goal.
      const result = back
        ? { tiles: [...back.tiles.slice(0, -1).reverse(), [to[0], to[1]] as [number, number]], cost: back.cost }
        : null;
      this.cache.set(key, result);
      return result;
    }
    const result = this.compute(from, to);
    if (this.cache.size >= 20000) {
      const oldest = this.cache.keys().next().value as number | undefined;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, result);
    return result;
  }

  clear(): void {
    this.cache.clear();
  }

  passable(x: number, y: number): boolean {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= this.size || y >= this.size) return false;
    const i = y * this.size + x;
    const kind = this.base[i]!;
    if (kind === 0) return false;
    if (kind === 3) return this.rafMask[i] === 1;
    if (kind === 2) return this.riverLevel() <= 0.85;
    return this.blockedMask[i] !== 1;
  }

  cost(x: number, y: number): number {
    return this.costGrid[y * this.size + x] ?? 1;
  }

  private passGridFor(flood: boolean): Uint8Array {
    if (this.passForRaf !== this.rafCount) {
      this.passDry = null;
      this.passFlood = null;
      this.passForRaf = this.rafCount;
    }
    if (!flood) {
      if (!this.passDry) {
        const n = this.base.length;
        const out = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          const k = this.base[i]!;
          out[i] = k === 1 ? (this.blockedMask[i] === 1 ? 0 : 1) : k === 2 ? 1 : k === 3 ? (this.rafMask[i] === 1 ? 1 : 0) : 0;
        }
        this.passDry = out;
      }
      return this.passDry;
    }
    if (!this.passFlood) {
      const n = this.base.length;
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const k = this.base[i]!;
        out[i] = k === 1 ? (this.blockedMask[i] === 1 ? 0 : 1) : k === 3 ? (this.rafMask[i] === 1 ? 1 : 0) : 0;
      }
      this.passFlood = out;
    }
    return this.passFlood;
  }

  private compute(from: [number, number], to: [number, number]): PathResult | null {
    const size = this.size;
    const tx = to[0];
    const ty = to[1];
    if (!this.passable(tx, ty)) return null;
    if (from[0] < 0 || from[1] < 0 || from[0] >= size || from[1] >= size) return null;
    const start = from[1] * size + from[0];
    const goal = ty * size + tx;
    if (start === goal) return { tiles: [], cost: 0 };
    const gen = ++this.gen || (this.gen = 1);
    const g = this.g;
    const came = this.came;
    const seen = this.seenGen;
    const closed = this.closedGen;
    const flood = this.riverLevel() > 0.85;
    const pass = this.passGridFor(flood);
    const costGrid = this.costGrid;
    const diagGrid = this.diagGrid;

    let heapN = this.heapN;
    let heapF = this.heapF;
    let heapLen = 0;
    const growHeap = () => {
      const nn = new Int32Array(heapN.length * 2);
      nn.set(heapN);
      const nf = new Float32Array(heapF.length * 2);
      nf.set(heapF);
      heapN = nn;
      heapF = nf;
      this.heapN = nn;
      this.heapF = nf;
    };
    const push = (node: number, f: number) => {
      if (heapLen >= heapN.length) growHeap();
      let i = heapLen++;
      heapN[i] = node;
      heapF[i] = f;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p]! <= f) break;
        heapN[i] = heapN[p]!;
        heapF[i] = heapF[p]!;
        i = p;
      }
      heapN[i] = node;
      heapF[i] = f;
    };
    const pop = (): number => {
      const top = heapN[0]!;
      heapLen--;
      if (heapLen > 0) {
        const lastN = heapN[heapLen]!;
        const lastF = heapF[heapLen]!;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          if (l >= heapLen) break;
          const r = l + 1;
          const m = r < heapLen && heapF[r]! < heapF[l]! ? r : l;
          if (heapF[m]! >= lastF) break;
          heapN[i] = heapN[m]!;
          heapF[i] = heapF[m]!;
          i = m;
        }
        heapN[i] = lastN;
        heapF[i] = lastF;
      }
      return top;
    };
    seen[start] = gen;
    g[start] = 0;
    came[start] = -1;
    const SQ = Math.SQRT2;
    const fx = from[0] > tx ? from[0] - tx : tx - from[0];
    const fy = from[1] > ty ? from[1] - ty : ty - from[1];
    push(start, fx > fy ? fy * SQ + (fx - fy) : fx * SQ + (fy - fx));

    while (heapLen > 0) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      if (cur === goal) {
        const tiles: Array<[number, number]> = [];
        let node = goal;
        while (node !== start) {
          const x = node % size;
          tiles.push([x, (node - x) / size]);
          node = came[node]!;
        }
        tiles.reverse();
        return { tiles, cost: g[goal]! };
      }
      closed[cur] = gen;
      const cx = cur % size;
      const cy = (cur - cx) / size;
      const curG = g[cur]!;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= size) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= size) continue;
          const ni = ny * size + nx;
          if (pass[ni] === 0 || closed[ni] === gen) continue;
          const step = dx !== 0 && dy !== 0 ? diagGrid[ni]! : costGrid[ni]!;
          const tentative = curG + step;
          if (seen[ni] !== gen || tentative < g[ni]!) {
            seen[ni] = gen;
            g[ni] = tentative;
            came[ni] = cur;
            const ddx = nx > tx ? nx - tx : tx - nx;
            const ddy = ny > ty ? ny - ty : ty - ny;
            const h = ddx > ddy ? ddy * SQ + (ddx - ddy) : ddx * SQ + (ddy - ddx);
            push(ni, tentative + h);
          }
        }
      }
    }
    return null;
  }
}

export function biomeNameOf(index: number): import('@qh/contracts').Biome {
  return (BIOME_NAMES[index] ?? 'ocean') as import('@qh/contracts').Biome;
}

const todayRiver = new WeakMap<object, { day: number; level: number }>();

/** Today's river level, read at most once a day; 0.3 when the world has no weather yet. */
function riverToday(state: WorldState): number {
  const day = calendarAt(state.tick).dayIndex;
  const hit = todayRiver.get(state);
  if (hit?.day === day) return hit.level;
  const level = state.weatherTable.length > 0 ? weatherDay(state, day).riverLevel : 0.3;
  todayRiver.set(state, { day, level });
  return level;
}

/** One finder per world (and map layout), so path results stay warm between callers. */
export function pathFinderFor(state: WorldState): PathFinder {
  const map = state.map!;
  const deterministic = state.flood !== undefined;
  let f = finders.get(state);
  if (f && f.deterministic !== deterministic) {
    finders.delete(state);
    f = undefined;
  }
  if (!f) {
    f = new PathFinder(
      map.size,
      Uint8Array.from(map.biome),
      () => riverToday(state),
      new Set(state.structures.filter((s) => s.kind === 'raft' && s.builtTick !== null).map((s) => `${s.x},${s.y}`)),
      // C-SURVIVAL §9: buildings are not walls. People live in them, and wild food can grow where one stands.
      new Set(),
      state.dryRiverUntilTick !== undefined,
      coverOf(state),
      deterministic,
    );
    finders.set(state, f);
  }
  return f;
}

/** Door walkers may cross land the water has reached; old water still stops them. */
export function doorPathFinderFor(state: WorldState): PathFinder {
  const map = state.map!;
  let f = walkFinders.get(state);
  if (!f) {
    f = new PathFinder(
      map.size,
      Uint8Array.from(map.biome),
      () => riverToday(state),
      new Set(state.structures.filter((s) => s.kind === 'raft' && s.builtTick !== null).map((s) => `${s.x},${s.y}`)),
      new Set(),
      state.dryRiverUntilTick !== undefined,
      null,
      true,
    );
    walkFinders.set(state, f);
  }
  return f;
}
