import { expect, test } from '@playwright/test';
import { grove } from './helpers/grove';

test('the vows explain what can be done', async ({ page, request, context }) => {
  const { url } = await grove(request, context);
  await page.goto(url);
  const ui = (id: string) => page.getByTestId(id);
  await ui('open-wonders').click();
  await expect(ui('miracle-heal')).toHaveAttribute('title', 'You vowed: no wonders.');
  await page.getByText('Open Vows', { exact: true }).click();
  await ui('vow-no-wonders').click();
  await expect(ui('vow-no-wonders')).not.toBeChecked();
  await ui('vow-world-not-people').click();
  await expect(ui('vow-world-not-people')).toBeChecked();
  await ui('open-wonders').click();
  await expect(ui('miracle-dream')).toHaveAttribute('title', 'You vowed: world, not people.');
  await expect(ui('miracle-rain')).toBeEnabled();
});

test('rain, healing, dreams, placing and confirming a wonder', async ({ page, request, context }) => {
  const { url, ids } = await grove(request, context, true);
  const ui = (id: string) => page.getByTestId(id);
  const posts: unknown[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/miracles')) posts.push(r.postDataJSON());
  });
  await page.goto(url);
  await ui('open-wonders').click();
  await expect(page.locator('.qh-wonder-card')).toHaveCount(23);
  await expect(ui('wonder-person')).toHaveValue(String(ids[0]));
  await ui('miracle-heal').click();
  await expect(ui('wonder-answer')).toContainText('Ash');
  await ui('miracle-dream').click();
  await ui('dream-ship').click();
  await expect(ui('wonder-answer')).toContainText('tonight');
  await ui('wonder-person').selectOption('');
  await ui('miracle-rain').click();
  await expect(ui('wonder-answer')).toContainText('tomorrow');
  expect(posts).toEqual([
    { kind: 'heal', targetId: ids[0] },
    { kind: 'dream', targetId: ids[0], picture: 'ship' },
    { kind: 'rain' },
  ]);
  await ui('miracle-plenty').click();
  await expect(ui('wonder-place')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await expect(ui('miracle-plenty')).toBeFocused();
  const canvas = ui('world-canvas');
  const rect = (await canvas.boundingBox())!;
  const position = { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
  for (const kind of ['spring', 'spring', 'lightning']) {
    await ui('miracle-' + kind).click();
    await canvas.click({ position });
    await ui('wonder-confirm').click();
    if (kind === 'lightning') {
      await expect(ui('wonder-really')).toBeVisible();
      expect(posts).toHaveLength(5);
      await ui('wonder-really').click();
    }
    await expect(ui('wonder-answer')).toBeVisible();
    if (posts.length === 4) await expect(ui('wonder-answer')).toContainText(/spring/i);
    if (posts.length === 5) await expect(ui('wonder-answer')).toContainText('Something already stands there');
  }
  expect(posts[4]).toEqual(posts[3]);
  expect(posts[5]).toMatchObject({ kind: 'lightning' });
});
