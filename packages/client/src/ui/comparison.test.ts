import { it, expect } from 'vitest';
import { alignDays } from './comparison.js';
it('aligns histories on the same dates and leaves unknown years blank', () => {
  const a = [
    { dayIndex: 2, value: 30 },
    { dayIndex: 3, value: 0 },
    { dayIndex: 99, value: 81 },
  ];
  const b = [
    { dayIndex: 3, value: 56 },
    { dayIndex: 4, value: 34 },
  ];
  const days = alignDays(a, b);
  expect(days.map((d) => d.values)).toEqual([
    [30, undefined],
    [0, 56],
    [undefined, 34],
    [81, undefined],
  ]);
  expect(days[2]!.x - days[1]!.x).toBeLessThan(5);
  expect(days[3]!.x).toBe(305);
  expect(alignDays([], [])).toEqual([]);
  expect(alignDays([], b.slice(0, 1))[0]?.x).toBe(36);
});
