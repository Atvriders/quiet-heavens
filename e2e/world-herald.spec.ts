import { expect, test, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

test.describe.serial('herald', () => {
  test('make the Herald, give an idea, and see the waiting light', async ({ page, request, context }) => {
    await apiSession(request, context, BASE);
    const eco = await request.put(`${BASE}/api/settings`, {
      headers: { origin: BASE },
      data: { ai: { preset: 'eco' } },
    });
    expect(eco.ok()).toBeTruthy();

    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E herald', seed: 23, size: 'S' } },
    });
    expect(created.ok()).toBeTruthy();
    const worldId = ((await created.json()) as { id: string }).id;
    // C-HERALD: only where wonders are allowed.
    const vow = await request.post(`${BASE}/api/worlds/${worldId}/vows`, {
      data: { vow: 'noWonders', value: false },
    });
    expect(vow.ok()).toBeTruthy();
    const map = await json<{ meadow: [number, number] }>(request, `/api/worlds/${worldId}/map`);
    const [mx, my] = map.meadow;
    const human = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
      data: { name: 'Ash', sex: 'F', x: mx, y: my, surprise: true },
    });
    expect(human.status()).toBe(201);

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    await page.getByTestId('open-herald').click();
    await expect(page.getByTestId('herald-panel')).toBeVisible();
    await page.getByTestId('create-herald').click();
    await expect(page.getByTestId('herald-created')).toBeVisible();

    await page.getByTestId('herald-idea').fill('Gather  reeds, then rest.');
    await page.getByTestId('send-idea').click();
    await expect(page.getByTestId('herald-pending')).toContainText('Gather  reeds, then rest.');
    await expect(page.getByTestId('herald-light')).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    const violations = axe.violations.filter((v) => v.id !== 'page-has-heading-one');
    expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);

    await page.screenshot({ path: 'evidence/P12.3/herald.png' });
  });
});
