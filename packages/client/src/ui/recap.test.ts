import { expect, it } from 'vitest';
import { latestRecords } from './recap.js';
it('keeps the most recent chapter and actions in world time, even across an era', () => {
  const chapters = [
    { id: 8, tickTo: 98 },
    { id: 9, tickTo: 98 },
    { id: 4, tickTo: 12 },
  ];
  const acts = [
    { seq: 2, tick: 33 },
    { seq: 3, tick: 100 },
    { seq: 1, tick: 4 },
    { seq: 4, tick: 102 },
  ];
  expect(latestRecords(chapters, acts).map((r) => r.tick)).toEqual([102, 100, 98, 33]);
  expect(latestRecords(chapters, [])[0]).toMatchObject({ chapter: { id: 9 } });
  expect(latestRecords([], [])).toEqual([]);
});
