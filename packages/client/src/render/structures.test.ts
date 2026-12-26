import { it, expect } from 'vitest';
import { footprint } from './structures.js';
it('leaves room for the roofed deck and stairs', () => {
  expect(footprint('ship', true)[0]).toBeGreaterThanOrEqual(footprint('ship')[0] * 1.5);
  expect(footprint('high_house')[0]).toBeGreaterThan(footprint('hut')[0]);
});
