import { readActs } from './interventions.js';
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
  // Ten days and two more to write it down; after that the years were skipped and nobody will ever know.
  expect(outcomes({ ...rain, faithBefore: 31 }, 144 * 12 - 1)).toEqual(['after ten days: not yet']);
  expect(outcomes({ ...rain, faithBefore: 31 }, 144 * 12)).toEqual([]);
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
it('reaches a healing behind 60 rains, pages by matching acts and preserves the whole tally', async () => {
  const rows = Array.from({ length: 488 }, (_, i) => ({
    ...rain,
    seq: 488 - i,
    act: i >= 60 && i % 4 === 0 ? ('heal' as const) : ('rain' as const),
  }));
  const first = rows.filter((r) => r.act === 'heal');
  const calls: Array<[number, number | undefined]> = [];
  const tally = { total: 488, uncounted: 0, lastTick: 0, acts: [] };
  const page = async (take: number, before?: number) => {
    calls.push([take, before]);
    const rest = rows.filter((r) => before === undefined || r.seq < before);
    return { rows: rest.slice(0, take), more: rest.length > take, tally };
  };
  const result = await readActs(page, 'heal', 50);
  expect(calls).toEqual([
    [200, undefined],
    [200, 289],
  ]);
  expect(result).toEqual({ tally, rows: first.slice(0, 50), more: true });
  expect(await readActs(page, 'heal', 150)).toEqual({ tally, rows: first, more: false });
  const lone = await readActs(
    async (n) => ({ tally, rows: rows.slice(0, Math.min(n, 61)), more: false }),
    'heal',
    50,
  );
  expect(lone.rows).toEqual([first[0]]);
});
