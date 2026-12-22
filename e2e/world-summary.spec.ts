import { test, expect } from '@playwright/test';
import { apiSession } from './helpers/setup';
const base = 'http://127.0.0.1:3160';
test('fifty years leave an accurate summary without blocking the clock or the Chronicle', async ({
  page,
  request,
  context,
}) => {
  await apiSession(request, context, base);
  const { id } = await (
    await request.post(base + '/api/worlds', { data: { config: { name: 'Time', size: 'S', seed: 3 } } })
  ).json();
  const path = base + '/api/worlds/' + id;
  const {
    meadow: [x, y],
  } = await (await request.get(path + '/map')).json();
  for (const [i, name] of ['Ash', 'Birch', 'Clover', 'Dale', 'Elm', 'Fern'].entries())
    await request.post(path + '/humans', { data: { name, sex: i % 2 ? 'M' : 'F', surprise: true, x, y } });
  let actual: number | undefined;
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const row = JSON.parse(String(payload));
      if (row.event?.type === 'era.finished') actual = row.event.population;
    }),
  );
  await page.goto('/worlds/' + id);
  await expect(page.getByTestId('human-count')).toContainText('6 people');
  await page.getByTestId('open-fast-forward').click();
  await page.getByTestId('ff-years').fill('50');
  await page.getByTestId('ff-start').click();
  await expect(page.getByTestId('years-passed')).toBeVisible({ timeout: 45000 });
  await expect.poll(() => actual).toBeGreaterThan(0);
  await expect(page.getByTestId('years-before')).toHaveText('6');
  await expect(page.getByTestId('years-after')).toHaveText(String(actual));
  await page.getByTestId('open-chronicle').click();
  await expect(page.getByTestId('chronicle-reader')).toBeVisible();
});
