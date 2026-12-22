import { it, expect } from 'vitest';
import { passing } from './years.js';
it('uses the populations recorded before and after fifty years, even without a chronicle', () => {
  const before = {
    tick: 20,
    year: 1,
    people: [
      { id: 1, name: 'Ash' },
      { id: 2, name: 'Birch' },
    ],
  };
  const after = { fromYear: 1, toYear: 51, population: 89 };
  const result = passing(before, after, [{ id: 20 }], [], []);
  expect(result.before).toBe(2);
  expect(result.after).toBe(89);
  expect(result.allGone).toBe(true);
  expect(result.deaths.map((d) => d.name)).toEqual(['Ash', 'Birch']);
  expect(result.chapters).toEqual([]);
});
it('does not count a survivor or a chapter from an earlier era', () => {
  const report = passing(
    { year: 20, tick: 950, people: [{ id: 4, name: 'Ash' }] },
    { fromYear: 20, toYear: 21, population: 98 },
    [{ id: 4 }],
    [{ tickTo: 940 }, { tickTo: 990 }],
    [{ tick: 900 }, { tick: 1000 }],
  );
  expect(report.deaths).toEqual([]);
  expect(report.allGone).toBe(false);
  expect(report.chapters).toHaveLength(1);
  expect(report.acts).toHaveLength(1);
});
