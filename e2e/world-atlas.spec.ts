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
