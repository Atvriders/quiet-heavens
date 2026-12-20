import { describe, expect, it } from 'vitest';
import { STRUCTURE_LOOKS, structureAlpha, structureLook, wearOf } from './structures.js';
import { PIN_COLOR, PIN_GLYPH, pinStyle, pinTitle } from './pins.js';

const KINDS = [
  'fire_pit', 'lean_to', 'hut', 'granary', 'temple', 'raft', 'ship', 'grave', 'pile', 'cairn', 'workbench',
  'loom', 'kiln', 'shrine', 'tomb', 'dock', 'field', 'pen', 'stockade', 'tablet', 'stele', 'canal', 'well',
];

describe('P5.8 structure sprites', () => {
  it('gives every structure kind its own look with a shape and footprint', () => {
    for (const kind of KINDS) {
      const look = structureLook(kind);
      expect(look).toBe(STRUCTURE_LOOKS[kind]);
      expect(look.sx).toBeGreaterThan(0);
      expect(look.sy).toBeGreaterThan(0);
      expect(['round', 'square', 'triangle', 'diamond', 'line']).toContain(look.shape);
    }
    // Unknown kinds still get a sprite.
    expect(structureLook('mystery').sx).toBeGreaterThan(0);
  });

  it('turns decay into wear: sound is 0, ruined is 1, clamped', () => {
    expect(wearOf(100)).toBe(0);
    expect(wearOf(50)).toBeCloseTo(0.5);
    expect(wearOf(0)).toBe(1);
    expect(wearOf(140)).toBe(0);
    expect(wearOf(-20)).toBe(1);
  });

  it('fades worn and unfinished structures', () => {
    expect(structureAlpha({ condition: 100, progress: 100 })).toBe(1);
    const worn = structureAlpha({ condition: 50, progress: 100 });
    expect(worn).toBeGreaterThan(0);
    expect(worn).toBeLessThan(1);
    expect(structureAlpha({ condition: 100, progress: 40 })).toBeLessThan(1);
    expect(structureAlpha({ condition: 50, progress: 100 })).toBeLessThan(structureAlpha({ condition: 100, progress: 100 }));
  });
});

describe('P5.8 map pins', () => {
  it('has a glyph and colour for every pin kind, and colours by kind', () => {
    for (const kind of ['idol', 'tomb', 'temple', 'stele', 'ship', 'tablet'] as const) {
      expect(PIN_GLYPH[kind]).toBeTruthy();
      expect(PIN_COLOR[kind]).toMatch(/^#[0-9a-f]{6}$/i);
    }
    const idol = pinStyle({ id: 1, kind: 'idol', label: 'first idol', x: 0, y: 0, year: 0 }, { x: 10, y: 20 });
    const tomb = pinStyle({ id: 2, kind: 'tomb', label: 'tomb', x: 0, y: 0, year: 0 }, { x: 10, y: 20 });
    expect(idol).toMatchObject({ left: 10, top: 20 });
    expect(idol.color).not.toBe(tomb.color);
  });

  it('titles a pin with its label', () => {
    expect(pinTitle({ id: 1, kind: 'idol', label: 'first idol \u00b7 Year 1', x: 0, y: 0, year: 1 })).toContain('first idol');
  });
});
