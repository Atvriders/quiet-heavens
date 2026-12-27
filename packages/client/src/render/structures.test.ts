import { it, expect } from 'vitest';
import { footprint, refugeAt } from './structures.js';
it('leaves room for the roofed deck and stairs', () => {
  expect(footprint('ship', true)[0]).toBeGreaterThanOrEqual(footprint('ship')[0] * 1.5);
  expect(footprint('high_house')[0]).toBeGreaterThan(footprint('hut')[0]);
});

it('opens a refuge by its roof or hull without picking water beside it', () => {
  const ship = { kind: 'ship', great: true, x: 5, y: 5, progress: 100 };
  const house = { kind: 'high_house', x: 5, y: 5, progress: 100 };
  // The centre of tile (5,5) projects to (0,176).
  expect(refugeAt([ship], -25, 116)).toBe(ship);
  expect(refugeAt([ship], 56, 154)).toBe(ship);
  expect(refugeAt([ship], 57, 116)).toBeUndefined();
  expect(refugeAt([{ ...ship, great: false }], 8, 134)).toBeUndefined();
  expect(refugeAt([house], 35, 132)).toBe(house);
  expect(refugeAt([{ ...house, progress: 5 }], 35, 132)).toBeUndefined();
});
