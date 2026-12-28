import {
  ACT_LABELS,
  TICKS_PER_DAY,
  calendarAt,
  type InterventionAct,
  type InterventionsView,
  type InterventionCount,
  type InterventionRow,
} from '@qh/contracts';

export function when(tick: number, now: number) {
  const days = calendarAt(now).dayIndex - calendarAt(tick).dayIndex;
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago';
}
export function headline(total: number, last: number | null, now: number) {
  if (!total) return 'You have not changed anything yet.';
  return (
    'You have changed this world ' +
    total +
    (total === 1 ? ' time.' : ' times.') +
    (last === null ? '' : ' The last time was ' + when(last, now) + '.')
  );
}
export const used = (items: InterventionCount[]) =>
  items.filter((a) => a.count > 0).sort((a, b) => b.count - a.count);
export const history = (rows: InterventionRow[], act: InterventionAct | null) =>
  rows.filter((r) => !act || r.act === act).sort((a, b) => b.seq - a.seq);
export function marks(rows: InterventionRow[]) {
  const days = new Map<number, string>();
  for (const r of rows) {
    const day = calendarAt(r.tick).dayIndex;
    const prior = days.get(day);
    days.set(day, (prior ? prior + ', ' : '') + ACT_LABELS[r.act]);
  }
  return days;
}
/** The simulation writes the faith down ten to twelve days later. Whoever skipped the years over it will never know. */
const STILL_COMES = 12 * TICKS_PER_DAY;
export function outcomes(r: InterventionRow, now = r.tick) {
  const details: string[] = [];
  if (r.witnesses !== null)
    details.push('seen by ' + r.witnesses + (r.witnesses === 1 ? ' person' : ' people'));
  const { prayersAnswered: p, promisesKept: k } = r;
  if (p) details.push(p === 1 ? 'answered a prayer' : 'answered ' + p + ' prayers');
  if (k) details.push(k === 1 ? 'kept a promise' : 'kept ' + k + ' promises');
  if (r.faithBefore !== null && r.faithAfter10d !== null)
    details.push(Math.round(r.faithBefore) + '% → ' + Math.round(r.faithAfter10d) + '% after ten days');
  else if (r.faithBefore !== null && now - r.tick < STILL_COMES) details.push('after ten days: not yet');
  return details;
}

/** The cursor is a ledger sequence, never a position in the filtered list. */
export async function readActs(
  page: (take: number, before?: number) => Promise<InterventionsView>,
  filter: InterventionAct | null,
  limit: number,
  active = () => true,
): Promise<InterventionsView> {
  const take = filter || limit > 50 ? 200 : 50;
  let part = await page(take);
  const { tally } = part;
  const rows: InterventionRow[] = [];
  for (;;) {
    for (const r of part.rows) if (!filter || filter === r.act) rows.push(r);
    const last = part.rows.at(-1);
    if (!last || !part.more || rows.length >= limit || !active()) {
      return { tally, rows: rows.slice(0, limit), more: rows.length > limit || (!!last && part.more) };
    }
    part = await page(take, last.seq);
  }
}
