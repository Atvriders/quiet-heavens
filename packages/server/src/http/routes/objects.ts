import type { FastifyInstance } from 'fastify';
import { requireSession } from '../security.js';

/** C-API: GET /worlds/:id/objects/:kind/:oid/facts — what is hidden in a thing. */
export async function registerObjectRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string; kind: string; oid: string } }>(
    '/api/worlds/:id/objects/:kind/:oid/facts',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      const kind = req.params.kind;
      if (!['node', 'structure', 'artifact', 'tile'].includes(kind)) {
        return reply.status(400).send({ error: 'bad_kind', message: 'kind must be node, structure, artifact or tile.' });
      }
      const facts = runner.sim.state.facts;
      if (kind === 'tile') {
        const [sx, sy] = req.params.oid.split(',');
        const x = Number(sx);
        const y = Number(sy);
        return facts.filter((f) => f.object.kind === 'tile' && f.object.x === x && f.object.y === y);
      }
      const id = Number(req.params.oid);
      return facts.filter((f) => f.object.kind === kind && f.object.id === id);
    },
  );
}
