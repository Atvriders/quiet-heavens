// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-RESTART. The server dies without warning (a power cut, a kill) and loses the time since the last snapshot. In v1.2.0 the
// message was then answered with the logged output of some other request: the server crashed as soon as that world ran, at every
// start. And whatever had been written about the lost hours, answers included, stayed beside what happened afterwards. The
// people a player had just shaped were gone.
import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { mockProvider, type Adapters, type RouteStatus } from '@qh/mind';
import { Sim, createMindRequest } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import { newWorldId } from '../world/ids.js';
import { WorldRegistry, type WorldRunner } from '../world/registry.js';

interface Fixture { t: TestApp; clock: { now: number }; runner: WorldRunner; ash: number; birch: number; snapshotTick: number }

/** A world with two people, a snapshot, and nothing that stops it by itself. */
async function fixture(adapters?: () => Adapters): Promise<Fixture> {
  const clock = { now: 1_700_000_000_000 };
  const t = await makeTestApp({ now: () => clock.now, ...(adapters ? { adapters } : {}) });
  const off = Object.fromEntries(Object.keys(t.app.qhStore.get().ui.autoPause).map((k) => [k, false])) as ReturnType<typeof t.app.qhStore.get>['ui']['autoPause'];
  t.app.qhStore.put({ ai: { preset: 'eco' }, ui: { autoPause: off } } as Parameters<typeof t.app.qhStore.put>[0]);
  const runner = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'Broken isle' });
  const [x, y] = runner.sim.state.map!.meadow;
  const [ash, birch] = (['Ash', 'Birch'] as const).map((name, i) => runner.sim.createHuman({ name, sex: i ? 'M' : 'F', x, y, surprise: true, ageYears: 25 }).humanId) as [number, number];
  play(runner, clock, 3);
  runner.setSpeed(0);
  return { t, clock, runner, ash, birch, snapshotTick: runner.sim.tick };
}

/** Lets time run at 1x for that many ticks. */
function play(runner: WorldRunner, clock: { now: number }, ticks: number): void {
  const end = runner.sim.tick + ticks;
  runner.setSpeed(1);
  for (let i = 0; i < 2000 && runner.sim.tick < end; i++) {
    clock.now += 100;
    runner.pump(clock.now);
  }
}

const count = (t: TestApp, world: string, table: string, where: string): number =>
  (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE world_id = ? AND ${where}`).get(world) as { n: number }).n;
const thread = (t: TestApp, world: string) => t.db.prepare('SELECT author, text, status FROM messages WHERE world_id = ? ORDER BY id').all(world) as Array<{ author: string; text: string; status: string }>;

/** The process dies here and the server starts again: only the database is left. */
function restart(f: Fixture): WorldRunner {
  const registry = new WorldRegistry({ db: f.t.db, now: () => f.clock.now, mind: f.t.mind, settings: () => f.t.app.qhStore.get() });
  registry.loadAll();
  return registry.get(f.runner.id) as WorldRunner;
}

/** Birch asks for a plan, then the Creator speaks to Ash and is answered, all after the last snapshot. */
async function talkInLostHours(f: Fixture): Promise<string> {
  const { t, clock, runner } = f;
  createMindRequest(runner.sim.state, 'PLAN', [runner.sim.state.humans.find((h) => h.id === f.birch)!], {}, { priority: 0 });
  play(runner, clock, 2);
  const id = t.threads.create(runner.id, { humanIds: [f.ash] }).id;
  t.threads.post(runner.id, id, { text: 'Hello Ash. Are you well?' });
  for (let i = 0; i < 50 && thread(t, runner.id).length < 2; i++) {
    play(runner, clock, 6);
    await new Promise((r) => setTimeout(r, 10));
  }
  const rows = thread(t, runner.id);
  expect(rows.map((m) => m.author)).toEqual(['creator', `human:${f.ash}`]);
  expect(count(t, runner.id, 'snapshots', `tick > ${f.snapshotTick}`)).toBe(0);
  return rows[1]!.text;
}

describe('C-RESTART: the server died without warning', () => {
  it('what the Creator does is saved at once: people shaped in a world that has never run, and a vow', async () => {
    const t = await makeTestApp();
    try {
      const setup = await t.app.inject({ method: 'POST', url: '/api/setup', headers: { origin: TEST_ORIGIN }, payload: { setupCode: t.code, passphrase: 'correct horse battery', ai: { preset: 'eco' } } });
      const headers = { origin: TEST_ORIGIN, cookie: String(setup.headers['set-cookie']).split(';')[0]! };
      const post = async (url: string, payload: object) => (await t.app.inject({ method: 'POST', url, headers, payload })).json() as { id: string };
      const { id } = await post('/api/worlds', { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'New isle' } });
      const [x, y] = t.worlds.get(id)!.sim.state.map!.meadow;
      for (const name of ['Ash', 'Birch', 'Cedar']) await post(`/api/worlds/${id}/humans`, { name, sex: 'F', x, y, surprise: true });
      const vow = !t.worlds.get(id)!.sim.state.config.vows.noWonders;
      await post(`/api/worlds/${id}/vows`, { vow: 'noWonders', value: vow });

      const again = new WorldRegistry({ db: t.db, now: Date.now, mind: t.mind, settings: () => t.app.qhStore.get() });
      again.loadAll();
      const { state } = again.get(id)!.sim;
      expect(state.humans.map((h) => h.name)).toEqual(['Ash', 'Birch', 'Cedar']);
      expect(state.config.vows.noWonders).toBe(vow);
    } finally {
      await t.close();
    }
  }, 60_000);

  it('the world runs again, the message is answered once, and nothing remains of the lost hours', async () => {
    const f = await fixture();
    const { t, clock } = f;
    try {
      await talkInLostHours(f);
      const runner = restart(f);
      expect(runner.sim.tick).toBe(f.snapshotTick);
      const later = `tick > ${f.snapshotTick}`;
      expect({
        messages: count(t, runner.id, 'messages', `${later} AND author <> 'creator'`),
        memories: count(t, runner.id, 'memories', later),
        events: count(t, runner.id, 'events', later),
        ledger: count(t, runner.id, 'ledger', `${later} AND kind <> 'creator.message'`),
      }).toEqual({ messages: 0, memories: 0, events: 0, ledger: 0 });

      play(runner, clock, 144);
      expect(runner.sim.tick).toBeGreaterThanOrEqual(f.snapshotTick + 144);
      expect(thread(t, runner.id)).toMatchObject([
        { author: 'creator', text: 'Hello Ash. Are you well?', status: 'delivered' },
        { author: `human:${f.ash}`, text: expect.any(String) as string },
      ]);
    } finally {
      await t.close();
    }
  }, 60_000);

  it('an answer the AI has already given is used again, not paid for again', async () => {
    const tags = { mentionsCreator: true, stanceToCreator: 0.5, thinksOfCreator: true, signature: 'none', emotions: ['hope'] };
    const answer = { reply: 'I hear you. Stay a while.', conception: 'A voice that stays.', memory: { text: 'The voice stayed with me.', importance: 7 }, willDo: null, tellOthers: false, coin: [], thought: '', tags };
    const mock = mockProvider({ model: 'claude-mock', script: [{ kind: 'REPLY', output: answer }] });
    const route = (): RouteStatus => ({ provider: 'anthropic', model: 'claude-mock', status: 'ok' });
    const f = await fixture(() => ({ byTier: { smart: mock.adapter, fast: mock.adapter, bulk: mock.adapter }, status: { smart: route(), fast: route(), bulk: route() } }));
    try {
      expect(await talkInLostHours(f)).toBe(answer.reply);
      const asked = () => mock.prompts.filter((p) => p.kind === 'REPLY').length;
      expect(asked()).toBe(1);
      const runner = restart(f);
      play(runner, f.clock, 12);
      await new Promise((r) => setTimeout(r, 50));
      play(runner, f.clock, 12);
      expect(thread(f.t, runner.id).map((m) => m.text)).toEqual(['Hello Ash. Are you well?', answer.reply]);
      expect(asked()).toBe(1);
    } finally {
      await f.t.close();
    }
  }, 60_000);

  it('the dead in a haven keep the memories of their old life', async () => {
    const f = await fixture();
    try {
      const id = newWorldId();
      const config = { ...DEFAULT_WORLD_CONFIG, seed: 4, size: 'S' as const, name: 'Haven of Ash', kind: 'haven' as const };
      f.t.worlds.adopt(id, config, Sim.create({ worldId: id, config }));
      f.t.mind.store(id).add({ humanId: 1, tick: 90_000, kind: 'revelation', text: 'The voice stayed with me to the end.', importance: 9, people: [], tags: ['voice'], core: true });
      restart(f);
      expect(count(f.t, id, 'memories', '1 = 1')).toBe(1);
    } finally {
      await f.t.close();
    }
  }, 60_000);
});
