import type { FastifyInstance } from 'fastify';
import { buildInfo } from '../buildInfo.js';

export const SERVER_NAME = 'quiet-heavens';

export interface HealthDeps {
  features: string[];
  startedAtMs: number;
}

export function registerHealth(app: FastifyInstance, deps: HealthDeps): void {
  app.get('/api/health', async () => {
    const info = buildInfo();
    return {
      ok: true,
      name: SERVER_NAME,
      version: info.version,
      gitSha: info.gitSha,
      uptimeS: Math.max(0, Math.floor((Date.now() - deps.startedAtMs) / 1000)),
      features: [...deps.features],
    };
  });
}
