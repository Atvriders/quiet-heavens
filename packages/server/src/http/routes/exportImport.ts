import type { FastifyInstance } from 'fastify';
import { requireOrigin } from '../../auth/origin.js';
import { buildWorldFile, encodeWorldFile, exportFileName } from '../../export/export.js';
import { WorldFileError } from '../../export/import.js';
import { redactSecretsForApp, requireSession } from '../security.js';

const IMPORT_BODY_LIMIT = 64 * 1024 * 1024;

/** C-API: GET /worlds/:id/export and POST /worlds/import. */
export async function registerExportRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;
  const store = app.qhStore;

  // A world file is gzipped JSON, not JSON: hand the import route the raw bytes.
  const rawParser = (
    _req: unknown,
    body: Buffer,
    done: (err: Error | null, body?: Buffer) => void,
  ): void => done(null, body);
  app.addContentTypeParser('application/gzip', { parseAs: 'buffer' }, rawParser);
  app.addContentTypeParser('application/x-gzip', { parseAs: 'buffer' }, rawParser);
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, rawParser);
  app.addContentTypeParser('application/x-qhworld', { parseAs: 'buffer' }, rawParser);

  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/export',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      const payload = buildWorldFile(deps.db, req.params.id);
      if (!payload) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return reply
        .header('content-type', 'application/gzip')
        .header('content-disposition', `attachment; filename="${exportFileName(runner.summary().name)}"`)
        .send(encodeWorldFile(payload));
    },
  );

  app.post(
    '/api/worlds/import',
    {
      preHandler: [
        requireSession(deps),
        requireOrigin(() => ({ allowedOrigins: store.get().network.allowedOrigins })),
      ],
      bodyLimit: IMPORT_BODY_LIMIT,
    },
    async (req, reply) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        return reply
          .status(400)
          .send({ error: 'bad_world_file', message: 'Send a gzipped .qhworld.json.gz file.' });
      }
      try {
        const runner = registry.importWorld(new Uint8Array(body));
        return reply.status(201).send(runner.summary());
      } catch (err) {
        if (err instanceof WorldFileError) {
          return reply.status(400).send({ error: 'bad_world_file', message: redactSecretsForApp(app, err.message) });
        }
        throw err;
      }
    },
  );
}
