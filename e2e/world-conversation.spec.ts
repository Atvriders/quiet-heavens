import { expect, test, type Page } from '@playwright/test';
import { grove } from './helpers/grove';

async function speak(page: Page, url: string, waits = false) {
  let count = 0;
  await page.route('**/talk', (route) =>
    route.fulfill({
      json: {
        humanId: 1,
        errand: null,
        waits: waits && count === 0,
        ask: [count++ ? 'Why?' : 'How are you?'],
        open: [],
      },
    }),
  );
  await page.goto(url);
  await page.getByTestId('person-talk').click();
  return () => count;
}
test('one click asks, and new suggestions come with the answer', async ({ page, request, context }) => {
  const { url } = await grove(request, context);
  const calls = await speak(page, url);
  await page.getByTestId('talk-ask').filter({ hasText: 'How are you?' }).click();
  await expect(page.getByTestId('voice-typing')).toBeVisible();
  expect(calls()).toBe(1);
  await expect(page.getByTestId('voice-message')).toHaveCount(2);
  await expect(page.getByTestId('talk-ask')).toHaveText('Why?');
  expect(calls()).toBe(2);
});
test('yes and no are there only when they have asked', async ({ page, request, context }) => {
  const { url } = await grove(request, context);
  await speak(page, url, true);
  await expect(page.getByTestId('talk-no')).toBeVisible();
  await page.getByTestId('talk-yes').click();
  await expect(page.getByTestId('voice-message').first()).toContainText('Yes.');
  await expect(page.getByTestId('talk-no')).toHaveCount(0);
  await expect(page.getByTestId('talk-yes')).toHaveCount(0);
});
test('on a phone the newest answer is whole', async ({ page, request, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { url } = await grove(request, context);
  await speak(page, url);
  await page.getByRole('button', { name: 'What is your name?' }).click();
  await expect(page.getByTestId('voice-message')).toHaveCount(2);
  await expect(page.getByTestId('voice-message').last()).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('voice-send')).toBeInViewport({ ratio: 1 });
});
test('a group has no suggestions', async ({ page, request, context }) => {
  const { url, ids } = await grove(request, context);
  await speak(page, url);
  await page.getByTestId('choose-listeners').click();
  await page.getByTestId('listen-' + ids[1]).check();
  await page.getByTestId('open-conversation').click();
  await expect(page.getByTestId('voice-text')).toBeVisible();
  await expect(page.getByTestId('talk-ask')).toHaveCount(0);
});

test('typing does not synchronously measure every keystroke and respects a new draft', async ({
  page,
  request,
  context,
}) => {
  const { url } = await grove(request, context);
  await speak(page, url);
  const field = page.getByTestId('voice-text');
  await field.focus();
  const start = await field.evaluate((el) => {
    const native = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!.get!;
    el.dataset.reads = '0';
    Object.defineProperty(el, 'scrollHeight', {
      get() {
        el.dataset.reads = String(Number(el.dataset.reads) + 1);
        return native.call(el);
      },
    });
    return el.clientHeight;
  });
  const draft = 'Tell me about your family. ';
  await field.pressSequentially(draft);
  await expect(field).toHaveValue(draft);
  if (await page.evaluate(() => CSS.supports('field-sizing', 'content')))
    expect(await field.getAttribute('data-reads')).toBe('0');
  await field.fill(draft.repeat(12));
  const grown = await field.evaluate((el) => el.clientHeight);
  expect(grown).toBeGreaterThan(start);
  expect(grown).toBeLessThanOrEqual(126);
  await field.fill('How are you?');
  await expect.poll(() => field.evaluate((el) => el.clientHeight)).toBe(start);
  let go!: () => void;
  const pause = new Promise<void>((resolve) => {
    go = resolve;
  });
  await page.route('**/threads/*/messages', async (route) => {
    if (route.request().method() === 'POST') await pause;
    await route.continue();
  });
  const sending = page.waitForRequest((r) => r.url().endsWith('/messages') && r.method() === 'POST');
  await field.press('Enter');
  await sending;
  await field.fill('And yesterday?');
  go();
  await expect(page.getByTestId('voice-message')).toHaveCount(2);
  await expect(field).toHaveValue('And yesterday?');
});
