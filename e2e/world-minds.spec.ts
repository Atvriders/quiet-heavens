import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

test.describe.serial('minds', () => {
  test('Eco minds speak, plan and remember; settings show the presets', async ({ page, request, context }) => {
    await apiSession(request, context, BASE);
    // This spec is the Eco acceptance run; do not inherit another spec's preset.
    const eco = await request.put(`${BASE}/api/settings`, {
      headers: { origin: BASE },
      data: { ai: { preset: 'eco' } },
    });
    expect(eco.ok()).toBeTruthy();
    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E minds', seed: 4, size: 'S' } },
    });
    expect(created.ok()).toBeTruthy();
    const worldId = ((await created.json()) as { id: string }).id;
    const map = await json<{ meadow: [number, number] }>(request, `/api/worlds/${worldId}/map`);
    const [mx, my] = map.meadow;
    for (const [dx, name, sex] of [
      [0, 'Ash', 'F'],
      [1, 'Cedar', 'M'],
    ] as const) {
      const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
        data: { name, sex, x: mx + dx, y: my, surprise: true },
      });
      expect(res.status()).toBe(201);
    }

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await page.keyboard.press('3');

    // 1. A speech bubble appears within 30 s.
    const firstBubble = page.getByTestId('bubble-speech').first();
    await expect(firstBubble).toBeVisible({ timeout: 30_000 });

    // 2. The translate toggle switches native words to English.
    const before = await firstBubble.innerText();
    await page.getByTestId('translate-toggle').click();
    await expect
      .poll(async () => {
        const bubble = page.getByTestId('bubble-speech').first();
        return (await bubble.count()) > 0 ? bubble.innerText() : '';
      }, { timeout: 15_000 })
      .not.toBe(before);
    await page.getByTestId('translate-toggle').click();

    // 3. The inspector shows a template plan and at least one memory.
    const humans = await json<Array<{ id: number; name: string }>>(request, `/api/worlds/${worldId}/humans`);
    const ash = humans.find((h) => h.name === 'Ash')!;
    await expect
      .poll(
        async () => {
          // A birth auto-pauses the world; keep it running while we wait for dawn.
          await request.post(`${BASE}/api/worlds/${worldId}/control`, { data: { speed: 3 } });
          const detail = await json<{ plan: { source: string } | null }>(request, `/api/worlds/${worldId}/humans/${ash.id}`);
          return detail.plan?.source ?? 'none';
        },
        { timeout: 90_000, intervals: [500, 1000] },
      )
      .toBe('template');
    await expect
      .poll(
        async () => {
          const page1 = await json<{ items: unknown[] }>(request, `/api/worlds/${worldId}/humans/${ash.id}/memories?limit=5`);
          return page1.items.length;
        },
        { timeout: 60_000, intervals: [500, 1000] },
      )
      .toBeGreaterThan(0);
    // Now the world may rest while we read the inspector.
    await request.post(`${BASE}/api/worlds/${worldId}/control`, { data: { speed: 0 } });
    await page.goto(`/worlds/${worldId}?human=${ash.id}`);
    await expect(page.locator('[data-testid="inspector-plan"][data-source="template"]')).toContainText('Plan');
    await expect(page.getByTestId('inspector-lod')).toHaveAttribute('data-lod', /^(FOCAL|ACTIVE|BACKGROUND)$/);
    await expect(page.getByTestId('memory-item').first()).toBeVisible();

    // 4. Settings → AI: six preset cards with estimates within ±10%.
    await page.goto('/settings');
    await expect(page.getByTestId('preset-rich')).toBeVisible();
    for (const [preset, expected] of [
      ['rich', 33],
      ['balanced', 1.5],
      ['deepseek', 0.64],
      ['trio', 1.4],
      ['eco', 0],
    ] as const) {
      const text = await page.getByTestId(`preset-estimate-${preset}`).innerText();
      const value = Number(/\$([0-9.]+)/.exec(text)?.[1] ?? 'NaN');
      expect(value, `${preset} estimate ${text}`).toBeGreaterThanOrEqual(expected * 0.9);
      expect(value, `${preset} estimate ${text}`).toBeLessThanOrEqual(expected * 1.1);
    }
    await expect(page.getByTestId('preset-custom')).toBeVisible();

    // 5. Trio asks for both keys.
    await page.getByTestId('preset-trio').click();
    await expect(page.getByTestId('key-anthropic')).toBeVisible();
    await expect(page.getByTestId('key-deepseek')).toBeVisible();

    // 6. Custom lets each tier pick its own provider and model.
    await page.getByTestId('preset-custom').click();
    for (const tier of ['smart', 'fast', 'bulk'] as const) {
      await expect(page.getByTestId(`route-${tier}-provider`)).toBeVisible();
      await expect(page.getByTestId(`route-${tier}-model`)).toBeVisible();
      await page.getByTestId(`route-${tier}-provider`).selectOption('deepseek');
    }
    await expect(page.getByTestId('route-smart-provider')).toHaveValue('deepseek');

    // 7. Test connection with Eco answers ok.
    await page.getByTestId('preset-eco').click();
    await page.getByTestId('test-provider-fast').click();
    await expect(page.getByTestId('test-result-fast')).toContainText('ok', { timeout: 20_000 });
  });
});
