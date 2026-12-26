import { DEFAULT_WORLD_CONFIG, type WorldSummary } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

/** S29 World, not people (round 3). */
describe('S29 World, not people', () => {
  it('refuses heal with 409, allows rain, counts interventions and lists them in the Ledger', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: {
          config: {
            ...DEFAULT_WORLD_CONFIG,
            seed: 29,
            size: 'S',
            name: 'S29 isle',
            vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: true },
          },
        },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const ash = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;

      const heal = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/miracles`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { kind: 'heal', targetId: ash },
      });
      expect(heal.statusCode).toBe(409);
      expect(heal.json()).toMatchObject({ error: 'vow_world_not_people' });

      const rain = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/miracles`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { kind: 'rain', targetId: ash },
      });
      expect(rain.statusCode).toBe(200);
      expect(sim.state.interventions).toBe(1);
      expect(sim.views.stats().interventions).toBe(1);

      const summary = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${id}`,
        headers: { cookie },
      });
      expect(summary.statusCode).toBe(200);
      const view = summary.json() as WorldSummary;
      expect(view.vows.worldNotPeople).toBe(true);
      expect(view.interventions).toBe(1);

      const ledgerRes = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${id}/ledger`,
        headers: { cookie },
      });
      expect(ledgerRes.statusCode).toBe(200);
      const entries = ledgerRes.json() as Array<{ kind: string; summary: string; details: Record<string, unknown> }>;
      const counted = entries.filter((e) => e.kind === 'intervention.counted');
      expect(counted).toHaveLength(1);
      expect(counted[0]!.details).toMatchObject({ kind: 'miracle', refId: ash });
      expect(entries.some((e) => e.kind === 'miracle' && e.summary === 'Rain, for Ash.')).toBe(true);
    } finally {
      await t.close();
    }
  }, 20_000);
});
