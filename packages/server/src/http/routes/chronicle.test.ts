import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { applyChronicle } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../../testHelpers.js';
import type { WorldRunner } from '../../world/registry.js';

interface Entry {
  id: number;
  tickFrom: number;
  tickTo: number;
  scope: string;
  peopleId: number | null;
  fromYear: number;
  toYear: number;
  title: string;
  text: string;
  source: string;
}

describe('P7.3 GET /api/worlds/:id/chronicle', () => {
  it('persists chronicle.written rows and pages them by before/limit, newest first', async () => {
    const t: TestApp = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'S', name: 'Chronicle isle' } },
      });
      expect(res.statusCode).toBe(201);
      const id = (res.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;

      // five entries: 4 live seasons + 1 era summary
      for (let i = 1; i <= 4; i++) {
        applyChronicle(
          runner.sim.state,
          { scope: 'world', peopleId: null, tickFrom: (i - 1) * 4320, tickTo: i * 4320 - 1, fromYear: 1, toYear: 1 },
          { title: `Years 1–1`, text: `Season ${i} passed quietly.` },
          'template',
        );
      }
      applyChronicle(
        runner.sim.state,
        { scope: 'people', peopleId: 1, tickFrom: 17244, tickTo: 17244 + 120 * 144 - 1, fromYear: 2, toYear: 3 },
        { title: 'Years 2–3', text: 'The First People grew in number.' },
        'llm',
      );
      runner.recordEvents(runner.sim.state.eventBuffer.splice(0));

      const rows = t.db.prepare('SELECT COUNT(*) AS n FROM chronicle WHERE world_id = ?').get(id) as { n: number };
      expect(rows.n).toBe(5);

      const all = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/chronicle`, headers: { cookie } });
      expect(all.statusCode).toBe(200);
      const entries = all.json() as Entry[];
      expect(entries).toHaveLength(5);
      expect(entries.map((e) => e.id)).toEqual([5, 4, 3, 2, 1]);
      expect(entries[0]).toMatchObject({
        id: 5,
        scope: 'people',
        peopleId: 1,
        title: 'Years 2–3',
        text: 'The First People grew in number.',
        source: 'llm',
      });
      expect(entries[0]!.fromYear).toBe(2);
      expect(entries[4]).toMatchObject({ id: 1, scope: 'world', peopleId: null, title: 'Years 1–1', text: 'Season 1 passed quietly.', source: 'template' });

      // page 1: newest two
      const p1 = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/chronicle?limit=2`, headers: { cookie } });
      expect((p1.json() as Entry[]).map((e) => e.id)).toEqual([5, 4]);
      // page 2: before the last id of page 1
      const p2 = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/chronicle?before=4&limit=2`, headers: { cookie } });
      expect((p2.json() as Entry[]).map((e) => e.id)).toEqual([3, 2]);
      const p3 = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/chronicle?before=2&limit=2`, headers: { cookie } });
      expect((p3.json() as Entry[]).map((e) => e.id)).toEqual([1]);
      const p4 = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/chronicle?before=1&limit=2`, headers: { cookie } });
      expect(p4.json()).toEqual([]);

      const noAuth = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/chronicle` });
      expect(noAuth.statusCode).toBe(401);
      const missing = await t.app.inject({ method: 'GET', url: '/api/worlds/w_nope/chronicle', headers: { cookie } });
      expect(missing.statusCode).toBe(404);
    } finally {
      await t.close();
    }
  });
});
