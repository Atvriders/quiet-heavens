import type { FastifyInstance } from 'fastify';
import type { LedgerEntry } from '@qh/contracts';
import { signMoveSummary } from '@qh/sim';
import { requireSession } from '../security.js';

interface LedgerRow {
  seq: number;
  tick: number;
  kind: string;
  summary: string;
  details_json: string;
}

/** C-API: GET /worlds/:id/ledger — every act of the Creator, newest first. */
export async function registerLedgerRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string }; Querystring: { before?: string; limit?: string } }>(
    '/api/worlds/:id/ledger',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      const before = req.query.before !== undefined ? Number(req.query.before) : null;
      const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 50;
      const limit = Math.max(1, Math.min(200, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50));
      const rows = (
        before !== null && Number.isFinite(before)
          ? deps.db
              .prepare('SELECT * FROM ledger WHERE world_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?')
              .all(req.params.id, before, limit)
          : deps.db
              .prepare('SELECT * FROM ledger WHERE world_id = ? ORDER BY seq DESC LIMIT ?')
              .all(req.params.id, limit)
      ) as unknown as LedgerRow[];
      return rows.map((row): LedgerEntry => {
        const details = JSON.parse(row.details_json) as Record<string, unknown>;
        const summary = row.kind === 'sign.moved' && row.summary.startsWith('a sign moved: (')
          ? signMoveSummary(details)
          : row.summary;
        return { seq: row.seq, tick: row.tick, kind: row.kind, summary, details };
      });
    },
  );
}
