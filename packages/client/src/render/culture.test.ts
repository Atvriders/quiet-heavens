import { describe, expect, it, vi } from 'vitest';
import { building } from './architecture.js';
import type { Brush } from './paint.js';
import { footprint, structureAlpha, wearOf } from './structures.js';
import { PIN_COLOR, PIN_GLYPH, pinStyle, pinTitle } from './pins.js';

const KINDS = [
  'fire_pit',
  'lean_to',
  'hut',
  'granary',
  'temple',
  'raft',
  'ship',
  'grave',
  'pile',
  'cairn',
  'workbench',
  'loom',
  'kiln',
  'shrine',
  'tomb',
  'dock',
  'field',
  'pen',
  'stockade',
  'tablet',
  'stele',
  'canal',
  'well',
];

describe('P5.8 structure sprites', () => {
  it('paints distinct geometry for all 23 buildings and a fallback', () => {
    // Record actual drawing commands, including the vector paths, without a DOM.
    vi.stubGlobal(
      'Path2D',
      class {
        constructor(readonly path: string) {}
      },
    );
    try {
      const signatures = new Set<string>();
      for (const kind of [...KINDS, 'unknown']) {
        const calls: unknown[][] = [];
        const brush = new Proxy(
          { globalAlpha: 1 },
          {
            get: (target, prop) =>
              prop in target
                ? Reflect.get(target, prop)
                : (...args: unknown[]) => {
                    calls.push([prop, ...args]);
                    return { addColorStop: () => {} };
                  },
          },
        ) as unknown as Brush;
        building(brush, kind, 24, 100, 100, false);
        expect(
          calls.some(([op]) => op === 'fill' || op === 'stroke'),
          kind,
        ).toBe(true);
        expect(footprint(kind).every((n) => n > 0)).toBe(true);
        signatures.add(JSON.stringify(calls));
      }
      expect(signatures.size).toBe(KINDS.length + 1);
    } finally {
      vi.unstubAllGlobals();
    }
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
    expect(structureAlpha({ condition: 50, progress: 100 })).toBeLessThan(
      structureAlpha({ condition: 100, progress: 100 }),
    );
  });
});

describe('P5.8 map pins', () => {
  it('has a glyph and colour for every pin kind, and colours by kind', () => {
    for (const kind of ['idol', 'tomb', 'temple', 'stele', 'ship', 'tablet'] as const) {
      expect(PIN_GLYPH[kind]).toBeTruthy();
      expect(PIN_COLOR[kind]).toMatch(/^#[0-9a-f]{6}$/i);
    }
    const idol = pinStyle(
      { id: 1, kind: 'idol', label: 'first idol', x: 0, y: 0, year: 0 },
      { x: 10, y: 20 },
    );
    const tomb = pinStyle({ id: 2, kind: 'tomb', label: 'tomb', x: 0, y: 0, year: 0 }, { x: 10, y: 20 });
    expect(idol).toMatchObject({ left: 10, top: 20 });
    expect(idol.color).not.toBe(tomb.color);
  });

  it('titles a pin with its label', () => {
    expect(
      pinTitle({ id: 1, kind: 'idol', label: 'first idol \u00b7 Year 1', x: 0, y: 0, year: 1 }),
    ).toContain('first idol');
  });
});
it('puts a legible pin above a roofed ship at the current zoom', () => {
  const ship = { id: 2, kind: 'ship' as const, label: 'great ship', x: 2, y: 0, year: 1 };
  expect(pinStyle(ship, { x: 30, y: 420 }, 2, true).top).toBeLessThan(220);
  expect(pinStyle(ship, { x: 30, y: 420 }, 1, false).top).toBe(420);
});
