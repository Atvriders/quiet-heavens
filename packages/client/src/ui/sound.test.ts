import { expect, it } from 'vitest';
import { levels } from './sound.js';
it('rain, wind, open water and fires only sound when present', () => {
  expect(levels(undefined, 0, 0)).toEqual([0, 0, 0, 0]);
  expect(levels({ sky: 'clear', windStrength: 1, riverLevel: 0.2 }, 1, 0)).toEqual([0.02, 0, 0, 0]);
  const storm = levels({ sky: 'storm', windStrength: 3, riverLevel: 0.8 }, 1, 1);
  expect(storm.every((n) => n > 0 && n <= 0.1)).toBe(true);
  expect(levels({ sky: 'clear', windStrength: 0, riverLevel: 0.75 }, 0, 0)).toEqual([0, 0, 0, 0]);
});
