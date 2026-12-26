import { test, expect } from '@playwright/test';
import { apiSession } from './helpers/setup';
const base = 'http://127.0.0.1:3160';
for (const [width, height] of [
  [1366, 650],
  [390, 844],
] as const)
  test.describe('Window ' + width, () => {
    test.use({ viewport: { width, height }, hasTouch: width === 390 });
    test('map stays put, panels leave the dock and clock usable', async ({ request, context, page }) => {
      await apiSession(request, context, base);
      const res = await request.post(base + '/api/worlds', {
        data: { config: { name: 'Meadow', size: 'S', seed: 3 } },
      });
      const { id } = await res.json(),
        path = base + '/api/worlds/' + id;
      const {
        meadow: [x, y],
      } = await (await request.get(path + '/map')).json();
      await request.post(path + '/humans', { data: { name: 'Kit', sex: 'M', surprise: true, x, y } });
      await page.goto('/worlds/' + id);
      await expect(page.getByTestId('human-count')).toContainText('1 ');
      const canvas = page.locator('.qh-map canvas');
      const box = await canvas.boundingBox();
      expect(box).toEqual({ x: 0, y: 0, width, height });
      await page.getByTestId('open-prayers').click();
      const openers = page.locator('.qh-dock [data-testid^="open-"],.qh-world-bar [data-testid^="open-"]'),
        play = page.locator('.qh-timebar button[aria-pressed]');
      await expect(openers).toHaveCount(17);
      await expect(play).toHaveCount(6);
      for (const group of [play, openers])
        for (const button of await group.all()) await button.click({ trial: true, timeout: 3000 });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('prayers-inbox')).toHaveCount(0);
      await page.locator('.qh-world').evaluate((el) => {
        const notice = document.createElement('div');
        notice.className = 'qh-autopause';
        notice.textContent = 'Paused';
        el.append(notice);
      });
      expect(await canvas.boundingBox()).toEqual(box);
      if (width < 500) {
        await page.touchscreen.tap(width / 2, height / 2);
        await expect(page.getByTestId('inspector')).toBeVisible();
        await page.keyboard.press('Escape');
        const cdp = await context.newCDPSession(page);
        for (const [type, x] of [
          ['touchStart', 150],
          ['touchMove', 185],
          ['touchMove', 260],
          ['touchEnd', 260],
        ] as const)
          await cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{ x, y: 420 }],
          });
        await page.touchscreen.tap(305, height / 2);
        await expect(page.getByTestId('inspector')).toBeVisible();
      }
      expect(
        await page.evaluate(() => [
          scrollY,
          document.documentElement.scrollHeight,
          document.documentElement.scrollWidth,
        ]),
      ).toEqual([0, height, width]);
    });
  });
