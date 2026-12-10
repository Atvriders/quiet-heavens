import type { FastifyInstance } from 'fastify';
import type { AiSettingsInput } from '@qh/contracts';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { hashPassphrase, MIN_PASSPHRASE_LENGTH, serializeRecord } from '../../auth/passphrase.js';
import { requireOrigin } from '../../auth/origin.js';
import { createSession, SESSION_COOKIE, SESSION_TTL_MS } from '../../auth/sessions.js';
import { setupCodePath } from '../../auth/setupCode.js';

function constantTimeEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) {
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export interface SetupBody {
  setupCode?: string;
  passphrase?: string;
  ai?: AiSettingsInput;
}

export async function registerSetupRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const store = app.qhStore;

  app.get('/api/setup/state', async () => ({ needsSetup: store.authRecord() === null }));

  app.post(
    '/api/setup',
    { preHandler: requireOrigin(() => ({ allowedOrigins: store.get().network.allowedOrigins })) },
    async (req, reply) => {
      const body = (req.body ?? {}) as SetupBody;
      if (store.authRecord() !== null) {
        return reply.status(409).send({ error: 'already_setup', message: 'Setup is already complete.' });
      }
      const path = setupCodePath(deps.dataDir);
      const expected = existsSync(path) ? readFileSync(path, 'utf8').trim() : '';
      if (!expected || !body.setupCode || !constantTimeEquals(String(body.setupCode).trim().toUpperCase(), expected)) {
        return reply.status(403).send({ error: 'bad_setup_code', message: 'That setup code is not right.' });
      }
      if (!body.passphrase || body.passphrase.length < MIN_PASSPHRASE_LENGTH) {
        return reply
          .status(400)
          .send({ error: 'weak_passphrase', message: `Use at least ${MIN_PASSPHRASE_LENGTH} characters.` });
      }
      store.setAuthRecord(serializeRecord(hashPassphrase(body.passphrase)));
      if (body.ai) store.applyAiInput(body.ai);
      if (existsSync(path)) rmSync(path);
      const { cookieValue } = createSession(deps.db, deps.now ? deps.now() : Date.now());
      reply.setCookie(SESSION_COOKIE, cookieValue, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: Math.floor(SESSION_TTL_MS / 1000),
        secure: req.protocol === 'https',
      });
      return reply.status(204).send();
    },
  );
}
