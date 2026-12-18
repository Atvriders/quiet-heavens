import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { getSession, SESSION_COOKIE } from '../auth/sessions.js';
import { redact } from '../log.js';
import type { AppDeps } from './app.js';

const PAID_PROVIDERS = ['anthropic', 'deepseek', 'openai-compatible'] as const;

/** Redact both key-shaped tokens and the exact stored provider keys from text. */
export function redactSecretsForApp(app: FastifyInstance, text: string): string {
  let out = redact(text);
  try {
    const store = app.qhStore;
    if (store) {
      for (const provider of PAID_PROVIDERS) {
        const key = store.getKey(provider);
        if (key && key.length >= 4) out = out.split(key).join('[redacted]');
      }
    }
  } catch {
    /* an error path must never fail because scrubbing could not read the store */
  }
  return out;
}

export const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss:; font-src 'self'; frame-ancestors 'none'; base-uri 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
} as const;

export function installSecurityHeaders(app: FastifyInstance): void {
  app.addHook('onSend', async (_req, reply, payload) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    // P8.1: no error response body may carry a provider key.
    if (reply.statusCode >= 400 && typeof payload === 'string') {
      return redactSecretsForApp(app, payload);
    }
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
