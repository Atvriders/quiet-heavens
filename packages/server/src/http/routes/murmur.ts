import type { FastifyInstance } from 'fastify';
import { requireSession } from '../security.js';

/** C-API (P6.4): GET /worlds/:id/murmur — the Creator-only Murmur view. */
export async function registerMurmurRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/murmur',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.murmur();
    },
  );
}
