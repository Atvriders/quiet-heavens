import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { getSession, SESSION_COOKIE } from '../auth/sessions.js';
import type { AppDeps } from './app.js';

export const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss:; font-src 'self'; frame-ancestors 'none'; base-uri 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
} as const;

export function installSecurityHeaders(app: FastifyInstance): void {
  app.addHook('onSend', async (_req, reply, payload) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    return payload;
  });
}

/** Reads the session cookie and returns the session, or null. */
export function sessionFromRequest(deps: AppDeps, req: FastifyRequest): { id: string } | null {
  const value = req.cookies?.[SESSION_COOKIE];
  if (!value) return null;
  return getSession(deps.db, value, deps.now ? deps.now() : Date.now());
}

/** PreHandler: 401 unless a live session cookie is present. */
export function requireSession(deps: AppDeps) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const session = sessionFromRequest(deps, req);
    if (!session) reply.status(401).send({ error: 'unauthorized', message: 'Sign in first.' });
  };
}
