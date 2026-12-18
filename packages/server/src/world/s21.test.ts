import {
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_YEAR,
  type HumanDetail,
} from '@qh/contracts';
import {
  mockProvider,
  type Adapters,
  type RouteStatus,
} from '@qh/mind';
import { chooseMessenger, endAge, type Human } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function mockAdapters(mock: { adapter: Adapters['byTier']['fast'] }): Adapters {
  const ok: RouteStatus = { provider: 'anthropic', model: 'claude-mock', status: 'ok' };
  return {
    byTier: { smart: mock.adapter, fast: mock.adapter, bulk: mock.adapter },
    status: { smart: { ...ok }, fast: { ...ok }, bulk: { ...ok } },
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

interface HavenFixture {
  cookie: string;
  worldId: string;
  runner: WorldRunner;
  people: Human[];
}

async function deadFaithful(t: TestApp): Promise<HavenFixture> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { cookie, origin: TEST_ORIGIN },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 21, size: 'S', name: 'S21 isle' } },
  });
  expect(res.statusCode).toBe(201);
  const worldId = (res.json() as { id: string }).id;
  const runner = t.worlds.get(worldId)!;
  const sim = runner.sim;
  const [mx, my] = sim.state.map!.meadow;
  const names: Array<[string, 'F' | 'M', number]> = [
    ['Ash', 'F', 39],
    ['Cedar', 'M', 31],
    ['Birch', 'F', 27],
    ['Dara', 'M', 22],
  ];
  const people: Human[] = [];
  names.forEach(([name, sex, ageYears], i) => {
    const humanId = sim.createHuman({
      name,
      sex,
      ageYears,
      x: Math.min(sim.state.map!.size - 1, mx + i),
      y: my,
      surprise: true,
    }).humanId;
    people.push(sim.state.humans.find((h) => h.id === humanId)!);
  });
  const [messenger, ...followers] = people;
  if (!messenger || chooseMessenger(sim.state, messenger.id) !== 'ok') throw new Error('messenger');
  sim.state.eventBuffer.splice(0);
  for (const f of followers) f.belief.messenger = { messengerId: messenger.id, status: 'follower' };
  // Bonds and memories kept into the haven.
  messenger.partnerId = followers[0]!.id;
  followers[0]!.partnerId = messenger.id;
  followers[0]!.parents = [messenger.id, null];
  messenger.children = [followers[0]!.id];
  sim.state.ties.push(
    { a: messenger.id, b: followers[0]!.id, familiarity: 90, bond: 'partner' },
    { a: followers[1]!.id, b: followers[2]!.id, familiarity: 60, bond: 'friend' },
  );
  sim.state.regards.push(
    { from: messenger.id, to: followers[0]!.id, affinity: 80, trust: 75, respect: 70 },
    { from: followers[0]!.id, to: messenger.id, affinity: 78, trust: 73, respect: 68 },
  );
  followers[1]!.traits = {
    curiosity: 0.9, diligence: 0.2, sociability: 0.5, empathy: 0.4,
    anxiety: 0.3, pride: 0.6, courage: 0.7,
  };
  messenger.belief.conception = 'The one who set the stars in their places.';
  messenger.belief.faith = 20;
  messenger.belief.trustInVoice = 0.3;
  for (const p of people) {
    let id = (t.db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM memories WHERE world_id = ?').get(worldId) as { id: number }).id;
    for (let k = 1; k <= 21; k++) {
      t.db
        .prepare(
          `INSERT INTO memories (world_id, id, human_id, tick, kind, text, importance, people_json, tags_json, core)
           VALUES (?, ?, ?, 0, 'observation', ?, ?, '[]', '[]', 0)`,
        )
        .run(worldId, id++, p.id, `${p.name} remembers day ${k}`, 5 + k);
    }
  }
  for (const h of people) {
    h.alive = false;
    h.deathTick = sim.tick;
    h.deathCause = 'illness';
  }
  endAge(sim.state, 'death');
  return { cookie, worldId, runner, people };
}

/** S21 The haven: the messenger and 3 followers have died; grant the haven,
 *  verify their lives are kept, converse with a resident, and prove the
 *  original world is unchanged. */
describe('S21 The haven', () => {
  it('the dead faithful wake in a haven and answer the Creator', async () => {
    let now = 1_700_000_000_000;
    const mock = mockProvider({
      script: [{ kind: 'REPLY', output: replyOutput('I am still here, Ash.') }],
    });
    const t = await makeTestApp({ now: () => now, adapters: () => mockAdapters(mock) });
    try {
      const fx = await deadFaithful(t);
      const { cookie, worldId, runner, people } = fx;
      const [messenger, ...followers] = people;
      const originalSnapshot = runner.sim.snapshot();
      const originalTick = runner.sim.tick;

      const grant = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${worldId}/havens`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { humanIds: people.map((p) => p.id) },
      });
      expect(grant.statusCode).toBe(201);
      const havenWorldId = (grant.json() as { havenWorldId: string }).havenWorldId;
      const haven = t.worlds.get(havenWorldId)!;
      expect(haven.sim.state.config.name).toBe('Haven of Ash');
      expect(haven.sim.state.humans).toHaveLength(4);

      // 4 adults with their names, traits, core memories and bonds.
      for (const old of people) {
        const h = haven.sim.state.humans.find((x) => x.id === old.id)!;
        expect(h).toBeDefined();
        expect(h.alive).toBe(true);
        expect(h.name).toBe(old.name);
        expect(h.sex).toBe(old.sex);
        expect(h.traits).toEqual(old.traits);
        expect((haven.sim.state.tick - h.birthTick) / TICKS_PER_YEAR).toBeGreaterThanOrEqual(16);
        expect((haven.sim.state.tick - h.birthTick) / TICKS_PER_YEAR).toBeLessThanOrEqual(35);
        const mem = (
          t.db
            .prepare('SELECT COUNT(*) AS n FROM memories WHERE world_id = ? AND human_id = ? AND core = 1')
            .get(havenWorldId, old.id) as { n: number }
        ).n;
        expect(mem).toBe(20);
      }
      const hm = haven.sim.state.humans.find((h) => h.id === messenger!.id)!;
      const partner = haven.sim.state.humans.find((h) => h.id === followers[0]!.id)!;
      expect(hm.partnerId).toBe(partner.id);
      expect(partner.partnerId).toBe(hm.id);
      expect(partner.parents[0]).toBe(hm.id);
      expect(hm.children).toContain(partner.id);
      expect(haven.sim.state.ties.some((tie) => tie.a === hm.id && tie.b === partner.id && tie.familiarity === 90)).toBe(true);
      expect(hm.belief.conception).toBe('The one who set the stars in their places.');
      expect(hm.belief.faith).toBeGreaterThanOrEqual(80);
      expect(hm.belief.trustInVoice).toBeGreaterThanOrEqual(0.8);

      // The Creator can talk with a haven resident and gets a scripted reply.
      const resident = followers[0]!;
      expect(haven.sim.state.config.vows.addressMode).toBe('anyone');
      const threadRes = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${havenWorldId}/threads`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { humanIds: [resident.id] },
      });
      expect(threadRes.statusCode).toBe(200);
      const threadId = (threadRes.json() as { id: number }).id;
      const postRes = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${havenWorldId}/threads/${threadId}/messages`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { text: 'Are you at peace, Cedar?' },
      });
      expect(postRes.statusCode).toBe(200);
      // Pump the haven through the next hour boundaries so the reply lands.
      haven.setSpeed(1);
      let replied = false;
      for (let i = 0; i < 20 && !replied; i++) {
        now += 1000;
        haven.pump(now);
        await flush();
        await sleep(30);
        replied =
          (t.db
            .prepare("SELECT COUNT(*) AS n FROM messages WHERE world_id = ? AND kind = 'reply'")
            .get(havenWorldId) as { n: number }).n > 0;
      }
      expect(replied, 'the haven resident answered').toBe(true);
      const msgsRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${havenWorldId}/threads/${threadId}/messages`,
        headers: { cookie },
      });
      const msgs = msgsRes.json() as Array<{
        author: { kind: string; humanId?: number; name?: string };
        kind: string;
        text: string;
      }>;
      const reply = msgs.find((m) => m.kind === 'reply')!;
      expect(reply).toBeDefined();
      expect(reply.author.kind).toBe('human');
      expect(reply.author.humanId).toBe(resident.id);
      expect(reply.text).toBe('I am still here, Ash.');

      // The original world is unchanged: same snapshot, tick, dead still dead.
      expect(Buffer.compare(originalSnapshot, runner.sim.snapshot())).toBe(0);
      expect(runner.sim.tick).toBe(originalTick);
      for (const old of people) {
        expect(runner.sim.state.humans.find((h) => h.id === old.id)!.alive).toBe(false);
      }
      const originalDetail = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${worldId}/humans/${messenger!.id}`,
        headers: { cookie },
      });
      expect((originalDetail.json() as HumanDetail).haven?.havenWorldId).toBe(havenWorldId);
    } finally {
      await sleep(20);
      await t.close();
    }
  }, 20_000);
});
