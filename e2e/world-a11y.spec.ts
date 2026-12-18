import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

async function axeCheck(page: Page, label: string, bucket: string[]): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  if (bad.length === 0) return;
  const brief = bad.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.slice(0, 6).map((n) => n.target.join(' ')),
  }));
  bucket.push(`${label}: ${JSON.stringify(brief)}`);
}

async function newWorld(request: APIRequestContext, name: string, seed = 1): Promise<string> {
  const res = await request.post(`${BASE}/api/worlds`, {
    data: {
      config: {
        name,
        seed,
        size: 'S',
        vows: { noWonders: false, addressMode: 'anyone' },
      },
    },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function addPeople(request: APIRequestContext, worldId: string, names: string[]): Promise<number[]> {
  const map = (await (await request.get(`${BASE}/api/worlds/${worldId}/map`)).json()) as {
    meadow: [number, number];
  };
  const [mx, my] = map.meadow;
  const offsets: Array<[number, number]> = [];
  for (let r = 0; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r) offsets.push([dx, dy]);
      }
    }
  }
  const ids: number[] = [];
  for (let i = 0; i < names.length; i++) {
    let placed = false;
    for (const [dx, dy] of offsets) {
      const res = await request.post(`${BASE}/api/worlds/${worldId}/humans`, {
        data: { name: names[i], sex: i % 2 === 0 ? 'F' : 'M', x: mx + dx, y: my + dy, surprise: true },
      });
      if (res.status() === 201) {
        ids.push(((await res.json()) as { humanId: number }).humanId);
        placed = true;
        break;
      }
      expect(res.status()).toBe(400);
    }
    expect(placed, `placed ${names[i]}`).toBe(true);
  }
  return ids;
}

async function activeMatches(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const el = document.activeElement;
    return !!el && el.matches(sel);
  }, selector);
}

async function activeTextIncludes(page: Page, text: string): Promise<boolean> {
  return page.evaluate((needle) => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return false;
    if (!el.matches('a, button, input, select, textarea, [tabindex]')) return false;
    return (el.textContent ?? '').includes(needle) || (el.getAttribute('aria-label') ?? '').includes(needle);
  }, text);
}

async function tabTo(page: Page, target: { selector?: string; text?: string }, max = 80): Promise<void> {
  for (let i = 0; i < max; i++) {
    const ok = target.selector
      ? await activeMatches(page, target.selector)
      : await activeTextIncludes(page, target.text ?? '');
    if (ok) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`could not tab to ${JSON.stringify(target)}`);
}

test.describe.serial('accessibility', () => {
  test.beforeEach(async ({ request, context }) => {
    await apiSession(request, context, BASE);
  });

  test('axe: no serious or critical violations on every page and panel', async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const failures: string[] = [];
    // login page in a fresh, signed-out context
    const anonymous = await browser.newContext();
    const loginPage = await anonymous.newPage();
    await loginPage.goto('/');
    await expect(loginPage).toHaveURL(/\/login$/);
    await axeCheck(loginPage, 'login', failures);
    await anonymous.close();

    await page.goto('/worlds');
    await expect(page.getByRole('heading', { name: 'Worlds' })).toBeVisible();
    await axeCheck(page, 'worlds', failures);

    await page.goto('/settings');
    await expect(page.getByRole('button', { name: 'Save settings' })).toBeVisible();
    await axeCheck(page, 'settings', failures);

    await page.goto('/worlds/new');
    await expect(page.getByRole('heading', { name: 'Make a world' })).toBeVisible();
    await page.getByRole('button', { name: 'Draw your own' }).click();
    await expect(page.getByTestId('sigil-grid')).toBeVisible();
    await axeCheck(page, 'signature', failures);

    const worldId = await newWorld(request, 'E2E a11y', 1);
    await addPeople(request, worldId, ['Ash', 'Cedar']);
    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();
    await expect(page.getByTestId('human-count')).toContainText('2 people');
    await axeCheck(page, 'world', failures);

    const panels: Array<[string, string, string]> = [
      ['open-voice', 'voice-drawer', 'voice'],
      ['open-prayers', 'prayers-inbox', 'prayers'],
      ['open-covenant', 'covenant-panel', 'covenant'],
      ['open-ledger', 'ledger-panel', 'ledger'],
      ['open-charts', 'charts-panel', 'charts'],
      ['open-peoples', 'peoples-panel', 'peoples'],
      ['open-stories', 'story-viewer', 'stories'],
      ['open-murmur', 'murmur-panel', 'murmur'],
      ['open-messenger', 'messenger-panel', 'messenger'],
      ['open-chronicle', 'chronicle-reader', 'chronicle'],
    ];
    for (const [button, panel, label] of panels) {
      await page.getByTestId(button).click();
      await expect(page.getByTestId(panel)).toBeVisible();
      await axeCheck(page, label, failures);
    }

    // Messenger confirmation dialog
    await page.getByTestId('open-messenger').click();
    await expect(page.getByTestId('messenger-panel')).toBeVisible();
    await page.getByTestId('address-mode-messenger').click();
    await page.locator('[data-testid^="messenger-candidate-"]').first().click();
    await expect(page.getByTestId('messenger-confirm')).toBeVisible();
    await axeCheck(page, 'messenger confirm', failures);
    await page.getByTestId('messenger-confirm-no').click();

    // Forecast
    await page.getByRole('button', { name: 'Forecast' }).click();
    await expect(page.getByTestId('forecast-rows')).toBeVisible();
    await axeCheck(page, 'forecast', failures);
    const forecastClose = page.getByRole('button', { name: /Close/i }).last();
    if (await forecastClose.isVisible().catch(() => false)) await forecastClose.click();

    // Fast-forward dialog
    await page.getByTestId('open-fast-forward').click();
    await expect(page.getByTestId('fast-forward-dialog')).toBeVisible();
    await axeCheck(page, 'fast-forward dialog', failures);
    await page.getByTestId('ff-close').click();

    // Shape a person dialog
    await page.getByTestId('open-shape-person').click();
    await expect(page.getByRole('dialog', { name: 'Create a person' })).toBeVisible();
    await axeCheck(page, 'shape a person dialog', failures);
    await page.getByRole('dialog', { name: 'Create a person' }).getByRole('button', { name: 'Cancel' }).click();

    // Person inspector
    await page.goto(`/worlds/${worldId}?human=1`);
    await expect(page.getByTestId('inspector')).toBeVisible();
    await axeCheck(page, 'inspector', failures);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 120_000);

  test('keyboard-only flow: create a world, create a human, send a message', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/worlds');
    await expect(page.getByRole('heading', { name: 'Worlds' })).toBeVisible();
    await tabTo(page, { text: 'Make a world' });
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/worlds\/new$/);

    await tabTo(page, { selector: '#world-name' });
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Keyboard isle');
    await tabTo(page, { selector: 'button[type="submit"]' });
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/worlds\/w_[a-z2-7]{12}$/);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    // Shape a person through the keyboard-accessible button.
    await tabTo(page, { selector: '[data-testid="open-shape-person"]' });
    await page.keyboard.press('Enter');
    const createDialog = page.getByRole('dialog', { name: 'Create a person' });
    await expect(createDialog).toBeVisible();
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')),
      'focus starts inside the dialog',
    ).toBe(true);
    await tabTo(page, { selector: '[data-testid="new-human-name"]' });
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Ash');
    await tabTo(page, { selector: '[data-testid="new-human-create"]' });
    await page.keyboard.press('Enter');
    await expect(createDialog).toBeHidden();
    await expect(page.getByTestId('human-count')).toContainText('1 people');

    // Speak through the Voice with the keyboard.
    await tabTo(page, { selector: '[data-testid="open-voice"]' });
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('voice-drawer')).toBeVisible();
    await tabTo(page, { selector: '[data-testid="voice-text"]' });
    await page.keyboard.type('Do you hear me?');
    await tabTo(page, { selector: '[data-testid="voice-send"]' });
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => page.getByTestId('voice-message').count(), { timeout: 15_000 })
      .toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId('voice-message').first()).toContainText('Do you hear me?');
  }, 120_000);

  test('reduced motion disables the bubble and ripple animations (computed style)', async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const worldId = await newWorld(request, 'E2E motion', 3);
    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    const computed = () =>
      page.evaluate(() => {
        const bubble = document.createElement('div');
        bubble.className = 'qh-bubble';
        const ripple = document.createElement('div');
        ripple.className = 'qh-whisper-ripple';
        document.body.append(bubble, ripple);
        const out = {
          bubble: getComputedStyle(bubble).animationName,
          ripple: getComputedStyle(ripple).animationName,
        };
        bubble.remove();
        ripple.remove();
        return out;
      });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await computed();
    expect(reduced.bubble).toBe('none');
    expect(reduced.ripple).toBe('none');

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const normal = await computed();
    expect(normal.bubble).toBe('qh-bubble-in');
    expect(normal.ripple).toBe('qh-ripple');
  });

  test('focus is trapped in dialogs and restored on close', async ({ page, request }) => {
    test.setTimeout(120_000);
    const worldId = await newWorld(request, 'E2E focus', 4);
    await addPeople(request, worldId, ['Ash', 'Cedar']);
    await page.goto(`/worlds/${worldId}`);
    await expect(page.getByTestId('world-canvas')).toBeVisible();

    const insideDialog = () =>
      page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));

    // Fast-forward dialog: Tab cycles inside, Escape closes and restores focus.
    const ffTrigger = page.getByTestId('open-fast-forward');
    await ffTrigger.focus();
    await page.keyboard.press('Enter');
    const ff = page.getByTestId('fast-forward-dialog');
    await expect(ff).toBeVisible();
    expect(await insideDialog()).toBe(true);
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      expect(await insideDialog(), `tab ${i} stays in the fast-forward dialog`).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await insideDialog()).toBe(true);
    await page.keyboard.press('Escape');
    await expect(ff).toBeHidden();
    expect(await ffTrigger.evaluate((el) => document.activeElement === el)).toBe(true);

    // Shape a person dialog: same trap and restore.
    const shapeTrigger = page.getByTestId('open-shape-person');
    await shapeTrigger.focus();
    await page.keyboard.press('Enter');
    const shape = page.getByRole('dialog', { name: 'Create a person' });
    await expect(shape).toBeVisible();
    expect(await insideDialog()).toBe(true);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await insideDialog(), `tab ${i} stays in the create dialog`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(shape).toBeHidden();
    expect(await shapeTrigger.evaluate((el) => document.activeElement === el)).toBe(true);

    // Messenger confirmation dialog: Escape returns focus to the candidate.
    await page.getByTestId('open-messenger').click();
    await page.getByTestId('address-mode-messenger').click();
    const candidate = page.locator('[data-testid^="messenger-candidate-"]').first();
    await candidate.focus();
    await page.keyboard.press('Enter');
    const confirm = page.getByTestId('messenger-confirm');
    await expect(confirm).toBeVisible();
    expect(await insideDialog()).toBe(true);
    await page.keyboard.press('Escape');
    await expect(confirm).toBeHidden();
    expect(await candidate.evaluate((el) => document.activeElement === el)).toBe(true);
  }, 120_000);
});
