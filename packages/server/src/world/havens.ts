import type { FastifyInstance, FastifyReply } from 'fastify';
import type { HavenLink, WorldConfig } from '@qh/contracts';
import {
  createHavenSim,
  havenEligible,
  isDeadFollowerOf,
  isDeadMessenger,
} from '@qh/sim';
import type { Db } from '../db/db.js';
import { requireSession } from '../http/security.js';
import { newWorldId } from './ids.js';

const MAX_COMPANIONS = 12;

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

/** Every haven granted from a parent world (persisted in the haven config). */
export function havenLinksForParent(db: Db, parentWorldId: string): HavenLink[] {
  const rows = db
    .prepare('SELECT config_json FROM worlds WHERE deleted = 0 ORDER BY created_at, id')
    .all() as Array<{ config_json: string }>;
  const out: HavenLink[] = [];
  for (const row of rows) {
    let config: WorldConfig;
    try {
      config = JSON.parse(row.config_json) as WorldConfig;
    } catch {
      continue;
    }
    if (config.kind !== 'haven') continue;
    const link = config.havenLink;
    if (link && link.parentWorldId === parentWorldId) out.push(link);
  }
  return out;
}

/** The haven link for one dead person, if one was granted. */
export function havenLinkForHuman(db: Db, parentWorldId: string, humanId: number): HavenLink | null {
  return havenLinksForParent(db, parentWorldId).find((l) => l.humanIds.includes(humanId)) ?? null;
}

function copyTopMemories(
  db: Db,
  parentWorldId: string,
  havenWorldId: string,
  humanIds: number[],
): void {
  const select = db.prepare(
    `SELECT * FROM memories WHERE world_id = ? AND human_id = ?
     ORDER BY importance DESC, tick DESC, id DESC LIMIT 20`,
  );
  const insert = db.prepare(
    `INSERT INTO memories (world_id, id, human_id, tick, kind, text, importance, people_json, tags_json, core)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  let nextId = 1;
  db.tx(() => {
    for (const humanId of humanIds) {
      const rows = select.all(parentWorldId, humanId) as unknown as MemoryRow[];
      // Keep a readable chronological order inside the haven.
      rows.sort((a, b) => a.tick - b.tick || a.id - b.id);
      for (const row of rows) {
        let people: number[] = [];
        try {
          people = (JSON.parse(row.people_json) as number[]).filter((id) => humanIds.includes(id));
        } catch {
          people = [];
        }
        insert.run(
          havenWorldId,
          nextId++,
          humanId,
          row.tick,
          row.kind,
          row.text,
          row.importance,
          JSON.stringify(people),
          row.tags_json,
        );
      }
    }
  });
}

export async function registerHavenRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/havens',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const parentId = req.params.id;
      const parent = registry.get(parentId);
      if (!parent) return notFound(reply);
      const state = parent.sim.state;

      // A haven can't grant havens.
      if (state.config.kind === 'haven') {
        return reply.status(409).send({
          error: 'haven_cannot_grant',
          message: 'A haven cannot grant havens.',
        });
      }

      const body = (req.body ?? {}) as { humanIds?: unknown };
      if (!Array.isArray(body.humanIds) || body.humanIds.length === 0) {
        return reply.status(400).send({ error: 'invalid_input', message: 'humanIds must be a non-empty array.' });
      }
      const humanIds: number[] = [];
      for (const raw of body.humanIds) {
        const id = Number(raw);
        if (!Number.isInteger(id) || id <= 0) {
          return reply.status(400).send({ error: 'invalid_input', message: 'humanIds must be whole numbers.' });
        }
        if (humanIds.includes(id)) {
          return reply.status(400).send({ error: 'invalid_input', message: 'humanIds must not repeat.' });
        }
        humanIds.push(id);
      }
      if (humanIds.length > MAX_COMPANIONS + 1) {
        return reply.status(400).send({
          error: 'invalid_input',
          message: `A haven may hold at most ${MAX_COMPANIONS + 1} people.`,
        });
      }

      // The focal dead person must be a dead messenger; everyone else a dead
      // follower of that messenger's age.
      const messengers = humanIds.filter((id) => isDeadMessenger(state, id));
      if (messengers.length !== 1) {
        return reply.status(409).send({
          error: 'not_eligible',
          message: 'Only a dead messenger can receive a haven.',
        });
      }
      const messengerId = messengers[0]!;
      for (const id of humanIds) {
        if (id === messengerId) continue;
        if (!isDeadFollowerOf(state, id, messengerId)) {
          return reply.status(409).send({
            error: 'not_eligible',
            message: 'Only that messenger\u2019s dead followers may join the haven.',
          });
        }
      }

      // Each messenger has at most one haven, and each person is in at most one.
      const existing = havenLinksForParent(deps.db, parentId);
      if (existing.some((l) => l.humanIds.includes(messengerId))) {
        return reply.status(409).send({
          error: 'haven_exists',
          message: 'That messenger already has a haven.',
        });
      }
      if (humanIds.some((id) => existing.some((l) => l.humanIds.includes(id)))) {
        return reply.status(409).send({
          error: 'already_in_haven',
          message: 'One of these people is already in a haven.',
        });
      }

      const havenWorldId = newWorldId();
      const { sim, config } = createHavenSim({
        worldId: havenWorldId,
        parentWorldId: parentId,
        parentConfig: state.config,
        parentState: state,
        humanIds,
      });
      registry.adopt(havenWorldId, config, sim);
      copyTopMemories(deps.db, parentId, havenWorldId, humanIds);

      // The Ledger records the grant; the original world's sim is untouched.
      const principal = state.humans.find((h) => h.id === messengerId);
      const seq = (
        deps.db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM ledger WHERE world_id = ?').get(parentId) as {
          seq: number;
        }
      ).seq;
      deps.db
        .prepare('INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          parentId,
          seq,
          parent.sim.tick,
          'haven.granted',
          `Haven of ${principal?.name ?? 'the dead'}`,
          JSON.stringify({ havenWorldId, humanIds }),
        );

      return reply.status(201).send({ havenWorldId });
    },
  );
}

/** For the human inspector: hasn't been granted yet and this dead person is eligible. */
export function canShowHavenButton(
  db: Db,
  parentWorldId: string,
  state: Parameters<typeof havenEligible>[0],
  humanId: number,
): boolean {
  if (havenLinkForHuman(db, parentWorldId, humanId)) return false;
  return havenEligible(state, humanId);
}
