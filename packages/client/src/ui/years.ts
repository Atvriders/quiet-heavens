import type { HumanView } from '@qh/contracts';
export interface Before {
  year: number;
  tick: number;
  people: Pick<HumanView, 'id' | 'name'>[];
}
export interface After {
  fromYear: number;
  toYear: number;
  population: number;
}
export function passing<C extends { tickTo: number }, A extends { tick: number }>(
  start: Before,
  end: After,
  living: { id: number }[],
  chronicle: C[],
  ledger: A[],
) {
  const ids = new Set(living.map((h) => h.id));
  const deaths = start.people.filter((h) => !ids.has(h.id));
  return {
    before: start.people.length,
    after: end.population,
    deaths,
    allGone: deaths.length > 0 && deaths.length === start.people.length,
    chapters: chronicle.filter((c) => c.tickTo > start.tick),
    acts: ledger.filter((a) => a.tick > start.tick),
  };
}
