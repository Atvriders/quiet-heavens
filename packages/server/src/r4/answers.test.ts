// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
// C-ASK, from the message box to the answer: what somebody says about themselves is what the world knows about them (R3-36).
import { DEFAULT_WORLD_CONFIG, type MessageView } from '@qh/contracts';
import { mockProvider, type Adapters, type RouteStatus } from '@qh/mind';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

interface World { id: string; cookie: string; runner: WorldRunner; ash: number }

async function world(t: TestApp): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({ method: 'POST', url: '/api/worlds', headers: { origin: TEST_ORIGIN, cookie }, payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'Asking isle' } } });
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [x, y] = runner.sim.state.map!.meadow;
  const [ash] = (['Ash', 'Birch'] as const).map((name, i) => runner.sim.createHuman({ name, sex: i ? 'M' : 'F', ageYears: 34, x, y, surprise: true }).humanId) as [number, number];
  return { id, cookie, runner, ash };
}

/** Says it the way the page does, lets the paused world take its turns, and returns the answer. */
async function ask(t: TestApp, w: World, text: string): Promise<string> {
  const headers = { origin: TEST_ORIGIN, cookie: w.cookie };
  const thread = (await t.app.inject({ method: 'POST', url: `/api/worlds/${w.id}/threads`, headers, payload: { humanIds: [w.ash] } })).json() as { id: number };
  const sent = await t.app.inject({ method: 'POST', url: `/api/worlds/${w.id}/threads/${thread.id}/messages`, headers, payload: { text, kind: 'speech' } });
  expect(sent.statusCode).toBe(200);
  for (let i = 0; i < 100; i++) {
    w.runner.pump();
    await new Promise((r) => setTimeout(r, 5));
    const rows = (await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/threads/${thread.id}/messages`, headers })).json() as MessageView[];
    const last = rows.at(-1);
    if (last?.author.kind === 'human') return last.text;
  }
  throw new Error(`no answer to "${text}"`);
}

describe('C-ASK: plain questions through the whole server', () => {
  it('without any AI, people say their name, their age, what they lack and whom they know, even while the world is paused', async () => {
    const t = await makeTestApp();
    try {
      const w = await world(t);
      const ash = w.runner.sim.state.humans.find((h) => h.id === w.ash)!;
      const tick = w.runner.sim.tick;
      expect(await ask(t, w, 'What is your name?')).toMatch(/\bAsh\b/);
      expect(await ask(t, w, 'And how old are you, Ash?')).toMatch(/thirty-four/i);
      ash.needs.hydration = 8;
      expect(await ask(t, w, 'What do you need?')).toMatch(/water|drink/i);
      ash.needs.hydration = 90;
      ash.partnerId = w.runner.sim.state.humans.find((h) => h.name === 'Birch')!.id;
      expect(await ask(t, w, 'Who do you love?')).toMatch(/\bBirch\b/);
      expect(w.runner.sim.tick).toBe(tick);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('an AI model gets the same facts with the message', async () => {
    const seen: string[] = [];
    const reply = { reply: 'I am Ash.', conception: 'A voice.', memory: { text: 'It asked my name.', importance: 5 }, willDo: null, tellOthers: false, coin: [], thought: '', tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: true, signature: 'none', emotions: [] } };
    const { adapter } = mockProvider({ model: 'claude-mock', script: [{ kind: 'REPLY', output: reply }] });
    const complete = adapter.complete.bind(adapter);
    adapter.complete = (request, ...rest) => {
      if (request.kind === 'REPLY') seen.push(request.user);
      return complete(request, ...rest);
    };
    const route = (): RouteStatus => ({ provider: 'anthropic', model: 'claude-mock', status: 'ok' });
    const adapters = (): Adapters => ({ byTier: { smart: adapter, fast: adapter, bulk: adapter }, status: { smart: route(), fast: route(), bulk: route() } });
    const t = await makeTestApp({ adapters });
    try {
      const w = await world(t);
      expect(await ask(t, w, 'Who are you?')).toBe('I am Ash.');
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatch(/True at this moment, if it asks: you .*; you have no partner; you have no children; .*your people are 2/);
    } finally {
      await t.close();
    }
  }, 30_000);
});
