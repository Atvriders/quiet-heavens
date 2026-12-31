import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { ecoAdapter, mockProvider, type Adapters, type RouteStatus } from '@qh/mind';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return {
    byTier: { smart: eco, fast: eco, bulk: eco },
    status: { smart: status(), fast: status(), bulk: status() },
  };
}

function replyOutput(text: string) {
  return {
    reply: text,
    thought: 'It spoke.',
    memory: { text: 'The voice answered me.', importance: 7, people: [], tags: ['voice'] },
    conception: 'A voice with no body.',
    willDo: null,
    tellOthers: true,
    coin: [],
    tags: {
      mentionsCreator: true,
      stanceToCreator: 1,
      thinksOfCreator: true,
      signature: 'none',
      emotions: ['awe'],
    },
  };
}

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
  a: number;
  b: number;
}

async function boot(
  t: TestApp,
  opts: { founders?: boolean } = {},
): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 7, size: 'S', name: 'Thread isle' } },
  });
  if (res.statusCode !== 201) throw new Error(`world: ${res.statusCode} ${res.body}`);
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const sim = runner.sim;
  const [mx, my] = sim.state.map!.meadow;
  const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
  const b = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
  void opts;
  return { id, cookie, runner, a, b };
}

/** Run real time forward until the pump has applied the pending REPLY. */
async function runUntilReply(t: TestApp, world: World, now: { ms: number }, maxPumps = 12) {
  world.runner.setSpeed(1);
  for (let i = 0; i < maxPumps; i++) {
    now.ms += 1000;
    world.runner.pump(now.ms);
    await sleep(30);
    const row = t.db
      .prepare("SELECT COUNT(*) AS n FROM messages WHERE world_id = ? AND kind = 'reply'")
      .get(world.id) as { n: number };
    if (row.n > 0) return true;
  }
  return false;
}

describe('P4.1 threads and replies', () => {
  it('shows the most recent page in order, including the replies just before a cursor', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const { id, a } = await boot(t);
      const thread = t.threads.create(id, { humanIds: [a] });
      for (const text of ['One', 'Two', 'Three', 'Four']) t.threads.post(id, thread.id, { text });
      const page = (before: number | null) => t.threads.messages(id, thread.id, before, 2).map((m) => m.text);
      expect(page(null)).toEqual(['Three', 'Four']);
      expect(page(4)).toEqual(['Two', 'Three']);
    } finally {
      await t.close();
    }
  });

  it('delivers a message and lands the reply as a message and a Ledger row (S2)', async () => {
    const now = { ms: 1_700_000_000_000 };
    const t = await makeTestApp({ now: () => now.ms, adapters: () => ecoAdapters() });
    try {
      const world = await boot(t);
      const thread = t.threads.create(world.id, { humanIds: [world.a] });
      const posted = t.threads.post(world.id, thread.id, { text: 'Do you know who made you?' });
      expect(posted.status).toBe('pending');
      expect(posted.author.kind).toBe('creator');

      expect(await runUntilReply(t, world, now)).toBe(true);

      const rows = t.db
        .prepare('SELECT * FROM messages WHERE world_id = ? ORDER BY id')
        .all(world.id) as unknown as Array<{ author: string; kind: string; status: string }>;
      expect(rows.map((r) => r.kind)).toEqual(['speech', 'reply']);
      expect(rows[0]!.status).toBe('delivered');
      expect(rows[1]!.author).toBe(`human:${world.a}`);

      const ledger = t.db
        .prepare('SELECT kind FROM ledger WHERE world_id = ? ORDER BY seq')
        .all(world.id) as unknown as Array<{ kind: string }>;
      expect(ledger.map((r) => r.kind)).toEqual(['creator.message', 'creator.reply']);

      const delivered = t.db
        .prepare(
          "SELECT * FROM memories WHERE world_id = ? AND kind = 'revelation' AND text LIKE 'The voice that is not a sound said:%'",
        )
        .all(world.id) as unknown as Array<{ importance: number; core: number; human_id: number }>;
      expect(delivered).toHaveLength(1);
      expect(delivered[0]!.importance).toBe(10);
      expect(delivered[0]!.core).toBe(1);
      expect(delivered[0]!.human_id).toBe(world.a);
      const answered = t.db
        .prepare("SELECT COUNT(*) AS n FROM memories WHERE world_id = ? AND kind = 'revelation'")
        .get(world.id) as { n: number };
      expect(answered.n).toBeGreaterThanOrEqual(2); // the words plus the answer

      const stories = world.runner.sim.state.stories;
      expect(stories).toHaveLength(1);
      expect(stories[0]!.originKind).toBe('creator_message');
      expect(stories[0]!.versions[0]!.fidelity).toBe(1);
      expect(
        world.runner.sim.state.humans.find((h) => h.id === world.a)!.belief.trustInVoice,
      ).toBeCloseTo(0.05, 9);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('gives a group thread one reply per person, each told who else felt it', async () => {
    const now = { ms: 1_700_000_100_000 };
    const mock = mockProvider({ script: [{ kind: 'REPLY', output: replyOutput('I heard it too.') }] });
    const t = await makeTestApp({
      now: () => now.ms,
      adapters: () => {
        const ok: RouteStatus = { provider: 'anthropic', model: 'claude-mock', status: 'ok' };
        return {
          byTier: { smart: mock.adapter, fast: mock.adapter, bulk: mock.adapter },
          status: { smart: { ...ok }, fast: { ...ok }, bulk: { ...ok } },
        };
      },
    });
    try {
      const world = await boot(t);
      const thread = t.threads.create(world.id, { humanIds: [world.a, world.b] });
      t.threads.post(world.id, thread.id, { text: 'You are not alone in this.' });
      const requests = world.runner.sim.state.newMindRequests.filter((r) => r.kind === 'REPLY');
      expect(requests).toHaveLength(2);
      expect(await runUntilReply(t, world, now)).toBe(true);
      const replies = t.db
        .prepare("SELECT COUNT(*) AS n FROM messages WHERE world_id = ? AND kind = 'reply'")
        .get(world.id) as { n: number };
      expect(replies.n).toBe(2);
      const prompts = mock.prompts.map((p) => p.user);
      expect(prompts.some((p) => p.includes('also felt it'))).toBe(true);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('refuses a thread with the dead and a stranger in messenger mode', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const cookie = world.cookie;
      world.runner.sim.state.humans.find((h) => h.id === world.b)!.alive = false;
      const dead = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/threads`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { humanIds: [world.b] },
      });
      expect(dead.statusCode).toBe(409);
      expect(dead.json()).toMatchObject({ error: 'not_reachable' });

      world.runner.sim.state.config.vows.addressMode = 'messenger';
      world.runner.sim.state.messengerId = world.b;
      const stranger = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/threads`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { humanIds: [world.a] },
      });
      expect(stranger.statusCode).toBe(409);
      expect(stranger.json()).toMatchObject({ error: 'not_reachable' });
    } finally {
      await t.close();
    }
  }, 20_000);
});
