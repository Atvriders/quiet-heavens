import { test, expect } from '@playwright/test';
import { grove } from './helpers/grove';

test('call the shores, change your mind and watch for the first wave', async ({ page, request, context }) => {
  const { url, path } = await grove(request, context, true);
  const origin = new URL(path).origin;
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
