import { expect, test } from '@playwright/test';
import { capture, grove } from './helpers/grove';
test('returning through Worlds opens recorded history once and never advances time', async ({
  page,
  request,
  context,
}) => {
  const { path, url } = await grove(request, context);
  expect((await request.post(path + '/control', { data: { fastForwardYears: 20 } })).ok()).toBeTruthy();
  const { tick } = await (await request.get(path)).json();
  const chapter = (await (await request.get(path + '/chronicle')).json())[0];
  await page.goto('/worlds');
  await page.locator('a[href="' + url.split('?')[0] + '"]').click();
  const previously = page.getByTestId('previously');
  await expect(previously).toContainText(chapter.title);
  await capture(page, '8-recap');
  await previously
    .getByRole('button', { name: /Chronicle/ })
    .first()
    .click();
  await expect(page.getByTestId('chronicle-reader')).toContainText(chapter.title);
  await page.getByTestId('read-previously').click();
  await previously
    .getByRole('button', { name: /Ledger/ })
    .first()
    .click();
  await expect(page.getByTestId('ledger-panel')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('human-count')).toBeVisible();
  await expect(previously).toHaveCount(0);
  expect((await (await request.get(path)).json()).tick).toBe(tick);
});
