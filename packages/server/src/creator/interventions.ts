import { INTERVENTION_ACTS, type InterventionAct, type InterventionRow, type InterventionsView } from '@qh/contracts';
import type { Sim } from '@qh/sim';

type Db = { prepare(sql: string): { get(...args: unknown[]): unknown; all(...args: unknown[]): unknown[] } };
type Tally = NonNullable<Sim['state']['interventionTally']>;
interface CountedRow { seq: number; tick: number; details_json: string; before: string | null }

/** `before`: the wonder that was written right before it; rows from before version 2.1 name their kind only there. */
const COUNTED = `SELECT l.seq, l.tick, l.details_json,
  (SELECT m.details_json FROM ledger m WHERE m.world_id = l.world_id AND m.kind = 'miracle' AND m.seq = l.seq - 1) AS before
  FROM ledger l WHERE l.world_id = ? AND l.kind = 'intervention.counted'`;

function actOf(row: CountedRow): InterventionAct | null {
  const { act, kind } = JSON.parse(row.details_json) as { act?: string; kind?: string };
  const name = act ?? (kind === 'miracle' ? (row.before ? (JSON.parse(row.before) as { kind?: string }).kind : undefined) : kind);
  return (INTERVENTION_ACTS as readonly string[]).includes(name ?? '') ? (name as InterventionAct) : null;
}

/** ext: r6 C-COUNTER §4: a world whose counter doesn't know kinds yet is counted once, from the Ledger. */
export function recountInterventions(db: Db, worldId: string, sim: Sim): void {
  const { state } = sim;
  if (state.interventionTally !== undefined || !state.interventions) return;
  const tally: Tally = {};
  let left = state.interventions;
  for (const row of db.prepare(`${COUNTED} AND l.tick <= ? ORDER BY l.seq`).all(worldId, state.tick) as CountedRow[]) {
    const act = actOf(row);
    if (!act || left-- <= 0) continue;
    const t = (tally[act] ??= { count: 0, firstTick: row.tick, lastTick: row.tick });
    t.count += 1;
    t.lastTick = row.tick;
  }
  state.interventionTally = tally;
}

/** ext: r6 C-COUNTER §3 */
export function interventionsView(db: Db, worldId: string, sim: Sim, before: number | null, limit: number): InterventionsView {
  const { tally, acts } = sim.views.interventions();
  const known = new Map<string, typeof acts>();
  for (const a of acts) known.set(`${a.tick}:${a.act}`, [...(known.get(`${a.tick}:${a.act}`) ?? []), a]);
  const found = db.prepare(`${COUNTED} AND l.seq < ? ORDER BY l.seq DESC LIMIT ?`).all(worldId, before ?? Number.MAX_SAFE_INTEGER, limit + 1) as CountedRow[];
  const rows = found.slice(0, limit).flatMap((row): InterventionRow[] => {
    const act = actOf(row);
    if (!act) return [];
    const a = known.get(`${row.tick}:${act}`)?.shift();
    if (a) return [{ seq: row.seq, ...a }];
    const was = row.before ? (JSON.parse(row.before) as { targetId?: number | null }) : {};
    const h = sim.state.humans.find((o) => o.id === was.targetId);
    return [{ seq: row.seq, tick: row.tick, act, summary: sim.views.actSummary({ act, targetId: h?.id ?? null, x: null, y: null }), target: h ? { id: h.id, name: h.name, alive: h.alive } : null, place: null, witnesses: null, prayersAnswered: 0, promisesKept: 0, faithBefore: null, faithAfter10d: null }];
  });
  return { tally, rows, more: found.length > limit };
}
