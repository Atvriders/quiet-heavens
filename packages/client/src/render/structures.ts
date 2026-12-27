import type { StructureView } from '@qh/contracts';
import { foot } from './camera.js';

// Dimensions in projected pixels. Small objects never hide someone behind them.
const footprints = {
  high_house: [57, 91],
  hut: [28, 54],
  granary: [28, 66],
  temple: [33, 71],
  tomb: [33, 71],
  ship: [47, 76],
  lean_to: [34, 40],
  well: [20, 40],
  shrine: [18, 46],
  kiln: [15, 32],
  loom: [16, 33],
  pen: [18, 27],
  stockade: [27, 28],
  fire_pit: [15, 8],
  grave: [12, 21],
  pile: [11, 15],
  cairn: [11, 16],
  workbench: [16, 15],
  tablet: [9, 15],
  stele: [15, 26],
  raft: [20, 12],
  dock: [29, 17],
  field: [25, 15],
  canal: [25, 15],
} satisfies Record<string, [number, number]>;
export type Building = keyof typeof footprints;
export function footprint(kind: string, great = false): [number, number] {
  if (great && kind === 'ship') return [73, 102];
  return footprints[kind as Building] ?? [11, 12];
}

/** Wear grows as a structure decays: 0 = sound, 1 = almost gone. */
export function wearOf(condition: number): number {
  return Math.max(0, Math.min(1, 1 - condition / 100));
}

/** Under construction / decay alpha for a structure sprite. */
export function structureAlpha(s: Pick<StructureView, 'condition' | 'progress'>): number {
  const built = s.progress >= 100;
  return (built ? 1 : 0.55) * (1 - 0.65 * wearOf(s.condition));
}

/** Finished refuges extend well beyond their tile. The frontmost roof wins a tie. */
export function refugeAt<T extends Pick<StructureView, 'kind' | 'great' | 'x' | 'y' | 'progress'>>(
  sites: readonly T[],
  x: number,
  y: number,
): T | undefined {
  let picked: T | undefined;
  let front = -Infinity;
  for (const site of sites) {
    if ((!site.great && site.kind !== 'high_house') || site.progress < 100) continue;
    const [u, v] = foot(site.x, site.y);
    const dx = x - u;
    const up = v - y;
    const hit = site.great
      ? (up >= 0 && up <= 32 && Math.abs(dx) <= 64 && up >= dx * dx * 0.003) ||
        (up > 32 && up <= 70 && dx >= -45 && dx <= 12)
      : up >= -4 && up <= 70 && Math.abs(dx) <= 47;
    if (hit && v > front) {
      picked = site;
      front = v;
    }
  }
  return picked;
}
