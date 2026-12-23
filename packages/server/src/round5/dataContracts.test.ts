import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { recordHistoricalEvent } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

interface Booted {
  id: string;
  cookie: string;
  runner: WorldRunner;
  a: number;
  b: number;
}

async function boot(t: TestApp): Promise<Booted> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 7, size: 'S', name: 'Data contracts isle' } },
  });
  if (res.statusCode !== 201) throw new Error(`world: ${res.statusCode} ${res.body}`);
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [mx, my] = runner.sim.state.map!.meadow;
  const a = runner.sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
  const b = runner.sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
  return { id, cookie, runner, a, b };
}

describe('R5.10 additive data contracts over HTTP', () => {
  it('serves peoples, deities, history and monument evidence without breaking old fields', async () => {
    const t = await makeTestApp();
    try {
      const w = await boot(t);
      const state = w.runner.sim.state;
      const ash = state.humans.find((h) => h.id === w.a)!;
      const cedar = state.humans.find((h) => h.id === w.b)!;
      state.tick = 10 * TICKS_PER_DAY;
      state.deities.push({
        id: 1, name: 'River Mother', gloss: 'the river', domain: 'river', peopleId: ash.peopleId,
        bornTick: 0, origin: { kind: 'idol', artifactId: 1 }, store: [{ item: 'grain', qty: 1 }],
      });
      ash.religiousAffiliation = 1;
      ash.roles = ['priest'];
      ash.belief.devotions = [{ deityId: 1, devotion: 0.8, acts: Array.from({ length: 12 }, () => state.tick) }];
      state.settlements.push({
        id: 1, peopleId: ash.peopleId, name: 'Ashford', x: ash.x, y: ash.y,
        foundedTick: 0, lastDwellingTick: state.tick, territoryRadius: 5, claimedTick: 20,
      });
      recordHistoricalEvent(state, {
        type: 'human.bonded', tick: state.tick - 50, humanIds: [ash.id, cedar.id], summary: 'Ash and Cedar bonded.',
      });
      const hist = recordHistoricalEvent(state, {
        type: 'human.fought', tick: state.tick - 5, humanIds: [ash.id, cedar.id], witnessIds: [cedar.id],
        place: { x: ash.x, y: ash.y, settlementId: 1, label: 'Ashford' },
        cause: 'a quarrel over grain', consequences: ['A bruise.'], summary: 'Ash and Cedar fought.',
      });
      state.artifacts.push({
        id: 7, kind: 'stele', makerId: ash.id, x: ash.x, y: ash.y, createdTick: state.tick,
        deityId: null, text: 'Ash remembered the river.', peopleId: ash.peopleId, condition: 100,
      });

      const peoples = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/peoples`, headers: { cookie: w.cookie } });
      expect(peoples.statusCode).toBe(200);
      const pview = (peoples.json() as Array<Record<string, unknown>>)[0]!;
      expect(pview).toMatchObject({ id: 1, name: 'the First People' });
      expect(pview.specializations).toEqual(expect.arrayContaining([expect.objectContaining({ occupation: 'priest' })]));
      expect(pview.identity).toBeTruthy();
      expect(pview.settlements).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Ashford', territoryRadius: 5 })]));

      const deities = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/deities`, headers: { cookie: w.cookie } });
      expect(deities.statusCode).toBe(200);
      expect((deities.json() as Array<Record<string, unknown>>)[0]).toMatchObject({
        name: 'River Mother', domain: 'river', followers: 1, priests: [ash.id],
      });

      const history = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/history`, headers: { cookie: w.cookie } });
      expect(history.statusCode).toBe(200);
      const events = history.json() as Array<Record<string, unknown>>;
      expect(events[0]).toMatchObject({ type: 'human.fought', cause: 'a quarrel over grain', summary: 'Ash and Cedar fought.' });
      expect(events[0]!.humanNames).toMatchObject({ [ash.id]: 'Ash', [cedar.id]: 'Cedar' });
      expect(events[0]!.place).toMatchObject({ label: 'Ashford' });
      const oldest = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/history?from=${state.tick - 100}&to=${state.tick - 20}`, headers: { cookie: w.cookie } });
      expect((oldest.json() as Array<Record<string, unknown>>).map((e) => e.type)).toEqual(['human.bonded']);
      const byHuman = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/history?humanId=${cedar.id}&limit=1`, headers: { cookie: w.cookie } });
      expect((byHuman.json() as Array<Record<string, unknown>>)).toHaveLength(1);
      expect(hist.id).toBeGreaterThan(0);

      const pins = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/pins`, headers: { cookie: w.cookie } });
      const stele = (pins.json() as Array<Record<string, unknown>>).find((p) => p.kind === 'stele' && p.artifactId === 7)!;
      expect(stele).toMatchObject({ text: 'Ash remembered the river.', makerId: ash.id });
      expect((stele.historyEventIds as number[]).length).toBeGreaterThan(0);

      const noAuth = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/history` });
      expect(noAuth.statusCode).toBe(401);
    } finally {
      await t.close();
    }
  });

  it('keeps group and private conversation threads separate and reports their conversation mode', async () => {
    const t = await makeTestApp();
    try {
      const w = await boot(t);
      const privateThread = t.threads.create(w.id, { humanIds: [w.a] });
      const groupThread = t.threads.create(w.id, { humanIds: [w.a, w.b] });
      const otherPrivate = t.threads.create(w.id, { humanIds: [w.b] });
      expect(privateThread.id).not.toBe(groupThread.id);
      expect(groupThread.id).not.toBe(otherPrivate.id);
      expect(privateThread.conversation).toBe('private');
      expect(groupThread.conversation).toBe('group');
      expect(otherPrivate.conversation).toBe('private');
      const groupAgain = t.threads.create(w.id, { humanIds: [w.b, w.a] });
      expect(groupAgain.id).toBe(groupThread.id);
      expect(groupAgain.conversation).toBe('group');

      const list = await t.app.inject({ method: 'GET', url: `/api/worlds/${w.id}/threads`, headers: { cookie: w.cookie } });
      expect(list.statusCode).toBe(200);
      const rows = list.json() as Array<{ id: number; conversation: string; participants: unknown[] }>;
      expect(rows.find((r) => r.id === groupThread.id)!.conversation).toBe('group');
      expect(rows.find((r) => r.id === privateThread.id)!.conversation).toBe('private');

      // Messenger mode still gates every member of a group thread.
      w.runner.sim.state.config.vows.addressMode = 'messenger';
      w.runner.sim.state.messengerId = w.a;
      const denied = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${w.id}/threads`,
        headers: { origin: TEST_ORIGIN, cookie: w.cookie },
        payload: { humanIds: [w.a, w.b] },
      });
      expect(denied.statusCode).toBe(409);
      expect(denied.json()).toMatchObject({ error: 'not_reachable' });
    } finally {
      await t.close();
    }
  });
});
