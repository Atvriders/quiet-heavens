import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../../testHelpers.js';

describe('humans API', () => {
  it('creates a person, serves the detail, and kills them through the test route', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { config: { seed: 1, size: 'S', name: 'People island' } },
      });
      expect(created.statusCode).toBe(201);
      const world = created.json() as { id: string };

      const map = await t.app.inject({ method: 'GET', url: `/api/worlds/${world.id}/map`, headers: { cookie } });
      const [mx, my] = (map.json() as { meadow: [number, number] }).meadow;

      const human = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/humans`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { name: 'Ash', sex: 'F', x: mx, y: my, surprise: true },
      });
      expect(human.statusCode).toBe(201);
      const { humanId } = human.json() as { humanId: number };

      const list = await t.app.inject({ method: 'GET', url: `/api/worlds/${world.id}/humans`, headers: { cookie } });
      expect((list.json() as Array<{ id: number }>).length).toBe(1);

      const detail = await t.app.inject({ method: 'GET', url: `/api/worlds/${world.id}/humans/${humanId}`, headers: { cookie } });
      expect(detail.statusCode).toBe(200);
      const body = detail.json() as { name: string; needs: Record<string, number>; alive: boolean };
      expect(body.name).toBe('Ash');
      expect(Object.keys(body.needs).sort()).toEqual(['energy', 'health', 'hydration', 'safety', 'satiety', 'social', 'warmth']);

      // Water is refused, and a bad name is refused.
      const water = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/humans`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { name: 'Wade', sex: 'M', x: 0, y: 0 },
      });
      expect([400, 409]).toContain(water.statusCode);
      const badName = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/humans`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { name: 'X!', sex: 'M', x: mx, y: my },
      });
      expect(badName.statusCode).toBe(400);

      // The test-only kill route is present under NODE_ENV=test.
      const killed = await t.app.inject({
        method: 'POST',
        url: `/api/test/worlds/${world.id}/kill/${humanId}`,
        headers: { cookie, origin: TEST_ORIGIN },
      });
      expect(killed.statusCode).toBe(204);

      // Run the world: the person must die and the death must be recorded.
      await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/control`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { speed: 5 },
      });
      let dead = false;
      for (let i = 0; i < 60 && !dead; i++) {
        await new Promise((r) => setTimeout(r, 50));
        const now = await t.app.inject({ method: 'GET', url: `/api/worlds/${world.id}/humans/${humanId}`, headers: { cookie } });
        dead = (now.json() as { alive: boolean }).alive === false;
      }
      expect(dead).toBe(true);
    } finally {
      await t.close();
    }
  });
  it('the kill route does not exist outside NODE_ENV=test', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const t = await makeTestApp();
      try {
        const cookie = await doSetup(t);
        const created = await t.app.inject({
          method: 'POST',
          url: '/api/worlds',
          headers: { cookie, origin: TEST_ORIGIN },
          payload: { config: { seed: 2, size: 'S', name: 'No test routes' } },
        });
        const world = created.json() as { id: string };
        const killed = await t.app.inject({
          method: 'POST',
          url: `/api/test/worlds/${world.id}/kill/1`,
          headers: { cookie, origin: TEST_ORIGIN },
        });
        expect(killed.statusCode).toBe(404);
      } finally {
        await t.close();
      }
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });
});
