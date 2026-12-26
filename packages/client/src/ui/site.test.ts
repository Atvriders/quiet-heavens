import { expect, it } from 'vitest';
import { materialLines, refugeLines, statusOf } from './site.js';
it('only reports deliveries backed by the ledger of a live construction site', () => {
  expect(materialLines({})).toEqual([]);
  expect(materialLines({ required: [{ item: 'wood', qty: 10 }] })).toEqual([]);
  expect(
    materialLines({ required: [{ item: 'wood', qty: 10 }], delivered: [{ item: 'wood', qty: 4 }] }),
  ).toEqual([{ label: 'wood', required: 10, delivered: 4 }]);
  expect(statusOf({ progress: 50, condition: 52 })).toBe('Under construction');
  expect(statusOf({ progress: 100, condition: 20 })).toBe('Damaged');
  expect(statusOf({ progress: 0, condition: 100, stage: 'site' })).toBe('New site');
});
import { harvestReading } from './site.js';
it('distinguishes a bare field, an observed harvest and a missing field reading', () => {
  expect(harvestReading(undefined)).toBeNull();
  expect(harvestReading({ stage: 'bare', growth: 0, tended: 0 })).toBe('Not planted');
  expect(harvestReading({ stage: 'ripe', growth: 100, tended: 4 })).toContain('Ready to harvest');
});
it('names the keeper, the door, places and those left behind', () => {
  for (const n of [0, 1, 14]) {
    const lines = refugeLines(
      {
        capacity: 30,
        inside: Array.from({ length: n }, (_, i) => i),
        ownerId: n ? 2 : null,
        turnedAway: n,
        rule: 'helpers',
      },
      n ? 'Birch' : undefined,
    );
    expect(lines).toContain(n ? 'The door belongs to Birch.' : 'Nobody owns the door.');
    expect(lines).toContain('Only those who helped to build it.');
    expect(lines).toContain(n + ' of 30 places taken.');
    expect(lines).toContain(n === 1 ? '1 was sent away.' : n + ' were sent away.');
  }
});
