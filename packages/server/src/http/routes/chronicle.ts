import type { FastifyInstance } from 'fastify';
import { calendarAt, type ChronicleEntry } from '@qh/contracts';
import { requireSession } from '../security.js';

interface ChronicleRow {
  id: number;
  tick_from: number;
  tick_to: number;
  scope: string;
  people_id: number | null;
  text: string;
  source: string;
}

/** C-API: GET /worlds/:id/chronicle — history entries, newest first, paged by `before` id. */
export async function registerChronicleRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string }; Querystring: { before?: string; limit?: string } }>(
    '/api/worlds/:id/chronicle',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      const before = req.query.before !== undefined ? Number(req.query.before) : null;
      const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 50;
      const limit = Math.max(1, Math.min(200, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50));
      const rows = (
        before !== null && Number.isFinite(before)
          ? deps.db
              .prepare('SELECT * FROM chronicle WHERE world_id = ? AND id < ? ORDER BY id DESC LIMIT ?')
              .all(req.params.id, before, limit)
          : deps.db
              .prepare('SELECT * FROM chronicle WHERE world_id = ? ORDER BY id DESC LIMIT ?')
              .all(req.params.id, limit)
      ) as unknown as ChronicleRow[];
      return rows.map((row): ChronicleEntry => {
        const nl = row.text.indexOf('\n');
        const title = nl >= 0 ? row.text.slice(0, nl) : `Years ${calendarAt(row.tick_from).year}–${calendarAt(row.tick_to).year}`;
        const text = nl >= 0 ? row.text.slice(nl + 1) : row.text;
        return {
          id: row.id,
          tickFrom: row.tick_from,
          tickTo: row.tick_to,
          scope: row.scope === 'people' ? 'people' : 'world',
          peopleId: row.people_id,
          fromYear: calendarAt(row.tick_from).year,
          toYear: calendarAt(row.tick_to).year,
          title,
          text,
          source: row.source === 'llm' ? 'llm' : 'template',
        };
      });
    },
  );
}
