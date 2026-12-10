import { describe, expect, it } from 'vitest';
import { SIGILS, SIGIL_IDS, sigilVertices } from './sigil.js';

describe('sigil', () => {
  it('every glyph has 6..9 distinct vertices within 0..4', () => {
    for (const id of SIGIL_IDS) {
      const v = sigilVertices({ kind: 'glyph', id });
      expect(v.length, id).toBeGreaterThanOrEqual(6);
      expect(v.length, id).toBeLessThanOrEqual(9);
      for (const [x, y] of v) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(4);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(4);
      }
    }
  });

  it('vertex counts match the locked fixture', () => {
    const expected: Record<string, number> = {
      eye: 7, tree: 7, hand: 9, wave: 8, crown: 7, key: 8, star: 6, moon: 6, arrow: 7, knot: 8, door: 8, flame: 8,
    };
    for (const id of SIGIL_IDS) expect(sigilVertices({ kind: 'glyph', id }).length, id).toBe(expected[id]);
  });

  it('custom returns its cells', () => {
    const cells: Array<[number, number]> = [[0, 0], [1, 2], [4, 4]];
    expect(sigilVertices({ kind: 'custom', cells })).toEqual(cells);
  });

  it('every stroke point is a grid point', () => {
    for (const id of SIGIL_IDS) {
      for (const stroke of SIGILS[id]) {
        expect(stroke.length).toBeGreaterThanOrEqual(2);
        for (const [x, y] of stroke) {
          expect(Number.isInteger(x) && x >= 0 && x <= 4).toBe(true);
          expect(Number.isInteger(y) && y >= 0 && y <= 4).toBe(true);
        }
      }
    }
  });
});
