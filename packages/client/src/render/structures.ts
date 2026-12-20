import type { StructureView } from '@qh/contracts';

/** P5.8 procedural structure sprites: every kind has a shape, colour and footprint. */
export type StructureShape = 'round' | 'square' | 'triangle' | 'diamond' | 'line';

export interface StructureLook {
  shape: StructureShape;
  color: number;
  sx: number;
  sy: number;
}

const DEFAULT_LOOK: StructureLook = { shape: 'square', color: 0x9a8f7a, sx: 7, sy: 5 };

export const STRUCTURE_LOOKS: Record<string, StructureLook> = {
  fire_pit: { shape: 'round', color: 0xd9752b, sx: 4, sy: 3 },
  lean_to: { shape: 'triangle', color: 0xb08c5a, sx: 8, sy: 7 },
  hut: { shape: 'round', color: 0xc8a06a, sx: 9, sy: 8 },
  granary: { shape: 'square', color: 0xc9a24e, sx: 8, sy: 7 },
  temple: { shape: 'triangle', color: 0xd6d0e0, sx: 13, sy: 15 },
  raft: { shape: 'line', color: 0x8a6a3a, sx: 8, sy: 3 },
  ship: { shape: 'triangle', color: 0x8a6a3a, sx: 15, sy: 10 },
  grave: { shape: 'diamond', color: 0x7c776c, sx: 5, sy: 4 },
  pile: { shape: 'round', color: 0x9c8a66, sx: 5, sy: 4 },
  cairn: { shape: 'triangle', color: 0xa8a298, sx: 6, sy: 6 },
  workbench: { shape: 'square', color: 0x9b7b4d, sx: 7, sy: 4 },
  loom: { shape: 'square', color: 0xb69a74, sx: 7, sy: 5 },
  kiln: { shape: 'round', color: 0xa85c3c, sx: 8, sy: 7 },
  shrine: { shape: 'triangle', color: 0xcfc4dc, sx: 7, sy: 8 },
  tomb: { shape: 'diamond', color: 0x8d8a94, sx: 9, sy: 7 },
  dock: { shape: 'line', color: 0x8a6a3a, sx: 10, sy: 3 },
  field: { shape: 'square', color: 0xb7a24e, sx: 11, sy: 8 },
  pen: { shape: 'square', color: 0xa3874f, sx: 9, sy: 6 },
  stockade: { shape: 'square', color: 0x7d6a48, sx: 12, sy: 9 },
  tablet: { shape: 'square', color: 0xd8c890, sx: 4, sy: 5 },
  stele: { shape: 'line', color: 0xbfb8a8, sx: 3, sy: 9 },
  canal: { shape: 'line', color: 0x6f9fc0, sx: 12, sy: 4 },
  well: { shape: 'round', color: 0x6f8fa0, sx: 5, sy: 4 },
};

export function structureLook(kind: string): StructureLook {
  return STRUCTURE_LOOKS[kind] ?? DEFAULT_LOOK;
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
