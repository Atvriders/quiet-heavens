// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-TALK. In v1.2.0 nobody answered while the world was paused: the page said "Ash is answering…" until the player pressed
// play, and the world pauses itself exactly when someone prays. Now the Creator's own conversation goes on while time stands still.
import { DEFAULT_WORLD_CONFIG, MESSAGE_MAX, type MessageView } from '@qh/contracts';
import { mockProvider, type Adapters, type RouteStatus } from '@qh/mind';
import { createMindRequest } from '@qh/sim';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import { WorldRegistry, type WorldRunner } from '../world/registry.js';

interface World { id: string; cookie: string; runner: WorldRunner; ash: number; birch: number }

async function world(t: TestApp): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({ method: 'POST', url: '/api/worlds', headers: { origin: TEST_ORIGIN, cookie }, payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'Still isle' } } });
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [x, y] = runner.sim.state.map!.meadow;
  const [ash, birch] = (['Ash', 'Birch'] as const).map((name, i) => runner.sim.createHuman({ name, sex: i ? 'M' : 'F', x, y, surprise: true }).humanId) as [number, number];
  return { id, cookie, runner, ash, birch };
}

/** Says something the way the page does; returns the thread. */
async function say(t: TestApp, w: World, who: { humanIds: number[] } | { murmur: true }, text: string, kind: 'speech' | 'commandment' = 'speech'): Promise<number> {
  const headers = { origin: TEST_ORIGIN, cookie: w.cookie };
  const thread = (await t.app.inject({ method: 'POST', url: `/api/worlds/${w.id}/threads`, headers, payload: who })).json() as { id: number };
  const sent = await t.app.inject({ method: 'POST', url: `/api/worlds/${w.id}/threads/${thread.id}/messages`, headers, payload: { text, kind } });
  expect(sent.statusCode).toBe(200);
  return thread.id;
}

async function messages(t: TestApp, w: World, thread: number): Promise<MessageView[]> {
  return (await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/threads/${thread}/messages`, headers: { cookie: w.cookie } })).json() as MessageView[];
}

/** Lets the paused world take its turns. */
async function turns(runner: WorldRunner, n = 5): Promise<void> {
  for (let i = 0; i < n; i++) {
    runner.pump();
    await new Promise((r) => setTimeout(r, 5));
  }
}

function slowAi(delayMs: number): () => Adapters {
  const reply = { reply: 'I hear you. Stay a while.', conception: 'A voice that stays.', memory: { text: 'The voice stayed with me.', importance: 7 }, willDo: null, tellOthers: false, coin: [], thought: '', tags: { mentionsCreator: true, stanceToCreator: 0.5, thinksOfCreator: true, signature: 'none', emotions: ['hope'] } };
  const { adapter } = mockProvider({ model: 'claude-mock', delayMs, script: [{ kind: 'REPLY', output: reply }] });
  const route = (): RouteStatus => ({ provider: 'anthropic', model: 'claude-mock', status: 'ok' });
  return () => ({ byTier: { smart: adapter, fast: adapter, bulk: adapter }, status: { smart: route(), fast: route(), bulk: route() } });
}

const applied = (t: TestApp, w: World, requestId: string) =>
  (t.db.prepare('SELECT applied_tick FROM mind_log WHERE world_id = ? AND request_id = ?').get(w.id, requestId) as { applied_tick: number | null } | undefined)?.applied_tick ?? null;

describe('C-TALK: people answer while the world is paused', () => {
  it('a person answers in a world that has never been started, the page hears it, and no time passes', async () => {
    const t = await makeTestApp();
    await t.app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const w = await world(t);
      const address = t.app.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const heard: Array<{ t: string; message?: MessageView }> = [];
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?world=${w.id}`, { headers: { cookie: w.cookie, origin: `http://127.0.0.1:${port}` } });
      ws.on('message', (data) => heard.push(JSON.parse(String(data)) as (typeof heard)[number]));
      for (let i = 0; i < 100 && !heard.some((m) => m.t === 'hello'); i++) await new Promise((r) => setTimeout(r, 20));

      const tick = w.runner.sim.tick;
      const thread = await say(t, w, { humanIds: [w.ash, w.birch] }, 'Good morning. Are you well?');
      // Nobody presses play and nothing here drives the world: it has to answer by itself.
      for (let i = 0; i < 100 && (await messages(t, w, thread)).length < 3; i++) await new Promise((r) => setTimeout(r, 20));
      const rows = await messages(t, w, thread);
      expect(rows.map((m) => (m.author.kind === 'human' ? m.author.name : m.author.kind)).sort()).toEqual(['Ash', 'Birch', 'creator']);
      expect(rows[0]).toMatchObject({ author: { kind: 'creator' }, status: 'delivered' });
      expect(w.runner.speed).toBe(0);
      expect(w.runner.sim.tick).toBe(tick);
      for (let i = 0; i < 100 && heard.filter((m) => m.t === 'chat').length < 3; i++) await new Promise((r) => setTimeout(r, 20));
      expect(heard.filter((m) => m.t === 'chat').map((m) => m.message!.author.kind)).toEqual(['creator', 'human', 'human']);
      ws.close();
    } finally {
      await t.close();
    }
  }, 30_000);

  it('a commandment becomes a rule, and the Murmur answers too', async () => {
    const t = await makeTestApp();
    try {
      const w = await world(t);
      const tick = w.runner.sim.tick;
      await say(t, w, { humanIds: [w.ash] }, 'Do not eat the fruit of the Violet Tree', 'commandment');
      await turns(w.runner);
      const covenant = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/covenant`, headers: { cookie: w.cookie } });
      expect(covenant.json()).toMatchObject([{ mode: 'FORBID', action: 'EAT_FROM' }]);

      const thread = await say(t, w, { murmur: true }, 'Who are you?');
      await turns(w.runner);
      expect((await messages(t, w, thread)).map((m) => m.author.kind)).toEqual(['creator', 'murmur']);
      expect(w.runner.sim.tick).toBe(tick);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('a message has room for 2,000 characters and no more', async () => {
    const t = await makeTestApp();
    try {
      const w = await world(t);
      expect(MESSAGE_MAX).toBe(2000);
      const thread = await say(t, w, { humanIds: [w.ash] }, 'a'.repeat(MESSAGE_MAX));
      const longer = await t.app.inject({ method: 'POST', url: `/api/worlds/${w.id}/threads/${thread}/messages`, headers: { origin: TEST_ORIGIN, cookie: w.cookie }, payload: { text: 'a'.repeat(MESSAGE_MAX + 1), kind: 'speech' } });
      expect(longer.statusCode).toBe(400);
      expect(longer.json()).toMatchObject({ error: 'invalid_input' });
      expect((await messages(t, w, thread)).filter((m) => m.author.kind === 'creator')).toHaveLength(1);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('everything else waits until time goes on, and a quiet pause costs nothing', async () => {
    let now = 1_700_000_000_000;
    const t = await makeTestApp({ now: () => now });
    try {
      const w = await world(t);
      const state = w.runner.sim.state;
      const plan = createMindRequest(state, 'PLAN', [state.humans.find((h) => h.id === w.birch)!], {}, { priority: 0 });
      let saved = 0;
      const snapshot = w.runner.snapshot.bind(w.runner);
      w.runner.snapshot = (reason) => {
        saved += 1;
        snapshot(reason);
      };
      const thread = await say(t, w, { humanIds: [w.ash] }, 'Good morning. Are you well?');
      await turns(w.runner, 20);
      expect(await messages(t, w, thread)).toHaveLength(2);
      expect(saved).toBe(1);
      // Birch's plan for the day is ready, but it belongs to the next hour.
      expect(state.mindRequests.some((r) => r.id === plan.id)).toBe(true);
      expect(applied(t, w, plan.id)).toBeNull();

      w.runner.setSpeed(1);
      for (let i = 0; i < 8; i++) {
        now += 1000;
        w.runner.pump(now);
      }
      expect(w.runner.sim.state.mindRequests.some((r) => r.id === plan.id)).toBe(false);
      expect(applied(t, w, plan.id)).toBeGreaterThan(plan.createdTick);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('an answer from a slow AI lands while the world is still paused', async () => {
    const t = await makeTestApp({ adapters: slowAi(150) });
    try {
      const w = await world(t);
      const tick = w.runner.sim.tick;
      const thread = await say(t, w, { humanIds: [w.ash] }, 'Stay with me.');
      await turns(w.runner, 3);
      expect(await messages(t, w, thread)).toHaveLength(1);
      for (let i = 0; i < 100 && (await messages(t, w, thread)).length < 2; i++) await turns(w.runner, 5);
      expect((await messages(t, w, thread)).at(-1)).toMatchObject({ text: 'I hear you. Stay a while.', tick });
      expect(w.runner.sim.tick).toBe(tick);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('a restart keeps what was said and ordered during the pause, and nobody answers twice', async () => {
    const t = await makeTestApp();
    try {
      const w = await world(t);
      const thread = await say(t, w, { humanIds: [w.ash] }, 'Do not eat the fruit of the Violet Tree', 'commandment');
      await turns(w.runner);
      expect(await messages(t, w, thread)).toHaveLength(2);

      // The process dies here, without a clean shutdown.
      const again = new WorldRegistry({ db: t.db, now: Date.now, mind: t.mind });
      again.loadAll();
      const runner = again.get(w.id) as WorldRunner;
      await turns(runner);
      expect(await messages(t, w, thread)).toHaveLength(2);
      const ash = runner.sim.state.humans.find((h) => h.id === w.ash)!;
      expect(runner.sim.state.rules).toHaveLength(1);
      expect(ash.belief).toMatchObject({ heardVoice: true, knownRules: [{ ruleId: (runner.sim.state.rules[0] as { id: number }).id }] });
    } finally {
      await t.close();
    }
  }, 30_000);
});
