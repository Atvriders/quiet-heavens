import { CONCEPTS, Rng } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/** C-STORY/C-LEXICON writing: one glyph per concept, 118 distinct glyphs per people. */
export const GLYPH_COUNT = 118;
const STROKES = ['|', '/', '\\', '-', '_', '^', 'v', 'o', '~', '.', ':', ',', 'x', '+'];

/**
 * The people's glyph set: 118 distinct two-stroke glyphs, one per core
 * concept, generated from the world seed and the people id (deterministic).
 */
export function glyphSetFor(state: WorldState, peopleId: number): Record<string, string> {
  const rng = Rng.fromSeed(state.worldSeed >>> 0, `glyphs|people:${peopleId}`);
  const combos: string[] = [];
  for (const a of STROKES) for (const b of STROKES) combos.push(a + b);
  const shuffled = rng.shuffle(combos);
  const out: Record<string, string> = {};
  for (let i = 0; i < GLYPH_COUNT; i++) out[CONCEPTS[i]!] = shuffled[i]!;
  return out;
}

/** Render a text's words as glyphs where the concept is known, `·` otherwise. */
export function renderGlyphs(glyphs: Record<string, string>, words: string[]): string {
  return words
    .map((w) => glyphs[w.toUpperCase()] ?? '·')
    .join(' ');
}
