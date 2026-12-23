import { test, expect } from '@playwright/test';
import { capture, grove } from './helpers/grove';
import type { ThreadView, MessageView } from '@qh/contracts';
test('a paused group hears both names, private replies stay private after reopening', async ({
  page,
  request,
  context,
}) => {
  const { path, url, ids } = await grove(request, context);
  const button = (s: string) => page.getByTestId(s);
  await page.goto(url);
  await button('person-talk').click();
  await button('voice-text').fill('Only Ash');
  await button('choose-listeners').click();
  await button('listen-' + ids[1]).check();
  await capture(page, '1-pick');
  await button('open-conversation').click();
  await expect(button('voice-text')).toHaveValue('');
  await button('voice-text').fill('What is your name?');
  await button('voice-send').click();
  await expect(button('voice-message')).toHaveCount(3);
  await capture(page, '2-group');
  await expect(button('voice-messages')).toContainText('Ash:');
  await expect(button('voice-messages')).toContainText('Birch:');
  await page.reload();
  await button('person-talk').click();
  await expect(button('voice-message')).toHaveCount(0);
  await button('voice-text').fill('How are you?');
  await button('voice-send').click();
  await expect(button('voice-message')).toHaveCount(2);
  const threads: ThreadView[] = await (await request.get(path + '/threads')).json();
  expect(threads).toHaveLength(2);
  for (const t of threads) {
    const messages: MessageView[] = await (await request.get(path + '/threads/' + t.id + '/messages')).json();
    expect(messages.filter((m) => m.author.kind === 'creator').map((m) => m.text)).toEqual([
      t.participants.length === 1 ? 'How are you?' : 'What is your name?',
    ]);
  }
  await button('choose-listeners').click();
  await button('listen-' + ids[1]).check();
  await capture(page, '1-pick');
  await button('open-conversation').click();
  await expect(button('voice-message')).toHaveCount(3);
  await capture(page, '2-group');
  await expect(button('voice-messages')).not.toContainText('How are you?');
});
