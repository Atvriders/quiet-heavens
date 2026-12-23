import { expect, test } from '@playwright/test';
import { grove, capture } from './helpers/grove';
import type { HumanDetail, HumanView } from '@qh/contracts';
test('trace a recorded parent after an age, return and open the card', async ({ page, request, context }) => {
  const { path, url } = await grove(request, context);
  expect((await request.post(path + '/control', { data: { fastForwardYears: 22 } })).ok()).toBeTruthy();
  const people: HumanView[] = await (await request.get(path + '/humans')).json();
  let child: HumanDetail | undefined;
  for (const h of people) {
    const d: HumanDetail = await (await request.get(path + '/humans/' + h.id)).json();
    if (d.parents.some((id) => id !== null)) {
      child = d;
      break;
    }
  }
  expect(child).toBeDefined();
  const parentId = child!.parents.find((id) => id !== null)!;
  const parent: HumanDetail = await (await request.get(path + '/humans/' + parentId)).json();
  await page.goto(url.split('?')[0] + '?human=' + child!.id);
  await page.getByTestId('show-tree').click();
  const tree = page.getByTestId('family-tree');
  const parentButton = page.getByTestId('relative-' + parentId);
  await expect(parentButton).toContainText(parent.name);
  await tree.scrollIntoViewIfNeeded();
  await capture(page, '4-lineage');
  await parentButton.click();
  await expect(tree.getByRole('button', { name: 'View ' + parent.name + '’s card' })).toBeVisible();
  await tree.getByRole('button', { name: 'Back' }).click();
  await expect(tree.getByRole('button', { name: 'View ' + child!.name + '’s card' })).toBeVisible();
  await parentButton.click();
  await tree.getByRole('button', { name: 'View ' + parent.name + '’s card' }).click();
  await expect(page.getByTestId('inspector-name')).toHaveText(parent.name);
});
test('only the chosen messenger hears the Voice', async ({ page, request, context }) => {
  const { url, ids } = await grove(request, context);
  await page.goto(url);
  await page.getByTestId('open-messenger').click();
  await page.getByTestId('address-mode-messenger').click();
  const candidate = page.getByTestId('messenger-candidate-' + ids[1]);
  await expect(candidate).toContainText('Faith');
  await capture(page, '5-messenger');
  await candidate.click();
  await page.getByTestId('messenger-confirm-yes').click();
  await expect(page.getByTestId('messenger-locked')).toBeVisible();
  await page.getByTestId('open-voice').click();
  await expect(page.getByTestId('choose-listeners')).toHaveCount(0);
  await expect(page.getByTestId('voice-text')).toBeDisabled();
});
