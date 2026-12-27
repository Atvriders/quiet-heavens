import { expect, it } from 'vitest';
import { pinAnchor, pinStyle } from './pins.js';

it('follows a drifting ship between pin refreshes without moving an unrelated marker', () => {
  const ship = { kind: 'ship' as const, id: 7, structureId: 8, x: 1, y: 2, year: 3, label: 'great ship' };
  const current = [{ id: 8, x: 14, y: 27, great: true }];
  expect(pinAnchor(ship, current)).toEqual({ x: 14, y: 27, great: true });
  expect(pinAnchor({ ...ship, kind: 'tablet' }, current)).toEqual({ x: 1, y: 2, great: false });
  expect(pinAnchor(ship, [])).toEqual({ x: 1, y: 2, great: false });
  expect(pinStyle(ship, { x: 40, y: 240 }, 2, true).top).toBe(28);
});
