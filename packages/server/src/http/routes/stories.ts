import type { FastifyInstance } from 'fastify';
import { requireSession } from '../security.js';

/** C-API: GET /worlds/:id/stories — every story with its versions and fidelity (P5.8). */
export async function registerStoryRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/stories',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.stories();
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/pins',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.pins();
    },
  );
}
