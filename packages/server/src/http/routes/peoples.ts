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
}
