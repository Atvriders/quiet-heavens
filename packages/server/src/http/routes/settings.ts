import type { FastifyInstance } from 'fastify';
import type { SettingsInput } from '@qh/contracts';
import { requireOrigin } from '../../auth/origin.js';
import { redactSecretsForApp, requireSession } from '../security.js';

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
      const body = (req.body ?? {}) as { tier?: 'fast' | 'smart' | 'bulk' };
      const settings = store.get();
      const tier = body.tier === 'smart' ? 'smart' : body.tier === 'bulk' ? 'bulk' : 'fast';
      const route = settings.ai.routes[tier];
      if (route.provider === 'eco') {
        return { ok: true, model: 'eco', latencyMs: 0 };
      }
      if (!app.qhMind) {
        return reply.status(503).send({ error: 'unavailable', message: 'AI service not ready.' });
      }
      const result = await app.qhMind.testProvider(tier);
      if (!result.ok) {
        return reply
          .status(502)
          .send({ error: 'provider_error', message: redactSecretsForApp(app, result.error ?? 'failed') });
      }
      return result;
    },
  );
}
