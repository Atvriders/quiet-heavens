import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import type { Db } from '../db/db.js';
import type { Logger } from '../log.js';
import { nullLogger } from '../log.js';
import { SettingsStore } from '../settings/store.js';
import { createRateLimiter, type RateLimiter } from '../auth/rateLimit.js';
import { WorldRegistry } from '../world/registry.js';
import type { MindService } from '../ai/mindService.js';
import type { ThreadService } from '../creator/threads.js';
import { registerHealth } from './health.js';
import { installSecurityHeaders, redactSecretsForApp } from './security.js';

export interface AppDeps {
  db: Db;
  dataDir: string;
  features: string[];
  secretKey: Buffer;
  log?: Logger;
  /** injectable for tests; defaults to Date.now */
  now?: () => number;
  worlds?: WorldRegistry;
}

export function createApp(deps: AppDeps): FastifyInstance {
  const log = deps.log ?? nullLogger;
  const app = Fastify({ logger: false, trustProxy: false, bodyLimit: 8 * 1024 * 1024 });
  app.decorate('qhDeps', deps);
  app.decorate('qhStore', new SettingsStore(deps.db, deps.secretKey));
  app.decorate('qhLoginLimiter', createRateLimiter({ now: deps.now }));
  app.decorate('qhWorlds', deps.worlds ?? new WorldRegistry({ db: deps.db, now: deps.now ?? Date.now }));
  app.decorate('qhMind', null as MindService | null);
  app.decorate('qhThreads', null as ThreadService | null);
  installSecurityHeaders(app);
  app.register(cookie);
  registerHealth(app, { features: deps.features, startedAtMs: deps.now ? deps.now() : Date.now() });
  app.setErrorHandler((err: Error, _req, reply) => {
    const message = redactSecretsForApp(app, err.message);
    log.error('request failed', { error: message });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    reply.status(status).send({ error: 'internal', message });
  });
  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    qhDeps: AppDeps;
    qhStore: SettingsStore;
    qhLoginLimiter: RateLimiter;
    qhWorlds: WorldRegistry;
    qhMind: MindService | null;
    qhThreads: ThreadService | null;
  }
}
