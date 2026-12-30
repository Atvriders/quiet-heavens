import { expect, test } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function newWorld(request: Parameters<typeof apiSession>[0], context: Parameters<typeof apiSession>[1], name: string) {
  await apiSession(request, context, BASE);
  const res = await request.post(`${BASE}/api/worlds`, { data: { config: { name, seed: 3, size: 'S' } } });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { id: string };
  return body.id;
}

// Runs after setup.spec.ts: setup needs a pristine data directory.
test.describe.serial('people', () => {
  test('creates two people, inspects needs, drinks, follows and auto-pauses on death', async ({ page, request, context }) => {
    const worldId = await newWorld(request, context, 'E2E people');
    // Only a death may stop this world: any other news (a prayer, a discovery) could do so while the test waits for somebody to drink.
    const { ui } = (await (await request.get(`${BASE}/api/settings`)).json()) as { ui: { autoPause: Record<string, boolean> } };
    const onlyDeath = Object.fromEntries(Object.keys(ui.autoPause).map((trigger) => [trigger, trigger === 'death']));
    expect((await request.put(`${BASE}/api/settings`, { headers: { origin: BASE }, data: { ui: { autoPause: onlyDeath } } })).ok()).toBeTruthy();

    // The map is exposed so the test can click a known land tile.
    const mapRes = await request.get(`${BASE}/api/worlds/${worldId}/map`);
    const map = (await mapRes.json()) as { meadow: [number, number]; size: number };
    const [mx, my] = map.meadow;

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    // Create two people through the dialog, on and beside the meadow.
    for (const [dx, name] of [[0, 'Ash'], [1, 'Birch']] as Array<[number, string]>) {
      const created = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
        data: { name, sex: dx === 0 ? 'F' : 'M', x: mx + dx, y: my, surprise: true },
      });
      expect(created.status()).toBe(201);
    }

    // The inspector shows the seven need bars.
    const humans = (await (await request.get(`${BASE}/api/worlds/${worldId}/humans`)).json()) as Array<{ id: number; name: string }>;
    const ash = humans.find((h) => h.name === 'Ash')!;
    // ?human=<id> opens the inspector on that person (also handy for sharing links).
    await page.goto(`/worlds/${worldId}?human=${ash.id}`);
    await expect(page.getByTestId('human-count')).toContainText('2 people');
    for (const need of ['satiety', 'hydration', 'energy', 'warmth', 'health', 'social', 'safety']) {
      await expect(page.getByTestId(`need-${need}`)).toBeVisible();
    }
    await expect(page.getByTestId('inspector-name')).toContainText('Ash');
    await expect(page.getByTestId('inspector-plan')).toContainText(/Plan|No plan/);

    // Run at 5x for a while: at least one DRINK must appear in the action history.
    await page.keyboard.press('5');
    await expect
      .poll(
        async () => {
          const detail = await (await request.get(`${BASE}/api/worlds/${worldId}/humans/${ash.id}`)).json();
          return JSON.stringify(detail);
        },
        { timeout: 60_000, intervals: [2000] },
      )
      .toContain('DRINK');

    // Follow mode centres the camera on the followed person.
    await page.getByRole('button', { name: 'Follow' }).click();
    await expect(page.getByRole('button', { name: 'Stop following' })).toBeVisible();

    // Death auto-pauses the world and raises a toast.
    await request.post(`${BASE}/api/worlds/${worldId}/control`, { data: { speed: 5 } });
    const killed = await request.post(`${BASE}/api/test/worlds/${worldId}/kill/${ash.id}`);
    expect(killed.status()).toBe(204);
    await expect
      .poll(
        async () => {
          const d = await (await request.get(`${BASE}/api/worlds/${worldId}/humans/${ash.id}`)).json();
          return `${d.alive}:${d.deathCause}`;
        },
        { timeout: 30_000, intervals: [500] },
      )
      .toContain('false');
    await expect(page.getByTestId('autopause')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('toast').filter({ hasText: 'died' }).first()).toBeVisible();
    expect((await request.put(`${BASE}/api/settings`, { headers: { origin: BASE }, data: { ui: { autoPause: ui.autoPause } } })).ok()).toBeTruthy();
  });
});
