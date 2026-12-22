import type { FastifyInstance } from 'fastify';
import type { PrayerView } from '@qh/contracts';
import { requireSession } from '../security.js';

interface PrayerRow {
  id: number;
  human_id: number;
  tick: number;
  text: string;
  status: string;
  context_json: string;
}

/** C-API: the Creator's inbox. */
export async function registerPrayerRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string }; Querystring: { status?: string } }>(
    '/api/worlds/:id/prayers',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      const status = req.query.status ?? 'open';
      const rows = deps.db
        .prepare(
          status === 'all'
            ? 'SELECT * FROM prayers WHERE world_id = ? ORDER BY id DESC'
            : 'SELECT * FROM prayers WHERE world_id = ? AND status = ? ORDER BY id DESC',
        )
        .all(...(status === 'all' ? [req.params.id] : [req.params.id, status])) as unknown as PrayerRow[];
      return rows.map((row): PrayerView => {
        const h = runner.sim.state.humans.find((x) => x.id === row.human_id);
        return {
          id: row.id,
          humanId: row.human_id,
          humanName: h?.name ?? 'someone',
          tick: row.tick,
          text: row.text,
          status: row.status as PrayerView['status'],
          context: JSON.parse(row.context_json) as PrayerView['context'],
        };
      });
    },
  );

  app.post<{ Params: { id: string; pid: string } }>(
    '/api/worlds/:id/prayers/:pid/dismiss',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      const prayerId = Number(req.params.pid);
      const row = deps.db
        .prepare('SELECT id FROM prayers WHERE world_id = ? AND id = ?')
        .get(req.params.id, prayerId) as { id: number } | undefined;
      if (!row) return reply.status(404).send({ error: 'not_found', message: 'No such prayer.' });
      deps.db
        .prepare("UPDATE prayers SET status = 'dismissed' WHERE world_id = ? AND id = ?")
        .run(req.params.id, prayerId);
      runner.recordEvents(runner.sim.resolvePrayer(prayerId, 'dismissed'));
      return reply.status(204).send();
    },
  );
}
