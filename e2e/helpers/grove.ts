import { expect, type APIRequestContext, type BrowserContext } from '@playwright/test';
import { apiSession } from './setup';
export async function enableEco(request: APIRequestContext) {
  const origin = 'http://127.0.0.1:3160';
  const saved = await request.put(origin + '/api/settings', {
    headers: { origin },
    data: { ai: { preset: 'eco' } },
  });
  expect(saved.ok()).toBeTruthy();
}
export async function grove(request: APIRequestContext, context: BrowserContext, wonders = false) {
  const base = 'http://127.0.0.1:3160';
  await apiSession(request, context, base);
  await enableEco(request);
  const created = await request.post(base + '/api/worlds', {
    data: {
      config: {
        name: 'Willow Grove',
        size: 'S',
        seed: 3,
        ...(wonders ? { vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false } } : {}),
      },
    },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  const path = base + '/api/worlds/' + id;
  const {
    meadow: [x, y],
  } = await (await request.get(path + '/map')).json();
  const ids: number[] = [];
  for (const [name, sex] of [
    ['Ash', 'F'],
    ['Birch', 'M'],
    ['Rowan', 'F'],
  ]) {
    const res = await request.post(path + '/humans', { data: { name, sex, x, y, surprise: true } });
    expect(res.ok()).toBeTruthy();
    ids.push((await res.json()).humanId);
  }
  return { path, url: '/worlds/' + id + '?human=' + ids[0], ids };
}
export async function capture(page: import('@playwright/test').Page, name: string) {
  if (process.env.QH_CONTACT_SHEET) {
    await page.waitForTimeout(350);
    await page.screenshot({ path: '.tmp/review/' + name + '.png', animations: 'disabled' });
  }
}
