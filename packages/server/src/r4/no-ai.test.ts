// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-ECO-R4 §9. With an AI preset and no working key, a failing provider or a spent budget, v1.2.0 answered from an old stub:
// nobody ever replied, no commandment became a rule, the Murmur was mute and everyone thought "The day is mine to use."
// Now the Eco engine stands in whenever no AI can answer, as the design always said.
import { DEFAULT_WORLD_CONFIG, type MessageView, type PresetId } from '@qh/contracts';
import { mockProvider, type Adapters, type MockProvider, type RouteStatus } from '@qh/mind';
import { createMindRequest } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

/** Everything a player can say, and one thought, against a world whose AI can't answer. */
async function everyoneAnswers(t: TestApp, clock: { now: number }, preset: PresetId, capUsd?: number): Promise<void> {
  const setup = await t.app.inject({ method: 'POST', url: '/api/setup', headers: { origin: TEST_ORIGIN }, payload: { setupCode: t.code, passphrase: 'correct horse battery', ai: { preset } } });
  expect(setup.statusCode).toBe(204);
  const headers = { origin: TEST_ORIGIN, cookie: `qh_session=${setup.cookies.find((c) => c.name === 'qh_session')!.value}` };
  if (capUsd !== undefined) {
    const ai = t.app.qhStore.get().ai;
    t.app.qhStore.put({ ai: { budget: { ...ai.budget, dailyCapUsd: capUsd } } });
  }
  const post = async (url: string, payload: Record<string, unknown>) => (await t.app.inject({ method: 'POST', url, headers, payload })).json() as { id: number };
  const world = ((await post('/api/worlds', { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'Quiet isle' } })) as unknown as { id: string }).id;
  const runner = t.worlds.get(world) as WorldRunner;
  const [x, y] = runner.sim.state.map!.meadow;
  const [ash, birch] = (['Ash', 'Birch'] as const).map((name, i) => runner.sim.createHuman({ name, sex: i ? 'M' : 'F', x, y, surprise: true, ageYears: 30 }).humanId) as [number, number];

  const talk = await post(`/api/worlds/${world}/threads`, { humanIds: [ash] });
  await post(`/api/worlds/${world}/threads/${talk.id}/messages`, { text: 'Hello Ash. Are you well?', kind: 'speech' });
  await post(`/api/worlds/${world}/threads/${talk.id}/messages`, { text: 'Do not eat the fruit of the Violet Tree', kind: 'commandment' });
  const dark = await post(`/api/worlds/${world}/threads`, { murmur: true });
  await post(`/api/worlds/${world}/threads/${dark.id}/messages`, { text: 'Who are you?', kind: 'speech' });
  const plan = createMindRequest(runner.sim.state, 'PLAN', [runner.sim.state.humans.find((h) => h.id === birch)!], {}, { priority: 0 });

  const said = async (id: number) => ((await t.app.inject({ method: 'GET', url: `/api/worlds/${world}/threads/${id}/messages`, headers })).json() as MessageView[]).filter((m) => m.author.kind !== 'creator');
  runner.setSpeed(1);
  for (let i = 0; i < 60 && ((await said(talk.id)).length < 2 || (await said(dark.id)).length < 1 || runner.sim.state.rules.length < 1); i++) {
    clock.now += 1000;
    runner.pump(clock.now);
    await new Promise((r) => setTimeout(r, 10));
  }
  expect((await said(talk.id)).map((m) => m.author)).toEqual([{ kind: 'human', humanId: ash, name: 'Ash' }, { kind: 'human', humanId: ash, name: 'Ash' }]);
  expect(await said(dark.id)).toHaveLength(1);
  expect(runner.sim.state.rules).toMatchObject([{ mode: 'FORBID', action: 'EAT_FROM' }]);

  const log = t.db.prepare("SELECT kind, request_id, output_json, source FROM mind_log WHERE world_id = ? AND source <> 'expired'").all(world) as Array<{ kind: string; request_id: string; output_json: string; source: string }>;
  expect(log.filter((r) => r.output_json === 'null').map((r) => r.kind)).toEqual([]);
  expect(new Set(log.map((r) => r.source))).toEqual(new Set(['template']));
  const thought = (JSON.parse(log.find((r) => r.request_id === plan.id)!.output_json) as { thought: string }).thought;
  expect(thought).not.toBe('The day is mine to use.');
}

function paid(mock: MockProvider): () => Adapters {
  const route = (): RouteStatus => ({ provider: 'anthropic', model: 'claude-mock', status: 'ok' });
  return () => ({ byTier: { smart: mock.adapter, fast: mock.adapter, bulk: mock.adapter }, status: { smart: route(), fast: route(), bulk: route() } });
}

describe('C-ECO-R4 §9: the Eco engine answers when no AI can', () => {
  it('no key has been entered yet', async () => {
    const clock = { now: 1_700_000_000_000 };
    const t = await makeTestApp({ now: () => clock.now });
    try {
      await everyoneAnswers(t, clock, 'rich');
    } finally {
      await t.close();
    }
  }, 60_000);

  it('every call to the provider fails', async () => {
    const clock = { now: 1_700_000_000_000 };
    const mock = mockProvider({ model: 'claude-mock', ecoFallback: false });
    const t = await makeTestApp({ now: () => clock.now, adapters: paid(mock) });
    try {
      await everyoneAnswers(t, clock, 'rich');
      expect(mock.callCount()).toBeGreaterThan(0);
    } finally {
      await t.close();
    }
  }, 60_000);

  it('the model sends something unusable, twice', async () => {
    const clock = { now: 1_700_000_000_000 };
    const mock = mockProvider({ model: 'claude-mock', script: [{ raw: 'I would rather not answer in JSON.' }] });
    const t = await makeTestApp({ now: () => clock.now, adapters: paid(mock) });
    try {
      await everyoneAnswers(t, clock, 'rich');
      expect(mock.callCount()).toBeGreaterThan(1);
    } finally {
      await t.close();
    }
  }, 60_000);

  it("today's budget is spent, and nothing more is sent", async () => {
    const clock = { now: 1_700_000_000_000 };
    const mock = mockProvider({ model: 'claude-mock' });
    const t = await makeTestApp({ now: () => clock.now, adapters: paid(mock) });
    try {
      await everyoneAnswers(t, clock, 'rich', 0.0001);
      expect(mock.callCount()).toBe(0);
    } finally {
      await t.close();
    }
  }, 60_000);
});
