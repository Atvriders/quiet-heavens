import type { FastifyInstance, FastifyReply } from 'fastify';
import { WORLD_SIZE_TILES, type SpeedIndex, type WorldConfig } from '@qh/contracts';
import { requireSession } from '../security.js';

function notFound(reply: FastifyReply) {
  return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
}

export async function registerWorldRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get('/api/worlds', { preHandler: requireSession(deps) }, async () => registry.list().map((r) => r.summary()));

  app.post('/api/worlds', { preHandler: requireSession(deps) }, async (req, reply) => {
    const body = (req.body ?? {}) as { config?: Partial<WorldConfig> };
    if (body.config?.size !== undefined && !Object.hasOwn(WORLD_SIZE_TILES, body.config.size)) {
      return reply.status(400).send({ error: 'invalid_input', message: 'The size of a world is S, M or L.' });
    }
    const runner = registry.create(body.config ?? {});
    return reply.status(201).send(runner.summary());
  });

  app.get<{ Params: { id: string } }>('/api/worlds/:id', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    return runner.summary();
  });

  // ext: r5 C-RELIABILITY — inspect a faulted world's persisted snapshot and events.
  app.get<{ Params: { id: string } }>('/api/worlds/:id/diagnostics', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    return runner.diagnostics();
  });

  // ext: r5 C-RELIABILITY — restore the latest valid snapshot and clear a world fault.
  app.post<{ Params: { id: string } }>('/api/worlds/:id/recover', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    if (runner.eraRunning) {
      return reply.status(409).send({ error: 'era_running', message: 'The world is running an era; recover after it stops.' });
    }
    if (!runner.recover()) {
      return reply.status(409).send({ error: 'recovery_failed', message: 'No valid snapshot is available for this world.' });
    }
    return runner.summary();
  });

  app.delete<{ Params: { id: string } }>('/api/worlds/:id', { preHandler: requireSession(deps) }, async (req, reply) => {
    if (!registry.delete(req.params.id)) return notFound(reply);
    return reply.status(204).send();
  });

  app.get<{ Params: { id: string } }>('/api/worlds/:id/map', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    return runner.sim.views.staticMap();
  });

  app.post<{ Params: { id: string } }>('/api/worlds/:id/control', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    const body = (req.body ?? {}) as { speed?: SpeedIndex; fastForwardYears?: number };
    if (body.fastForwardYears !== undefined) {
      const years = Number(body.fastForwardYears);
      if (!Number.isInteger(years) || years < 1 || years > 1000) {
        return reply.status(400).send({ error: 'invalid_input', message: 'fastForwardYears must be 1..1000.' });
      }
      // ext: r6 C-FLOOD §1: a time skip cannot play the days of a great water
      if (runner.sim.state.flood) return reply.status(409).send({ error: 'flood_running', message: 'The great water has been called. Let it pass first, or send it back.' });
      try {
        return await runner.runEra(years);
      } catch (err) {
        if (err instanceof Error && err.message === 'era_running') {
          return reply.status(409).send({ error: 'era_running', message: 'An era is already running.' });
        }
        if (err instanceof Error && err.message === 'world_faulted') {
          return reply.status(409).send({ error: 'world_faulted', message: 'This world is paused after a fault. Inspect diagnostics and recover it.' });
        }
        if (err instanceof Error && err.message === 'invalid_input') {
          return reply.status(400).send({ error: 'invalid_input', message: 'fastForwardYears must be 1..1000.' });
        }
        throw err;
      }
    }
    if (body.speed === undefined || ![0, 1, 2, 3, 4, 5].includes(body.speed)) {
      return reply.status(400).send({ error: 'bad_speed', message: 'speed must be 0..5' });
    }
    runner.setSpeed(body.speed);
    runner.start();
    return runner.summary();
  });

  app.get<{ Params: { id: string }; Querystring: { days?: string } }>(
    '/api/worlds/:id/forecast',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return notFound(reply);
      const days = Math.max(1, Math.min(240, Number.parseInt(req.query.days ?? '7', 10) || 7));
      return runner.sim.views.forecast(days);
    },
  );
}
