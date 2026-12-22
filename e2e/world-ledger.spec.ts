import { test, expect } from '@playwright/test';
import { apiSession } from './helpers/setup';
const base = 'http://127.0.0.1:3160';
test('a new act appears while the Ledger stays open', async ({ page, context, request }) => {
  await apiSession(request, context, base);
  const { id } = await (
    await request.post(base + '/api/worlds', { data: { config: { name: 'Stone', size: 'S', seed: 3 } } })
  ).json();
  const path = base + '/api/worlds/' + id;
  await page.goto('/worlds/' + id);
  await page.getByTestId('open-ledger').click();
  await expect(page.getByTestId('ledger-panel')).toBeVisible();
  const {
    meadow: [x, y],
  } = await (await request.get(path + '/map')).json();
  const { humanId } = await (
    await request.post(path + '/humans', { data: { name: 'Ash', sex: 'F', surprise: true, x, y } })
  ).json();
  const thread = await (await request.post(path + '/threads', { data: { humanIds: [humanId] } })).json();
  expect(
    (
      await request.post(path + '/threads/' + thread.id + '/messages', {
        data: { text: 'How are you?', kind: 'speech' },
      })
    ).ok(),
  ).toBe(true);
  await expect(page.locator('[data-testid="ledger-row"][data-kind="creator.message"]')).toBeVisible();
});
