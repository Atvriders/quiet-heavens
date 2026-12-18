import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import { followersCount, preach } from '@qh/sim';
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

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
  a: number;
  b: number;
}

async function boot(t: TestApp): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 31, size: 'S', name: 'Ages isle' } },
  });
  if (res.statusCode !== 201) throw new Error(`world: ${res.statusCode} ${res.body}`);
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const sim = runner.sim;
  const [mx, my] = sim.state.map!.meadow;
  const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
  const b = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true, ageYears: 30 }).humanId;
  return { id, cookie, runner, a, b };
}

describe('P7.1 S9: messenger mode over HTTP', () => {
  it('switches to messenger mode, chooses A, refuses a second choice and blocks threads with B', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const world = await boot(t);
      const mode = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/address-mode`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { mode: 'messenger' },
      });
      expect(mode.statusCode).toBe(200);

      // Before any choice, nobody is reachable in messenger mode.
      const early = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/threads`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { humanIds: [world.a] },
      });
      expect(early.statusCode).toBe(409);
      expect(early.json()).toMatchObject({ error: 'not_reachable' });

      // Choose A → messenger.chosen, ledger row, age view.
      const chosen = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/messenger`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { humanId: world.a },
      });
      expect(chosen.statusCode).toBe(200);
      expect(chosen.json()).toMatchObject({ index: 0, messengerId: world.a, endTick: null });
      expect(world.runner.sim.state.eventBuffer.some((e) => e.type === 'messenger.chosen')).toBe(false);
      const ledger = t.db
        .prepare("SELECT kind FROM ledger WHERE world_id = ? AND kind = 'messenger.chosen'")
        .all(world.id) as unknown as Array<{ kind: string }>;
      expect(ledger).toHaveLength(1);

      // A second selection in the same age → 409 messenger_already_chosen.
      const second = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/messenger`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { humanId: world.b },
      });
      expect(second.statusCode).toBe(409);
      expect(second.json()).toMatchObject({ error: 'messenger_already_chosen' });
      expect(world.runner.sim.state.messengerId).toBe(world.a);

      // A thread with B → 409 not_reachable; a thread with A → 200.
      const withB = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/threads`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { humanIds: [world.b] },
      });
      expect(withB.statusCode).toBe(409);
      expect(withB.json()).toMatchObject({ error: 'not_reachable' });
      const withA = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/threads`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { humanIds: [world.a] },
      });
      expect(withA.statusCode).toBe(200);

      // A preaches to listeners; the followers count equals the living followers.
      const sim = world.runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      for (let i = 0; i < 3; i++) {
        sim.createHuman({ name: ['Rowan', 'Tam', 'Wren'][i]!, sex: 'F', x: mx + 1 + i, y: my, surprise: true, ageYears: 30 });
      }
      for (const h of sim.state.humans) {
        h.lod = 'BACKGROUND';
        h.belief.trustInVoice = 1;
        h.belief.faith = 100;
        h.belief.devotions = [];
      }
      preach(sim.state, sim.state.humans.find((h) => h.id === world.a)!);
      const manual = sim.state.humans.filter(
        (h) => h.alive && h.belief.messenger.messengerId === sim.state.messengerId && h.belief.messenger.status === 'follower',
      ).length;
      expect(followersCount(sim.state)).toBe(manual);
      expect(sim.views.stats().followers).toBe(manual);
      expect(manual).toBeGreaterThanOrEqual(1);
    } finally {
      await t.close();
    }
  }, 30_000);
});
