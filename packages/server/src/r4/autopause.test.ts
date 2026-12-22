// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-AUTOPAUSE. In v1.2.0 every prayer stopped the world (25 times in 29 days), the page stopped it again for every birth
// and death by a rule of its own, six of the eight switches in the settings did nothing, and the page was never told: time
// stood still, the play button stayed lit, and nothing said why. Now the server alone decides, and says why in a sentence.
import { DEFAULT_SETTINGS, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, type MindResult, type PauseTrigger, type SimEvent } from '@qh/contracts';
import { Sim, createMindRequest, type Human, type WorldState } from '@qh/sim';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import { pauseFor } from '../world/autoPause.js';
import type { WorldRunner } from '../world/registry.js';

const ALL_ON = Object.fromEntries(Object.keys(DEFAULT_SETTINGS.ui.autoPause).map((k) => [k, true])) as Record<PauseTrigger, boolean>;

function village(n: number): { state: WorldState; people: Human[] } {
  const sim = Sim.create({ worldId: 'w_r4pause', config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S' } });
  const [x, y] = sim.state.map!.meadow;
  const names = ['Ash', 'Birch', 'Cedar', 'Dune'];
  for (let i = 0; i < n; i++) sim.createHuman({ name: names[i] ?? `Folk${String.fromCharCode(65 + i)}`, sex: i % 2 ? 'M' : 'F', x, y, surprise: true, ageYears: 30 });
  sim.state.tick = 100 * TICKS_PER_DAY;
  for (const h of sim.state.humans) h.knowledge = [];
  return { state: sim.state, people: sim.state.humans };
}

let seq = 0;
const event = (state: WorldState, e: Record<string, unknown>): SimEvent => ({ seq: ++seq, tick: state.tick, ...e }) as unknown as SimEvent;
const said = (state: WorldState, e: Record<string, unknown>, on = ALL_ON): string | null => pauseFor(state, [event(state, e)], on)?.text ?? null;

function dies(state: WorldState, h: Human, cause = 'dehydration'): Record<string, unknown> {
  h.alive = false;
  h.deathTick = state.tick;
  return { type: 'human.died', humanId: h.id, cause };
}

describe('C-AUTOPAUSE: what is worth stopping the world for', () => {
  it('a prayer, unless another one from the last 30 days is still waiting', () => {
    const { state, people } = village(3);
    const [ash, birch] = people as [Human, Human];
    const prayer = (id: number, h: Human, daysAgo = 0) => {
      state.prayers.push({ id, humanId: h.id, tick: state.tick - daysAgo * TICKS_PER_DAY, text: 'Rain, please.', status: 'open', chargedThroughDay: 0 });
      return { type: 'prayer', prayerId: id, humanId: h.id, text: 'Rain, please.', to: 'creator' };
    };
    const first = pauseFor(state, [event(state, prayer(1, ash))], ALL_ON);
    expect(first).toEqual({ trigger: 'prayer', tick: state.tick, humanId: ash.id, prayerId: 1, text: 'Ash prayed to you.' });
    expect(said(state, prayer(2, birch))).toBeNull();
    for (const p of state.prayers) p.status = 'answered';
    expect(said(state, prayer(3, birch))).toBe('Birch prayed to you.');
    state.prayers.splice(0);
    prayer(4, ash, 31);
    expect(said(state, prayer(5, birch))).toBe('Birch prayed to you.');
    expect(said(state, { type: 'prayer', prayerId: null, humanId: ash.id, text: 'River, rise.', to: 7 })).toBeNull();
  });

  it('every death while 20 or fewer live, and after that the death of someone who leads', () => {
    const small = village(20);
    expect(said(small.state, dies(small.state, small.people[2]!))).toBe('Cedar has died of thirst.');
    const { state, people } = village(24);
    expect(said(state, dies(state, people[2]!, 'old_age'))).toBeNull();
    people[1]!.roles = ['priest'];
    expect(said(state, dies(state, people[1]!, 'violence'))).toBe('Birch was killed.');
    state.messengerId = people[0]!.id;
    expect(said(state, dies(state, people[0]!, 'exposure'))).toBe('Ash has died of the cold.');
  });

  it('a discovery nobody else alive has made', () => {
    const { state, people } = village(3);
    const [ash, birch] = people as [Human, Human];
    ash.knowledge = ['FIRE'];
    expect(said(state, { type: 'human.discovered', humanId: ash.id, discovery: 'FIRE' })).toBe('Ash has worked out how to make fire.');
    birch.knowledge = ['FIRE'];
    expect(said(state, { type: 'human.discovered', humanId: birch.id, discovery: 'FIRE' })).toBeNull();
    dies(state, ash);
    expect(said(state, { type: 'human.discovered', humanId: birch.id, discovery: 'FIRE' })).toBe('Birch has worked out how to make fire.');
  });

  it('a whisper that was heard, once in 30 days', () => {
    const { state, people } = village(3);
    const whisper = { type: 'whisper', targetId: people[0]!.id, text: 'Nobody listens.', perceived: true };
    expect(said(state, { ...whisper, perceived: false })).toBeNull();
    expect(said(state, whisper)).toBe('Ash heard a whisper from the Murmur.');
    state.murmur.whispers.push({ perceivedTick: state.tick - 10 * TICKS_PER_DAY, perceived: true } as WorldState['murmur']['whispers'][number]);
    expect(said(state, whisper)).toBeNull();
    state.murmur.whispers[0]!.perceivedTick = state.tick - 31 * TICKS_PER_DAY;
    expect(said(state, whisper)).toBe('Ash heard a whisper from the Murmur.');
  });

  it('a people that parts from another, and a birth', () => {
    const { state, people } = village(6);
    const ids = people.slice(0, 4).map((h) => h.id);
    expect(said(state, { type: 'people.founded', peopleId: 2, parentId: 1, leaderId: ids[2], memberIds: ids })).toBe('Cedar has led 4 people away to live on their own.');
    expect(said(state, { type: 'people.founded', peopleId: 1, parentId: null, leaderId: null, memberIds: ids })).toBeNull();
    expect(said(state, { type: 'human.born', humanId: 9, motherId: ids[0], fatherId: ids[1] })).toBe('A child was born to Ash and Birch.');
  });

  it('the first followers and then round numbers of them, counting each person once', () => {
    const { state, people } = village(13);
    state.messengerId = people[0]!.id;
    const heard: number[] = [];
    const follow = (h: Human) => {
      state.tick += 1;
      (state.followerLog ??= []).push({ humanId: h.id, messengerId: people[0]!.id, status: 'follower', tick: state.tick });
      if (said(state, { type: 'follower.changed', humanId: h.id, status: 'follower' })) heard.push(people.indexOf(h));
    };
    for (const h of people.slice(1)) follow(h);
    expect(heard).toEqual([1, 2, 3, 10]);
    follow(people[1]!);
    expect(heard).toEqual([1, 2, 3, 10]);
    expect(said(state, { type: 'follower.changed', humanId: people[2]!.id, status: 'recanted' })).toBeNull();
  });

  it('someone who sees further than anyone else alive', () => {
    const { state, people } = village(3);
    people[0]!.belief.awareness = 2;
    expect(said(state, { type: 'awareness.changed', humanId: people[0]!.id, level: 2 })).toBe('Ash thinks the sign in the world means something.');
    people[1]!.belief.awareness = 2;
    expect(said(state, { type: 'awareness.changed', humanId: people[1]!.id, level: 2 })).toBeNull();
    people[1]!.belief.awareness = 3;
    expect(said(state, { type: 'awareness.changed', humanId: people[1]!.id, level: 3 })).toBe('Birch believes that someone made the world.');
  });

  it('each switch in the settings turns its own trigger off, and the most important news is the one shown', () => {
    const { state, people } = village(3);
    state.prayers.push({ id: 1, humanId: people[0]!.id, tick: state.tick, text: 'Rain.', status: 'open', chargedThroughDay: 0 });
    const both = [
      event(state, { type: 'human.discovered', humanId: people[1]!.id, discovery: 'COOKING' }),
      event(state, { type: 'prayer', prayerId: 1, humanId: people[0]!.id, text: 'Rain.', to: 'creator' }),
    ];
    expect(pauseFor(state, both, ALL_ON)?.trigger).toBe('prayer');
    expect(pauseFor(state, both, { ...ALL_ON, prayer: false })?.trigger).toBe('discovery');
    expect(pauseFor(state, both, { ...ALL_ON, prayer: false, discovery: false })).toBeNull();
    expect(said(state, { type: 'weather.day' })).toBeNull();
  });
});

interface Msg {
  t: string;
  [k: string]: unknown;
}

async function world(t: TestApp): Promise<{ id: string; cookie: string; runner: WorldRunner; ash: number; birch: number }> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({ method: 'POST', url: '/api/worlds', headers: { origin: TEST_ORIGIN, cookie }, payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'Pause isle' } } });
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [x, y] = runner.sim.state.map!.meadow;
  const [ash, birch] = (['Ash', 'Birch'] as const).map((name, i) => runner.sim.createHuman({ name, sex: i ? 'M' : 'F', x, y, surprise: true }).humanId) as [number, number];
  return { id, cookie, runner, ash, birch };
}

function prayer(runner: WorldRunner, humanId: number): MindResult {
  const h = runner.sim.state.humans.find((q) => q.id === humanId)!;
  const req = createMindRequest(runner.sim.state, 'PLAN', [h], {}, { priority: 0 });
  return {
    requestId: req.id, worldId: runner.id, kind: 'PLAN', ok: true, source: 'template', memoriesWritten: [],
    output: { thought: 'The sky is closed.', intentions: [], prayer: 'Send rain on the field.', prayerTo: 'the voice', idea: null, coin: [], tags: { mentionsCreator: true, stanceToCreator: 0.5, thinksOfCreator: true, signature: 'none', emotions: ['hope'] } },
  };
}

function pray(runner: WorldRunner, humanId: number): void {
  runner.recordEvents(runner.sim.applyMindResult(prayer(runner, humanId)));
}

describe('C-AUTOPAUSE through the server: the player is told', () => {
  it('stops the running world, says why and how fast it ran, and forgets it when time goes on', async () => {
    const t = await makeTestApp();
    await t.app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const w = await world(t);
      const address = t.app.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const messages: Msg[] = [];
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?world=${w.id}`, { headers: { cookie: w.cookie, origin: `http://127.0.0.1:${port}` } });
      ws.on('message', (data) => messages.push(JSON.parse(String(data)) as Msg));
      const until = async (ok: () => boolean) => {
        for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20));
        expect(ok()).toBe(true);
      };
      await until(() => messages.some((m) => m.t === 'hello'));

      w.runner.setSpeed(3);
      pray(w.runner, w.ash);
      expect(w.runner.speed).toBe(0);
      const news = { trigger: 'prayer', tick: w.runner.sim.tick, humanId: w.ash, prayerId: expect.any(Number), text: 'Ash prayed to you.', resumeSpeed: 3 };
      expect(w.runner.summary().pausedBy).toEqual(news);
      await until(() => messages.filter((m) => m.t === 'speed').length >= 2);
      expect(messages.filter((m) => m.t === 'speed')).toEqual([{ t: 'speed', speed: 3, pausedBy: null }, { t: 'speed', speed: 0, pausedBy: news }]);

      // Someone who opens the page now is told too.
      const seen = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}`, headers: { cookie: w.cookie } });
      expect(seen.json()).toMatchObject({ speed: 0, pausedBy: { text: 'Ash prayed to you.' } });

      w.runner.setSpeed(4);
      expect(w.runner.summary().pausedBy).toBeNull();
      pray(w.runner, w.birch);
      expect(w.runner.speed).toBe(4);
      // The player's own pause has no reason to show.
      w.runner.setSpeed(0);
      expect(w.runner.summary().pausedBy).toBeNull();
      ws.close();
    } finally {
      await t.close();
    }
  }, 30_000);

  it('one switch is turned without touching the others', async () => {
    const t = await makeTestApp();
    try {
      const { cookie } = await world(t);
      const put = async (autoPause: object) =>
        ((await t.app.inject({ method: 'PUT', url: '/api/settings', headers: { origin: TEST_ORIGIN, cookie }, payload: { ui: { autoPause } } })).json() as { ui: { autoPause: object } }).ui.autoPause;
      expect(await put({ birth: true })).toEqual(ALL_ON);
      expect(await put({ death: false })).toEqual({ ...ALL_ON, death: false });
    } finally {
      await t.close();
    }
  }, 30_000);

  it('stops at the tick of its reason, however much that turn still had to do', async () => {
    const t = await makeTestApp();
    try {
      const { runner, ash } = await world(t);
      runner.setSpeed(5);
      runner.recoverMindResult(prayer(runner, ash));
      runner.pump(Date.now() + 500);
      expect(runner.pausedBy).toMatchObject({ trigger: 'prayer', tick: runner.sim.tick });
      expect(runner.speed).toBe(0);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('follows the settings, and never stops for anything a time skip did', async () => {
    const t = await makeTestApp();
    try {
      const w = await world(t);
      const ui = t.app.qhStore.get().ui;
      t.app.qhStore.put({ ui: { ...ui, autoPause: { ...ui.autoPause, prayer: false } } });
      w.runner.setSpeed(3);
      pray(w.runner, w.ash);
      expect(w.runner.speed).toBe(3);
      t.app.qhStore.put({ ui: { ...ui, autoPause: { ...ALL_ON } } });
      await w.runner.runEra(2);
      expect(w.runner.speed).toBe(0);
      expect(w.runner.summary().pausedBy).toBeNull();
    } finally {
      await t.close();
    }
  }, 30_000);
});
