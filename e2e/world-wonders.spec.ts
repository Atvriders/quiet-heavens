import { writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { grove } from './helpers/grove';

test('the vows explain what can be done', async ({ page, request, context }) => {
  const { url } = await grove(request, context);
  await page.goto(url);
  const ui = (id: string) => page.getByTestId(id);
  await ui('open-wonders').click();
  await expect(ui('miracle-heal')).toHaveAttribute('title', 'You vowed: no wonders.');
  await page.getByText('Open Vows', { exact: true }).click();
  await ui('vow-no-wonders').click();
  await expect(ui('vow-no-wonders')).not.toBeChecked();
  await ui('vow-world-not-people').click();
  await expect(ui('vow-world-not-people')).toBeChecked();
  await ui('open-wonders').click();
  await expect(ui('miracle-dream')).toHaveAttribute('title', 'You vowed: world, not people.');
  await expect(ui('miracle-rain')).toBeEnabled();
});

test('rain, healing, dreams, placing and confirming a wonder', async ({ page, request, context }) => {
  const { url, ids } = await grove(request, context, true);
  const ui = (id: string) => page.getByTestId(id);
  const posts: unknown[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/miracles')) posts.push(r.postDataJSON());
  });
  await page.goto(url);
  await ui('open-wonders').click();
  await expect(page.locator('.qh-wonder-card')).toHaveCount(23);
  await expect(ui('wonder-person')).toHaveValue(String(ids[0]));
  await ui('miracle-heal').click();
  await expect(ui('wonder-answer')).toContainText('Ash');
  await ui('miracle-dream').click();
  await ui('dream-ship').click();
  await expect(ui('wonder-answer')).toContainText('tonight');
  await ui('wonder-person').selectOption('');
  await ui('miracle-rain').click();
  await expect(ui('wonder-answer')).toContainText('tomorrow');
  expect(posts).toEqual([
    { kind: 'heal', targetId: ids[0] },
    { kind: 'dream', targetId: ids[0], picture: 'ship' },
    { kind: 'rain' },
  ]);
  await ui('miracle-plenty').click();
  await expect(ui('wonder-place')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await expect(ui('miracle-plenty')).toBeFocused();
  const canvas = ui('world-canvas');
  const rect = (await canvas.boundingBox())!;
  const position = { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
  for (const kind of ['spring', 'spring', 'lightning']) {
    await ui('miracle-' + kind).click();
    await canvas.click({ position });
    await ui('wonder-confirm').click();
    if (kind === 'lightning') {
      await expect(ui('wonder-really')).toBeVisible();
      expect(posts).toHaveLength(5);
      await ui('wonder-really').click();
    }
    await expect(ui('wonder-answer')).toBeVisible();
    if (posts.length === 4) await expect(ui('wonder-answer')).toContainText(/spring/i);
    if (posts.length === 5) await expect(ui('wonder-answer')).toContainText('Something already stands there');
  }
  expect(posts[4]).toEqual(posts[3]);
  expect(posts[5]).toMatchObject({ kind: 'lightning' });
});

test('three rains and a healing stay counted after a reload', async ({ page, request, context }) => {
  const { url, path } = await grove(request, context, true);
  const ui = (id: string) => page.getByTestId(id);
  await page.goto(url);
  await ui('open-wonders').click();
  for (const kind of ['rain', 'heal', 'rain', 'rain']) {
    const saved = page.waitForResponse((r) => r.url().endsWith('/miracles') && r.ok());
    await ui('miracle-' + kind).click();
    await saved;
  }
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(ui('interventions')).toContainText('Interventions 4');
    await ui('open-interventions').click();
    await expect(ui('tally-rain').locator('b')).toHaveText('3');
    await expect(ui('tally-heal').locator('b')).toHaveText('1');
    await ui('tally-heal').click();
    await expect(ui('interventions-panel').locator('li')).toHaveCount(1);
    await ui('tally-heal').click();
    await expect(ui('interventions-panel').locator('li')).toHaveCount(4);
  }
  // Simulate a pre-2.1 save where the counter predates the retained ledger.
  const save = JSON.parse(gunzipSync(await (await request.get(path + '/export')).body()).toString());
  const snapshot = JSON.parse(Buffer.from(save.snapshot.data, 'base64').toString());
  delete snapshot.state.interventionTally;
  snapshot.state.interventions = 3;
  save.snapshot.data = Buffer.from(JSON.stringify(snapshot)).toString('base64');
  save.ledger = [];
  const imported = await request.post('/api/worlds/import', {
    headers: { origin: 'http://127.0.0.1:3160', 'content-type': 'application/gzip' },
    data: gzipSync(JSON.stringify(save)),
  });
  expect(imported.ok(), await imported.text()).toBeTruthy();
  await page.goto('/worlds/' + (await imported.json()).id);
  await ui('open-interventions').click();
  await expect(ui('interventions-panel')).toContainText(
    '3 from before version 2.1, whose kind is not known.',
  );
});

test('another observer sees a bolt and a quake on a paused island', async ({ page, request, context }) => {
  const { url, path } = await grove(request, context, true);
  const {
    meadow: [x, y],
  } = await (await request.get(path + '/map')).json();
  const failures: string[] = [];
  page.on('pageerror', (err) => failures.push(err.message));
  await page.goto(url.split('?')[0]!);
  const canvas = page.locator('.qh-map canvas').first();
  await expect(canvas).toBeVisible();
  await expect(page.getByTestId('human-count')).toContainText('3 people');
  // An imported snapshot has no event history. Collect the live frames on
  // the same sheet so both momentary effects can be reviewed together.
  const shot = () =>
    canvas.evaluate((el: HTMLCanvasElement) => {
      const frame = document.createElement('canvas');
      frame.width = 580;
      frame.height = 330;
      frame.getContext('2d')!.drawImage(el, 0, 0, 580, 330);
      return frame.toDataURL('image/jpeg', 0.91);
    });
  const frames: string[] = [];
  for (const kind of ['lightning', 'quake']) {
    const before = await shot();
    const res = await request.post(path + '/miracles', { data: { kind, x, y } });
    expect(res.ok(), await res.text()).toBeTruthy();
    await expect(page.getByTestId('interventions')).toContainText(
      kind === 'lightning' ? 'Interventions 1' : 'Interventions 2',
    );
    await expect.poll(shot).not.toBe(before);
    if (process.env.QH_CONTACT_SHEET) {
      await page.waitForTimeout(kind === 'lightning' ? 160 : 680);
      frames.push(await shot());
    }
  }
  expect(failures).toEqual([]);
  if (frames.length) {
    const sheet = await page.evaluate(async (images) => {
      const c = document.createElement('canvas');
      c.width = 1160;
      c.height = 330;
      for (const [i, url] of images.entries()) {
        const img = new Image();
        img.src = url;
        await img.decode();
        c.getContext('2d')!.drawImage(img, i * 580, 0);
      }
      return c.toDataURL('image/jpeg', 0.93);
    }, frames);
    writeFileSync('.tmp/sheet-events.jpg', Buffer.from(sheet.split(',')[1]!, 'base64'));
  }
});

test('wide totals stay together and a filter finds an older healing', async ({ page, request, context }) => {
  const { url, path } = await grove(request, context, true);
  const ui = (id: string) => page.getByTestId(id);
  const { tally } = await (await request.get(path + '/interventions')).json();
  let total = 20;
  await page.route('**/interventions?*', async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const start = Number(query.get('before') ?? total + 1) - 1;
    const count = Math.min(start, Number(query.get('limit') ?? 50));
    const rows = Array.from({ length: count }, (_, i) => {
      const seq = start - i,
        heal = seq === 1;
      return {
        seq,
        act: heal ? 'heal' : 'rain',
        tick: 0,
        summary: heal ? 'A healing.' : 'Rain.',
        target: null,
        place: null,
        witnesses: null,
        prayersAnswered: 0,
        promisesKept: 0,
        faithBefore: null,
        faithAfter10d: null,
      };
    });
    await route.fulfill({
      json: {
        tally: {
          ...tally,
          total,
          acts: tally.acts.map((a: { act: string }) => ({
            ...a,
            count: a.act === 'rain' ? total - 1 : a.act === 'heal' ? 1 : 0,
          })),
        },
        rows,
        more: start > count,
      },
    });
  });
  await page.goto(url);
  const figure = ui('interventions-panel').locator('.qh-total strong');
  for (const [width, height, value] of [
    [1366, 650, 20],
    [390, 844, 1234],
  ] as const) {
    total = value;
    await page.setViewportSize({ width, height });
    await ui('open-interventions').click();
    await expect(figure).toHaveText(value.toLocaleString('en-US'));
    expect(
      await figure.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }),
    ).toBe(1);
    if (value === 20) await ui('interventions-close').click();
  }
  await ui('tally-heal').click();
  await expect(ui('interventions-panel').locator('li')).toContainText('A healing.');
  await expect(ui('interventions-more')).toHaveCount(0);
  await ui('tally-heal').click();
  await expect(ui('interventions-panel').locator('li')).toHaveCount(50);
});
