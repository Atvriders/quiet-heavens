// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
// C-PAGE-R4. In v1.2.0 the page stopped the world by a rule of its own; the banner said "Paused: death." or did not come at
// all; "Dismiss" hid it and left the world standing; notices said "Someone has died (dehydration)" and "They discovered FIRE";
// most of the switches could not be reached; and two different panels were called "The Vows".
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';
type Switches = Record<string, boolean>;

async function switches(request: APIRequestContext): Promise<Switches> {
  return ((await (await request.get(`${BASE}/api/settings`)).json()) as { ui: { autoPause: Switches } }).ui.autoPause;
}

async function setSwitches(request: APIRequestContext, autoPause: Switches): Promise<void> {
  const res = await request.put(`${BASE}/api/settings`, { headers: { origin: BASE }, data: { ai: { preset: 'eco' }, ui: { autoPause } } });
  expect(res.ok()).toBeTruthy();
}

/** Only these may stop the world, so that nothing else that happens can get in the way of the test. */
async function stopOnlyFor(request: APIRequestContext, ...triggers: string[]): Promise<void> {
  await setSwitches(request, Object.fromEntries(Object.keys(await switches(request)).map((t) => [t, triggers.includes(t)])));
}

async function village(request: APIRequestContext, name: string): Promise<{ id: string; Ash: number; Birch: number; Cedar: number }> {
  const world = await request.post(`${BASE}/api/worlds`, { data: { config: { name, seed: 3, size: 'S' } } });
  expect(world.ok()).toBeTruthy();
  const { id } = (await world.json()) as { id: string };
  const { meadow } = (await (await request.get(`${BASE}/api/worlds/${id}/map`)).json()) as { meadow: [number, number] };
  for (const [i, person] of ['Ash', 'Birch', 'Cedar'].entries()) {
    const res = await request.post(`${BASE}/api/worlds/${id}/humans`, { data: { name: person, sex: i === 0 ? 'F' : 'M', x: meadow[0], y: meadow[1], surprise: true } });
    expect(res.status()).toBe(201);
  }
  const list = (await (await request.get(`${BASE}/api/worlds/${id}/humans`)).json()) as Array<{ id: number; name: string }>;
  const idOf = (n: string): number => list.find((h) => h.name === n)!.id;
  return { id, Ash: idOf('Ash'), Birch: idOf('Birch'), Cedar: idOf('Cedar') };
}

async function speedOf(request: APIRequestContext, worldId: string): Promise<number> {
  return ((await (await request.get(`${BASE}/api/worlds/${worldId}`)).json()) as { speed: number }).speed;
}

const speedButton = (page: Page, key: number) => page.getByTitle(`(key ${key})`);
const pauseButton = (page: Page) => page.getByTitle('Pause (Space)');

let before: Switches | null = null;
test.beforeEach(async ({ request, context }) => {
  await apiSession(request, context, BASE);
  before = await switches(request);
});
test.afterEach(async ({ request }) => {
  if (before) await setSwitches(request, before);
});

test.describe.serial('pauses', () => {
  test('the banner says who prayed, also after a reload; the prayer can be read and answered; the world goes on as fast as before', async ({ page, request }) => {
    const world = await village(request, 'E2E a prayer');
    await stopOnlyFor(request, 'prayer');
    await page.goto(`/worlds/${world.id}`);
    await expect(page.getByTestId('human-count')).toContainText('3 people');
    const banner = page.getByTestId('autopause');
    await expect(banner).toHaveCount(0);
    await page.keyboard.press('2');
    await expect(speedButton(page, 2)).toHaveAttribute('aria-pressed', 'true');

    expect((await request.post(`${BASE}/api/test/worlds/${world.id}/pray/${world.Ash}`)).status()).toBe(204);
    await expect(banner).toContainText('Paused: Ash prayed to you.');
    await expect(pauseButton(page)).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(banner).toContainText('Paused: Ash prayed to you.');

    await page.getByTestId('autopause-open').click();
    const prayer = page.locator('[data-testid="prayer-row"][aria-current="true"]');
    await expect(prayer).toHaveCount(1);
    await expect(prayer).toContainText('Ash');
    await prayer.getByTestId('prayer-answer').click();
    await expect(page.getByTestId('voice-drawer')).toBeVisible();
    await page.getByTestId('voice-text').fill('I heard you. The rain will come.');
    await page.getByTestId('voice-send').click();
    // People answer while the world stands still (C-TALK).
    await expect(page.getByTestId('voice-message').filter({ hasText: 'Ash:' }).first()).toBeVisible({ timeout: 20_000 });
    await expect(banner).toBeVisible();

    await stopOnlyFor(request);
    await page.getByTestId('autopause-go').click();
    await expect(banner).toHaveCount(0);
    await expect(speedButton(page, 2)).toHaveAttribute('aria-pressed', 'true');
    expect(await speedOf(request, world.id)).toBe(2);
  });

  test('"Don\'t stop for this again" turns off that one switch and goes on, and the settings page shows all eight', async ({ page, request }) => {
    const world = await village(request, 'E2E a death');
    await stopOnlyFor(request, 'death', 'split');
    await page.goto(`/worlds/${world.id}`);
    await expect(page.getByTestId('human-count')).toContainText('3 people');
    await page.keyboard.press('3');
    await expect(speedButton(page, 3)).toHaveAttribute('aria-pressed', 'true');

    expect((await request.post(`${BASE}/api/test/worlds/${world.id}/kill/${world.Birch}`)).status()).toBe(204);
    const banner = page.getByTestId('autopause');
    await expect(banner).toContainText('Paused: Birch has died of thirst.');
    // There is no prayer to read here.
    await expect(page.getByTestId('autopause-open')).toHaveCount(0);
    // Notices are sentences with names, never with numbers.
    await expect(page.getByTestId('toast').filter({ hasText: 'Birch has died of thirst.' })).toHaveCount(1);
    await expect(page.getByTestId('toast').filter({ hasText: /\d/ })).toHaveCount(0);

    await page.getByTestId('autopause-stop').click();
    await expect(banner).toHaveCount(0);
    await expect(speedButton(page, 3)).toHaveAttribute('aria-pressed', 'true');
    const now = await switches(request);
    expect(now.death).toBe(false);
    expect(now.split).toBe(true);

    expect((await request.post(`${BASE}/api/test/worlds/${world.id}/kill/${world.Cedar}`)).status()).toBe(204);
    await expect(page.getByTestId('toast').filter({ hasText: 'Cedar has died of thirst.' })).toHaveCount(1);
    await expect(banner).toHaveCount(0);
    expect(await speedOf(request, world.id)).toBe(3);

    await page.goto('/settings');
    await expect(page.getByTestId('autopause-split')).toBeChecked();
    await expect(page.getByTestId('autopause-death')).not.toBeChecked();
    for (const trigger of ['prayer', 'birth', 'discovery', 'whisper', 'follower', 'awareness']) await expect(page.getByTestId(`autopause-${trigger}`)).not.toBeChecked();
    await page.getByTestId('autopause-birth').check();
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    expect(await switches(request)).toEqual({ ...now, birth: true });
  });

  test('the Ledger and the Vows are two panels with two names, and the message box stops at 2,000 characters', async ({ page, request }) => {
    const world = await village(request, 'E2E two panels');
    await page.goto(`/worlds/${world.id}?human=${world.Ash}`);
    await page.getByRole('button', { name: 'Ledger', exact: true }).click();
    await expect(page.getByTestId('ledger-panel').getByRole('heading', { name: 'The Ledger' })).toBeVisible();
    await expect(page.getByTestId('ledger-panel')).toContainText('Everything you have done here, in order.');
    await expect(page.getByText('The Vows')).toHaveCount(0);
    await page.getByRole('button', { name: 'Vows', exact: true }).click();
    await expect(page.getByTestId('vows-panel').getByRole('heading', { name: 'The Vows' })).toBeVisible();
    await page.getByTestId('open-voice').click();
    await expect(page.getByTestId('voice-text')).toHaveAttribute('maxlength', '2000');
  });
});
