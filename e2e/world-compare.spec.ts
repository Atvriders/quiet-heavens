import { expect, test } from '@playwright/test';
import { capture, grove } from './helpers/grove';
test('two different people share one date axis, and a people has its own history', async ({
  page,
  request,
  context,
}) => {
  const { url, path, ids } = await grove(request, context);
  const settings = 'http://127.0.0.1:3160/api/settings';
  const { ui } = await (await request.get(settings)).json();
  const headers = { origin: new URL(settings).origin };
  const preferences = await request.put(settings, {
    headers,
    data: {
      ui: {
        autoPause: Object.fromEntries(
          ['prayer', 'birth', 'death', 'discovery', 'whisper', 'split', 'follower', 'awareness'].map((k) => [
            k,
            false,
          ]),
        ),
      },
    },
  });
  expect(preferences.ok()).toBeTruthy();
  try {
    await request.post(path + '/control', { data: { speed: 5 } });
    await expect.poll(async () => (await (await request.get(path)).json()).tick).toBeGreaterThan(440);
    await request.post(path + '/control', { data: { speed: 0 } });
  } finally {
    await request.put(settings, { headers, data: { ui: { autoPause: ui.autoPause } } });
  }
  await page.goto(url);
  await page.getByTestId('open-charts').click();
  await page.getByTestId('compare-people').click();
  const second = page.getByLabel('Compare with', { exact: true });
  await second.selectOption(String(ids[2]));
  const graph = page.getByRole('img', { name: 'Faith history for Ash and Rowan' });
  await expect(graph).toBeVisible();
  const day = page.getByTestId('compare-trend').locator('h3');
  const first = await day.innerText();
  await capture(page, '3-compare');
  await graph.press('ArrowLeft');
  await expect(day).not.toHaveText(first);
  await page.getByTestId('compare-peoples').click();
  await expect(page.getByTestId('compare-trend')).toHaveCount(2);
});
