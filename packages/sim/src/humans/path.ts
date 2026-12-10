export interface PathResult {
  tiles: Array<[number, number]>;
  cost: number;
}

interface CacheEntry {
  key: string;
  result: PathResult | null;
}

/** 8-direction A* with C-WORLDGEN move costs; fords close above the flood level. */
export class PathFinder {
  private cache: CacheEntry[] = [];

  constructor(
    private size: number,
    private biome: Uint8Array,
    private riverLevel: () => number,
    private rafTiles: Set<string>,
    private blocked: Set<string>,
  ) {}

  /** Flood state is part of the cache key, so a change invalidates every entry. */
  private cacheKey(from: [number, number], to: [number, number]): string {
    return `${from[0]},${from[1]}>${to[0]},${to[1]}|${this.riverLevel() > 0.85 ? 'f' : 'd'}|${this.rafTiles.size}`;
  }

  find(from: [number, number], to: [number, number]): PathResult | null {
    const key = this.cacheKey(from, to);
    const hit = this.cache.find((c) => c.key === key);
    if (hit) return hit.result;
    const result = this.compute(from, to);
    this.cache.push({ key, result });
    if (this.cache.length > 400) this.cache.shift();
    return result;
  }

  clear(): void {
    this.cache = [];
  }

  passable(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return false;
    const name = BIOME_NAMES[this.biome[y * this.size + x]!];
    if (!name) return false;
    if (name === 'ocean' || name === 'shallows' || name === 'lake') return false;
    if (name === 'river') return this.rafTiles.has(`${x},${y}`);
    if (name === 'ford') return this.riverLevel() <= 0.85;
    if (this.blocked.has(`${x},${y}`)) return false;
    return true;
  }

  cost(x: number, y: number): number {
    const name = BIOME_NAMES[this.biome[y * this.size + x]!]!;
    if (name === 'ford') return 2;
    const base = BIOME_MOVE_COST[name] ?? 1;
    return base ?? 1;
  }

  private compute(from: [number, number], to: [number, number]): PathResult | null {
    if (!this.passable(to[0], to[1])) return null;
    const size = this.size;
    const start = from[1] * size + from[0];
    const goal = to[1] * size + to[0];
    const open: Array<{ i: number; f: number }> = [{ i: start, f: 0 }];
    const g = new Map<number, number>([[start, 0]]);
    const came = new Map<number, number>();
    const closed = new Set<number>();
    const h = (i: number) => {
      const x = i % size;
      const y = Math.floor(i / size);
      return Math.max(Math.abs(x - to[0]), Math.abs(y - to[1]));
    };
    let guard = 0;
    while (open.length > 0 && guard++ < size * size * 4) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift()!.i;
      if (cur === goal) {
        const tiles: Array<[number, number]> = [];
        let node = goal;
        while (node !== start) {
          tiles.push([node % size, Math.floor(node / size)]);
          node = came.get(node)!;
        }
        tiles.reverse();
        return { tiles, cost: g.get(goal) ?? 0 };
      }
      if (closed.has(cur)) continue;
      closed.add(cur);
      const cx = cur % size;
      const cy = Math.floor(cur / size);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (!this.passable(nx, ny)) continue;
          const ni = ny * size + nx;
          if (closed.has(ni)) continue;
          const stepCost = this.cost(nx, ny) * (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1);
          const tentative = (g.get(cur) ?? 0) + stepCost;
          if (tentative < (g.get(ni) ?? Infinity)) {
            g.set(ni, tentative);
            came.set(ni, cur);
            open.push({ i: ni, f: tentative + h(ni) });
          }
        }
    }
    return null;
  }
}

const BIOME_NAMES = ['ocean', 'shallows', 'beach', 'grass', 'forest', 'dense_forest', 'scrub', 'desert', 'hills', 'mountain', 'peak', 'river', 'ford', 'lake', 'marsh'] as const;
const BIOME_MOVE_COST: Record<string, number | null> = {
  ocean: null, shallows: null, beach: 1.2, grass: 1, forest: 1.4, dense_forest: 1.8, scrub: 1.2,
  desert: 1.5, hills: 1.6, mountain: 2.5, peak: 4, river: null, ford: 2, lake: null, marsh: 2.2,
};

export function biomeNameOf(index: number): import('@qh/contracts').Biome {
  return (BIOME_NAMES[index] ?? 'ocean') as import('@qh/contracts').Biome;
}

const finders = new Map<string, PathFinder>();

/** One finder per world layout, so path results stay warm between callers. */
export function pathFinderFor(state: { map?: { size: number; seed: number; biome: number[] } | null; structures: Array<{ kind: string; x: number; y: number; builtTick: number | null }>; weatherCursor: { riverLevel: number } | null }): PathFinder {
  const map = state.map!;
  const key = `${map.size}:${map.seed}`;
  let f = finders.get(key);
  if (!f) {
    f = new PathFinder(
      map.size,
      Uint8Array.from(map.biome),
      () => state.weatherCursor?.riverLevel ?? 0.3,
      new Set(state.structures.filter((s) => s.kind === 'raft' && s.builtTick !== null).map((s) => `${s.x},${s.y}`)),
      new Set(state.structures.filter((s) => ['hut', 'shrine', 'tomb'].includes(s.kind) && s.builtTick !== null).map((s) => `${s.x},${s.y}`)),
    );
    finders.set(key, f);
  }
  return f;
}
