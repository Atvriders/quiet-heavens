import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../../testHelpers.js';

describe('world API', () => {
  it('creates a world, serves the map and the forecast, and runs it', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { config: { seed: 1, size: 'S', name: 'Test island' } },
      });
      expect(created.statusCode).toBe(201);
      const world = created.json() as { id: string; name: string; tick: number; running: boolean };
      expect(world.name).toBe('Test island');
      expect(world.running).toBe(false);

      const list = await t.app.inject({ method: 'GET', url: '/api/worlds', headers: { cookie } });
      expect((list.json() as unknown[]).length).toBe(1);

      const map = await t.app.inject({ method: 'GET', url: `/api/worlds/${world.id}/map`, headers: { cookie } });
      expect(map.statusCode).toBe(200);
      const mapBody = map.json() as { size: number; meadow: [number, number]; stars: unknown[] };
      expect(mapBody.size).toBe(64);
      expect(mapBody.stars.length).toBeGreaterThanOrEqual(600);

      const forecast = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/forecast?days=7`,
        headers: { cookie },
      });
      expect(forecast.statusCode).toBe(200);
      const days = forecast.json() as Array<{ dayIndex: number; sky: string; wind: string }>;
      expect(days.length).toBe(7);
      for (let i = 1; i < days.length; i++) expect(days[i]!.dayIndex).toBe(days[i - 1]!.dayIndex + 1);
      expect(days[0]!.sky).toBeTruthy();
      expect(days[0]!.wind).toBeTruthy();

      const control = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/control`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { speed: 5 },
      });
      expect(control.statusCode).toBe(200);
      expect((control.json() as { running: boolean }).running).toBe(true);
      await new Promise((r) => setTimeout(r, 600));
      const paused = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/control`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { speed: 0 },
      });
      expect(paused.statusCode).toBe(200);
      const after = await t.app.inject({ method: 'GET', url: `/api/worlds/${world.id}`, headers: { cookie } });
      expect((after.json() as { tick: number }).tick).toBeGreaterThan(0);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('rejects an unknown world, an unknown size and a bad speed', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const missing = await t.app.inject({ method: 'GET', url: '/api/worlds/w_aaaaaaaaaaaa', headers: { cookie } });
      expect(missing.statusCode).toBe(404);
      const huge = await t.app.inject({ method: 'POST', url: '/api/worlds', headers: { cookie, origin: TEST_ORIGIN }, payload: { config: { size: 'XXL' } } });
      expect([huge.statusCode, huge.json()]).toEqual([400, { error: 'invalid_input', message: 'The size of a world is S, M or L.' }]);
      expect((await t.app.inject({ method: 'GET', url: '/api/worlds', headers: { cookie } })).json()).toEqual([]);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { config: { seed: 1, size: 'S' } },
      });
      const id = created.json().id as string;
      const bad = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/control`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { speed: 9 },
      });
      expect(bad.statusCode).toBe(400);
      const deleted = await t.app.inject({ method: 'DELETE', url: `/api/worlds/${id}`, headers: { cookie, origin: TEST_ORIGIN } });
      expect(deleted.statusCode).toBe(204);
    } finally {
      await t.close();
    }
  });

  it('world routes need a session', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({ method: 'GET', url: '/api/worlds' });
      expect(res.statusCode).toBe(401);
    } finally {
      await t.close();
    }
  });
});
