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

it('keeps siblings beside the subject and separates earlier and later generations', () => {
  const person = { id: 4, parents: [1, null] as [number, null], partnerId: null, children: [5] };
  expect(
    kinRows({
      ...person,
      family: [
        { id: 11, relation: 'grandparent' },
        { id: 6, relation: 'sibling' },
        { id: 5, relation: 'child' },
        { id: 7, relation: 'grandchild' },
        { id: 6, relation: 'sibling' },
      ],
    }),
  ).toEqual([[11], [1], [4, 6], [5], [7]]);
});
