import type { FastifyInstance } from 'fastify';
import { parseRecord, verifyPassphrase } from '../../auth/passphrase.js';
import { clientIp } from '../../auth/ip.js';
import { requireOrigin } from '../../auth/origin.js';
import { createSession, deleteSession, SESSION_COOKIE, SESSION_TTL_MS } from '../../auth/sessions.js';
import { requireSession } from '../security.js';

export interface LoginBody {
  passphrase?: string;
}

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const store = app.qhStore;

  app.post(
    '/api/auth/login',
    { preHandler: requireOrigin(() => ({ allowedOrigins: store.get().network.allowedOrigins })) },
    async (req, reply) => {
      const settings = store.get();
      const ip = clientIp(req, settings);
      if (app.qhLoginLimiter.isBlocked(ip)) {
        return reply.status(429).send({ error: 'rate_limited', message: 'Too many attempts. Wait ten minutes.' });
      }
      const record = store.authRecord();
      if (!record) return reply.status(409).send({ error: 'not_setup', message: 'Finish setup first.' });
      const body = (req.body ?? {}) as LoginBody;
      const ok = typeof body.passphrase === 'string' && verifyPassphrase(body.passphrase, parseRecord(record));
      if (!ok) {
        app.qhLoginLimiter.recordFailure(ip);
        return reply.status(401).send({ error: 'bad_passphrase', message: 'That is not the passphrase.' });
      }
      app.qhLoginLimiter.reset(ip);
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

  app.post('/api/auth/logout', { preHandler: requireSession(deps) }, async (req, reply) => {
    const value = req.cookies?.[SESSION_COOKIE];
    if (value) deleteSession(deps.db, value);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send();
  });
}
