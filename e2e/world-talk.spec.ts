import { test, expect } from '@playwright/test';
import { apiSession } from './helpers/setup';
const base = 'http://127.0.0.1:3160';
test('first question sends its words to a paused world', async ({ page, context, request }) => {
  await apiSession(request, context, base);
  const { id } = await (
    await request.post(base + '/api/worlds', { data: { config: { name: 'Dawn', size: 'S', seed: 3 } } })
  ).json();
  const path = base + '/api/worlds/' + id;
  const {
    meadow: [x, y],
  } = await (await request.get(path + '/map')).json();
  const { humanId } = await (
    await request.post(path + '/humans', { data: { name: 'Ash', sex: 'F', surprise: true, x, y } })
  ).json();
  await page.goto('/worlds/' + id + '?human=' + humanId);
  await page.getByTestId('person-talk').click();
  await page.getByRole('button', { name: 'What is your name?', exact: true }).click();
  const lines = page.getByTestId('voice-message');
  await expect(lines.first()).toContainText('You: What is your name?');
  await expect(lines.nth(1)).toContainText('Ash:');
  const field = page.getByTestId('voice-text');
  await field.fill('How are you?');
  await field.press('Shift+Enter');
  await expect(field).toHaveValue('How are you?\n');
  await field.press('Enter');
  await expect(lines.nth(2)).toContainText('How are you?');
});
