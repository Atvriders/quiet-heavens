export const SIGIL_IDS = ['eye', 'tree', 'hand', 'wave', 'crown', 'key', 'star', 'moon', 'arrow', 'knot', 'door', 'flame'] as const;
export type SigilId = (typeof SIGIL_IDS)[number];
export type SigilSpec = { kind: 'glyph'; id: SigilId } | { kind: 'custom'; cells: Array<[number, number]> };
type P = [number, number];
export const SIGILS: Record<SigilId, P[][]> = {
  eye: [[[0, 2], [1, 1], [3, 1], [4, 2], [3, 3], [1, 3], [0, 2]], [[2, 2], [2, 2]]],
  tree: [[[2, 4], [2, 0]], [[0, 2], [2, 0], [4, 2]], [[1, 3], [2, 2], [3, 3]]],
  hand: [[[1, 4], [1, 1]], [[2, 4], [2, 0]], [[3, 4], [3, 1]], [[4, 4], [4, 2]], [[0, 3], [1, 4]]],
  wave: [[[0, 2], [1, 1], [2, 2], [3, 3], [4, 2]], [[0, 4], [1, 3], [2, 4], [3, 3]]],
  crown: [[[0, 4], [0, 1], [1, 3], [2, 0], [3, 3], [4, 1], [4, 4], [0, 4]]],
  key: [[[0, 1], [1, 0], [2, 1], [1, 2], [0, 1]], [[2, 1], [4, 1]], [[3, 1], [3, 2]], [[4, 1], [4, 3]]],
  star: [[[2, 0], [3, 4], [0, 1], [4, 1], [1, 4], [2, 0]], [[2, 2], [2, 2]]],
  moon: [[[3, 0], [1, 1], [0, 2], [1, 3], [3, 4]], [[3, 0], [2, 2], [3, 4]]],
  arrow: [[[0, 2], [4, 2]], [[2, 0], [4, 2], [2, 4]], [[0, 1], [1, 2], [0, 3]]],
  knot: [[[0, 0], [4, 4]], [[4, 0], [0, 4]], [[0, 2], [2, 0], [4, 2], [2, 4], [0, 2]]],
  door: [[[0, 4], [0, 0], [4, 0], [4, 4]], [[1, 4], [1, 1], [3, 1], [3, 4]]],
  flame: [[[2, 4], [0, 2], [2, 0], [4, 2], [2, 4]], [[2, 3], [1, 2], [2, 1], [3, 2], [2, 3]]],
};
export function sigilVertices(spec: SigilSpec): P[] {
  if (spec.kind === 'custom') return spec.cells.map(([c, r]) => [c, r] as P);
  const seen = new Set<string>();
  const out: P[] = [];
  for (const stroke of SIGILS[spec.id]) for (const p of stroke) {
    const k = `${p[0]},${p[1]}`;
    if (!seen.has(k)) { seen.add(k); out.push([p[0], p[1]]); }
  }
  return out;
}
