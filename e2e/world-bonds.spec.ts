import { expect, test } from '@playwright/test';
import { grove } from './helpers/grove';
test('a quarrel alone puts somebody first under family and bonds', async ({ request, page, context }) => {
  const { url, ids } = await grove(request, context);
  await page.route('**/humans/' + ids[0], async (route) => {
    const response = await route.fetch();
    const detail = await response.json();
    await route.fulfill({
      response,
      json: {
        ...detail,
        relationships: [
          { otherId: ids[2], otherName: 'Rowan', kin: 'none', bond: 'friend' },
          {
            otherId: ids[1],
            otherName: 'Birch',
            kin: 'none',
            bond: 'none',
            quarrel: { cause: 'work', sinceTick: 0 },
          },
        ],
      },
    });
  });
  await page.goto(url);
  const first = page.locator('.qh-connections button').first();
  await expect(first).toHaveAttribute('data-testid', 'tie-quarrel');
  await expect(first).toContainText('Birch');
  await expect(first).toContainText('Not on speaking terms since today, about who does the work');
  await first.click();
  await expect(page.locator('.qh-person-header h2')).toContainText('Birch');
});
