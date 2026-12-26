import { expect, it } from 'vitest';
import { coming, phaseText, countText, knowledge, warning, safety } from './flood.js';

it('counts days against midnight, including today and tomorrow', () => {
  expect(coming(107, 0)).toBe('The great water comes today.');
  expect(coming(108, 0)).toBe('The great water comes tomorrow.');
  expect(coming(144 * 12, 0)).toBe('The great water comes in 12 days.');
  expect(phaseText('rising', 0, 0)).toBe('Rising · highest today');
  expect(phaseText('high', 144, 0)).toBe('High · falls tomorrow');
  expect(phaseText('falling', 144 * 12, 0)).toBe('Falling · gone in 12 days');
});
it('counts people, including nobody lost', () => {
  expect(knowledge(0, 12)).toBe('Nobody knows.');
  expect(knowledge(1, 1)).toBe('1 of 1 person knows.');
  expect(knowledge(12, 87)).toBe('12 of 87 people know.');
  expect(countText({ aboard: 0, inside: 0, high: 0, home: 0, lost: 0 })).toEqual([['lost', '0 lost']]);
  expect(countText({ aboard: 1, inside: 12, high: 1, home: 12, lost: 1 }).map((r) => r[1])).toEqual([
    '1 aboard',
    '12 inside',
    '1 on high ground',
    '12 at home',
    '1 lost',
  ]);
});
it('gives the source, certainty and response in the person card', () => {
  const v = { fromId: null, by: 'voice', sure: 0.34, choice: null } as const;
  expect(warning(v)).toBe('Knows of the great water from you, doubts it and has not decided.');
  expect(warning({ ...v, by: 'person', fromId: 2, sure: 0.35, choice: 'build_ship' }, 'Birch')).toBe(
    'Knows of the great water from Birch, thinks it may be true and helps to build the ship.',
  );
  expect(warning({ ...v, by: 'dream', sure: 0.7, choice: 'build_house' })).toBe(
    'Knows of the great water from a dream, is sure of it and helps to build the high house.',
  );
  expect(warning({ ...v, by: 'idea', choice: 'carry_up' })).toBe(
    'Knows of the great water from an idea, doubts it and carries food up.',
  );
  expect(warning({ ...v, by: 'sight', choice: 'stay' })).toBe(
    'Has seen the great water, doubts it and stays and does nothing.',
  );
  expect(safety('ship', true)).toBe('Aboard the great ship. Nothing can harm them for now.');
  expect(safety('high_house', false)).toBe('Inside the high house.');
  expect(safety(undefined, true)).toBe('Nothing can harm them for now.');
});
