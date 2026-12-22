import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

async function axeClean(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).analyze();
  const violations = result.violations.filter((v) => v.id !== 'page-has-heading-one');
  expect(violations, `${label}: ${JSON.stringify(violations, null, 2)}`).toEqual([]);
}

test.describe.serial('kingdom', () => {
  test('ships, tablets, the kingdom, servants, hunts, ledger and chronicle', async ({
    page,
    request,
    context,
  }) => {
    await apiSession(request, context, BASE);
    const eco = await request.put(`${BASE}/api/settings`, {
      headers: { origin: BASE },
      data: { ai: { preset: 'eco' } },
    });
    expect(eco.ok()).toBeTruthy();

    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E kingdom', seed: 27, size: 'S' } },
    });
    expect(created.ok()).toBeTruthy();
    const worldId = ((await created.json()) as { id: string }).id;
    const map = await json<{ meadow: [number, number] }>(request, `/api/worlds/${worldId}/map`);
    const [mx, my] = map.meadow;
    const people: Array<[string, 'F' | 'M', number, number]> = [
      ['Ash', 'F', 0, 0],
      ['Birch', 'M', 1, 0],
      ['Cedar', 'F', 0, 1],
      ['Dara', 'M', -1, 0],
    ];
    for (const [name, sex, dx, dy] of people) {
      let ok = false;
      for (const [ox, oy] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as Array<[number, number]>) {
        const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
          data: { name, sex, x: mx + dx + ox, y: my + dy + oy, surprise: true },
        });
        if (res.status() === 201) {
          ok = true;
          break;
        }
        expect(res.status()).toBe(400);
      }
      expect(ok).toBe(true);
    }

    const setupRes = await request.post(`${BASE}/api/test/worlds/${worldId}/kingdom-setup`);
    expect(setupRes.status()).toBe(200);
    const setup = (await setupRes.json()) as {
      kingId: number;
      servantId: number;
      templeServantId: number;
      huntedId: number;
    };

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    // 1. The ship and the tablet are on the map.
    await expect(page.locator('[data-testid="map-pin"][data-pin-kind="ship"]')).toHaveCount(1, {
      timeout: 15_000,
    });
    await expect(page.locator('[data-testid="map-pin"][data-pin-kind="ship"]')).toContainText('ship');
    await expect(page.locator('[data-testid="map-pin"][data-pin-kind="tablet"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="map-pin"][data-pin-kind="tablet"]')).toContainText('tablet');

    // 2. Peoples shows the kingdom's name and its king.
    await page.getByTestId('open-peoples').click();
    await expect(page.getByTestId('peoples-panel')).toBeVisible();
    await expect(page.getByTestId('people-row')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('people-kingdom')).toContainText('kingdom of');
    await expect(page.getByTestId('people-kingdom')).toContainText('king Ash');
    await axeClean(page, 'peoples kingdom');
    await page.getByRole('button', { name: 'Close peoples' }).click();

    // 3. Servants and temple servants show their status in the inspector.
    await page.goto(`/worlds/${worldId}?human=${setup.servantId}`);
    await expect(page.getByTestId('inspector-name')).toContainText('Birch');
    await expect(page.getByTestId('inspector-status')).toContainText('servant');
    await expect(page.getByTestId('inspector-kingdom')).toContainText('king Ash');
    await axeClean(page, 'servant inspector');

    await page.goto(`/worlds/${worldId}?human=${setup.templeServantId}`);
    await expect(page.getByTestId('inspector-name')).toContainText('Cedar');
    await expect(page.getByTestId('inspector-status')).toContainText('temple servant');
    await axeClean(page, 'temple servant inspector');

    // 4. The messenger panel shows the hunt's state.
    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await page.getByTestId('open-messenger').click();
    await expect(page.getByTestId('messenger-panel')).toBeVisible();
    await expect(page.getByTestId('hunt-state').filter({ hasText: 'Hunt active' })).toContainText(
      'searches for Dara',
    );
    await expect(page.getByTestId('hunt-state').filter({ hasText: 'Hunt ended' })).toContainText(
      'reason timeout',
    );
    await axeClean(page, 'messenger hunts');
    await page.getByRole('button', { name: 'Close messenger' }).click();

    // 5. The Ledger has an entry for every round-3 event.
    await page.getByTestId('open-ledger').click();
    await expect(page.getByTestId('ledger-panel')).toBeVisible();
    for (const kind of [
      'intervention.counted',
      'sign.moved',
      'herald.created',
      'herald.delivered',
      'herald.dissolved',
      'recitation',
      'copy_error_found',
      'messenger_denounced',
      'rescued',
      'kingdom.founded',
      'made_servants',
      'taken_to_serve',
      'missionary_preached',
      'hunt.started',
      'household_punished',
      'hunt.ended',
      'structure.built',
    ]) {
      await expect(page.locator(`[data-testid="ledger-row"][data-kind="${kind}"]`).first()).toBeVisible();
    }
    await axeClean(page, 'round-three ledger');

    // 6. The Chronicle shows the written entry and the round-3 acts.
    await page.getByTestId('open-chronicle').click();
    await expect(page.getByTestId('chronicle-reader')).toBeVisible();
    await expect(page.getByTestId('chronicle-entry').filter({ hasText: 'A year of wonders' })).toContainText(
      'A great ship was finished on dry land.',
    );
    await expect(page.getByTestId('chronicle-reader')).toContainText('a great ship was finished on dry land');
    await expect(page.getByTestId('chronicle-reader')).toContainText('a kingdom was founded under Ash');
    await axeClean(page, 'round-three chronicle');
  });
});
