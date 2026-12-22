import { calendarAt, type PeopleView } from '@qh/contracts';
import { percent } from './words.js';

export interface Point {
  dayIndex: number;
  value: number;
}
export function plot(points: Point[], max = 0) {
  const first = points[0]?.dayIndex ?? 0,
    end = points.at(-1)?.dayIndex ?? 0;
  if (first === end) return [];
  const top = points.reduce((v, p) => Math.max(v, p.value), Math.max(1, max));
  return points.map((p) => ({
    ...p,
    x: 36 + (269 * (p.dayIndex - first)) / (end - first),
    y: 94 - (84 * p.value) / top,
  }));
}
export function languageMatrix(list: Pick<PeopleView, 'id' | 'intelligibility'>[]) {
  if (list.length < 2) return [];
  return list.map((p) =>
    list.map((q) => {
      const number = p.intelligibility.find((c) => c.peopleId === q.id)?.value;
      return p.id === q.id || number == null ? '–' : percent(number);
    }),
  );
}
export function ledgerDays<T extends { tick: number }>(rows: T[]) {
  const grouped = new Map<number, T[]>();
  for (const row of rows) {
    const day = calendarAt(row.tick).dayIndex;
    const list = grouped.get(day) ?? [];
    list.push(row);
    grouped.set(day, list);
  }
  return grouped;
}
