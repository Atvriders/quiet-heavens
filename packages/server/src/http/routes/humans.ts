import type { FastifyInstance, FastifyReply } from 'fastify';
import type { HumanCreateInput } from '@qh/contracts';
import { requireSession } from '../security.js';
import { SimError, createMindRequest } from '@qh/sim';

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

    // Test-only: make one person pray right now, so the inbox can be proven.
    app.post<{ Params: { id: string; hid: string } }>(
      '/api/test/worlds/:id/pray/:hid',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const human = runner.sim.state.humans.find((h) => h.id === Number(req.params.hid) && h.alive);
        if (!human) return notFound(reply);
        const req2 = createMindRequest(runner.sim.state, 'PLAN', [human], {}, { priority: 0 });
        const events = runner.sim.applyMindResult({
          requestId: req2.id,
          worldId: runner.id,
          kind: 'PLAN',
          ok: true,
          source: 'template',
          output: {
            thought: 'The sky is shut.',
            intentions: [{ action: 'GATHER_WOOD', target: null, when: 'morning', why: 'the fire is low' }],
            prayer: 'Please, if you are there, send rain.',
            prayerTo: 'the voice',
            idea: null,
            coin: [],
            tags: {
              mentionsCreator: true,
              stanceToCreator: 0.6,
              thinksOfCreator: true,
              signature: 'none',
              emotions: ['hope'],
            },
          },
          memoriesWritten: [],
        });
        runner.recordEvents(events);
        return reply.status(204).send();
      },
    );

    // Test-only: force a drought for the next 40 days (C-WEATHER).
    app.post<{ Params: { id: string } }>(
      '/api/test/worlds/:id/drought',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const day = Math.floor(runner.sim.state.tick / 144);
        runner.sim.state.forcedRegime = { regime: 'drought', untilDay: day + 40 };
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
