import type { FastifyInstance } from 'fastify';
import { SimError, type MiracleKind } from '@qh/sim';
import type { AddressMode } from '@qh/contracts';
import { requireSession } from '../security.js';

const MIRACLES: MiracleKind[] = ['rain', 'calm', 'heal', 'bless_harvest'];

/** C-API: miracles, address mode and the messenger (C-MIRACLES, C-VOWS, C-MESSENGER). */
export async function registerCreatorActRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/miracles',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      if (runner.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const body = (req.body ?? {}) as { kind?: unknown; targetId?: unknown };
      const kind = body.kind as MiracleKind;
      if (!MIRACLES.includes(kind)) {
        return reply.status(400).send({ error: 'bad_kind', message: 'Unknown miracle.' });
      }
      const targetId = typeof body.targetId === 'number' ? body.targetId : null;
      try {
        const events = runner.sim.performMiracle(kind, targetId);
        runner.recordEvents(events);
        const row = deps.db
          .prepare('SELECT * FROM ledger WHERE world_id = ? ORDER BY seq DESC LIMIT 1')
          .get(runner.id) as Record<string, unknown>;
        return row;
      } catch (err) {
        if (err instanceof SimError) {
          const status = err.code === 'vow_no_wonders' ? 403 : 400;
          return reply.status(status).send({ error: err.code, message: 'You vowed: no wonders.' });
        }
        throw err;
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/address-mode',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      if (runner.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const mode = (req.body as { mode?: unknown } | null)?.mode;
      if (mode !== 'anyone' && mode !== 'messenger') {
        return reply.status(400).send({ error: 'bad_mode', message: 'mode must be anyone or messenger.' });
      }
      const events = runner.sim.setAddressMode(mode as AddressMode);
      runner.recordEvents(events);
      return runner.sim.views.age();
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/messenger',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      if (runner.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const humanId = (req.body as { humanId?: unknown } | null)?.humanId;
      if (typeof humanId !== 'number') {
        return reply.status(400).send({ error: 'invalid_input', message: 'humanId is required.' });
      }
      try {
        const events = runner.sim.chooseMessenger(humanId);
        runner.recordEvents(events);
        return runner.sim.views.age();
      } catch (err) {
        if (err instanceof SimError) {
          const message =
            err.code === 'messenger_already_chosen'
              ? 'This age already has a messenger; the choice cannot be undone.'
              : 'That person cannot be the messenger.';
          return reply.status(409).send({ error: err.code, message });
        }
        throw err;
      }
    },
  );
}
