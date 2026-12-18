import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

test.describe.serial('murmur', () => {
  test('wakes after the first Creator message, ripples a whisper, lists it and answers in its thread', async ({ page, request, context }) => {
    await apiSession(request, context, BASE);
    const eco = await request.put(`${BASE}/api/settings`, {
      headers: { origin: BASE },
      data: { ai: { preset: 'eco' } },
    });
    expect(eco.ok()).toBeTruthy();

    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E murmur', seed: 5, size: 'S' } },
    });
    expect(created.ok()).toBeTruthy();
    const worldId = ((await created.json()) as { id: string }).id;
    const map = await json<{ meadow: [number, number] }>(request, `/api/worlds/${worldId}/map`);
    const [mx, my] = map.meadow;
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
      for (const [dx, dy] of offsets) {
        const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
          data: { name, sex, x: mx + dx, y: my + dy, surprise: true },
        });
        if (res.status() === 201) {
          if (firstHuman === 0) firstHuman = ((await res.json()) as { humanId: number }).humanId;
          break;
        }
        expect(res.status()).toBe(400);
      }
    }
    expect(firstHuman).toBeGreaterThan(0);

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await page.keyboard.press('2');

    // 1. Before the first Creator message the Murmur is asleep.
    await page.getByTestId('open-murmur').click();
    await expect(page.getByTestId('murmur-panel')).toBeVisible();
    await expect(page.getByTestId('murmur-awake')).toHaveText(/asleep/, { timeout: 15_000 });

    // Watch for the whisper ripple before triggering it.
    const rippleWait = page.waitForSelector('[data-testid="murmur-ripple"], [data-testid="murmur-dissolve"]', {
      state: 'visible',
      timeout: 30_000,
    });

    // The first Creator message wakes the Murmur.
    const thread = await request.post(`${BASE}/api/worlds/${worldId}/threads`, {
      headers: { origin: BASE },
      data: { humanIds: [firstHuman] },
    });
    expect(thread.ok()).toBeTruthy();
    const threadId = ((await thread.json()) as { id: number }).id;
    const sent = await request.post(`${BASE}/api/worlds/${worldId}/threads/${threadId}/messages`, {
      headers: { origin: BASE },
      data: { text: 'Do you hear me?', kind: 'speech' },
    });
    expect(sent.ok()).toBeTruthy();

    await expect(page.getByTestId('murmur-awake')).toHaveText(/awake/, { timeout: 15_000 });
    await rippleWait;

    // 2. The panel lists the whisper with its perceived/dissolved status and faith before/after.
    await expect(page.getByTestId('murmur-whisper').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('whisper-status').first()).toHaveText(/perceived|dissolved/);
    await expect(page.getByTestId('whisper-faith').first()).toContainText('faith');

    // 3. The Murmur thread gets a reply in the Voice.
    await page.getByTestId('open-murmur-thread').click();
    await expect(page.getByTestId('voice-drawer')).toBeVisible();
    await page.getByTestId('voice-text').fill('Why do you whisper to them?');
    await page.getByTestId('voice-send').click();
    await expect
      .poll(async () => page.getByTestId('voice-message').count(), { timeout: 45_000 })
      .toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId('voice-message').last()).toContainText('Murmur:');
  });
});
