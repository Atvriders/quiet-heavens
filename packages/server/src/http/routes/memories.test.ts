import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../../testHelpers.js';

interface Page {
  items: Array<{ id: number; text: string; importance: number; core: boolean }>;
  next: number | null;
}

describe('memories API', () => {
  it('pages a person\'s memories newest first', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { config: { seed: 1, size: 'S', name: 'Memory island' } },
      });
      expect(created.statusCode).toBe(201);
      const world = created.json() as { id: string };
      const store = t.mind.store(world.id);
      const humanId = 7;
      for (let i = 1; i <= 5; i++) {
        store.add({
          humanId,
          tick: i * 10,
          kind: i === 3 ? 'revelation' : 'observation',
          text: `memory ${i}`,
          importance: 4,
          core: i === 3,
        });
      }

      const first = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/humans/${humanId}/memories?limit=2`,
        headers: { cookie },
      });
      expect(first.statusCode).toBe(200);
      const page = first.json() as Page;
      expect(page.items.map((m) => m.text)).toEqual(['memory 5', 'memory 4']);
      expect(page.next).toBe(4);

      const second = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/humans/${humanId}/memories?limit=2&before=${page.next}`,
        headers: { cookie },
      });
      const page2 = second.json() as Page;
      expect(page2.items.map((m) => m.text)).toEqual(['memory 3', 'memory 2']);
      expect(page2.items[0]!.core).toBe(true);
      expect(page2.next).toBe(2);

      const last = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/humans/${humanId}/memories?limit=2&before=${page2.next}`,
        headers: { cookie },
      });
      const page3 = last.json() as Page;
      expect(page3.items.map((m) => m.text)).toEqual(['memory 1']);
      expect(page3.next).toBeNull();
    } finally {
      await t.close();
    }
  });

  it('needs a session and an existing world', async () => {
    const t = await makeTestApp();
    try {
      const anon = await t.app.inject({ method: 'GET', url: '/api/worlds/w_nope/humans/1/memories' });
      expect(anon.statusCode).toBe(401);
      const cookie = await doSetup(t);
      const missing = await t.app.inject({
        method: 'GET',
        url: '/api/worlds/w_nope/humans/1/memories',
        headers: { cookie },
      });
      expect(missing.statusCode).toBe(404);
    } finally {
      await t.close();
    }
  });

  it('reports real AI status and the minds feature', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const health = await t.app.inject({ method: 'GET', url: '/api/health' });
      expect((health.json() as { features: string[] }).features).toContain('minds');
      const status = await t.app.inject({ method: 'GET', url: '/api/status', headers: { cookie } });
      expect(status.statusCode).toBe(200);
      const ai = (status.json() as { ai: { preset: string; mode: string; spentTodayUsd: number; capUsd: number } }).ai;
      expect(ai.preset).toBe('eco');
      expect(ai.mode).toBe('eco');
      expect(ai.spentTodayUsd).toBe(0);
      expect(ai.capUsd).toBeGreaterThan(0);
    } finally {
      await t.close();
    }
  });
});
