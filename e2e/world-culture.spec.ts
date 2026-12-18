import { expect, test, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

test.describe.serial('culture', () => {
  test('pins, story versions, peoples and accessibility', async ({ page, request, context }) => {
    await apiSession(request, context, BASE);
    const eco = await request.put(`${BASE}/api/settings`, {
      headers: { origin: BASE },
      data: { ai: { preset: 'eco' } },
    });
    expect(eco.ok()).toBeTruthy();

    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E culture', seed: 8, size: 'S' } },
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
    for (const [name, sex] of [
      ['Ash', 'F'],
      ['Cedar', 'M'],
    ] as const) {
      let ok = false;
      for (const [dx, dy] of offsets) {
        const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
          data: { name, sex, x: mx + dx, y: my + dy, surprise: true },
        });
        if (res.status() === 201) {
          ok = true;
          break;
        }
        expect(res.status()).toBe(400);
      }
      expect(ok).toBe(true);
    }

    // The culture scenario: an idol with its deity, a story in two versions, a daughter people.
    const setup = await request.post(`${BASE}/api/test/worlds/${worldId}/culture-setup`);
    expect(setup.status()).toBe(204);

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    // 1. An idol pin with its name appears on the map.
    await expect(page.getByTestId('map-pin')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('map-pin')).toContainText('first idol');
    await expect(page.getByTestId('map-pin')).toHaveAttribute('data-pin-kind', 'idol');

    // 2. The story viewer shows two versions with their fidelity.
    await page.getByTestId('open-stories').click();
    await expect(page.getByTestId('story-viewer')).toBeVisible();
    await expect(page.getByTestId('story-version')).toHaveCount(2, { timeout: 15_000 });
    await expect(page.getByTestId('fidelity-value').first()).toContainText('100%');
    await expect(page.getByTestId('fidelity-value').last()).toContainText('75%');
    await expect(page.getByRole('progressbar')).toHaveCount(2);
    // The world page has no h1 (pre-existing, see world.spec.ts); everything else must pass.
    const storyAxe = await new AxeBuilder({ page }).analyze();
    const storyViolations = storyAxe.violations.filter((v) => v.id !== 'page-has-heading-one');
    expect(storyViolations, JSON.stringify(storyViolations, null, 2)).toEqual([]);
    await page.getByRole('button', { name: 'Close stories' }).click();

    // 3. The peoples panel shows two peoples and the intelligibility matrix after the split.
    await page.getByTestId('open-peoples').click();
    await expect(page.getByTestId('peoples-panel')).toBeVisible();
    await expect(page.getByTestId('people-row')).toHaveCount(2, { timeout: 15_000 });
    await expect(page.getByTestId('intelligibility-matrix')).toBeVisible();
    await expect(page.getByTestId('peoples-panel')).toContainText('the River folk');
    const peoplesAxe = await new AxeBuilder({ page }).analyze();
    const peoplesViolations = peoplesAxe.violations.filter((v) => v.id !== 'page-has-heading-one');
    expect(peoplesViolations, JSON.stringify(peoplesViolations, null, 2)).toEqual([]);
  });
});
