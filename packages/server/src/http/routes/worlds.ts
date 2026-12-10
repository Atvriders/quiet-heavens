import type { FastifyInstance } from 'fastify';
import type { WorldSummary } from '@qh/contracts';
import { requireSession } from '../security.js';

/** GET /api/worlds. In P0 there are no worlds yet; P1 wires the sim in. */
export async function registerWorldRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  app.get('/api/worlds', { preHandler: requireSession(deps) }, async (): Promise<WorldSummary[]> => []);
}
