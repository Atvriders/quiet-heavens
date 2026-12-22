import type { FastifyInstance } from 'fastify';
import { SimError, type MiracleKind, type SignTargetKind } from '@qh/sim';
import type { AddressMode } from '@qh/contracts';
import { requireSession } from '../security.js';

const MIRACLES: MiracleKind[] = ['rain', 'calm', 'heal', 'bless_harvest'];

/** C-API: miracles, address mode and the messenger (C-MIRACLES, C-INTERVENTIONS, C-MESSENGER). */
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
        // C-INTERVENTIONS: the miracle and its intervention.counted row are
        // adjacent; the route returns the act itself.
        const row = deps.db
          .prepare(
            "SELECT * FROM ledger WHERE world_id = ? AND kind = 'miracle' ORDER BY seq DESC LIMIT 1",
          )
          .get(runner.id) as Record<string, unknown>;
        return row;
      } catch (err) {
        if (err instanceof SimError) {
          if (err.code === 'vow_no_wonders') {
            return reply.status(403).send({ error: err.code, message: 'You vowed: no wonders.' });
          }
          if (err.code === 'vow_world_not_people') {
            return reply.status(409).send({ error: err.code, message: 'You vowed: world, not people.' });
          }
          return reply.status(400).send({ error: err.code, message: 'That wonder could not be done.' });
        }
        throw err;
      }
    },
  );

  // ext: r3 C-SIGNS — the movable objects and moving one of them.
  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/signs',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.signs();
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/signs',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      if (runner.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const body = (req.body ?? {}) as {
        objectId?: unknown;
        x?: unknown;
        y?: unknown;
        kind?: unknown;
      };
      if (
        typeof body.objectId !== 'number' ||
        !Number.isInteger(body.objectId) ||
        typeof body.x !== 'number' ||
        typeof body.y !== 'number'
      ) {
        return reply
          .status(400)
          .send({ error: 'invalid_input', message: 'objectId, x and y are required numbers.' });
      }
      const KINDS: SignTargetKind[] = ['artifact', 'node', 'relic', 'human'];
      if (
        body.kind !== undefined &&
        (typeof body.kind !== 'string' || !KINDS.includes(body.kind as SignTargetKind))
      ) {
        return reply
          .status(400)
          .send({ error: 'bad_kind', message: 'kind must be artifact, node, relic or human.' });
      }
      try {
        const events = runner.sim.moveSign(
          body.objectId,
          body.x,
          body.y,
          body.kind as SignTargetKind | undefined,
        );
        runner.recordEvents(events);
        return reply.status(201).send({
          kind: 'sign.moved',
          objectId: body.objectId,
          x: body.x,
          y: body.y,
          interventions: runner.sim.state.interventions,
        });
      } catch (err) {
        if (err instanceof SimError) {
          const status =
            err.code === 'vow_no_wonders'
              ? 403
              : err.code === 'sign_bad_destination'
                ? 400
                : err.code === 'sign_not_object'
                  ? 404
                  : err.code === 'sign_no_history' ||
                      err.code === 'sign_carried' ||
                      err.code === 'sign_living'
                    ? 409
                    : 400;
          const message =
            err.code === 'vow_no_wonders'
              ? 'You vowed: no wonders.'
              : err.code === 'sign_bad_destination'
                ? 'Choose a tile on land or in the shallows.'
                : err.code === 'sign_carried'
                  ? 'That thing is being carried and cannot be moved.'
                  : err.code === 'sign_living'
                    ? 'A living person cannot be moved.'
                    : err.code === 'sign_no_history'
                      ? 'That thing has no history to move.'
                      : err.code === 'sign_not_object'
                        ? 'No such thing can be moved.'
                        : 'That sign could not be moved.';
          return reply.status(status).send({ error: err.code, message });
        }
        throw err;
      }
    },
  );

  // ext: r3 C-HERALD — the Herald panel and its two acts.
  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/herald',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.herald();
    },
  );

  // ext: r3 C-KINGDOM — the Messenger panel shows the hunt's state.
  app.get<{ Params: { id: string } }>(
    '/api/worlds/:id/hunts',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      return runner.sim.views.hunts();
    },
  );

  function heraldError(err: unknown): { status: number; error: string; message: string } | null {
    if (!(err instanceof SimError)) return null;
    switch (err.code) {
      case 'vow_no_wonders':
        return { status: 403, error: err.code, message: 'You vowed: no wonders.' };
      case 'herald_exists':
        return { status: 409, error: err.code, message: 'The Herald already exists.' };
      case 'herald_not_created':
        return { status: 409, error: err.code, message: 'Make the Herald first.' };
      case 'herald_idea_pending':
        return { status: 409, error: err.code, message: 'The Herald already carries an idea for tonight.' };
      case 'herald_bad_target':
        return { status: 400, error: err.code, message: 'Choose a living person.' };
      case 'herald_bad_idea':
        return { status: 400, error: err.code, message: 'Write an idea first.' };
      case 'herald_idea_too_long':
        return { status: 400, error: err.code, message: 'An idea is at most 20 words.' };
      default:
        return { status: 400, error: err.code, message: 'The Herald could not do that.' };
    }
  }

  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/herald',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      if (runner.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const body = (req.body ?? {}) as { targetId?: unknown; text?: unknown };
      try {
        if (body.targetId === undefined && body.text === undefined) {
          const events = runner.sim.createHerald();
          runner.recordEvents(events);
          return reply.status(201).send(runner.sim.views.herald());
        }
        const events = runner.sim.giveHeraldIdea(body.targetId as number, body.text as string);
        runner.recordEvents(events);
        return reply.status(201).send(runner.sim.views.herald());
      } catch (err) {
        const mapped = heraldError(err);
        if (mapped) return reply.status(mapped.status).send({ error: mapped.error, message: mapped.message });
        throw err;
      }
    },
  );

  // ext: r3 C-INTERVENTIONS — switching a changeable vow is logged.
  app.post<{ Params: { id: string } }>(
    '/api/worlds/:id/vows',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      if (runner.eraRunning) {
        return reply.status(409).send({ error: 'era_running', message: 'The Creator is silent while an era runs.' });
      }
      const body = (req.body ?? {}) as { vow?: unknown; value?: unknown };
      if (
        (body.vow !== 'noWonders' && body.vow !== 'worldNotPeople') ||
        typeof body.value !== 'boolean'
      ) {
        return reply.status(400).send({
          error: 'bad_vow',
          message: 'vow must be noWonders or worldNotPeople with a boolean value.',
        });
      }
      const events = runner.sim.setVow(body.vow, body.value);
      runner.recordEvents(events);
      return runner.summary();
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
