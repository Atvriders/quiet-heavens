import type { FastifyInstance } from 'fastify';
import { requireSession } from '../security.js';

interface StatsRow {
  day_index: number;
  faith: number;
  awareness: number;
  population: number;
}

/** C-API: GET /worlds/:id/stats/series?metric=faith|awareness|population&scope=… */
export async function registerStatsRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{
    Params: { id: string };
    Querystring: { metric?: string; scope?: string; from?: string; to?: string };
  }>('/api/worlds/:id/stats/series', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
    const metric = req.query.metric ?? 'faith';
    if (!['faith', 'awareness', 'population'].includes(metric)) {
      return reply.status(400).send({ error: 'bad_metric', message: 'metric must be faith, awareness or population.' });
    }
    const scope = req.query.scope ?? 'world';
    const from = req.query.from !== undefined ? Number(req.query.from) : -1;
    const to = req.query.to !== undefined ? Number(req.query.to) : Number.MAX_SAFE_INTEGER;
    const rows = deps.db
      .prepare(
        'SELECT day_index, faith, awareness, population FROM stats WHERE world_id = ? AND scope = ? AND day_index >= ? AND day_index <= ? ORDER BY day_index',
      )
      .all(req.params.id, scope, from, to) as unknown as StatsRow[];
    return rows.map((r) => ({ dayIndex: r.day_index, value: r[metric as 'faith' | 'awareness' | 'population'] }));
  });
}
