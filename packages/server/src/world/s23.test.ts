import {
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_DAY,
  type MindRequest,
  type WorldSummary,
} from '@qh/contracts';
import {
  EcoEngine,
  ecoAdapter,
  extractFeatures,
  loadCorpus,
  type Adapters,
  type RouteStatus,
} from '@qh/mind';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return {
    byTier: { smart: eco, fast: eco, bulk: eco },
    status: { smart: status(), fast: status(), bulk: status() },
  };
}

function ecoActOutput(
  state: { worldSeed: number },
  req: MindRequest,
): Record<string, unknown> {
  const engine = new EcoEngine(loadCorpus());
  for (let i = 0; i < 80; i++) {
    const candidate: MindRequest = i === 0 ? req : { ...req, id: `${req.id}:eco${i}` };
    const view = extractFeatures(candidate, [], state.worldSeed);
    const out = engine.complete(candidate, [], view) as Record<string, unknown>;
    if (out.choice === 'act') return out;
  }
  throw new Error('Eco never chose act');
}

/** S23 The light that waits (round 3). */
describe('S23 The light that waits', () => {
  it('creates the Herald, delivers an idea at night, accepts it into the plan, and the Murmur knows', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: {
          config: {
            ...DEFAULT_WORLD_CONFIG,
            seed: 23,
            size: 'S',
            name: 'S23 isle',
            vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false },
          },
        },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const ashId = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      const ash = sim.state.humans.find((h) => h.id === ashId)!;
      ash.roles = ['chief'];
      ash.influence = 1;
      ash.traits.curiosity = 1;
      ash.needs = { satiety: 80, hydration: 80, energy: 80, warmth: 80, health: 90, social: 80, safety: 80 };
      ash.mood = 65;

      const made = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/herald`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: {},
      });
      expect(made.statusCode).toBe(201);

      const idea = 'Gather wood by the river.';
      const sent = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/herald`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { targetId: ashId, text: idea },
      });
      expect(sent.statusCode).toBe(201);

      sim.state.rng.herald = [0, 0, 0, 0]; // perception roll 0 -> perceived
      const events = sim.step(TICKS_PER_DAY);
      runner.recordEvents(events);
      expect(events.find((e) => e.type === 'herald.created')).toBeUndefined(); // created earlier
      expect(events.find((e) => e.type === 'herald.delivered')).toMatchObject({
        targetId: ashId,
        perceived: true,
      });

      // A perceived idea becomes an intrusive memory.
      const mem = t.db
        .prepare('SELECT importance, text FROM memories WHERE world_id = ? AND human_id = ?')
        .all(id, ashId) as unknown as Array<{ importance: number; text: string }>;
      expect(mem.some((m) => m.importance === 7 && m.text === `An idea came in the night: ${idea}`)).toBe(true);

      // DECIDE accept_idea -> Eco accept -> plan contains the idea's action.
      const req = sim.state.mindRequests.find(
        (r) => r.kind === 'DECIDE' && r.subjects.includes(ashId) && r.payload.decision === 'accept_idea',
      );
      expect(req).toBeDefined();
      const out = ecoActOutput(sim.state, req!);
      expect(out.choice).toBe('act');
      sim.applyMindResult({
        requestId: req!.id,
        worldId: id,
        kind: 'DECIDE',
        ok: true,
        source: 'template',
        output: out,
        memoriesWritten: [],
      });
      expect(ash.planSteps[0]).toMatchObject({ action: 'GATHER_WOOD', when: 'any' });

      // The Murmur's next chat knows of the Herald.
      const thread = t.threads.create(id, { murmur: true });
      t.threads.post(id, thread.id, { text: 'Why do you whisper?' });
      const chat = sim.state.mindRequests.filter((r) => r.kind === 'MURMUR_CHAT').at(-1);
      expect(chat?.payload.heraldKnown).toBe(true);

      // Interventions 2 (creation + idea); the Ledger lists them.
      const summaryRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${id}`,
        headers: { cookie },
      });
      expect(summaryRes.statusCode).toBe(200);
      expect((summaryRes.json() as WorldSummary).interventions).toBe(2);

      const ledgerRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${id}/ledger`,
        headers: { cookie },
      });
      const rows = ledgerRes.json() as Array<{ kind: string; details: Record<string, unknown> }>;
      const counted = rows.filter((r) => r.kind === 'intervention.counted');
      expect(counted).toHaveLength(2);
      expect(counted.map((r) => r.details.kind).sort()).toEqual(['herald', 'herald_idea']);
      const evRows = t.db
        .prepare(
          "SELECT type FROM events WHERE world_id = ? AND type IN ('herald.created','herald.delivered') ORDER BY seq",
        )
        .all(id) as unknown as Array<{ type: string }>;
      expect(evRows.map((r) => r.type)).toEqual(['herald.created', 'herald.delivered']);
    } finally {
      await t.close();
    }
  }, 20_000);
});
