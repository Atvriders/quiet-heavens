import type { FastifyInstance } from 'fastify';
import { requireSession } from '../security.js';

/** C-API: GET /worlds/:id/peoples — peoples, populations, faith, settlements and intelligibility (P5.8). */
export async function registerPeopleRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/peoples',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.peoples();
    },
  );

  // ext: r5 C-RELIGION — deity names, identities, stores, followers and leaders.
  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/deities',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.deities();
    },
  );

  // ext: r5 C-HISTORY — evidence-backed significant events, newest first.
  app.get<{
    Params: { id: string };
    Querystring: { from?: string; to?: string; peopleId?: string; humanId?: string; limit?: string; beforeId?: string };
  }>('/api/worlds/:id/history', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
    const from = req.query.from !== undefined ? Number(req.query.from) : -Infinity;
    const to = req.query.to !== undefined ? Number(req.query.to) : Infinity;
    const peopleId = req.query.peopleId !== undefined ? Number(req.query.peopleId) : null;
    const humanId = req.query.humanId !== undefined ? Number(req.query.humanId) : null;
    const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 100;
    const limit = Math.max(1, Math.min(1000, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 100));
    const beforeId = Number(req.query.beforeId);
    const events = runner.sim.views.history().filter((e) => {
      if (Number.isFinite(beforeId) && e.id >= beforeId) return false;
      if (Number.isFinite(from) && e.tick < from) return false;
      if (Number.isFinite(to) && e.tick > to) return false;
      if (peopleId !== null && Number.isFinite(peopleId) && !e.peopleIds.includes(peopleId)) return false;
      if (humanId !== null && Number.isFinite(humanId) && !e.humanIds.includes(humanId) && !e.witnessIds.includes(humanId)) return false;
      return true;
    });
    return events.reverse().slice(0, limit);
  });
}
