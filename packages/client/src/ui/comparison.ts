import type { Point } from './panels.js';

/** An absent person or a skipped year has no reading, even if the other line has one. */
export function alignDays(first: Point[], second: Point[]) {
  const series = [first, second].map((list) => new Map(list.map((p) => [p.dayIndex, p.value])));
  const dates = [...new Set(series.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b);
  const span = (dates.at(-1) ?? 0) - (dates[0] ?? 0);
  return dates.map((day) => ({
    day,
    x: 36 + (269 * (day - dates[0]!)) / (span || 1),
    values: series.map((m) => m.get(day)),
  }));
}
