import type { FastifyInstance } from 'fastify';
import type { CovenantRule } from '@qh/contracts';
import { requireSession } from '../security.js';

/** C-API: GET /worlds/:id/covenant — the rules that hold in this world. */
export async function registerCovenantRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/covenant',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.state.rules as unknown as CovenantRule[];
    },
  );
}
