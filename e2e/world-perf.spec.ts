import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

function personName(i: number): string {
  let n = i;
  let out = '';
  do {
    out += String.fromCharCode(97 + (n % 26));
    n = Math.floor(n / 26);
  } while (n > 0);
  return `Perf${out}`;
}

async function addPeople(request: APIRequestContext, worldId: string, count: number): Promise<void> {
  const map = (await (await request.get(`${BASE}/api/worlds/${worldId}/map`)).json()) as { meadow: [number, number] };
  const [mx, my] = map.meadow;
  const offsets: Array<[number, number]> = [];
  for (let r = 0; r <= 12; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r) offsets.push([dx, dy]);
      }
    }
  }
  for (let i = 0; i < count; i++) {
    let placed = false;
    for (const [dx, dy] of offsets) {
      const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
        data: { name: personName(i), sex: i % 2 === 0 ? 'F' : 'M', x: mx + dx, y: my + dy, surprise: true },
      });
      if (res.status() === 201) {
        placed = true;
        break;
      }
      expect(res.status()).toBe(400);
    }
    expect(placed, `placed ${personName(i)}`).toBe(true);
  }
}

test.describe.serial('performance', () => {
  test('20x with 60 humans keeps every client long task under 200 ms for 10 s', async ({ page, request, context }) => {
    test.setTimeout(120_000);
    await apiSession(request, context, BASE);
    const created = await request.post(`${BASE}/api/worlds`, {
      data: { config: { name: 'E2E perf', seed: 1, size: 'S', vows: { noWonders: false, addressMode: 'anyone' } } },
    });
    expect(created.status()).toBe(201);
    const worldId = ((await created.json()) as { id: string }).id;
    await addPeople(request, worldId, 60);

    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    // Wait for the hello (map + 60 humans) and its initial paint before the
    // 10-second steady-state window begins.
    await expect(page.getByTestId('human-count')).toContainText('60 people');
    await expect(page.getByTestId('calendar')).toBeVisible();
    await page.waitForTimeout(1_000);

    await page.evaluate(() => {
      const w = window as unknown as { __qhLongTasks: Array<{ start: number; duration: number }> };
      w.__qhLongTasks = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          w.__qhLongTasks.push({ start: entry.startTime, duration: entry.duration });
        }
      }).observe({ entryTypes: ['longtask'] });
    });

    // speed index 3 = 20x (48 ticks/s)
    const ctl = await request.post(`${BASE}/api/worlds/${worldId}/control`, { data: { speed: 3 } });
    expect(ctl.status()).toBe(200);
    await page.waitForTimeout(10_000);
    await request.post(`${BASE}/api/worlds/${worldId}/control`, { data: { speed: 0 } });

    const tasks = await page.evaluate(() => (window as unknown as { __qhLongTasks: Array<{ start: number; duration: number }> }).__qhLongTasks);
    const over = tasks.filter((t) => t.duration > 200);
    console.log(`client long tasks: ${tasks.length} observed, max ${tasks.reduce((m, t) => Math.max(m, t.duration), 0).toFixed(1)} ms`);
    expect(over, JSON.stringify(over)).toEqual([]);
  });
});
