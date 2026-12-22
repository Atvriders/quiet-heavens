import { expect, it } from 'vitest';
import { cameraSeat } from './camera.js';
import { overlaps } from './bubbles.js';
it.each([
  [1366, 650],
  [390, 844],
])('keeps a speaker and their feet outside all panels at %i by %i', (width, height) => {
  const mobile = width < 600;
  const covers = [
    { left: 0, top: 0, width, height: 55 },
    { left: 0, top: height - 95, width, height: 95 },
    ...(mobile
      ? [{ left: 6, top: 311, width: 378, height: 428 }]
      : [
          { left: 6, top: 60, width: 190, height: 490 },
          { left: 201, top: 60, width: 440, height: 490 },
          { left: 965, top: 60, width: 395, height: 490 },
        ]),
  ];
  const [x, y] = cameraSeat(width, height, covers);
  expect(x).toBeGreaterThan(38);
  expect(y).toBeGreaterThan(68);
  expect(covers.some((r) => overlaps({ left: x - 38, top: y - 68, width: 76, height: 136 }, r))).toBe(false);
});
