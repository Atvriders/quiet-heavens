import { expect, test } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

test.describe.serial('security', () => {
  test.beforeEach(async ({ request, context }) => {
    await apiSession(request, context, BASE);
  });

  test('the production CSP holds with no console violations across pages and panels', async ({
    page,
    request,
  }) => {
    const violations: string[] = [];
    page.on('console', (msg) => {
      if (/content security policy/i.test(msg.text())) violations.push(msg.text());
    });
    page.on('pageerror', (err) => {
      if (/content security policy/i.test(err.message)) violations.push(err.message);
    });

    const worldsRes = await page.goto('/worlds');
    const headers = worldsRes?.headers() ?? {};
    const csp = headers['content-security-policy'] ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('no-referrer');
    await expect(page).toHaveURL(/\/worlds$/);

    // A small world through the API so the world page and panels have content.
    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E csp', seed: 1, size: 'S' } },
    });
    expect(created.status()).toBe(201);
    const worldId = (await created.json()).id as string;
    const map = (await (await request.get(`${BASE}/api/worlds/${worldId}/map`)).json()) as {
      meadow: [number, number];
    };
    for (const [name, sex, dx] of [
      ['Ash', 'F', 0],
      ['Cedar', 'M', 1],
    ] as const) {
      const human = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
        data: { name, sex, x: map.meadow[0] + dx, y: map.meadow[1], surprise: true },
      });
      expect(human.status()).toBe(201);
    }

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    // Mount every panel; each is part of the production bundle under the CSP.
    const panels: Array<[string, string]> = [
      ['open-voice', 'voice-drawer'],
      ['open-prayers', 'prayers-inbox'],
      ['open-covenant', 'covenant-panel'],
      ['open-ledger', 'ledger-panel'],
      ['open-charts', 'charts-panel'],
      ['open-peoples', 'peoples-panel'],
      ['open-stories', 'story-viewer'],
      ['open-murmur', 'murmur-panel'],
      ['open-messenger', 'messenger-panel'],
      ['open-chronicle', 'chronicle-reader'],
    ];
    for (const [button, panel] of panels) {
      const trigger = page.getByTestId(button);
      if ((await trigger.count()) === 0) continue;
      await trigger.click();
      await expect(page.getByTestId(panel)).toBeVisible();
    }
    await page.getByTestId('open-fast-forward').click();
    await expect(page.getByTestId('fast-forward-dialog')).toBeVisible();
    await page.getByTestId('ff-close').click();

    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: /Settings/i }).first()).toBeVisible();
    await page.goto('/worlds');
    await expect(page).toHaveURL(/\/worlds$/);

    expect(violations, violations.join('\n')).toEqual([]);
  });
});
