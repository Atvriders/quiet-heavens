import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

test.describe.serial('creator', () => {
  test('the Voice, the Covenant, the inbox, the charts and the vow', async ({ page, request, context }) => {
    await apiSession(request, context, BASE);
    const eco = await request.put(`${BASE}/api/settings`, {
      headers: { origin: BASE },
      data: { ai: { preset: 'eco' } },
    });
    expect(eco.ok()).toBeTruthy();

    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E creator', seed: 6, size: 'S' } },
    });
    expect(created.ok()).toBeTruthy();
    const worldId = ((await created.json()) as { id: string }).id;
    const map = await json<{ meadow: [number, number] }>(request, `/api/worlds/${worldId}/map`);
    const [mx, my] = map.meadow;
    // The meadow edge can be water for a given seed: try a few nearby tiles.
    const offsets: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    let firstHuman = 0;
    for (const [name, sex] of [
      ['Ash', 'F'],
      ['Cedar', 'M'],
    ] as const) {
      let createdHuman: { humanId: number } | null = null;
      for (const [dx, dy] of offsets) {
        const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
          data: { name, sex, x: mx + dx, y: my + dy, surprise: true },
        });
        if (res.status() === 201) {
          createdHuman = (await res.json()) as { humanId: number };
          break;
        }
        expect(res.status()).toBe(400);
      }
      expect(createdHuman).not.toBeNull();
      if (firstHuman === 0) firstHuman = createdHuman!.humanId;
    }

    await page.goto(`/worlds/${worldId}?human=${firstHuman}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    // 5. The vow on a fresh world forbids wonders.
    await page.getByTestId('open-wonders').click();
    await expect(page.getByTestId('miracle-rain')).toBeDisabled();
    await expect(page.getByTestId('miracle-rain')).toHaveAttribute('title', 'You vowed: no wonders.');

    // 6. The Vows panel lifts "No wonders"; one rain is one Intervention.
    await expect(page.getByTestId('interventions')).toContainText('Interventions 0');
    await page.getByTestId('open-vows').click();
    await expect(page.getByTestId('vows-panel')).toBeVisible();
    await page.getByTestId('vow-no-wonders').click();
    await expect(page.getByTestId('vow-no-wonders')).not.toBeChecked();
    await expect(page.getByTestId('vow-broken')).toBeVisible();
    await page.getByTestId('vow-world-not-people').click();
    await expect(page.getByTestId('vow-world-not-people')).toBeChecked();
    await page.getByTestId('vows-close').click();
    await page.getByTestId('open-wonders').click();
    // heal targets a person: refused in the UI under the vow, rain still allowed.
    await expect(page.getByTestId('miracle-heal')).toBeDisabled();
    await expect(page.getByTestId('miracle-heal')).toHaveAttribute('title', 'You vowed: world, not people.');
    await expect(page.getByTestId('miracle-rain')).toBeEnabled();
    await page.getByTestId('miracle-rain').click();
    await expect(page.getByTestId('interventions')).toContainText('Interventions 1', { timeout: 15_000 });
    await page.getByTestId('wonders-close').click();
    // Start the clock only after the vow step: a natural prayer would pause it.
    await page.keyboard.press('2');

    // 1. The Voice: ask, get an answer, and see the Ledger hold both.
    await page.getByTestId('open-voice').click();
    await expect(page.getByTestId('voice-drawer')).toBeVisible();
    await page.getByTestId('voice-text').fill('Do you know who made you?');
    await page.getByTestId('voice-send').click();
    await expect(page.getByTestId('voice-typing')).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => page.getByTestId('voice-message').count(), { timeout: 60_000 })
      .toBeGreaterThanOrEqual(2);
    const replies = page.getByTestId('voice-message');
    await expect(replies.last()).not.toContainText('You:');
    await expect(page.getByTestId('voice-typing')).toHaveCount(0, { timeout: 30_000 });

    await page.getByTestId('open-ledger').click();
    await expect(page.getByTestId('ledger-panel')).toBeVisible();
    await expect(page.locator(`[data-testid="ledger-row"][data-kind="creator.message"]`).first()).toBeVisible();
    await expect
      .poll(async () => page.getByTestId('ledger-row').count(), { timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);

    // 2. A commandment compiles into one rule.
    await page.getByTestId('open-voice').click();
    await page.getByTestId('voice-text').fill('Do not eat the fruit of the Violet Tree');
    await page.getByTestId('voice-commandment').check();
    await page.getByTestId('voice-send').click();
    await page.getByTestId('voice-close').click();
    await page.getByTestId('open-covenant').click();
    await expect(page.getByTestId('covenant-rule')).toHaveCount(1, { timeout: 60_000 });
    await expect(page.getByTestId('covenant-panel')).toContainText('Do not eat');

    // 3. A prayer reaches the inbox and the world stops for it.
    await request.post(`${BASE}/api/test/worlds/${worldId}/drought`);
    const prayed = await request.post(`${BASE}/api/test/worlds/${worldId}/pray/${firstHuman}`);
    expect(prayed.status()).toBe(204);
    await expect
      .poll(async () => {
        const res = await request.get(`${BASE}/api/worlds/${worldId}`);
        return ((await res.json()) as { running: boolean }).running;
      }, { timeout: 15_000 })
      .toBe(false);
    await page.getByTestId('open-prayers').click();
    await expect(page.getByTestId('prayer-row')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('prayer-row')).toContainText('rain');

    // 4. Charts show a faith line once a day has closed.
    await page.getByTestId('open-charts').click();
    // A prayer pauses the world (by design); let the days move again so a
    // midnight closes and the chart has something to draw.
    await page.keyboard.press('2');
    await expect(page.getByTestId('faith-point').first()).toBeVisible({ timeout: 120_000 });
  });
});
