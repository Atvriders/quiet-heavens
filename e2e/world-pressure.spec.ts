import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

async function axeClean(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const violations = results.violations.filter((v) => v.id !== 'page-has-heading-one');
  expect(violations, `${label}: ${JSON.stringify(violations, null, 2)}`).toEqual([]);
}

test.describe.serial('world pressure', () => {
  test('a marked door, a burned hut and a relic show in the world and inspector; a haven can be granted and opened', async ({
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
      data: { config: { name: 'E2E pressure', seed: 9, size: 'S' } },
    });
    expect(created.status()).toBe(201);
    const worldId = ((await created.json()) as { id: string }).id;

    const setup = await request.post(`${BASE}/api/test/worlds/${worldId}/world-pressure-setup`, {
      headers: { origin: BASE },
    });
    expect(setup.status()).toBe(200);
    const seeded = (await setup.json()) as {
      messengerId: number;
      companionIds: number[];
      relicHumanId: number;
      worldId: string;
    };
    expect(seeded.worldId).toBe(worldId);

    // The world map shows the marked door, the burned hut and the exodus route.
    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await expect(page.getByTestId('map-marked-door')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('map-burned-structure')).toHaveCount(1);
    await expect(page.getByTestId('exodus-route')).toHaveCount(1);
    await expect(page.getByTestId('world-name')).toContainText('E2E pressure');
    await axeClean(page, 'world pressure map');

    // The living relic holder's inspector shows the keepsake.
    await page.goto(`/worlds/${worldId}?human=${seeded.relicHumanId}`);
    await expect(page.getByTestId('inspector')).toBeVisible();
    await expect(page.getByTestId('inspector-relics')).toContainText('a chip of the stele');
    await expect(page.getByTestId('relic-item')).toHaveCount(1);
    await axeClean(page, 'relic inspector');

    // The dead messenger's inspector offers a haven; grant it and open it.
    await page.goto(`/worlds/${worldId}?human=${seeded.messengerId}`);
    await expect(page.getByTestId('inspector-haven')).toBeVisible();
    await expect(page.getByTestId('grant-haven')).toHaveText('Give them a haven');
    await expect(page.getByTestId('inspector-haven')).toContainText('Cedar');
    await page.getByTestId('grant-haven').click();
    await expect(page.getByTestId('open-haven')).toBeVisible();
    await axeClean(page, 'haven inspector');
    await page.getByTestId('open-haven').click();
    await expect(page).toHaveURL(/\/worlds\/w_[a-z2-7]{12}$/);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await expect(page.getByTestId('haven-world-badge')).toHaveText('Haven');
    await expect(page.getByTestId('world-name')).toContainText('Haven of Ash');
    await axeClean(page, 'haven world');

    // The haven appears in the Worlds list marked as a haven.
    await page.goto('/');
    await expect(page.getByTestId('haven-badge')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Haven of Ash' })).toBeVisible();
    await axeClean(page, 'worlds list');

    // The original world's Ledger and Chronicle show the pressure and the grant.
    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await page.getByTestId('open-ledger').click();
    await expect(page.getByTestId('ledger-panel')).toBeVisible();
    await expect(page.getByTestId('ledger-panel')).toContainText('a door was marked');
    await expect(page.getByTestId('ledger-panel')).toContainText('a dwelling burned');
    await expect(page.getByTestId('ledger-panel')).toContainText('Dara led the faithful out');
    await expect(page.getByTestId('ledger-panel')).toContainText('Haven of Ash');
    await axeClean(page, 'ledger panel');
    await page.getByTestId('open-chronicle').click();
    await expect(page.getByTestId('chronicle-reader')).toBeVisible();
    await expect(page.getByTestId('chronicle-entry').first()).toContainText('A door was marked in the night');
    await expect(page.getByTestId('chronicle-act').filter({ hasText: 'Haven of Ash' })).toBeVisible();
    await axeClean(page, 'chronicle reader');
    expect(await json<{ kind: string }[]>(request, `/api/worlds/${worldId}/ledger`)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'persecution.marked' }),
        expect.objectContaining({ kind: 'persecution.burned' }),
        expect.objectContaining({ kind: 'exodus.departed' }),
        expect.objectContaining({ kind: 'haven.granted' }),
      ]),
    );
  });
});
