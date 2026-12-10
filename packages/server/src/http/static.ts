import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Serves the built client with an SPA fallback for non-/api paths. */
export async function registerStatic(app: FastifyInstance): Promise<void> {
  const dist = fileURLToPath(new URL('../../../client/dist', import.meta.url));
  if (!existsSync(dist)) {
    app.log?.warn?.(`client dist not found at ${dist}; run npm run build -w @qh/client`);
    return;
  }
  await app.register(fastifyStatic, { root: dist, prefix: '/', wildcard: false });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api') || req.url.startsWith('/ws')) {
      return reply.status(404).send({ error: 'not_found', message: 'No such route.' });
    }
    return reply.type('text/html').sendFile('index.html');
  });
}
