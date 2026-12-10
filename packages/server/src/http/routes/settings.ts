import type { FastifyInstance } from 'fastify';
import type { SettingsInput } from '@qh/contracts';
import { requireOrigin } from '../../auth/origin.js';
import { requireSession } from '../security.js';

export async function registerSettingsRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const store = app.qhStore;

  app.get('/api/settings', { preHandler: requireSession(deps) }, async () => store.view());

  app.put(
    '/api/settings',
    {
      preHandler: [
        requireSession(deps),
        requireOrigin(() => ({ allowedOrigins: store.get().network.allowedOrigins })),
      ],
    },
    async (req) => {
      store.put((req.body ?? {}) as SettingsInput);
      return store.view();
    },
  );

  app.post(
    '/api/settings/test-provider',
    {
      preHandler: [
        requireSession(deps),
        requireOrigin(() => ({ allowedOrigins: store.get().network.allowedOrigins })),
      ],
    },
    async (req, reply) => {
      const body = (req.body ?? {}) as { tier?: 'fast' | 'smart' };
      const settings = store.get();
      const tier = body.tier === 'smart' ? 'smart' : 'fast';
      const route = settings.ai.routes[tier];
      if (route.provider === 'eco') {
        return { ok: true, model: 'eco', latencyMs: 0 };
      }
      return reply.status(501).send({ error: 'not_implemented_until_P3', message: 'Live providers arrive in P3.' });
    },
  );
}
