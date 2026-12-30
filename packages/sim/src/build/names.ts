import type { StructureKind } from './basic.js';

/** Human-readable structure names, kept in their own module to avoid an import cycle. */
export const STRUCTURE_NAMES: Partial<Record<StructureKind, string>> = {
  fire_pit: 'Fire Pit', lean_to: 'Lean-to', hut: 'Hut', raft: 'Raft', ship: 'Ship', grave: 'Grave',
  granary: 'Granary', temple: 'Temple', pile: 'Pile', cairn: 'Cairn', workbench: 'Workbench', loom: 'Loom', kiln: 'Kiln',
  shrine: 'Shrine', tomb: 'Tomb', dock: 'Dock', field: 'Field', pen: 'Pen',
  stockade: 'Stockade', tablet: 'Tablet', stele: 'Stele', canal: 'Canal', well: 'Well', high_house: 'High House',
};
