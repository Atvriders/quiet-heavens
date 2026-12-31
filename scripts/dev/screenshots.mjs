#!/usr/bin/env node
// P8.4: generate docs/img screenshots from a fresh local production server using
// seeds 1 and 6 in Eco mode. Requires `npm run build` first. No secrets are shown in
// any screenshot: the setup code is read from the temp data dir via the API,
// the passphrase is entered only after the login screenshot is taken, and no
// provider keys are configured (Eco uses none). PNG metadata chunks are stripped
// before writing.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = path.join(ROOT, 'docs/img');
const PASSPHRASE = 'quiet heavens screenshots';

if (!existsSync(path.join(ROOT, 'packages/server/dist/main.js')) || !existsSync(path.join(ROOT, 'packages/client/dist/index.html'))) {
  console.error('screenshots: build first with `npm run build`');
  process.exit(1);
}

function stripPngMetadata(png) {
  const out = [png.subarray(0, 8)];
  let pos = 8;
  while (pos + 8 <= png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString('ascii', pos + 4, pos + 8);
    const end = pos + 12 + len;
    if (end > png.length) break;
    if (!['eXIf', 'tEXt', 'iTXt', 'zTXt'].includes(type)) out.push(png.subarray(pos, end));
    pos = end;
  }
  return Buffer.concat(out);
}

function freePort(preferred = 0) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(preferred, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(base, proc, logs) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`server exited early (${proc.exitCode}):\n${logs.join('')}`);
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`server did not become healthy:\n${logs.join('')}`);
}

async function waitForFile(file, proc, logs) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`server exited early (${proc.exitCode}):\n${logs.join('')}`);
    if (existsSync(file)) {
      const text = readFileSync(file, 'utf8').trim();
      if (text) return text;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`setup code file did not appear:\n${logs.join('')}`);
}

async function shot(page, name) {
  const png = await page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' });
  writeFileSync(path.join(OUT, name), stripPngMetadata(png));
  console.log(`wrote docs/img/${name}`);
}

// Use --wonders or --talk to capture only that set of pictures. Use an
// ordinary game with a repeatable seed. All decisions and guests are its own.
async function islandShots(page, base, talk = false) {
  const api = async (route, data, method = data ? 'POST' : 'GET') => {
    const response = await page.request.fetch(base + '/api/' + route, {
      method, data, headers: { origin: base }, timeout: 180_000,
    });
    if (!response.ok()) throw new Error(route + ' failed: ' + response.status());
    return response.status() === 204 ? undefined : response.json();
  };
  const ui = (key) => page.getByTestId(key);
  const { ui: settings } = await api('settings');
  const autoPause = Object.fromEntries(Object.keys(settings.autoPause).map((name) => [name, false]));
  await api('settings', { ui: { autoPause } }, 'PUT');
  const { id } = await api('worlds', {
    config: {
      name: 'Reed Bay', size: 'S', seed: 6,
      vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false },
    },
  });
  const world = 'worlds/' + id;
  const [x, y] = (await api(world + '/map')).meadow;
  for (const [i, name] of ['Ash', 'Birch', 'Clover', 'Dale', 'Elm', 'Fern'].entries()) {
    await api(world + '/humans', { name, sex: i % 2 ? 'M' : 'F', x, y, surprise: true });
  }
  const control = (body) => api(world + '/control', body);
  await control({ fastForwardYears: 60 });
  const humanIds = (await api(world + '/humans')).filter((h) => h.alive).map((h) => h.id);
  const start = (await api(world)).tick;
  const advance = async (days) => {
    const deadline = Date.now() + 240_000;
    await control({ speed: 5 });
    while ((await api(world)).tick < start + days * 144) {
      if (Date.now() > deadline) throw new Error('The game did not reach day ' + days);
      await page.waitForTimeout(200);
    }
    await control({ speed: 0 });
  };
  const photograph = async (file) => {
    await page.waitForTimeout(1100);
    await shot(page, file);
  };
  const visit = async (person) => {
    await page.goto(base + '/' + world + (person ? '?human=' + person : ''));
    await ui('human-count').waitFor();
    await page.keyboard.press('Escape');
  };
  if (talk) {
    await api('settings', { ai: { preset: 'eco', eco: { everyoneFocal: true, typingDelay: false } } }, 'PUT');
    return conversationShots(page, base, world, api, humanIds, control, photograph);
  }
  await visit(humanIds[0]);
  await ui('open-wonders').click();
  await ui('miracle-rain').waitFor();
  await photograph('13-wonders.png');
  await ui('wonders-close').click();
  for (const kind of ['rain', 'turn_wolves', 'bless_harvest', 'rainbow']) {
    await api(world + '/miracles', { kind });
  }
  await ui('open-interventions').click();
  await ui('tally-rainbow').waitFor();
  // Let the passing waves clear the map before reading the tally.
  await page.waitForTimeout(2750);
  await photograph('14-counter.png');
  await ui('interventions-close').click();
  const thread = await api(world + '/threads', { humanIds });
  await api(world + '/threads/' + thread.id + '/messages', {
    kind: 'speech', text: 'A great water is coming. Build a ship and carry food to high ground.',
  });
  await api(world + '/miracles', { kind: 'high_water', size: 'great', waitDays: 40 });
  await advance(43.2);
  await visit();
  await ui('flood-bar').getByText(/Rising/).waitFor();
  await page.keyboard.press('Home');
  await photograph('15-rising.png');
  await advance(49.2);
  await ui('flood-bar').getByText(/aboard/).click();
  await ui('open-peoples').click();
  await ui('open-atlas').click();
  const atlas = ui('atlas');
  await atlas.getByRole('button', { name: 'Buildings' }).click();
  await atlas.locator('button[data-testid^="site-"]').filter({ hasText: /great ship/i }).first().click();
  await ui('site-refuge').waitFor();
  await photograph('16-ship.png');
}

// Play an ordinary errand and wait for a real dispute. Never add people, notices
// or relationship states to the page for a picture.
async function conversationShots(page, base, world, api, humanIds, control, photograph) {
  const ui = (key) => page.getByTestId(key);
  const open = async (id) => {
    await page.goto(base + '/' + world + '?human=' + id);
    await ui('person-talk').waitFor();
  };
  const listeners = (await api(world + '/humans')).filter((p) => p.alive && p.ageYears >= 18);
  if (!listeners.length) throw new Error('No adult listeners on the island');
  await open(listeners[0].id);
  await ui('person-talk').click();
  await ui('talk-ask').first().waitFor();
  await ui('voice-text').fill('How are you?');
  await ui('voice-send').click();
  await ui('voice-message').nth(1).waitFor();
  await ui('talk-ask').first().waitFor();
  await photograph('17-conversation.png');
  await ui('voice-close').click();

  let helper;
  for (const id of humanIds) {
    const thread = await api(world + '/threads', { humanIds: [id] });
    await api(world + '/threads/' + thread.id + '/messages', {
      kind: 'speech', text: 'Gather some wood for me, please.',
    });
    const deadline = Date.now() + 20_000;
    while ((await api(world + '/threads')).some((t) => t.id === thread.id && t.pending)) {
      if (Date.now() > deadline) throw new Error('No reply to the request');
      await page.waitForTimeout(80);
    }
    if ((await api(world + '/humans/' + id + '/talk')).errand?.act === 'GATHER_WOOD') {
      helper = id;
      break;
    }
  }
  if (!helper) throw new Error('No one agreed to gather wood');
  await open(helper);
  await ui('person-talk').click();
  await ui('talk-errand').waitFor();
  await ui('voice-message').last().waitFor();
  await ui('voice-close').click();
  await control({ speed: 2 });
  await ui('told').first().waitFor({ timeout: 60_000 });
  await control({ speed: 0 });
  await photograph('18-return.png');

  // At high speed a quarrel can end before the next poll. Stop as soon as
  // the server sends the argument, then open that person's relationships.
  let pair;
  page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string' || !payload.includes('human.argued')) return;
      const msg = JSON.parse(payload);
      if (msg.t === 'event' && msg.event.type === 'human.argued' && msg.event.cause) pair ??= msg.event;
    });
  });
  await page.goto(base + '/' + world);
  await ui('human-count').waitFor();
  await control({ speed: 4 });
  const end = Date.now() + 180_000;
  while (!pair && Date.now() < end) await page.waitForTimeout(60);
  await control({ speed: 0 });
  if (!pair) throw new Error('No quarrel during the observation period');
  await open(pair.a);
  const dispute = ui('tie-quarrel').first();
  await dispute.waitFor();
  await ui('camera-person').click();
  await dispute.scrollIntoViewIfNeeded();
  await photograph('19-quarrel.png');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const dataDir = mkdtempSync(path.join(tmpdir(), 'qh-shots-'));
  const talkOnly = process.argv.includes('--talk');
  const port = await freePort(talkOnly ? 3189 : 0);
  const base = `http://127.0.0.1:${port}`;
  const logs = [];
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'packages/server/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => logs.push(String(d)));
  server.stderr.on('data', (d) => logs.push(String(d)));

  let browser;
  try {
    await waitForServer(base, server, logs);
    const code = await waitForFile(path.join(dataDir, 'setup-code.txt'), server, logs);
    const setup = await fetch(`${base}/api/setup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ setupCode: code, passphrase: PASSPHRASE, ai: { preset: 'eco' } }),
    });
    if (setup.status !== 204) throw new Error(`setup failed: ${setup.status} ${await setup.text()}`);

    browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('page error:', err.message));

    // 01 login (no passphrase entered yet)
    await page.goto(`${base}/login`);
    await page.getByLabel('Passphrase').waitFor({ timeout: 15_000 });
    const wondersOnly = process.argv.includes('--wonders');
    if (!wondersOnly && !talkOnly) await shot(page, '01-login.png');
    await page.getByLabel('Passphrase').fill(PASSPHRASE);
    await page.getByRole('button', { name: 'Enter' }).click();
    await page.waitForURL(/\/worlds$/, { timeout: 15_000 });

    if (wondersOnly || talkOnly) {
      await islandShots(page, base, talkOnly);
      return;
    }

    // 02 new world wizard (seed 1, medium, Eco globally selected)
    await page.goto(`${base}/worlds/new`);
    await page.getByLabel('Name', { exact: true }).fill('Quiet Heavens');
    await page.getByLabel('Seed').fill('1');
    await page.getByLabel('Size').selectOption('M');
    await page.getByRole('button', { name: 'Create the world' }).waitFor();
    await shot(page, '02-new-world.png');
    await page.getByRole('button', { name: 'Create the world' }).click();
    await page.waitForURL(/\/worlds\/w_[a-z2-7]{12}$/, { timeout: 20_000 });
    const worldId = page.url().split('/').pop();
    await page.locator('.qh-map canvas').waitFor({ timeout: 20_000 });
    await page.getByTestId('calendar').waitFor({ timeout: 20_000 });
    await page.getByTestId('human-count').waitFor({ timeout: 20_000 });

    // A new world begins empty: shape six founding people near the meadow via
    // the same API the Create dialog uses (Eco mode, no keys).
    await page.evaluate(async (wid) => {
      const map = await (await fetch(`/api/worlds/${wid}/map`)).json();
      const [mx, my] = map.meadow;
      const names = [
        ['Ash', 'F'],
        ['Birch', 'M'],
        ['Cedar', 'F'],
        ['Dune', 'M'],
        ['Elm', 'F'],
        ['Fern', 'M'],
      ];
      const offsets = [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
      ];
      for (let i = 0; i < names.length; i++) {
        let ok = false;
        for (const [dx, dy] of [offsets[i], [0, 0]]) {
          const res = await fetch(`/api/worlds/${wid}/humans`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              name: names[i][0],
              sex: names[i][1],
              ageYears: 18 + i,
              x: mx + dx,
              y: my + dy,
              surprise: true,
            }),
          });
          if (res.ok) {
            ok = true;
            break;
          }
        }
        if (!ok) throw new Error(`could not shape ${names[i][0]}`);
      }
    }, worldId);
    await page.reload();
    await page.locator('.qh-map canvas').waitFor({ timeout: 20_000 });
    await page.getByTestId('calendar').waitFor({ timeout: 20_000 });
    await page.waitForFunction(
      () => /[1-9]\d* people/.test(document.querySelector('[data-testid="human-count"]')?.textContent ?? ''),
      undefined,
      { timeout: 15_000 },
    );

    // Let the settlement grow and photograph it in daylight. Restore the
    // original pause preferences for the Settings screenshots.
    await page.evaluate(async (wid) => {
      const world = '/api/worlds/' + wid;
      const update = async (path, method, data) => {
        const response = await fetch(path, {
          method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (!response.ok) throw new Error(path + ' failed: ' + response.status);
      };
      const control = (command) => update(world + '/control', 'POST', command);
      const pauses = (autoPause) => update('/api/settings', 'PUT', { ui: { autoPause } });
      const { ui } = await (await fetch('/api/settings')).json();
      await pauses(Object.fromEntries(Object.keys(ui.autoPause).map((key) => [key, false])));
      await control({ fastForwardYears: 12 });
      // Charts sample at midnight. Give all three lines a history.
      const startTick = (await (await fetch(world)).json()).tick;
      const deadline = Date.now() + 45000;
      await control({ speed: 5 });
      while ((await (await fetch(world)).json()).tick < startTick + 10 * 144) {
        if (Date.now() > deadline) throw new Error('Could not gather ten days of readings');
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await control({ speed: 3 });
      const start = Date.now();
      for (;;) {
        const tick = (await (await fetch(world)).json()).tick % 144;
        if (tick >= 36 && tick < 48) break;
        if (Date.now() - start > 15000) throw new Error('Noon did not arrive');
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      await control({ speed: 0 });
      await pauses(ui.autoPause);
    }, worldId);
    await page.reload();
    await page.locator('.qh-map canvas').waitFor({ timeout: 20_000 });
    await page.getByTestId('calendar').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(700);
    await page.getByTestId('camera-village').click();
    await page.waitForTimeout(1500);
    await shot(page, '03-world.png');

    async function panelShot(openTestId, panelTestId, file) {
      await page.getByTestId(openTestId).click();
      const panel = page.getByTestId(panelTestId);
      await panel.waitFor();
      await panel.scrollIntoViewIfNeeded();
      await page.waitForTimeout(350);
      await shot(page, file);
    }

    await panelShot('open-voice', 'voice-drawer', '04-voice.png');
    await panelShot('open-chronicle', 'chronicle-reader', '05-chronicle.png');
    await panelShot('open-charts', 'charts-panel', '06-charts.png');
    await panelShot('open-peoples', 'peoples-panel', '07-peoples.png');
    await panelShot('open-murmur', 'murmur-panel', '08-murmur.png');
    await panelShot('open-messenger', 'messenger-panel', '09-messenger.png');

    // 10 fast-forward dialog (open, not started)
    await page.getByTestId('open-fast-forward').click();
    await page.getByTestId('fast-forward-dialog').waitFor();
    await page.waitForTimeout(200);
    await shot(page, '10-fast-forward.png');
    await page.getByTestId('ff-close').click();

    // 11 settings (Eco preset, no keys)
    await page.goto(`${base}/settings`);
    await page.getByRole('heading', { name: 'Settings' }).waitFor({ timeout: 15_000 });
    await page.getByText('AI presets').waitFor({ timeout: 15_000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await shot(page, '11-settings.png');

    // 12 settings network section
    await page.getByRole('heading', { name: 'Network' }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await shot(page, '12-settings-network.png');
    await islandShots(page, base);
    await islandShots(page, base, true);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    server.kill('SIGTERM');
    await new Promise((resolve) => {
      const t = setTimeout(() => {
        server.kill('SIGKILL');
        resolve();
      }, 5000);
      server.once('exit', () => {
        clearTimeout(t);
        resolve();
      });
    });
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
