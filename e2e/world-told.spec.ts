import { test, expect } from '@playwright/test';
import type { ThreadView, TalkView } from '@qh/contracts';
import { grove } from './helpers/grove';

test('somebody is sent for wood, comes back and says so', async ({ page, request, context }) => {
  const { url, path, ids } = await grove(request, context);
  const origin = 'http://127.0.0.1:3160';
  const urlSettings = origin + '/api/settings';
  const previous = (await (await request.get(urlSettings)).json()).ui.autoPause;
  const pauses = (autoPause: Record<string, boolean>) =>
    request.put(urlSettings, { headers: { origin }, data: { ui: { autoPause } } });
  await pauses(Object.fromEntries(Object.keys(previous).map((k) => [k, false])));
  try {
    let helper: number | undefined;
    for (const humanId of ids) {
      const thread: ThreadView = await (
        await request.post(path + '/threads', { data: { humanIds: [humanId] } })
      ).json();
      for (const text of [
        'Please go and gather some wood.',
        'Please bring some wood.',
        'Get some wood, please.',
      ]) {
        const before = (await (await request.get(path + '/threads/' + thread.id + '/messages')).json())
          .length;
        await request.post(path + '/threads/' + thread.id + '/messages', { data: { text, kind: 'speech' } });
        await expect
          .poll(
            async () =>
              (await (await request.get(path + '/threads/' + thread.id + '/messages')).json()).length,
          )
          .toBeGreaterThan(before + 1);
        const view: TalkView = await (await request.get(path + '/humans/' + humanId + '/talk')).json();
        if (view.errand) {
          helper = humanId;
          break;
        }
      }
      if (helper) break;
    }
    expect(helper).toBeDefined();
    await page.goto(url.split('?')[0]!);
    const voice = page.getByTestId('open-voice');
    await expect(voice).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('qh.read.' + location.pathname.split('/').pop())))
      .toBeTruthy();
    await request.post(path + '/control', { data: { speed: 2 } });
    const notice = page.getByTestId('told').first();
    await expect(notice).toBeVisible({ timeout: 60000 });
    await request.post(path + '/control', { data: { speed: 0 } });
    await expect(voice).toHaveAccessibleName('Voice, 1 new');
    const line = await notice.locator('p').innerText();
    await notice.getByRole('button', { name: 'Listen' }).click();
    await expect(page.getByTestId('voice-message').last()).toContainText(line);
    await expect(voice).toHaveAccessibleName('Voice');
    await page.reload();
    await expect(voice).toHaveAccessibleName('Voice');
    await expect(page.getByTestId('told')).toHaveCount(0);
  } finally {
    await request.post(path + '/control', { data: { speed: 0 } });
    await pauses(previous);
  }
});

test('closing during typing delivers the hidden reply once', async ({ page, request, context }) => {
  const { url } = await grove(request, context);
  await page.goto(url);
  const ui = (id: string) => page.getByTestId(id);
  await ui('person-talk').click();
  await page.getByRole('button', { name: 'What is your name?' }).click();
  await expect(ui('voice-typing')).toBeVisible();
  await ui('voice-close').click();
  await expect(ui('told')).toHaveCount(1);
  await expect(ui('open-voice')).toHaveAccessibleName('Voice, 1 new');
  await ui('told').getByRole('button', { name: 'Listen' }).click();
  await expect(ui('voice-message')).toHaveCount(2);
  await expect(ui('told')).toHaveCount(0);
  await ui('voice-list').click();
  await expect(ui('voice-inbox')).toContainText('Ash');
});
