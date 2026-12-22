import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

test.describe.serial('world view', () => {
  test.beforeEach(async ({ request, context }) => {
    await apiSession(request, context, BASE);
  });

  test('creates a world, runs it, pauses it, forecasts, and validates the sigil grid', async ({ page }) => {
    // 1. New world, seed 1, size S.
    await page.goto('/worlds/new');
    await page.getByLabel('Name', { exact: true }).fill('E2E island');
    await page.getByLabel('Seed').fill('1');
    await page.getByLabel('Size').selectOption('S');

    // 5. The custom sigil grid refuses 5 cells and accepts 6.
    await page.getByRole('button', { name: 'Draw your own' }).click();
    const cells = ['0-0', '1-0', '2-0', '3-0', '4-0'];
    for (const c of cells) await page.getByTestId(`cell-${c}`).click();
    await expect(page.getByTestId('sigil-count')).toContainText('5 cells');
    await expect(page.getByRole('button', { name: 'Create the world' })).toBeDisabled();
    await page.getByTestId('cell-0-1').click();
    await expect(page.getByTestId('sigil-count')).toContainText('6 cells');
    await expect(page.getByRole('button', { name: 'Create the world' })).toBeEnabled();

    await page.getByRole('button', { name: 'Create the world' }).click();
    await expect(page).toHaveURL(/\/worlds\/w_[a-z2-7]{12}$/);

    // The canvas is visible and the firmament shows Year 1 · Spring · Day 1.
    const canvas = page.locator('.qh-map canvas');
    await expect(canvas).toBeVisible();
    await expect(page.getByTestId('calendar')).toContainText('Year 1 · Spring · Day 1');

    // 2. Press 5 (Max): within 15 s the day shown is at least 3 (at max speed it races past it).
    await page.keyboard.press('5');
    await expect
      .poll(
        async () => {
          const text = await page.getByTestId('calendar').innerText();
          const m = /Year (\d+) · \w+ · Day (\d+)/.exec(text);
          if (!m) return false;
          return Number(m[1]) > 1 || Number(m[2]) >= 3;
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    // 3. Space pauses. The server's answer names the moment it stopped at (C-VIEW-R4); the page shows exactly that moment, and still does 2 s later.
    const answer = page.waitForResponse((r) => r.url().endsWith('/control') && r.request().postDataJSON()?.speed === 0);
    await page.keyboard.press('Space');
    const stopped = (await (await answer).json()) as { speed: number; tick: number; year: number; season: string; dayOfSeason: number };
    expect(stopped.speed).toBe(0);
    const minute = (360 + stopped.tick * 10) % 1440;
    const clock = [Math.floor(minute / 60), minute % 60].map((n) => String(n).padStart(2, '0')).join(':');
    const moment = `Year ${stopped.year} · ${stopped.season[0]!.toUpperCase()}${stopped.season.slice(1)} · Day ${stopped.dayOfSeason} ${clock}`;
    await expect(page.getByTestId('calendar')).toHaveText(moment);
    await page.waitForTimeout(2000);
    await expect(page.getByTestId('calendar')).toHaveText(moment);

    // 4. Forecast: at least 7 rows with sky and wind.
    await page.getByRole('button', { name: 'Forecast' }).click();
    const rows = page.getByTestId('forecast-row');
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThanOrEqual(7);
    await expect(rows.first().locator('td').nth(1)).not.toBeEmpty();
    await expect(rows.first().locator('td').nth(2)).not.toBeEmpty();

    // 6. axe: no contrast violations on the world page.
    const results = await new AxeBuilder({ page }).analyze();
    const contrast = results.violations.filter((v) => v.id === 'color-contrast');
    expect(contrast, JSON.stringify(contrast, null, 2)).toEqual([]);
  });
});
