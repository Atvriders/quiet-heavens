import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const DATA_DIR = 'e2e/.tmp/run';
const KEY = 'e2e-key-0000abcd';
const PASSPHRASE = 'correct horse battery';

function setupCode(): string {
  return readFileSync(`${DATA_DIR}/setup-code.txt`, 'utf8').trim();
}

test('setup, login, settings, and no key ever reaches the browser', async ({ page }) => {
  const bodies: string[] = [];
  page.on('response', async (res) => {
    try {
      const text = await res.text();
      bodies.push(text);
    } catch {
      /* redirects and no-body responses */
    }
  });

  // 1. / redirects to /setup
  await page.goto('/');
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByRole('heading', { name: 'Wake the world' })).toBeVisible();

  // 6a. axe on /setup
  const setupAxe = await new AxeBuilder({ page }).analyze();
  const setupContrast = setupAxe.violations.filter((v) => v.id === 'color-contrast');
  expect(setupContrast, JSON.stringify(setupContrast, null, 2)).toEqual([]);
  const setupSevere = setupAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(setupSevere, JSON.stringify(setupSevere, null, 2)).toEqual([]);

  // 2. Read the code, enter it with the passphrase, choose Eco, finish.
  await page.getByLabel('Setup code (see the container log)').fill(setupCode());
  await page.getByLabel('Choose a passphrase (at least 10 characters)').fill(PASSPHRASE);
  await page.getByLabel('Repeat the passphrase').fill(PASSPHRASE);
  await page.locator('input[value="eco"]').check();
  await page.getByRole('button', { name: 'Wake the world' }).click();

  await expect(page).toHaveURL(/\/worlds$/);
  await expect(page.getByText('No worlds yet.')).toBeVisible();

  // 3. Log out → /login. Wrong passphrase shows an error; the right one returns to /worlds.
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Passphrase').fill('not the passphrase');
  await page.getByRole('button', { name: 'Enter' }).click();
  await expect(page.getByRole('alert')).toContainText('That is not the passphrase.');
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Enter' }).click();
  await expect(page).toHaveURL(/\/worlds$/);

  // 4. Settings → DeepSeek preset, type the key, save. The page shows •••• abcd.
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.locator('input[value="deepseek"]').check();
  await page.getByLabel('DeepSeek key').fill(KEY);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  await expect(page.getByText('•••• abcd')).toBeVisible();

  // 6b. axe on /settings
  const settingsAxe = await new AxeBuilder({ page }).analyze();
  const settingsContrast = settingsAxe.violations.filter((v) => v.id === 'color-contrast');
  expect(settingsContrast, JSON.stringify(settingsContrast, null, 2)).toEqual([]);

  // 5. No response body ever contained the key.
  expect(bodies.some((b) => b.includes(KEY))).toBe(false);
});
