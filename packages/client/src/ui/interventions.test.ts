import { expect, it } from 'vitest';
import { headline, history, outcomes, used, marks } from './interventions.js';
import type { InterventionRow } from '@qh/contracts';

const rain: InterventionRow = {
  seq: 1,
  act: 'rain',
  tick: 0,
  summary: 'Rain.',
  target: null,
  place: null,
  witnesses: null,
  prayersAnswered: 0,
  promisesKept: 0,
  faithBefore: null,
  faithAfter10d: null,
};
it('describes totals and dates across calendar midnights', () => {
  expect(headline(0, null, 0)).toBe('You have not changed anything yet.');
  expect(headline(1, 0, 107)).toBe('You have changed this world 1 time. The last time was today.');
  expect(headline(1, 0, 108)).toContain('yesterday');
  expect(headline(12, 0, 432)).toBe('You have changed this world 12 times. The last time was 3 days ago.');
});
it('orders the tally, filters the latest first and names a day', () => {
  const heal = { ...rain, seq: 2, act: 'heal' as const };
  const first = { act: rain.act, count: 3, firstTick: 0, lastTick: 10 };
  expect(used([{ ...first, act: 'heal', count: 1 }, { ...first, act: 'sign', count: 0 }, first])).toEqual([
    first,
    { ...first, act: 'heal', count: 1 },
  ]);
  expect(history([rain, heal], null)).toEqual([heal, rain]);
  expect(history([rain, heal], 'rain')).toEqual([rain]);
  expect(marks([rain, heal]).get(0)).toContain('Rain');
});
it('leaves unknown details out and distinguishes zero and pending', () => {
  expect(outcomes(rain)).toEqual([]);
  expect(outcomes({ ...rain, witnesses: 0, faithBefore: 0 })).toEqual([
    'seen by 0 people',
    'after ten days: not yet',
  ]);
  expect(
    outcomes({
      ...rain,
      witnesses: 1,
      faithBefore: 31,
      faithAfter10d: 36,
      prayersAnswered: 2,
      promisesKept: 1,
    }),
  ).toEqual(['seen by 1 person', 'answered 2 prayers', 'kept a promise', '31% → 36% after ten days']);
});
