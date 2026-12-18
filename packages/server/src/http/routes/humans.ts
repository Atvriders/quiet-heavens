import type { FastifyInstance, FastifyReply } from 'fastify';
import type { HumanCreateInput } from '@qh/contracts';
import { requireSession } from '../security.js';
import {
  SimError,
  createDeity,
  createMindRequest,
  createStructure,
  eligibleHavenCompanions,
  endAge,
  foundPeople,
  isDeadMessenger,
} from '@qh/sim';
import { canShowHavenButton, havenLinkForHuman } from '../../world/havens.js';

function notFound(reply: FastifyReply) {
  return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
}

const STATUS: Record<string, number> = {
  invalid_input: 400,
  invalid_tile: 400,
  creation_window_closed: 409,
  not_found: 404,
};

export async function registerHumanRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get<{ Params: { id: string } }>('/api/worlds/:id/humans', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    return runner.sim.views.humans();
  });

  app.post<{ Params: { id: string } }>('/api/worlds/:id/humans', { preHandler: requireSession(deps) }, async (req, reply) => {
    const runner = registry.get(req.params.id);
    if (!runner) return notFound(reply);
    const body = (req.body ?? {}) as Partial<HumanCreateInput>;
    try {
      const result = runner.sim.createHuman({
        name: body.name ?? '',
        sex: body.sex ?? 'F',
        traits: body.traits,
        surprise: body.surprise,
        ageYears: body.ageYears,
        x: body.x ?? -1,
        y: body.y ?? -1,
      });
      runner.recordEvents(result.events);
      return reply.status(201).send({ humanId: result.humanId });
    } catch (err) {
      if (err instanceof SimError) {
        return reply.status(STATUS[err.code] ?? 400).send({ error: err.code, message: err.code.replace(/_/g, ' ') });
      }
      throw err;
    }
  });

  // Test-only: kill a person so the e2e suite can check auto-pause. Never in production.
  if (process.env.NODE_ENV === 'test') {
    app.post<{ Params: { id: string; hid: string } }>(
      '/api/test/worlds/:id/kill/:hid',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const human = runner.sim.state.humans.find((h) => h.id === Number(req.params.hid));
        if (!human) return notFound(reply);
        human.needs.health = 0;
        human.needs.hydration = 0;
        return reply.status(204).send();
      },
    );

    // Test-only: make one person pray right now, so the inbox can be proven.
    app.post<{ Params: { id: string; hid: string } }>(
      '/api/test/worlds/:id/pray/:hid',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const human = runner.sim.state.humans.find((h) => h.id === Number(req.params.hid) && h.alive);
        if (!human) return notFound(reply);
        const req2 = createMindRequest(runner.sim.state, 'PLAN', [human], {}, { priority: 0 });
        const events = runner.sim.applyMindResult({
          requestId: req2.id,
          worldId: runner.id,
          kind: 'PLAN',
          ok: true,
          source: 'template',
          output: {
            thought: 'The sky is shut.',
            intentions: [{ action: 'GATHER_WOOD', target: null, when: 'morning', why: 'the fire is low' }],
            prayer: 'Please, if you are there, send rain.',
            prayerTo: 'the voice',
            idea: null,
            coin: [],
            tags: {
              mentionsCreator: true,
              stanceToCreator: 0.6,
              thinksOfCreator: true,
              signature: 'none',
              emotions: ['hope'],
            },
          },
          memoriesWritten: [],
        });
        runner.recordEvents(events);
        return reply.status(204).send();
      },
    );

    // Test-only: force a drought for the next 40 days (C-WEATHER).
    app.post<{ Params: { id: string } }>(
      '/api/test/worlds/:id/drought',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const day = Math.floor(runner.sim.state.tick / 144);
        runner.sim.state.forcedRegime = { regime: 'drought', untilDay: day + 40 };
        return reply.status(204).send();
      },
    );

    // Test-only: set up the P10.7 world-pressure scenario (a marked door, a
    // burned hut, a keepsake, an active exodus route, and a dead messenger with
    // dead followers eligible for a haven) so the e2e can see them.
    app.post<{ Params: { id: string } }>(
      '/api/test/worlds/:id/world-pressure-setup',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const state = runner.sim.state;
        const sim = runner.sim;
        const map = state.map!;
        const [mx, my] = map.meadow;
        let slot = 0;
        const spawn = (name: string, sex: 'F' | 'M', ageYears: number) => {
          for (let attempt = 0; attempt < 80; attempt++) {
            const dx = (slot % 5) - 2;
            const dy = Math.floor(slot / 5) - 1;
            slot += 1;
            try {
              const res = sim.createHuman({
                name,
                sex,
                ageYears,
                x: Math.max(0, Math.min(map.size - 1, mx + dx)),
                y: Math.max(0, Math.min(map.size - 1, my + dy)),
                surprise: true,
              });
              runner.recordEvents(res.events);
              return state.humans.find((h) => h.id === res.humanId)!;
            } catch {
              /* try the next nearby tile */
            }
          }
          throw new Error('world-pressure-setup: could not place a person');
        };
        const messenger = spawn('Ash', 'F', 39);
        const cedar = spawn('Cedar', 'M', 30);
        const birch = spawn('Birch', 'F', 25);
        const dara = spawn('Dara', 'F', 22);
        const elm = spawn('Elm', 'M', 28);
        const messengerEvents = sim.chooseMessenger(messenger.id);
        runner.recordEvents(messengerEvents);
        for (const f of [cedar, birch]) {
          f.belief.messenger = { messengerId: messenger.id, status: 'follower' };
        }
        for (const h of [messenger, cedar, birch]) {
          h.alive = false;
          h.deathTick = state.tick;
          h.deathCause = 'illness';
        }
        endAge(state, 'death');

        // A marked door on a standing hut and a burned hut marker.
        const marked = createStructure(state, 'hut', Math.min(map.size - 1, mx + 1), my, birch.id);
        marked.progress = 100;
        marked.builtTick = state.tick;
        marked.condition = 100;
        marked.ownerId = birch.id;
        const persecutor = dara;
        state.persecutions.push({
          id: ++state.counters.persecution!,
          persecutorId: persecutor.id,
          counterId: null,
          targets: [birch.id],
          done: [],
          startedTick: state.tick,
          endedTick: null,
          endReason: null,
          deityId: null,
          marks: [
            {
              targetId: birch.id,
              structureId: marked.id,
              markedTick: state.tick,
              burnTick: state.tick + 2 * 144,
              agents: [persecutor.id],
              burned: false,
            },
          ],
        });
        (state.burnedStructures ??= []).push({
          structureId: 900001,
          kind: 'hut',
          x: Math.max(0, mx - 1),
          y: my,
          targetId: cedar.id,
          tick: state.tick,
        });

        // A keepsake on the living Dara.
        dara.inventory.push({
          item: 'stone',
          qty: 1,
          acquiredTick: state.tick,
          id: ++state.counters.relic!,
          relic: {
            kind: 'stone',
            label: 'a chip of the stele',
            storyId: 1,
            giverId: null,
            holders: [dara.id],
          },
        });

        // An exodus underway, so the map can draw its route.
        state.exoduses.push({
          id: ++state.counters.exodus!,
          leaderId: dara.id,
          sourcePeopleId: dara.peopleId,
          memberIds: [dara.id, elm.id],
          goatHerdIds: [],
          fromX: mx,
          fromY: my,
          toX: Math.min(map.size - 1, mx + 10),
          toY: Math.max(0, my - 6),
          waterFactId: null,
          direction: null,
          startedTick: state.tick,
          arrivedTick: null,
          settlementId: null,
          peopleId: null,
        });

        // Ledger and Chronicle rows for the seeded pressure, so the panels show them.
        const addLedger = (kind: string, summary: string, details: Record<string, unknown>) => {
          const seq = (
            deps.db
              .prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM ledger WHERE world_id = ?')
              .get(runner.id) as { seq: number }
          ).seq;
          deps.db
            .prepare('INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)')
            .run(runner.id, seq, state.tick, kind, summary, JSON.stringify(details));
        };
        addLedger('persecution.marked', 'a door was marked: Birch', {
          persecutionId: state.persecutions[0]!.id,
          targetId: birch.id,
          structureId: marked.id,
        });
        addLedger('persecution.burned', 'a dwelling burned: Cedar', {
          persecutionId: state.persecutions[0]!.id,
          targetId: cedar.id,
          structureId: 900001,
        });
        addLedger('exodus.departed', 'Dara led the faithful out', {
          leaderId: dara.id,
          memberIds: [dara.id, elm.id],
          toX: Math.min(map.size - 1, mx + 10),
          toY: Math.max(0, my - 6),
        });
        const chronicleNext = (
          deps.db
            .prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM chronicle WHERE world_id = ?')
            .get(runner.id) as { id: number }
        ).id;
        deps.db
          .prepare(
            'INSERT INTO chronicle (world_id, id, tick_from, tick_to, scope, people_id, text, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          )
          .run(
            runner.id,
            chronicleNext,
            0,
            state.tick,
            'world',
            null,
            'Year 1\nA door was marked in the night. A dwelling burned. The faithful left by night for a new home.',
            'template',
          );
        runner.snapshot('test-pressure');
        return reply.status(200).send({
          messengerId: messenger.id,
          companionIds: [cedar.id, birch.id],
          relicHumanId: dara.id,
          exodusLeaderId: dara.id,
          markedDoorStructureId: marked.id,
          worldId: runner.id,
        });
      },
    );

    // Test-only: set up the P5.8 culture scenario (an idol pin, a story with two
    // versions, and a daughter people with its settlement) so the e2e can see them.
    app.post<{ Params: { id: string } }>(
      '/api/test/worlds/:id/culture-setup',
      { preHandler: requireSession(deps) },
      async (req, reply) => {
        const runner = registry.get(req.params.id);
        if (!runner) return notFound(reply);
        const state = runner.sim.state;
        const living = state.humans.filter((h) => h.alive);
        if (living.length === 0) return notFound(reply);
        const a = living[0]!;
        const artifact = {
          id: ++state.counters.artifact!,
          kind: 'idol' as const,
          makerId: a.id,
          x: a.x,
          y: a.y,
          createdTick: state.tick,
          deityId: null as number | null,
        };
        state.artifacts.push(artifact);
        const deity = createDeity(state, {
          name: 'Kara',
          gloss: 'the river mother',
          domain: 'river',
          peopleId: a.peopleId,
          origin: { kind: 'idol', artifactId: artifact.id },
        });
        artifact.deityId = deity.id;
        const text = 'Remember me and do not eat from the violet tree beside the river.';
        state.stories.push({
          id: ++state.counters.story!,
          originKind: 'creator_message',
          originalText: text,
          originTick: state.tick,
          importance: 10,
          versions: [
            { holderId: a.id, text, fidelity: 1, generation: a.generation, learnedTick: state.tick, fromId: null, written: false },
            {
              holderId: living[1]?.id ?? a.id,
              text: 'Remember me and do not eat from the violet tree',
              fidelity: 0.75,
              generation: living[1]?.generation ?? a.generation,
              learnedTick: state.tick,
              fromId: a.id,
              written: false,
            },
          ],
        });
        if (living.length >= 2 && state.people.length < 2) {
          const b = living[1]!;
          const people = foundPeople(state, {
            parentId: a.peopleId,
            leaderId: b.id,
            memberIds: [b.id],
            name: 'the River folk',
            gloss: 'those who went down to the water',
          });
          state.settlements.push({
            id: ++state.counters.settlement!,
            peopleId: people.id,
            name: 'the River camp',
            x: Math.min(state.map!.size - 1, b.x + 14),
            y: b.y,
            foundedTick: state.tick,
            lastDwellingTick: state.tick,
          });
        }
        return reply.status(204).send();
      },
    );
  }

  app.get<{ Params: { id: string; hid: string } }>(
    '/api/worlds/:id/humans/:hid',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = registry.get(req.params.id);
      if (!runner) return notFound(reply);
      try {
        const humanId = Number(req.params.hid);
        const detail = runner.sim.views.human(humanId);
        // ext: r2 C-HAVEN: link the dead person to their haven and mark eligibility.
        const haven = havenLinkForHuman(deps.db, runner.id, humanId);
        const havenEligible = canShowHavenButton(deps.db, runner.id, runner.sim.state, humanId);
        const companions: Array<{ id: number; name: string }> = [];
        if (havenEligible && !haven) {
          const state = runner.sim.state;
          const h = state.humans.find((x) => x.id === humanId);
          const messengerId =
            h && isDeadMessenger(state, humanId)
              ? humanId
              : h?.belief.messenger.messengerId ?? null;
          if (messengerId !== null) {
            if (messengerId !== humanId) {
              const m = state.humans.find((x) => x.id === messengerId);
              if (m && isDeadMessenger(state, messengerId)) companions.push({ id: m.id, name: m.name });
            }
            for (const id of eligibleHavenCompanions(state, messengerId)) {
              if (id === humanId) continue;
              const c = state.humans.find((x) => x.id === id);
              if (c) companions.push({ id: c.id, name: c.name });
            }
          }
        }
        return {
          ...detail,
          haven,
          havenEligible,
          havenCompanions: companions,
        };
      } catch {
        return notFound(reply);
      }
    },
  );
}
