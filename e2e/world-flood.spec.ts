import { test, expect, type APIRequestContext } from '@playwright/test';
import { grove } from './helpers/grove';

async function pauseForFlood(request: APIRequestContext, origin: string) {
  const settings = await request.put('/api/settings', {
    headers: { origin },
    data: {
      ui: {
        autoPause: {
          flood: true,
          birth: false,
          death: false,
          prayer: false,
          split: false,
          awareness: false,
          follower: false,
          whisper: false,
          discovery: false,
        },
      },
    },
  });
  expect(settings.ok()).toBeTruthy();
}

test('call the shores, change your mind and watch for the first wave', async ({ page, request, context }) => {
  const { url, path } = await grove(request, context, true);
  const origin = new URL(path).origin;
  await pauseForFlood(request, origin);
  const ui = (id: string) => page.getByTestId(id);
  await page.goto(url.split('?')[0]!);
  const call = async () => {
    await ui('open-wonders').click();
    await ui('miracle-high_water').click();
    await expect(ui('flood-dialog')).toBeVisible();
    await expect(ui('flood-dialog').locator('canvas')).toHaveCount(3);
    await expect(ui('flood-wait-40')).toHaveAttribute('aria-pressed', 'true');
    await ui('flood-size-shores').click();
    await ui('flood-wait-10').click();
    await ui('flood-call').click();
    await expect(ui('flood-bar')).toHaveCount(0);
    await ui('flood-really').click();
    await expect(ui('flood-bar')).toContainText('comes in 10 days');
    await expect(ui('miracle-high_water')).toBeDisabled();
    await expect(ui('open-fast-forward')).toBeDisabled();
    await ui('wonders-close').click();
  };
  await call();
  expect(
    (
      await request.post(path + '/miracles', { data: { kind: 'high_water', size: 'shores', waitDays: 10 } })
    ).status(),
  ).toBe(409);
  await ui('flood-bar').getByText('Call it off').click();
  await expect(ui('flood-bar')).toHaveCount(0);
  await expect(ui('interventions')).toContainText('Interventions 2');
  await expect(ui('open-fast-forward')).toBeEnabled();
  await call();
  await page.getByRole('button', { name: 'Max', exact: true }).click();
  await expect(ui('autopause')).toContainText('The sea has begun to climb over the land.', {
    timeout: 40000,
  });
  await page.reload();
  await expect(ui('flood-bar')).toContainText('Rising');
  await expect(ui('autopause')).toContainText('The sea has begun to climb over the land.');
  await expect(ui('open-fast-forward')).toBeDisabled();
  await expect(ui('interventions')).toContainText('Interventions 3');
});

test('warn the village and follow the shores from the first wave to the history of the retreat', async ({
  page,
  request,
  context,
}) => {
  const { url, path } = await grove(request, context, true);
  const origin = new URL(path).origin;
  await pauseForFlood(request, origin);
  const ui = (id: string) => page.getByTestId(id);
  const bar = ui('flood-bar');
  const max = page.getByRole('button', { name: 'Max', exact: true });
  await page.goto(url.split('?')[0]!);
  await ui('open-wonders').click();
  await ui('miracle-high_water').click();
  await ui('flood-size-shores').click();
  await ui('flood-wait-10').click();
  await ui('flood-call').click();
  await ui('flood-really').click();
  await ui('wonders-close').click();
  await bar.getByText('Tell them').click();
  await ui('voice-text').fill('The sea will rise. Take food to high ground.');
  await ui('voice-send').click();
  await expect(ui('voice-text')).toHaveValue('');
  await ui('voice-close').click();
  await expect(bar).toContainText('3 of 3 people know.');
  await max.click();
  await expect(ui('autopause')).toContainText('The sea has begun to climb over the land.', {
    timeout: 40000,
  });
  await expect(bar).toContainText('Rising');
  // Seed 3. The homes in the meadow stay dry. Bay comes only now, to the trees behind the beach: the first land to go
  // under, and no time left to settle elsewhere. So in every run somebody is on high ground for at least eight days.
  const fourth = await request.post(path + '/humans', {
    headers: { origin },
    data: { name: 'Bay', sex: 'F', x: 9, y: 29, surprise: true },
  });
  expect(fourth.ok()).toBeTruthy();
  // At Max these days pass in a second or two, and the page can miss them.
  await page.getByRole('button', { name: '100×', exact: true }).click();
  await expect(bar).toContainText(/[1-9]\d* (aboard|on high ground)/);
  await max.click();
  await expect(bar).toHaveCount(0, { timeout: 40000 });
  await expect(ui('interventions')).toContainText('Interventions 1');
  await ui('open-chronicle').click();
  await ui('read-history').click();
  await expect(ui('island-history')).toContainText('The great water came over the land.');
  // Now and then somebody dies while the water stands, of thirst or cold. The history has a sentence for both.
  await expect(ui('island-history')).toContainText(
    /The great water went back, and (nobody was lost|it had taken [1-9]\d* of the people)\./,
  );
});
