import { test, expect } from '@playwright/test';
import { apiSession } from './helpers/setup';
const base = 'http://127.0.0.1:3160';
test('cinema exits, input keeps its keys and tracking ends at death', async ({ page, request, context }) => {
  await apiSession(request, context, base);
  const { id } = await (
    await request.post(base + '/api/worlds', { data: { config: { name: 'Camera', size: 'S', seed: 3 } } })
  ).json();
  const path = base + '/api/worlds/' + id;
  const {
    meadow: [x, y],
  } = await (await request.get(path + '/map')).json();
  const { humanId } = await (
    await request.post(path + '/humans', { data: { name: 'Ash', sex: 'F', surprise: true, x, y } })
  ).json();
  await page.goto('/worlds/' + id + '?human=' + humanId);
  const follow = page.getByRole('button', { name: 'Follow', exact: true });
  await expect(follow).toBeVisible();
  await page.keyboard.press('c');
  await expect(page.getByTestId('cinema-exit')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(follow).toBeVisible();
  await page.getByTestId('person-talk').click();
  await page.getByTestId('voice-text').pressSequentially('face');
  await expect(follow).toBeVisible();
  await page.getByTestId('voice-close').click();
  await page.keyboard.press('a');
  await expect(page.getByTestId('camera-auto')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(750, 400);
  await page.mouse.wheel(0, 100);
  await expect(page.getByTestId('camera-auto')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('f');
  await expect(page.getByRole('button', { name: 'Stop following' })).toBeVisible();
  await request.post(base + '/api/test/worlds/' + id + '/kill/' + humanId);
  await request.post(path + '/control', { data: { speed: 1 } });
  await expect(page.getByTestId('person-death')).toBeVisible();
  await expect(page.getByTestId('world-canvas')).not.toHaveAttribute('data-following', String(humanId));
});
