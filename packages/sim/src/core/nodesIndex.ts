import type { WorldState } from './state.js';

type NodeRec = WorldState['nodes'][number];
interface NodeRef {
  n: NodeRec;
  order: number;
}
interface NodeGrid {
  arr: WorldState['nodes'];
  len: number;
  side: number;
  cells: Array<NodeRef[] | undefined>;
}
const NODE_CELL = 8;
const grids = new WeakMap<WorldState, NodeGrid>();
let lastNodeGridState: WorldState | undefined;
let lastNodeGrid: NodeGrid | undefined;

function nodeGridOf(state: WorldState): NodeGrid {
  let hit = lastNodeGridState === state ? lastNodeGrid : grids.get(state);
  if (hit && hit.arr === state.nodes && hit.len === state.nodes.length) return hit;
  const size = state.map?.size ?? 128;
  let side = Math.ceil(size / NODE_CELL) + 1;
  for (let i = 0; i < state.nodes.length; i++) {
    const n = state.nodes[i]!;
    const cx = Math.floor(n.x / NODE_CELL);
    const cy = Math.floor(n.y / NODE_CELL);
    if (cx >= 0 && cy >= 0 && (cx + 1 > side || cy + 1 > side)) side = Math.max(cx, cy) + 1;
  }
  const cells: Array<NodeRef[] | undefined> = new Array(side * side);
  for (let order = 0; order < state.nodes.length; order++) {
    const n = state.nodes[order]!;
    const cx = Math.floor(n.x / NODE_CELL);
    const cy = Math.floor(n.y / NODE_CELL);
    if (cx < 0 || cy < 0 || cx >= side || cy >= side) continue;
    const k = cx * side + cy;
    const arr = cells[k];
    const ref = { n, order };
    if (arr) arr.push(ref);
    else cells[k] = [ref];
  }
  hit = { arr: state.nodes, len: state.nodes.length, side, cells };
  grids.set(state, hit);
  lastNodeGridState = state;
  lastNodeGrid = hit;
  return hit;
}

/** Chebyshev-nearest live node of the given kinds, closer than `maxDist`; original node order breaks ties. */
export function nearestNodeIn(
  state: WorldState,
  kinds: readonly string[],
  x: number,
  y: number,
  maxDist = Infinity,
  fits: ((n: NodeRec) => boolean) | null = null,
): NodeRec | null {
  const grid = nodeGridOf(state);
  const oneKind = kinds.length === 1;
  let best: NodeRec | null = null;
  let bestD = maxDist;
  let bestOrder = Infinity;
  const cx = Math.floor(x / NODE_CELL);
  const cy = Math.floor(y / NODE_CELL);
  const size = state.map?.size ?? 128;
  const side = grid.side;
  const cells = grid.cells;
  const maxRing = maxDist === Infinity ? Math.ceil(size / NODE_CELL) + 3 : Math.ceil(maxDist / NODE_CELL) + 2;
  for (let ring = 0; ring <= maxRing; ring++) {
    if (best && ring > 0 && (ring - 1) * NODE_CELL >= bestD) break;
    const x0 = cx - ring;
    const x1 = cx + ring;
    const y0 = cy - ring;
    const y1 = cy + ring;
    for (let gx = x0; gx <= x1; gx++) {
      if (gx < 0 || gx >= side) continue;
      // only the squares of the ring itself: whole columns at its two ends, else the top and the bottom one
      const step = ring === 0 || gx === x0 || gx === x1 ? 1 : 2 * ring;
      const base = gx * side;
      for (let gy = y0; gy <= y1; gy += step) {
        if (gy < 0 || gy >= side) continue;
        const arr = cells[base + gy];
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const ref = arr[i]!;
          const n = ref.n;
          if (n.qty <= 0 || (oneKind ? n.kind !== kinds[0] : !kinds.includes(n.kind))) continue;
          const d = Math.max(Math.abs(n.x - x), Math.abs(n.y - y));
          if (d < bestD || (best !== null && d === bestD && ref.order < bestOrder)) {
            if (fits !== null && !fits(n)) continue;
            best = n;
            bestD = d;
            bestOrder = ref.order;
          }
        }
      }
    }
  }
  return best;
}

/** Live nodes of the given kinds within Chebyshev radius, in original node order. */
export function nodesWithinRadius(
  state: WorldState,
  x: number,
  y: number,
  radius: number,
  kinds: readonly string[],
): NodeRec[] {
  const grid = nodeGridOf(state);
  const oneKind = kinds.length === 1;
  const out: NodeRef[] = [];
  const side = grid.side;
  const cells = grid.cells;
  const x0 = Math.max(0, Math.floor((x - radius) / NODE_CELL));
  const x1 = Math.min(side - 1, Math.floor((x + radius) / NODE_CELL));
  const y0 = Math.max(0, Math.floor((y - radius) / NODE_CELL));
  const y1 = Math.min(side - 1, Math.floor((y + radius) / NODE_CELL));
  for (let gx = x0; gx <= x1; gx++) {
    const base = gx * side;
    for (let gy = y0; gy <= y1; gy++) {
      const arr = cells[base + gy];
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const ref = arr[i]!;
        const n = ref.n;
        if (n.qty <= 0 || (oneKind ? n.kind !== kinds[0] : !kinds.includes(n.kind))) continue;
        if (Math.max(Math.abs(n.x - x), Math.abs(n.y - y)) <= radius) out.push(ref);
      }
    }
  }
  out.sort((a, b) => a.order - b.order);
  return out.map((r) => r.n);
}

/** ext: r3 C-SIGNS: a node moved; rebuild the spatial grid on next use. */
export function invalidateNodeGrid(state: WorldState): void {
  grids.delete(state);
  nodesGrew(state);
}

const revisions = new WeakMap<WorldState, number>();
/** Goes up whenever there may be something nearer to somebody than there was before. */
export const nodesRevision = (state: WorldState): number => revisions.get(state) ?? 0;
/** To be called by whatever makes a node bear again that was empty. */
export const nodesGrew = (state: WorldState): void => void revisions.set(state, nodesRevision(state) + 1);

/** What people forage from. */
export const FOOD_NODE_KINDS: string[] = ['berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'eggs', 'wonder_tree'];
