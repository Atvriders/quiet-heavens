import type { FastifyInstance } from 'fastify';
import type { AiStatus } from '@qh/contracts';
import { requireSession } from '../security.js';

/** C-API GET /status. Worlds are added in P1; AI status is a truthful stub until P3. */
export async function registerStatusRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const store = app.qhStore;

  app.get('/api/status', { preHandler: requireSession(deps) }, async () => {
    const s = store.get();
    if (app.qhMind) return { worlds: [], ai: app.qhMind.status() };
    const eco = Object.values(s.ai.routes).every((r) => r.provider === 'eco');
    const ai: AiStatus = {
      preset: s.ai.preset,
      routes: {
        smart: { provider: s.ai.routes.smart.provider, model: s.ai.routes.smart.model, status: 'ok' },
        fast: { provider: s.ai.routes.fast.provider, model: s.ai.routes.fast.model, status: 'ok' },
        bulk: { provider: s.ai.routes.bulk.provider, model: s.ai.routes.bulk.model, status: 'ok' },
      },
      mode: eco ? 'eco' : 'normal',
      queueDepth: 0,
      inFlight: 0,
      spentTodayUsd: 0,
      capUsd: s.ai.budget.dailyCapUsd,
      rpm: 0,
      cacheHitRate: 0,
      lastError: null,
    };
    return { worlds: [], ai };
  });
}
