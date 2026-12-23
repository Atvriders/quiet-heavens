import { it, expect } from 'vitest';
import { kinRows } from './kin.js';
it('does not invent parents or duplicate a family member in old records', () => {
  expect(kinRows({ id: 3, parents: [null, 2], partnerId: 5, children: [6, 7, 7, 3] })).toEqual([
    [2],
    [3, 5],
    [6, 7],
  ]);
  expect(kinRows({ id: 3, parents: [null, null], partnerId: null, children: [] })).toEqual([[], [3], []]);
});
