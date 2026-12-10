import type { FastifyReply, FastifyRequest } from 'fastify';

/** Allowed origins: the request's own origin, or entries in settings.network.allowedOrigins (C-API CSRF). */
export interface OriginPolicy {
  allowedOrigins: string[];
}

export function originAllowed(req: FastifyRequest, policy: OriginPolicy): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  if (policy.allowedOrigins.includes(origin)) return true;
  const host = req.headers.host;
  if (!host) return false;
  return origin === `http://${host}` || origin === `https://${host}`;
}

export function sendBadOrigin(reply: FastifyReply): void {
  reply.status(403).send({ error: 'bad_origin', message: 'Cross-origin request refused.' });
}

/** PreHandler for state-changing routes. */
export function requireOrigin(policy: () => OriginPolicy) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!originAllowed(req, policy())) sendBadOrigin(reply);
  };
}
