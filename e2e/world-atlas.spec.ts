import { expect, test } from '@playwright/test';
import { capture, grove } from './helpers/grove';
test('atlas overlays follow the island and leave no layer behind', async ({ request, page, context }) => {
  const { path, url } = await grove(request, context);
  const issues: string[] = [];
  page.on('pageerror', (e) => issues.push(e.message));
  expect((await request.post(path + '/control', { data: { fastForwardYears: 22 } })).ok()).toBeTruthy();
  await page.goto(url.split('?')[0]!);
  await page.getByTestId('open-peoples').click();
  await page.getByTestId('open-atlas').click();
  const atlas = page.getByTestId('atlas');
  const layer = page.locator('canvas.qh-atlas-layer');
  await expect(layer).toBeVisible();
  await expect(atlas).toContainText('people ·');
  const site = atlas.getByRole('button', { name: /^Visit / }).first();
  if (await site.isVisible()) await site.click();
  await capture(page, '6-atlas');
  await atlas.getByRole('button', { name: 'Languages' }).click();
  await expect(atlas).toContainText('100% understood');
  await atlas.getByRole('button', { name: 'Faith', exact: true }).click();
  await expect(atlas).toContainText('Each dot');
  await page.getByTestId('camera-island').click();
  await page.waitForTimeout(1000);
  await atlas.getByRole('button', { name: 'Weather' }).click();
  await expect(atlas).toContainText('River');
  await capture(page, '7-water');
  await atlas.getByRole('button', { name: 'Buildings' }).click();
  await atlas.locator('button[data-testid^="site-"]').first().click();
  await expect(page.getByTestId('site-record')).toContainText('Condition');
  await capture(page, 'a-buildings');
  await atlas.getByRole('button', { name: 'Close' }).click();
  await expect(layer).toHaveCount(0);
  expect(issues).toEqual([]);
});

test('island sounds start only on request and release the audio context when leaving', async ({
  page,
  context,
  request,
}) => {
  const { url } = await grove(request, context);
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    const sessions: AudioContext[] = [];
    Object.assign(window, {
      sessions,
      AudioContext: class extends Native {
        constructor() {
          super();
          sessions.push(this);
        }
      },
    });
  });
  const states = () =>
    page.evaluate(() => (window as unknown as { sessions: AudioContext[] }).sessions.map((c) => c.state));
  await page.goto(url.split('?')[0]!);
  await page.getByRole('button', { name: 'Forecast', exact: true }).click();
  const toggle = page.getByTestId('island-sound');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await states()).toEqual([]);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await states()).toEqual(['running']);
  await capture(page, '9-sound');
  await toggle.click();
  await expect.poll(states).toEqual(['closed']);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Worlds', exact: true }).click();
  await expect.poll(states).toEqual(['closed', 'closed']);
});

test('watching a real prayer names its speaker and stays usable at phone size', async ({
  page,
  context,
  request,
}) => {
  const { url, path, ids } = await grove(request, context);
  const settings = new URL('/api/settings', path).href;
  const { ui } = await (await request.get(settings)).json();
  const headers = { origin: new URL(path).origin };
  await page.setViewportSize({ width: 390, height: 844 });
  const update = async (prayer: boolean) =>
    expect(
      (
        await request.put(settings, { headers, data: { ui: { autoPause: { ...ui.autoPause, prayer } } } })
      ).ok(),
    ).toBeTruthy();
  try {
    await update(false);
    await page.goto(url.split('?')[0]!);
    await expect(page.getByTestId('human-count')).toContainText('3 people');
    await page.getByTestId('camera-auto').click();
    await expect(page.getByTestId('camera-auto')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('1');
    const endpoint = path.replace('/api/worlds/', '/api/test/worlds/');
    expect((await request.post(endpoint + '/pray/' + ids[0])).ok()).toBeTruthy();
    await expect(page.getByTestId('scene-caption')).toContainText('Ash prayed to you');
    const clearance = await page.locator('.qh-metrics').evaluate((el) => {
      const bar = el.parentElement!;
      return bar.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
    });
    expect(clearance).toBeGreaterThanOrEqual(0);
    await capture(page, 'b-prayer');
    await page.keyboard.press('Space');
    await page.getByTestId('open-voice').click();
    await page.getByTestId('choose-listeners').click();
    await page.getByTestId('listen-' + ids[1]).check();
    await page.getByTestId('open-conversation').click();
    await expect(page.getByTestId('voice-text')).toBeInViewport();
    await capture(page, 'c-phone');
    await page.getByTestId('open-peoples').click();
    await page.getByTestId('open-atlas').click();
    await page.getByTestId('atlas').getByRole('button', { name: 'Faith' }).click();
    await capture(page, 'd-map');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  } finally {
    await request.post(path + '/control', { data: { speed: 0 } });
    await update(ui.autoPause.prayer);
  }
});
