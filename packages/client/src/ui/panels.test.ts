import { expect, it } from 'vitest';
import { plot, languageMatrix, ledgerDays } from './panels.js';
it('reports the first value in words, then fits two hundred days to the plot', () => {
  expect(plot([])).toEqual([]);
  expect(plot([{ dayIndex: 390, value: 16 }])).toEqual([]);
  const series = plot(Array.from({ length: 200 }, (_, i) => ({ dayIndex: i + 700, value: i })));
  expect(series).toHaveLength(200);
  expect(series[0]?.x).toBe(36);
  expect(series[199]?.x).toBe(305);
  expect(series.every((p) => Number.isFinite(p.y) && p.y >= 10 && p.y <= 94)).toBe(true);
});
it('shows understanding only across different peoples', () => {
  const people = [1, 2, 3].map((id) => ({ id, intelligibility: [{ peopleId: 2, value: 0.52 }] }));
  expect(languageMatrix(people.slice(0, 1))).toEqual([]);
  const result = languageMatrix(people);
  expect(result).toHaveLength(3);
  expect(result[0]).toEqual(['–', '52%', '–']);
  expect(result[1]?.[1]).toBe('–');
});
it('groups the ledger by game days', () => {
  expect(ledgerDays([{ tick: 0 }, { tick: 12 }, { tick: 145 }]).size).toBe(2);
});
