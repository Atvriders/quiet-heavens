import type { FastifyInstance, FastifyReply } from 'fastify';
import type { HumanCreateInput } from '@qh/contracts';
import { requireSession } from '../security.js';
import { SimError } from '@qh/sim';

function notFound(reply: FastifyReply) {
  return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
}

const STATUS: Record<string, number> = {
  invalid_input: 400,
  invalid_tile: 400,
  creation_window_closed: 409,
  not_found: 404,
};

export async function registerHumanRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string } }>('/api/worlds/:id/humans', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    return runner.sim.views.humans();
  });

  app.post<{ Params: { id: string } }>('/api/worlds/:id/humans', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    const body = (req.body ?? {}) as Partial<HumanCreateInput>;
    try {
      const result = runner.sim.createHuman({
        name: body.name ?? '',
        sex: body.sex ?? 'F',
        traits: body.traits,
        surprise: body.surprise,
        ageYears: body.ageYears,
        x: body.x ?? -1,
        y: body.y ?? -1,
      });
      runner.recordEvents(result.events);
      return reply.status(201).send({ humanId: result.humanId });
    } catch (err) {
      if (err instanceof SimError) {
        return reply.status(STATUS[err.code] ?? 400).send({ error: err.code, message: err.code.replace(/_/g, ' ') });
      }
      throw err;
    }
  });

  // Test-only: kill a person so the e2e suite can check auto-pause. Never in production.
  if (process.env.NODE_ENV === 'test') {
    app.post<{ Params: { id: string; hid: string } }>(
      '/api/test/worlds/:id/kill/:hid',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const human = runner.sim.state.humans.find((h) => h.id === Number(req.params.hid));
        if (!human) return notFound(reply);
        human.needs.health = 0;
        human.needs.hydration = 0;
        return reply.status(204).send();
      },
    );
  }

  app.get<{ Params: { id: string; hid: string } }>(
    '/api/worlds/:id/humans/:hid',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return notFound(reply);
      try {
        return runner.sim.views.human(Number(req.params.hid));
      } catch {
        return notFound(reply);
      }
    },
  );
}
