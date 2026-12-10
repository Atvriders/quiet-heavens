import type { FastifyRequest } from 'fastify';
import type { Settings } from '@qh/contracts';

/** Client IP: the socket address, or the first X-Forwarded-For hop only behind a trusted proxy (O-FIRSTRUN §5). */
export function clientIp(req: FastifyRequest, settings: Settings): string {
  const socketIp = req.socket.remoteAddress ?? 'unknown';
  if (!settings.network.trustProxy) return socketIp;
  const trusted = settings.network.trustedProxies;
  const peer = socketIp.replace(/^::ffff:/, '');
  if (!trusted.includes(peer) && !trusted.includes(socketIp)) return socketIp;
  const header = req.headers['x-forwarded-for'];
  const first = Array.isArray(header) ? header[0] : header;
  if (!first) return socketIp;
  return first.split(',')[0]!.trim();
}
