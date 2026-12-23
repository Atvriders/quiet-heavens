import { test, expect } from '@playwright/test';
import { capture, grove } from './helpers/grove';
import type { HistoricalEventView } from '@qh/contracts';

test('open an event from the Chronicle and find the actual witnesses or place', async ({
  page,
  context,
  request,
}) => {
  const { path, url, ids } = await grove(request, context, true);
  expect(
    (
      await request.post(path + '/miracles', {
        headers: { origin: new URL(path).origin },
        data: { kind: 'rain', targetId: ids[0] },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await request.post(path + '/control', { data: { fastForwardYears: 22 } })).ok()).toBeTruthy();
  const records: HistoricalEventView[] = await (await request.get(path + '/history?limit=200')).json();
  const record = records.find((e) => e.place || e.humanIds.length);
  expect(record).toBeDefined();
  await page.goto(url.split('?')[0]!);
  await page.getByTestId('open-chronicle').click();
  await page.getByTestId('read-history').click();
  const row = page.getByTestId('history-record').nth(records.indexOf(record!));
  await row.locator('summary').click();
  await expect(row).toContainText('Year ' + record!.year);
  if (record!.witnessIds.length) await expect(row).toContainText('Seen by');
  if (record!.place) await row.getByRole('button', { name: /^Visit / }).click();
  await capture(page, 'e-history');
  if (record!.humanIds.length) {
    const id = record!.humanIds[0]!;
    const name = record!.humanNames?.[id];
    if (name && name !== 'someone') {
      await row.getByRole('button', { name, exact: true }).first().click();
      await expect(page.getByTestId('inspector-name')).toHaveText(name);
    }
  }
});

test('a world fault needs confirmation, a failed recovery stays paused and can be retried', async ({
  page,
  request,
  context,
}) => {
  const { path, url } = await grove(request, context);
  const summary = await (await request.get(path)).json();
  const fault = {
    code: 'snapshot_fallback',
    message: 'internal fault',
    stack: 'private trace',
    tick: 20,
    count: 1,
    at: '2026-01-01T12:00:00Z',
  };
  let posts = 0;
  await page.goto(url.split('?')[0]!);
  await expect(page.getByTestId('human-count')).toContainText('3 people');
  await page.route(path + '/control', (route) => route.fulfill({ json: { ...summary, speed: 0, fault } }));
  await page.route(path + '/diagnostics', (route) =>
    route.fulfill({
      json: { fault, snapshots: 2, snapshotValid: false, snapshotTick: 20, events: 5, eraRunning: false },
    }),
  );
  await page.route(path + '/recover', (route) =>
    ++posts === 1
      ? route.fulfill({ status: 409, json: { error: 'recovery_failed' } })
      : route.fulfill({ json: { ...summary, speed: 0, fault: null } }),
  );
  await page.keyboard.press('1');
  const dialog = page.getByRole('dialog', { name: 'World paused' });
  await expect(dialog).toBeVisible({ timeout: 4500 });
  await expect(dialog).not.toContainText('private trace');
  const confirm = dialog.getByRole('checkbox');
  const recover = dialog.getByRole('button', { name: 'Restore saved world' });
  await expect(recover).toBeDisabled();
  expect(posts).toBe(0);
  await capture(page, 'f-recovery');
  await confirm.check();
  await recover.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  expect(posts).toBe(1);
  await confirm.check();
  await recover.click();
  await expect(dialog).not.toBeVisible();
  expect(posts).toBe(2);
});
