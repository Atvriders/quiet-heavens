import type { FastifyInstance, FastifyReply } from 'fastify';
import { ThreadError } from '../../creator/threads.js';
import { requireSession } from '../security.js';

const STATUS: Record<string, number> = {
  not_found: 404,
  not_reachable: 409,
  invalid_input: 400,
};

function send(reply: FastifyReply, err: unknown) {
  if (err instanceof ThreadError) {
    return reply.status(STATUS[err.code] ?? 400).send({ error: err.code, message: err.message });
  }
  throw err;
}

/** C-API: threads and their messages. */
export async function registerThreadRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;
  const threads = () => {
    const service = app.qhThreads;
    if (!service) throw new Error('thread service is not wired');
    return service;
  };

  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/threads',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      if (!registry.get(req.params.id)) {
        return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      }
      return threads().list(req.params.id);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/threads',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      if (!registry.get(req.params.id)) {
        return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      }
      if (registry.get(req.params.id)?.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const body = (req.body ?? {}) as { humanIds?: unknown; murmur?: unknown };
      try {
        // smoke.mjs (the deployment rehearsal) reads 200 here.
        return threads().create(req.params.id, body);
      } catch (err) {
        return send(reply, err);
      }
    },
  );

  app.get<{ Params: { id: string; tid: string }; Querystring: { before?: string; limit?: string } }>(
    '/api/worlds/:id/threads/:tid/messages',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      if (!registry.get(req.params.id)) {
        return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      }
      const threadId = Number(req.params.tid);
      const before = req.query.before !== undefined ? Number(req.query.before) : null;
      const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 200;
      const limit = Math.max(1, Math.min(500, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 200));
      return threads().messages(req.params.id, threadId, before, limit);
    },
  );

  app.post<{ Params: { id: string; tid: string } }>(
    '/api/worlds/:id/threads/:tid/messages',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      if (!registry.get(req.params.id)) {
        return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      }
      if (registry.get(req.params.id)?.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const threadId = Number(req.params.tid);
      try {
        const message = threads().post(req.params.id, threadId, (req.body ?? {}) as Record<string, unknown>);
        // C-TALK: a world nobody has started yet has to wake up to answer.
        registry.get(req.params.id)?.start();
        return message;
      } catch (err) {
        return send(reply, err);
      }
    },
  );
}
