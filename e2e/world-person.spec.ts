import { test, expect, type APIRequestContext } from '@playwright/test';
import { apiSession } from './helpers/setup';
import type { HumanDetail, HumanView } from '@qh/contracts';

const base = 'http://127.0.0.1:3160';
async function founders(request: APIRequestContext) {
  const { id } = await (
    await request.post(base + '/api/worlds', { data: { config: { name: 'Oak', size: 'S', seed: 3 } } })
  ).json();
  const path = base + '/api/worlds/' + id;
  const {
    meadow: [x, y],
  } = await (await request.get(path + '/map')).json();
  for (const [i, name] of ['Ash', 'Birch', 'Clover', 'Dale', 'Elm', 'Fern'].entries()) {
    expect(
      (
        await request.post(path + '/humans', { data: { name, sex: i % 2 ? 'M' : 'F', x, y, surprise: true } })
      ).ok(),
    ).toBe(true);
  }
  const alive = async (): Promise<HumanView[]> => (await request.get(path + '/humans')).json();
  const detail = async (h: number): Promise<HumanDetail> => (await request.get(path + '/humans/' + h)).json();
  const kill = async (h: number) =>
    expect((await request.post(base + '/api/test/worlds/' + id + '/kill/' + h)).status()).toBe(204);
  const skip = async (years: number) =>
    expect((await request.post(path + '/control', { data: { fastForwardYears: years } })).ok()).toBe(true);
  const start = async () =>
    expect((await request.post(path + '/control', { data: { speed: 1 } })).ok()).toBe(true);
  return { id, alive, detail, kill, skip, start };
}
test.use({ viewport: { width: 1366, height: 650 } });
test('a time skip updates the open card', async ({ page, context, request }) => {
  await apiSession(request, context, base);
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(e.message));
  const world = await founders(request),
    ash = (await world.alive())[0]!;
  await page.goto('/worlds/' + world.id + '?human=' + ash.id);
  const card = page.getByTestId('inspector');
  await expect(card.getByTestId('person-talk')).toBeInViewport();
  await expect(card.getByRole('button', { name: 'Follow' })).toBeInViewport();
  await expect(card.locator('canvas').first()).toBeVisible();
  await world.skip(2);
  const after = await world.detail(ash.id);
  await expect(card.getByTestId('person-age')).toContainText(after.ageYears + ' years');
  if (!after.alive) await expect(card.getByTestId('person-death')).toBeVisible();
  expect(faults).toEqual([]);
});
test('death while the card is open records the cause and date', async ({ page, context, request }) => {
  await apiSession(request, context, base);
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(e.message));
  const world = await founders(request),
    ash = (await world.alive())[0]!;
  await page.goto('/worlds/' + world.id + '?human=' + ash.id);
  const card = page.getByTestId('inspector');
  await expect(card.getByTestId('person-talk')).toBeVisible();
  await world.kill(ash.id);
  await world.start();
  await expect(card.getByTestId('person-death')).toHaveText(/died.*year/i);
  await expect(card.getByTestId('inspector-name')).toHaveText(ash.name);
  expect(faults).toEqual([]);
});
test('an ancestor can be opened after death', async ({ page, context, request }) => {
  await apiSession(request, context, base);
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(e.message));
  const world = await founders(request);
  await world.skip(22);
  let parent: HumanDetail | undefined, child: HumanDetail | undefined;
  const live = await world.alive();
  for (const h of live) {
    const d = await world.detail(h.id);
    const id = d.parents.find((id) => id != null);
    if (id != null) {
      parent = await world.detail(id);
      child = d;
      break;
    }
  }
  if (!parent || !child) throw new Error('No family after the time skip');
  if (parent.alive) {
    await world.kill(parent.id);
    await world.start();
    await expect.poll(async () => (await world.detail(parent!.id)).alive).toBe(false);
  }
  await page.goto('/worlds/' + world.id + '?human=' + child.id);
  await page.getByTestId('person-parent').filter({ hasText: parent.name }).first().click({ timeout: 10000 });
  await expect(page.getByTestId('inspector-name')).toHaveText(parent.name);
  await expect(page.getByTestId('person-death')).toBeVisible();
  expect(faults).toEqual([]);
});
