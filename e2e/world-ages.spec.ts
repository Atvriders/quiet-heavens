import { expect, test, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function json<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${BASE}${path}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as T;
}

async function newWorld(request: APIRequestContext, name: string, seed: number): Promise<string> {
  const res = await request.post(`${BASE}/api/worlds`, {
    data: { config: { name, seed, size: 'S' } },
  });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { id: string }).id;
}

async function addPeople(request: APIRequestContext, worldId: string, count: number): Promise<number[]> {
  const map = await json<{ meadow: [number, number] }>(request, `/api/worlds/${worldId}/map`);
  const [mx, my] = map.meadow;
  const offsets: Array<[number, number]> = [];
  for (let r = 0; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r) offsets.push([dx, dy]);
      }
    }
  }
  const names = ['Ash', 'Birch', 'Cedar', 'Dune', 'Elm', 'Fern', 'Gale', 'Hazel'];
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const name = names[i] ?? `Human${String.fromCharCode(97 + (i % 26))}`;
    let placed = false;
    for (const [dx, dy] of offsets) {
      const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
        data: { name, sex: i % 2 === 0 ? 'F' : 'M', x: mx + dx, y: my + dy, surprise: true },
      });
      if (res.status() === 201) {
        ids.push(((await res.json()) as { humanId: number }).humanId);
        placed = true;
        break;
      }
      expect(res.status()).toBe(400);
    }
    expect(placed, `placed ${name}`).toBe(true);
  }
  return ids;
}

test.describe.serial('ages', () => {
  test('messenger selection with confirmation, a second selection is blocked, and followers show', async ({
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
    const worldId = await newWorld(request, 'E2E messenger', 5);
    const ids = await addPeople(request, worldId, 2);

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await page.getByTestId('open-messenger').click();
    await expect(page.getByTestId('messenger-panel')).toBeVisible();

    // Switch to messenger mode.
    await page.getByTestId('address-mode-messenger').click();
    await expect(page.getByTestId('address-mode-messenger')).toHaveAttribute('aria-pressed', 'true');
    const candidate = page.getByTestId(`messenger-candidate-${ids[0]}`);
    await expect(candidate).toBeVisible();

    // The confirm dialog says it cannot be undone; cancel leaves nothing chosen.
    await candidate.click();
    const confirm = page.getByTestId('messenger-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('Select Ash as messenger?');
    await expect(confirm).toContainText('cannot be undone');
    await page.getByTestId('messenger-confirm-no').click();
    await expect(confirm).toBeHidden();
    await expect(page.getByTestId('age-state')).toContainText('no messenger yet');

    // Confirm: the age gets its messenger and the panel locks.
    await candidate.click();
    await page.getByTestId('messenger-confirm-yes').click();
    await expect(page.getByTestId('age-state')).toContainText('messenger: Ash');
    await expect(page.getByTestId('messenger-locked')).toBeVisible();
    await expect(page.getByTestId(`messenger-candidate-${ids[1]}`)).toBeDisabled();
    await expect(page.getByTestId('followers')).toBeVisible();

    // A second selection is refused by the server (409 messenger_already_chosen).
    const second = await request.post(`${BASE}/api/worlds/${worldId}/messenger`, {
      headers: { origin: BASE },
      data: { humanId: ids[1] },
    });
    expect(second.status()).toBe(409);
    expect(((await second.json()) as { error: string }).error).toBe('messenger_already_chosen');

    const axe = await new AxeBuilder({ page }).analyze();
    const contrast = axe.violations.filter((v) => v.id === 'color-contrast');
    expect(contrast, JSON.stringify(contrast, null, 2)).toEqual([]);
  });

  test('Let years pass 50 years: progress reaches 100%, the world pauses, the chronicle fills and the population changes', async ({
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
    const worldId = await newWorld(request, 'E2E ages', 1);
    await addPeople(request, worldId, 6);
    const before = await json<{ population: number }>(request, `/api/worlds/${worldId}`);

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await expect(page.getByTestId('human-count')).toContainText('6 people');

    await page.getByTestId('open-fast-forward').click();
    const dialog = page.getByTestId('fast-forward-dialog');
    await expect(dialog).toBeVisible();
    await page.getByTestId('ff-years').fill('50');
    await page.getByTestId('ff-start').click();
    // The Creator is silent while the era runs.
    await expect(page.getByTestId('era-silence')).toBeVisible();

    // Progress reaches 100% (or the dialog has already closed on completion).
    await expect
      .poll(
        async () => {
          if (!(await dialog.isVisible().catch(() => false))) return 100;
          if ((await page.getByTestId('ff-error').count()) > 0) {
            throw new Error(`fast-forward failed: ${await page.getByTestId('ff-error').innerText()}`);
          }
          if ((await page.getByTestId('era-progress').count()) === 0) return 0;
          // The skip can end between these two lines, and then nothing is left to read: look again.
          const v = await page.getByTestId('era-progress').getAttribute('value', { timeout: 1_000 }).catch(() => null);
          return Number(v ?? 0);
        },
        { timeout: 60_000 },
      )
      .toBe(100);
    await expect(dialog).toBeHidden({ timeout: 60_000 });

    // The world resumes paused in a much later year, with a changed population.
    const after = await json<{ year: number; running: boolean; speed: number; population: number; eraRunning: boolean }>(
      request,
      `/api/worlds/${worldId}`,
    );
    expect(after.running).toBe(false);
    expect(after.speed).toBe(0);
    expect(after.eraRunning).toBe(false);
    expect(after.year).toBeGreaterThanOrEqual(51);
    expect(after.population).not.toBe(before.population);
    await expect
      .poll(async () => {
        const text = await page.getByTestId('human-count').innerText();
        return Number(/^(\d+) people/.exec(text)?.[1] ?? -1);
      })
      .toBe(after.population);

    // The chronicle has entries for the era.
    await page.getByTestId('open-chronicle').click();
    await expect(page.getByTestId('chronicle-reader')).toBeVisible();
    await expect
      .poll(async () => page.getByTestId('chronicle-entry').count(), { timeout: 20_000 })
      .toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId('chronicle-entry').first()).toContainText(/Years \d+–\d+/);

    const axe = await new AxeBuilder({ page }).analyze();
    const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
  });
});
