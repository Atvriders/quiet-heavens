import { test, expect } from '@playwright/test';
import { grove } from './helpers/grove';

test.use({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 2 });

for (const worker of [true, false])
  test(
    'zoom and drag restore full resolution ' + (worker ? 'with a terrain worker' : 'without worker support'),
    async ({ page, request, context }) => {
      const { url } = await grove(request, context);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript((enabled) => {
        const WorkerType = window.Worker;
        window.Worker = class extends WorkerType {
          constructor(url: URL | string, options?: WorkerOptions) {
            if (!enabled) throw new Error('Workers unavailable');
            super(url, options);
            this.addEventListener('message', (event) => {
              if (event.data?.image instanceof ImageBitmap) document.documentElement.dataset.ground = 'ready';
            });
          }
        };
      }, worker);
      await page.goto(url.split('?')[0]!);
      await page.getByTestId('human-count').waitFor();
      const canvas = page.getByTestId('world-canvas').locator('canvas');
      await expect(canvas).toBeVisible();
      if (worker) await expect(page.locator('html')).toHaveAttribute('data-ground', 'ready');
      const size = () =>
        canvas.evaluate((el: HTMLCanvasElement) => [el.clientWidth, el.clientHeight, el.width, el.height]);
      await expect.poll(size).toEqual([900, 600, 1800, 1200]);
      await page.mouse.move(502, 250);
      await page.mouse.wheel(0, 380);
      await page.mouse.wheel(0, 350);
      await page.mouse.down();
      await page.mouse.move(354, 189, { steps: 9 });
      await page.mouse.up();
      await page.keyboard.press('Home');
      await page.waitForFunction(() => {
        const el = document.querySelector<HTMLCanvasElement>('[data-testid="world-canvas"] canvas');
        return el && el.width === 1800 && el.height === 1200;
      });
      await page.setViewportSize({ width: 860, height: 610 });
      await expect.poll(size).toEqual([860, 610, 1720, 1220]);
      expect(errors).toEqual([]);
    },
  );
