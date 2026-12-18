import {
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_DAY,
  TICKS_PER_YEAR,
  type HumanDetail,
  type WorldSummary,
} from '@qh/contracts';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import {
  chooseMessenger,
  endAge,
  ensureWeatherThrough,
  weatherDay,
  type Human,
} from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return {
    byTier: { smart: eco, fast: eco, bulk: eco },
    status: { smart: status(), fast: status(), bulk: status() },
  };
}

interface HavenFixture {
  cookie: string;
  worldId: string;
  runner: WorldRunner;
  messenger: Human;
  followers: Human[];
  living: Human;
  livingFollower: Human;
}

async function makeHavenWorld(t: TestApp): Promise<HavenFixture> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { cookie, origin: TEST_ORIGIN },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'Haven isle' } },
  });
  expect(res.statusCode).toBe(201);
  const worldId = (res.json() as { id: string }).id;
  const runner = t.worlds.get(worldId)!;
  const sim = runner.sim;
  const [mx, my] = sim.state.map!.meadow;
  let slot = 0;
  const create = (name: string, sex: 'F' | 'M', ageYears = 30): Human => {
    const x = Math.min(sim.state.map!.size - 1, mx + (slot % 3));
    const y = Math.min(sim.state.map!.size - 1, my + Math.floor(slot / 3));
    slot += 1;
    const humanId = sim.createHuman({ name, sex, x, y, surprise: true, ageYears }).humanId;
    return sim.state.humans.find((h) => h.id === humanId)!;
  };
  const messenger = create('Ash', 'F', 39);
  const followers = [create('Cedar', 'M', 30), create('Birch', 'F', 25), create('Dara', 'M', 20)];
  const living = create('Elm', 'M', 28);
  const livingFollower = create('Fenn', 'F', 27);

  // Choose the messenger through the sim, then make the dead followers.
  if (chooseMessenger(sim.state, messenger.id) !== 'ok') throw new Error('messenger not chosen');
  sim.state.eventBuffer.splice(0);
  for (const f of [...followers, livingFollower]) {
    f.belief.messenger = { messengerId: messenger.id, status: 'follower' };
  }
  // Distinct former households make the huts easy to count.
  messenger.householdId = 1;
  followers[0]!.householdId = 2;
  followers[1]!.householdId = 2;
  followers[2]!.householdId = 3;
  messenger.partnerId = followers[0]!.id;
  followers[0]!.partnerId = messenger.id;

  for (const h of [messenger, ...followers]) {
    h.alive = false;
    h.deathTick = sim.tick;
    h.deathCause = 'illness';
  }
  endAge(sim.state, 'death');
  return { cookie, worldId, runner, messenger, followers, living, livingFollower };
}

async function postHaven(
  t: TestApp,
  coupon: { cookie: string; worldId: string },
  humanIds: number[],
) {
  return t.app.inject({
    method: 'POST',
    url: `/api/worlds/${coupon.worldId}/havens`,
    headers: { cookie: coupon.cookie, origin: TEST_ORIGIN },
    payload: { humanIds },
  });
}

function addMemory(
  t: TestApp,
  worldId: string,
  humanId: number,
  text: string,
  importance: number,
  core = false,
  people: number[] = [],
): void {
  const next = (
    t.db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM memories WHERE world_id = ?').get(worldId) as {
      id: number;
    }
  ).id;
  t.db
    .prepare(
      `INSERT INTO memories (world_id, id, human_id, tick, kind, text, importance, people_json, tags_json, core)
       VALUES (?, ?, ?, 0, 'observation', ?, ?, ?, '[]', ?)`,
    )
    .run(worldId, next, humanId, text, importance, JSON.stringify(people), core ? 1 : 0);
}

describe('P10.6 C-HAVEN', () => {
  it('only a dead messenger and their age\u2019s dead followers are eligible', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const fx = await makeHavenWorld(t);
      const { cookie, worldId, runner, messenger, followers, living, livingFollower } = fx;

      // A living person is 409 (alone, and alongside a dead messenger).
      let res = await postHaven(t, { cookie, worldId }, [living.id]);
      expect(res.statusCode).toBe(409);
      res = await postHaven(t, { cookie, worldId }, [messenger.id, living.id]);
      expect(res.statusCode).toBe(409);
      res = await postHaven(t, { cookie, worldId }, [messenger.id, livingFollower.id]);
      expect(res.statusCode).toBe(409);

      // Grant one haven to the dead messenger and two dead followers.
      res = await postHaven(t, { cookie, worldId }, [messenger.id, followers[0]!.id, followers[1]!.id]);
      expect(res.statusCode).toBe(201);
      const havenWorldId = (res.json() as { havenWorldId: string }).havenWorldId;
      expect(havenWorldId).toMatch(/^w_[a-z2-7]{12}$/);
      expect(t.worlds.get(havenWorldId)).not.toBeNull();

      // A second haven for the same messenger is 409.
      res = await postHaven(t, { cookie, worldId }, [messenger.id, followers[2]!.id]);
      expect(res.statusCode).toBe(409);

      // A person already in a haven is 409.
      res = await postHaven(t, { cookie, worldId }, [messenger.id, followers[0]!.id]);
      expect(res.statusCode).toBe(409);

      // A haven cannot grant havens.
      res = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${havenWorldId}/havens`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { humanIds: [messenger.id] },
      });
      expect(res.statusCode).toBe(409);

      // The original world is otherwise untouched by all of the above.
      expect(runner.sim.state.humans.find((h) => h.id === messenger.id)!.alive).toBe(false);
    } finally {
      await t.close();
    }
  });

  it('the haven world has no Murmur, no droughts, no wolves, aging and births off', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const fx = await makeHavenWorld(t);
      const { cookie, worldId, messenger, followers } = fx;
      const res = await postHaven(t, { cookie, worldId }, [messenger.id, ...followers.map((f) => f.id)]);
      expect(res.statusCode).toBe(201);
      const havenWorldId = (res.json() as { havenWorldId: string }).havenWorldId;
      const haven = t.worlds.get(havenWorldId)!;
      const state = haven.sim.state;

      expect(state.config.kind).toBe('haven');
      expect(state.config.name).toBe('Haven of Ash');
      expect(state.config.size).toBe('S');
      expect(state.config.murmur.enabled).toBe(false);
      expect(state.config.memoryDecay).toBe(false);
      expect(state.config.vows.addressMode).toBe('anyone');
      expect(state.config.vows.noWonders).toBe(fx.runner.sim.state.config.vows.noWonders);
      expect(state.herds.every((h) => h.kind !== 'wolf')).toBe(true);

      // Weather: no droughts in the table.
      ensureWeatherThrough(state, 400);
      for (let d = 0; d < 400; d++) {
        expect(weatherDay(state, d).regime, `day ${d}`).not.toBe('drought');
      }

      // Murmur never wakes or whispers over the first days.
      const events = haven.sim.step(4 * TICKS_PER_DAY);
      expect(state.murmurAwakeTick).toBeNull();
      expect(events.some((e) => e.type.startsWith('whisper') || e.type === 'murmur.awake')).toBe(false);
      expect(haven.sim.views.murmur().awake).toBe(false);

      // One hut per former household; all together by the meadow and a spring.
      const huts = state.structures.filter((s) => s.kind === 'hut' && s.builtTick !== null);
      expect(huts).toHaveLength(3);
      const [mx, my] = state.map!.meadow;
      for (const h of state.humans) {
        expect(Math.max(Math.abs(h.x - mx), Math.abs(h.y - my))).toBeLessThanOrEqual(8);
      }
      expect(
        state.map!.landmarks.some(
          (l) =>
            (l.kind === 'twin_springs' || l.kind === 'hot_spring') &&
            Math.max(Math.abs(l.x - mx), Math.abs(l.y - my)) <= 8,
        ),
      ).toBe(true);

      // Aging is off and births are off.
      const agesBefore = new Map(state.humans.map((h) => [h.id, (state.tick - h.birthTick) / TICKS_PER_YEAR]));
      const female = state.humans.find((h) => h.sex === 'F')!;
      const partner = state.humans.find((h) => h.sex === 'M')!;
      female.partnerId = partner.id;
      partner.partnerId = female.id;
      female.pregnantUntilTick = state.tick + 1;
      const populationBefore = state.humans.length;
      const birthTickBefore = state.tick;
      const beforeEvents = haven.sim.step(TICKS_PER_DAY);
      expect(state.humans.filter((h) => h.alive)).toHaveLength(populationBefore);
      expect(beforeEvents.some((e) => e.type === 'human.born')).toBe(false);
      for (const h of state.humans) {
        const age = (state.tick - h.birthTick) / TICKS_PER_YEAR;
        expect(age).toBeCloseTo(agesBefore.get(h.id)!, 5);
      }
      expect(state.tick).toBeGreaterThan(birthTickBefore);
      expect(female.pregnantUntilTick).not.toBeNull(); // the birth never happens

      // Creation is closed.
      expect(() =>
        haven.sim.createHuman({
          name: 'Newcomer',
          sex: 'F',
          x: mx,
          y: my,
          surprise: true,
        }),
      ).toThrow();
    } finally {
      await t.close();
    }
  });

  it('each person keeps name, sex, traits, top 20 memories, mutual bonds; faith and trust floors apply', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const fx = await makeHavenWorld(t);
      const { cookie, worldId, runner, messenger, followers } = fx;
      // Age at death is capped at 35; the young keep their own age.
      messenger.birthTick = runner.sim.tick - 66 * TICKS_PER_YEAR;
      followers[0]!.birthTick = runner.sim.tick - 24 * TICKS_PER_YEAR;
      messenger.traits = {
        curiosity: 0.11, diligence: 0.22, sociability: 0.33, empathy: 0.44,
        anxiety: 0.55, pride: 0.66, courage: 0.77,
      };
      messenger.appearance = { skin: 1, hair: 2, hairStyle: 3, clothingHue: 240 };
      messenger.belief.conception = 'The voice that made the river.';
      messenger.belief.faith = 12;
      messenger.belief.trustInVoice = 0.1;
      followers[0]!.belief.conception = 'A fire behind the stars.';
      followers[0]!.belief.faith = 91;
      followers[0]!.belief.trustInVoice = 0.93;
      // Bonds among the people: partner, tie, and mutual regard.
      runner.sim.state.ties.push(
        { a: messenger.id, b: followers[0]!.id, familiarity: 88, bond: 'partner' },
        { a: followers[0]!.id, b: followers[1]!.id, familiarity: 55, bond: 'friend' },
      );
      runner.sim.state.regards.push(
        { from: messenger.id, to: followers[0]!.id, affinity: 77, trust: 71, respect: 66 },
        { from: followers[0]!.id, to: messenger.id, affinity: 74, trust: 70, respect: 64 },
      );
      // 25 memories: only the top 20 by importance become core memories.
      for (let i = 1; i <= 25; i++) {
        addMemory(t, worldId, messenger.id, `memory number ${i}`, i, false, [followers[0]!.id]);
      }
      for (let i = 1; i <= 3; i++) addMemory(t, worldId, followers[0]!.id, `follower memory ${i}`, 8, false);

      const res = await postHaven(t, { cookie, worldId }, [
        messenger.id,
        followers[0]!.id,
        followers[1]!.id,
      ]);
      expect(res.statusCode).toBe(201);
      const havenWorldId = (res.json() as { havenWorldId: string }).havenWorldId;
      const haven = t.worlds.get(havenWorldId)!;
      const hm = haven.sim.state.humans.find((h) => h.id === messenger.id)!;
      const hf = haven.sim.state.humans.find((h) => h.id === followers[0]!.id)!;

      expect(hm.name).toBe('Ash');
      expect(hm.sex).toBe('F');
      expect(hm.traits).toEqual(messenger.traits);
      expect(hm.appearance).toEqual(messenger.appearance);
      expect((haven.sim.state.tick - hm.birthTick) / TICKS_PER_YEAR).toBeCloseTo(35, 0);
      expect((haven.sim.state.tick - hf.birthTick) / TICKS_PER_YEAR).toBeCloseTo(24, 0);
      expect(hf.name).toBe('Cedar');
      expect(hf.sex).toBe('M');
      expect(hm.belief.conception).toBe('The voice that made the river.');
      expect(hf.belief.conception).toBe('A fire behind the stars.');
      expect(hm.belief.faith).toBeGreaterThanOrEqual(80);
      expect(hm.belief.trustInVoice).toBeGreaterThanOrEqual(0.8);
      expect(hf.belief.faith).toBe(91);
      expect(hf.belief.trustInVoice).toBe(0.93);

      // Mutual bonds are kept.
      expect(hm.partnerId).toBe(hf.id);
      expect(hf.partnerId).toBe(hm.id);
      expect(haven.sim.state.ties).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ a: messenger.id, b: hf.id, familiarity: 88, bond: 'partner' }),
          expect.objectContaining({ a: hf.id, b: followers[1]!.id, familiarity: 55, bond: 'friend' }),
        ]),
      );
      expect(haven.sim.state.regards).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ from: messenger.id, to: hf.id, affinity: 77, trust: 71, respect: 66 }),
          expect.objectContaining({ from: hf.id, to: messenger.id, affinity: 74, trust: 70, respect: 64 }),
        ]),
      );

      // Top 20 memories become core memories in the haven.
      const memRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${havenWorldId}/humans/${messenger.id}/memories?limit=100`,
        headers: { cookie },
      });
      expect(memRes.statusCode).toBe(200);
      const body = memRes.json() as {
        items: Array<{ text: string; importance: number; core: boolean }>;
      };
      expect(body.items).toHaveLength(20);
      expect(body.items.every((m) => m.core)).toBe(true);
      expect(Math.min(...body.items.map((m) => m.importance))).toBe(6);
      expect(Math.max(...body.items.map((m) => m.importance))).toBe(25);
      const followerMem = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${havenWorldId}/humans/${followers[0]!.id}/memories?limit=100`,
        headers: { cookie },
      });
      expect((followerMem.json() as { items: Array<{ core: boolean }> }).items).toHaveLength(3);
      expect((followerMem.json() as { items: Array<{ core: boolean }> }).items.every((m) => m.core)).toBe(true);

      // The inspector shows the haven link on the dead person in the original world.
      const detailRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${worldId}/humans/${messenger.id}`,
        headers: { cookie },
      });
      const detail = detailRes.json() as HumanDetail;
      expect(detail.haven?.havenWorldId).toBe(havenWorldId);
      expect(detail.haven?.humanIds).toEqual([messenger.id, followers[0]!.id, followers[1]!.id]);
      expect(detail.havenEligible).toBe(false);
    } finally {
      await t.close();
    }
  });

  it('the original world is unchanged except one Ledger entry', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const fx = await makeHavenWorld(t);
      const { cookie, worldId, runner, messenger, followers } = fx;
      const snapshotBefore = runner.sim.snapshot();
      const tickBefore = runner.sim.tick;
      const eventCountBefore = (
        t.db.prepare('SELECT COUNT(*) AS n FROM events WHERE world_id = ?').get(worldId) as { n: number }
      ).n;
      const ledgerBefore = (
        t.db.prepare('SELECT COUNT(*) AS n FROM ledger WHERE world_id = ?').get(worldId) as { n: number }
      ).n;
      const humansBefore = JSON.stringify(runner.sim.state.humans);

      const res = await postHaven(t, { cookie, worldId }, [messenger.id, followers[0]!.id]);
      expect(res.statusCode).toBe(201);
      const havenWorldId = (res.json() as { havenWorldId: string }).havenWorldId;

      // No sim state changed.
      expect(Buffer.compare(snapshotBefore, runner.sim.snapshot())).toBe(0);
      expect(runner.sim.tick).toBe(tickBefore);
      expect(JSON.stringify(runner.sim.state.humans)).toBe(humansBefore);
      expect(
        (t.db.prepare('SELECT COUNT(*) AS n FROM events WHERE world_id = ?').get(worldId) as { n: number }).n,
      ).toBe(eventCountBefore);

      // Exactly one new Ledger entry, a haven.granted.
      const ledgerAfter = (
        t.db.prepare('SELECT COUNT(*) AS n FROM ledger WHERE world_id = ?').get(worldId) as { n: number }
      ).n;
      expect(ledgerAfter).toBe(ledgerBefore + 1);
      const ledgerRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${worldId}/ledger?limit=1`,
        headers: { cookie },
      });
      const entries = ledgerRes.json() as Array<{ kind: string; details: Record<string, unknown> }>;
      expect(entries[0]!.kind).toBe('haven.granted');
      expect(entries[0]!.details).toEqual({
        havenWorldId,
        humanIds: [messenger.id, followers[0]!.id],
      });

      // The new world exists and runs independently.
      const haven = t.worlds.get(havenWorldId)!;
      expect(haven.sim.tick).toBe(0);
      expect(haven.sim.state.humans).toHaveLength(2);
    } finally {
      await t.close();
    }
  });

  it('the haven appears in the world list marked as a haven', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const fx = await makeHavenWorld(t);
      const { cookie, worldId, messenger, followers } = fx;
      const res = await postHaven(t, { cookie, worldId }, [messenger.id, followers[0]!.id]);
      expect(res.statusCode).toBe(201);
      const havenWorldId = (res.json() as { havenWorldId: string }).havenWorldId;
      const listRes = await t.app.inject({ method: 'GET', url: '/api/worlds', headers: { cookie } });
      const list = listRes.json() as WorldSummary[];
      const haven = list.find((w) => w.id === havenWorldId)!;
      expect(haven).toBeDefined();
      expect(haven.kind).toBe('haven');
      expect(haven.name).toBe('Haven of Ash');
      expect(haven.parentWorldId).toBe(worldId);
      expect(haven.population).toBe(2);
      expect(list.find((w) => w.id === worldId)!.kind).toBe('world');
      const oneRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${havenWorldId}`,
        headers: { cookie },
      });
      expect((oneRes.json() as WorldSummary).kind).toBe('haven');
    } finally {
      await t.close();
    }
  });
});
