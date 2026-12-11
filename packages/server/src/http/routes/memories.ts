import type { FastifyInstance, FastifyReply } from 'fastify';
import type { MemoryItem, MemoryKind } from '@qh/contracts';
import { requireSession } from '../security.js';

interface MemoryRow {
  id: number;
  human_id: number;
  tick: number;
  kind: string;
  text: string;
  importance: number;
  people_json: string;
  tags_json: string;
  core: number;
}

function notFound(reply: FastifyReply) {
  return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
}

/** C-API: GET /worlds/:id/humans/:hid/memories?before=<id>&limit=50 */
export async function registerMemoryRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string; hid: string }; Querystring: { before?: string; limit?: string } }>(
    '/api/worlds/:id/humans/:hid/memories',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return notFound(reply);
      const humanId = Number(req.params.hid);
      if (!Number.isInteger(humanId)) return notFound(reply);
      const before = req.query.before !== undefined ? Number(req.query.before) : null;
      const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 50;
      const limit = Math.max(1, Math.min(100, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50));
      const db = deps.db;
      const rows = (
        before !== null && Number.isFinite(before)
          ? db
              .prepare(
                'SELECT * FROM memories WHERE world_id = ? AND human_id = ? AND id < ? ORDER BY id DESC LIMIT ?',
              )
              .all(runner.id, humanId, before, limit + 1)
          : db
              .prepare('SELECT * FROM memories WHERE world_id = ? AND human_id = ? ORDER BY id DESC LIMIT ?')
              .all(runner.id, humanId, limit + 1)
      ) as unknown as MemoryRow[];
      const page = rows.slice(0, limit).map(
        (row): MemoryItem => ({
          id: row.id,
          humanId: row.human_id,
          tick: row.tick,
          kind: row.kind as MemoryKind,
          text: row.text,
          importance: row.importance,
          people: JSON.parse(row.people_json) as number[],
          tags: JSON.parse(row.tags_json) as string[],
          core: row.core === 1,
        }),
      );
      const next = rows.length > limit ? page[page.length - 1]?.id ?? null : null;
      return { items: page, next };
    },
  );
}
