import {
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_DAY,
  type MindRequest,
  type WorldSummary,
} from '@qh/contracts';
import {
  EcoEngine,
  extractFeatures,
  intentOf,
  loadCorpus,
  renderRequest,
  ecoAdapter,
  type Adapters,
  type RouteStatus,
} from '@qh/mind';
import {
  heraldPerceptionChance,
  parseIdeaCommand,
  rollHeraldPerception,
  type WorldState,
} from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return {
    byTier: { smart: eco, fast: eco, bulk: eco },
    status: { smart: status(), fast: status(), bulk: status() },
  };
}

type Human = WorldState['humans'][number];

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
}

async function boot(t: TestApp, opts: { noWonders?: boolean } = {}): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: {
      config: {
        ...DEFAULT_WORLD_CONFIG,
        seed: 23,
        size: 'S',
        name: 'Herald isle',
        vows: {
          noWonders: opts.noWonders ?? false,
          addressMode: 'anyone',
          worldNotPeople: false,
        },
      },
    },
  });
  expect(res.statusCode).toBe(201);
  const id = (res.json() as { id: string }).id;
  return { id, cookie, runner: t.worlds.get(id) as WorldRunner };
}

function addHuman(world: World, name = 'Ash'): Human {
  const sim = world.runner.sim;
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx, y: my, surprise: true }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

async function createHerald(t: TestApp, world: World) {
  return t.app.inject({
    method: 'POST',
    url: `/api/worlds/${world.id}/herald`,
    headers: { cookie: world.cookie, origin: TEST_ORIGIN },
    payload: {},
  });
}

async function sendIdea(t: TestApp, world: World, targetId: unknown, text: unknown) {
  return t.app.inject({
    method: 'POST',
    url: `/api/worlds/${world.id}/herald`,
    headers: { cookie: world.cookie, origin: TEST_ORIGIN },
    payload: { targetId, text },
  });
}

interface LedgerRow {
  kind: string;
  summary: string;
  details: Record<string, unknown>;
}

async function ledger(t: TestApp, world: World): Promise<LedgerRow[]> {
  const res = await t.app.inject({
    method: 'GET',
    url: `/api/worlds/${world.id}/ledger`,
    headers: { cookie: world.cookie },
  });
  expect(res.statusCode).toBe(200);
  return res.json() as LedgerRow[];
}

function setHeraldStream(state: WorldState, roll: 'low' | 'high'): void {
  // sfc32 with [0,0,0,0] draws 0.0 (perceived); [0,0,0,0xffffffff] draws ~1.0.
  state.rng.herald = roll === 'low' ? [0, 0, 0, 0] : [0, 0, 0, 0xffffffff];
}

/** Run Eco for a DECIDE request; retries synthetic ids to get the chosen path. */
function ecoDecide(
  state: WorldState,
  req: MindRequest,
  want: 'act' | 'ignore',
): Record<string, unknown> {
  const engine = new EcoEngine(loadCorpus());
  for (let i = 0; i < 80; i++) {
    const candidate: MindRequest = i === 0 ? req : { ...req, id: `${req.id}:eco${i}` };
    const view = extractFeatures(candidate, [], state.worldSeed);
    const out = engine.complete(candidate, [], view) as Record<string, unknown>;
    if (out.choice === want) return out;
  }
  throw new Error(`Eco never chose ${want}`);
}

describe('P12.3 C-HERALD: the Herald', () => {
  it('created once per world, only with wonders allowed', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: true });
      const refused = await createHerald(t, world);
      expect(refused.statusCode).toBe(403);
      expect(refused.json()).toMatchObject({ error: 'vow_no_wonders' });
      expect(world.runner.sim.state.herald).toBeUndefined();
      expect(world.runner.sim.state.interventions).toBe(0);

      const vow = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/vows`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { vow: 'noWonders', value: false },
      });
      expect(vow.statusCode).toBe(200);

      const created = await createHerald(t, world);
      expect(created.statusCode).toBe(201);
      expect(created.json()).toMatchObject({ created: true });
      expect(world.runner.sim.state.herald?.createdTick).toBe(world.runner.sim.tick);
      expect(world.runner.sim.state.interventions).toBe(1);

      const rows = await ledger(t, world);
      expect(rows.filter((r) => r.kind === 'intervention.counted')).toHaveLength(1);
      expect(rows.find((r) => r.kind === 'intervention.counted')!.details).toMatchObject({
        kind: 'herald',
        refId: 0,
      });
      const event = t.db
        .prepare("SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = 'herald.created'")
        .get(world.id) as { n: number };
      expect(event.n).toBe(1);

      const again = await createHerald(t, world);
      expect(again.statusCode).toBe(409);
      expect(again.json()).toMatchObject({ error: 'herald_exists' });
      expect(world.runner.sim.state.interventions).toBe(1);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('one idea per night, delivered at 22:00 with the exact text', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const ash = addHuman(world);
      expect((await createHerald(t, world)).statusCode).toBe(201);
      const sim = world.runner.sim;

      const tooLong = await sendIdea(t, world, ash.id, Array.from({ length: 21 }, (_, i) => `w${i}`).join(' '));
      expect(tooLong.statusCode).toBe(400);
      expect(tooLong.json()).toMatchObject({ error: 'herald_idea_too_long' });
      const empty = await sendIdea(t, world, ash.id, '   ');
      expect(empty.statusCode).toBe(400);
      expect(empty.json()).toMatchObject({ error: 'herald_bad_idea' });
      const deadTarget = await sendIdea(t, world, 9999, 'Gather wood.');
      expect(deadTarget.statusCode).toBe(400);
      expect(deadTarget.json()).toMatchObject({ error: 'herald_bad_target' });

      // Exact text: double space and punctuation are preserved.
      const idea = 'Gather  reeds, then rest.';
      const queued = await sendIdea(t, world, ash.id, idea);
      expect(queued.statusCode).toBe(201);
      expect(sim.state.herald?.pendingIdea).toMatchObject({ targetId: ash.id, text: idea });
      const second = await sendIdea(t, world, ash.id, 'Gather wood.');
      expect(second.statusCode).toBe(409);
      expect(second.json()).toMatchObject({ error: 'herald_idea_pending' });
      expect(sim.state.interventions).toBe(1); // creation only; delivery counts later

      setHeraldStream(sim.state, 'low');
      sim.step(95); // 21:50 (tick 95; 22:00 is tick 96)
      expect(sim.state.herald?.pendingIdea).toBeDefined();
      const events = sim.step(1); // 22:00
      world.runner.recordEvents(events);

      const delivered = events.find((e) => e.type === 'herald.delivered');
      expect(delivered).toMatchObject({ targetId: ash.id, perceived: true });
      expect(sim.state.herald?.pendingIdea).toBeUndefined();
      expect(sim.state.herald?.lastIdea).toMatchObject({
        targetId: ash.id,
        text: idea,
        perceived: true,
      });
      expect(sim.state.interventions).toBe(2);

      const rows = await ledger(t, world);
      const counted = rows.filter((r) => r.kind === 'intervention.counted');
      expect(counted).toHaveLength(2);
      expect(counted.map((r) => r.details.kind).sort()).toEqual(['herald', 'herald_idea']);

      // A dissolved idea leaves no memory and no DECIDE request.
      const res2 = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie: world.cookie },
        payload: {
          config: {
            ...DEFAULT_WORLD_CONFIG,
            seed: 24,
            size: 'S',
            name: 'Herald isle 2',
            vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false },
          },
        },
      });
      expect(res2.statusCode).toBe(201);
      const id2 = (res2.json() as { id: string }).id;
      const world2: World = {
        id: id2,
        cookie: world.cookie,
        runner: t.worlds.get(id2) as WorldRunner,
      };
      const ash2 = addHuman(world2);
      expect((await createHerald(t, world2)).statusCode).toBe(201);
      expect((await sendIdea(t, world2, ash2.id, 'Dig a well.')).statusCode).toBe(201);
      setHeraldStream(world2.runner.sim.state, 'high');
      const events2 = world2.runner.sim.step(TICKS_PER_DAY);
      world2.runner.recordEvents(events2);
      expect(events2.find((e) => e.type === 'herald.delivered')).toMatchObject({
        targetId: ash2.id,
        perceived: false,
      });
      expect(events2.find((e) => e.type === 'herald.dissolved')).toMatchObject({
        targetId: ash2.id,
      });
      expect(
        world2.runner.sim.state.mindRequests.some(
          (r) => r.kind === 'DECIDE' && r.payload.decision === 'accept_idea',
        ),
      ).toBe(false);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('perception follows the formula on the herald stream', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const ash = addHuman(world);
      const state = world.runner.sim.state;
      ash.traits.curiosity = 0.5;
      ash.needs = { satiety: 80, hydration: 80, energy: 80, warmth: 80, health: 90, social: 80, safety: 80 };
      ash.mood = 65;
      expect(heraldPerceptionChance(state, ash)).toBeCloseTo(0.3 + 0.15 + 0 + 0.2, 6);
      ash.needs.satiety = 10;
      expect(heraldPerceptionChance(state, ash)).toBeCloseTo(0.3 + 0.15 + 0.2 + 0.2, 6);
      ash.needs.satiety = 80;
      ash.mood = 20;
      expect(heraldPerceptionChance(state, ash)).toBeCloseTo(0.85, 6);
      ash.traits.curiosity = 1;
      expect(heraldPerceptionChance(state, ash)).toBeCloseTo(0.95, 6); // clamp max

      // pressure = 100: ten full-drop perceived whispers
      ash.mood = 65;
      ash.traits.curiosity = 0;
      for (let i = 0; i < 10; i++) {
        (state.murmur.whispers as unknown as Array<Record<string, unknown>>).push({
          tick: i,
          placedTick: state.tick,
          targetId: ash.id,
          text: 'x',
          perceived: true,
          dissolved: false,
          faithBefore: 100,
          faithAfter10d: 0,
          delivered: true,
        });
      }
      expect(heraldPerceptionChance(state, ash)).toBeCloseTo(0.3 + 0 + 0 + 0, 6);

      const before = [...(state.rng.murmur ?? [])];
      setHeraldStream(state, 'low');
      expect(rollHeraldPerception(state, ash)).toBe(true);
      expect([...(state.rng.murmur ?? [])]).toEqual(before);
      setHeraldStream(state, 'high');
      expect(rollHeraldPerception(state, ash)).toBe(false);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('a perceived idea becomes an intrusive memory and the next request\'s "An idea came to you in the night"', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const ash = addHuman(world);
      expect((await createHerald(t, world)).statusCode).toBe(201);
      const idea = 'Gather wood by the river.';
      expect((await sendIdea(t, world, ash.id, idea)).statusCode).toBe(201);
      const sim = world.runner.sim;
      setHeraldStream(sim.state, 'low');
      const events = sim.step(TICKS_PER_DAY);
      world.runner.recordEvents(events);

      const mem = t.db
        .prepare('SELECT kind, importance, text, people_json FROM memories WHERE world_id = ? AND human_id = ?')
        .all(world.id, ash.id) as unknown as Array<{
        kind: string;
        importance: number;
        text: string;
        people_json: string;
      }>;
      const intrusive = mem.find((m) => m.kind === 'intrusive' && m.text.startsWith('An idea came in the night:'));
      expect(intrusive).toBeDefined();
      expect(intrusive!.importance).toBe(7);
      expect(intrusive!.text).toBe(`An idea came in the night: ${idea}`);
      expect(JSON.parse(intrusive!.people_json)).toEqual([]);

      const req = sim.state.mindRequests.find(
        (r) => r.kind === 'DECIDE' && r.subjects.includes(ash.id) && r.payload.decision === 'accept_idea',
      );
      expect(req).toBeDefined();
      expect(req!.payload.ideaText).toBe(idea);
      expect(req!.payload.heraldIdea).toBe(idea);
      expect(String(req!.payload.questionText)).toBe(
        `An idea came to you in the night: '${idea}'. Will you act on it?`,
      );
      expect(String(req!.payload.questionText)).toContain('An idea came to you in the night:');
      const rendered = renderRequest(req!, [], { model: 'eco' });
      expect(rendered.user).toContain(`An idea came to you in the night: '${idea}'`);
      expect(rendered.user).toContain('- act: act');
      expect(rendered.user).toContain('- ignore: ignore');
    } finally {
      await t.close();
    }
  }, 20_000);

  it('Eco accept_idea turns a parsable command into a plan intention', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const world = await boot(t);
      const ash = addHuman(world);
      ash.traits.curiosity = 1;
      ash.influence = 1;
      ash.needs = { satiety: 80, hydration: 80, energy: 80, warmth: 80, health: 90, social: 80, safety: 80 };
      ash.mood = 65;
      expect((await createHerald(t, world)).statusCode).toBe(201);
      const idea = 'Gather wood by the river.';
      expect((await sendIdea(t, world, ash.id, idea)).statusCode).toBe(201);
      const sim = world.runner.sim;
      setHeraldStream(sim.state, 'low');
      const events = sim.step(TICKS_PER_DAY);
      world.runner.recordEvents(events);

      const req = sim.state.mindRequests.find(
        (r) => r.kind === 'DECIDE' && r.subjects.includes(ash.id) && r.payload.decision === 'accept_idea',
      )!;
      expect(req).toBeDefined();
      const p = 0.2 + 0.3 * 1 + 0.2 * 1 + 0.2 * 1;
      expect(req.payload.acceptChance).toBeCloseTo(Math.min(0.9, p), 6);
      expect(parseIdeaCommand(sim.state, ash, idea)?.action).toBe('GATHER_WOOD');
      expect(parseIdeaCommand(sim.state, ash, 'Think about the clouds.')).toBeNull();

      // Eco's decision on the accept_idea request (retry an id that accepts).
      const out = ecoDecide(sim.state, req, 'act');
      expect(out.choice).toBe('act');
      sim.applyMindResult({
        requestId: req.id,
        worldId: world.id,
        kind: 'DECIDE',
        ok: true,
        source: 'template',
        output: out,
        memoriesWritten: [],
      });
      expect(ash.planSteps[0]).toMatchObject({
        action: 'GATHER_WOOD',
        when: 'any',
        source: 'template',
      });
      expect(String(ash.planSteps[0]!.why)).toContain('idea');

      // A very low chance makes Eco decline (ignore), and nothing enters the plan.
      const before = ash.planSteps.length;
      const lowReq: MindRequest = {
        ...req,
        id: `${req.id}:low`,
        payload: { ...req.payload, acceptChance: 0 },
      };
      const lowOut = ecoDecide(sim.state, lowReq, 'ignore');
      expect(lowOut.choice).toBe('ignore');
      sim.state.mindRequests.push(lowReq);
      sim.applyMindResult({
        requestId: lowReq.id,
        worldId: world.id,
        kind: 'DECIDE',
        ok: true,
        source: 'template',
        output: lowOut,
        memoriesWritten: [],
      });
      expect(ash.planSteps.length).toBe(before);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('the Murmur\'s next chat knows', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      const thread = t.threads.create(world.id, { murmur: true });
      const message = 'Why do you whisper?';
      expect(intentOf(message)).not.toBe('greeting');
      t.threads.post(world.id, thread.id, { text: message });
      const before = sim.state.mindRequests.filter((r) => r.kind === 'MURMUR_CHAT').at(-1)!;
      expect(before.payload.heraldKnown).toBe(false);

      expect((await createHerald(t, world)).statusCode).toBe(201);
      t.threads.post(world.id, thread.id, { text: message });
      const after = sim.state.mindRequests.filter((r) => r.kind === 'MURMUR_CHAT').at(-1)!;
      expect(after.payload.heraldKnown).toBe(true);

      const reqs = sim.drainMindRequests().filter((r) => r.kind === 'MURMUR_CHAT');
      t.mind.submit(world.id, reqs);
      const results = t.mind.drainResults(world.id);
      const result = results.filter((r) => r.kind === 'MURMUR_CHAT').at(-1)!;
      expect(result).toBeDefined();
      const reply = (result.output as { reply: string }).reply;
      // C-MURMUR-R4 §4: this one reply speaks of the Herald; once it is applied, the next answers the message.
      const heraldLines = new Set(
        loadCorpus().fragments.filter((f) => f.kind === 'MURMUR_CHAT' && f.when.heraldKnown === true).map((f) => f.text),
      );
      expect(heraldLines.size).toBeGreaterThanOrEqual(15);
      expect(heraldLines.has(reply), reply).toBe(true);
      sim.state.mindRequests.push(after);
      sim.applyMindResult(result);
      t.threads.post(world.id, thread.id, { text: message });
      const later = sim.state.mindRequests.filter((r) => r.kind === 'MURMUR_CHAT').at(-1)!;
      expect(later.payload.heraldKnown).toBe(false);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('the Herald panel API reports creation, pending idea and interventions', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const ash = addHuman(world);
      const empty = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/herald`,
        headers: { cookie: world.cookie },
      });
      expect(empty.statusCode).toBe(200);
      expect(empty.json()).toMatchObject({ created: false, createdTick: null, pending: null, last: null });
      await createHerald(t, world);
      await sendIdea(t, world, ash.id, 'Build a ship on dry land.');
      const view = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/herald`,
        headers: { cookie: world.cookie },
      });
      expect(view.statusCode).toBe(200);
      expect(view.json()).toMatchObject({
        created: true,
        pending: { targetId: ash.id, text: 'Build a ship on dry land.' },
      });
      const summary = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}`,
        headers: { cookie: world.cookie },
      });
      expect((summary.json() as WorldSummary).interventions).toBe(1);
    } finally {
      await t.close();
    }
  }, 20_000);
});
