/** Run after npm run build. A new test database, a separate local port and
 * the production client under the real response headers. No owner saves. */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from '@playwright/test';

const origin = 'http://127.0.0.1:3189';
const out = '.tmp/visual';
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(out + '/run-');
const server = spawn(process.execPath, ['packages/server/dist/main.js'], {
  env: { ...process.env, NODE_ENV: 'test', PORT: '3189', QH_TEST_DATA_DIR: dir },
  stdio: 'ignore',
});
let browser;
try {
  for (let i = 0; i < 100; i++) {
    assert.equal(server.exitCode, null, 'Test server stopped. Check port 3189 and build first.');
    try {
      if ((await fetch(origin + '/api/health')).ok) break;
    } catch {
      /* wait for listen */
    }
    await wait(100);
  }
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 1440, height: 1020 },
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', (r) => {
    if (!r.url().startsWith(origin + '/')) errors.push('Unexpected request ' + r.url());
  });
  const request = page.request;
  const post = async (url, data, type = 'application/json') => {
    const res = await request.post(url, { headers: { origin, 'content-type': type }, data });
    if (!res.ok()) throw Error(url + ' ' + res.status() + ' ' + (await res.text()));
    return res.status() === 204 ? null : res.json();
  };
  await post('/api/setup', {
    setupCode: readFileSync(dir + '/setup-code.txt', 'utf8').trim(),
    passphrase: 'the cedar can bloom',
    ai: { preset: 'eco' },
  });
  const { id } = await post('/api/worlds', { config: { name: 'Starfall', seed: 3, size: 'S' } });
  const world = '/api/worlds/' + id;
  const map = await (await request.get(world + '/map')).json();
  const [x, y] = map.meadow;
  const canvas = page.locator('.qh-map canvas');
  async function snap(label) {
    await canvas.waitFor();
    await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    });
    const png = await canvas.evaluate((c) => c.toDataURL().split(',')[1]);
    const bytes = Buffer.from(png, 'base64');
    assert(bytes.length > 50000, label + ' looks empty');
    writeFileSync(out + '/' + label + '.png', bytes);
    return bytes;
  }
  const view = async (id, count) => {
    const response = await page.goto('/worlds/' + id);
    assert(response.headers()['content-security-policy']?.includes("script-src 'self'"));
    await page.getByTestId('calendar').waitFor();
    await page
      .getByTestId('human-count')
      .filter({ hasText: count + ' people' })
      .waitFor();
  };
  await view(id, 0);
  await snap('island');
  await page.goto('about:blank');
  for (const [name, sex] of [
    ['Tess', 'F'],
    ['Flint', 'M'],
  ]) {
    await post(world + '/humans', { name, sex, x, y, surprise: true });
  }
  // The server writes a snapshot on a transition to pause.
  await post(world + '/control', { speed: 1 });
  await post(world + '/control', { speed: 0 });
  const exported = await request.get(world + '/export');
  assert(exported.ok());
  const copy = await post('/api/worlds/import', await exported.body(), 'application/gzip');
  assert.notEqual(copy.id, id);
  let hello;
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(payload.toString());
      if (msg.t === 'hello') hello = msg;
    }),
  );
  await view(copy.id, 2);
  const founders = await snap('meadow');
  await page.keyboard.press('Equal');
  await page.keyboard.press('Equal');
  await page.keyboard.press('Equal');
  await snap('founders');
  await page.keyboard.press('KeyM');
  const returned = await snap('return');
  assert(founders.equals(returned), 'The reduced motion meadow must be repeatable');
  assert(hello?.dyn.humans.length === 2);
  // Both people were created on the same tile. Hit their actual screen positions.
  for (const [name, offset] of [
    ['Tess', -10.5],
    ['Flint', 10.5],
  ]) {
    const box = await canvas.boundingBox();
    await canvas.click({ position: { x: box.width / 2 + offset * 1.95, y: box.height / 2 } });
    await page.getByTestId('inspector-name').filter({ hasText: name }).waitFor();
    await page.getByTestId('inspector').getByRole('button', { name: 'Close', exact: true }).click();
  }
  await page.goto('about:blank');

  // Stage a picture-only layout from the imported snapshot. This socket
  // stays inside Playwright. Fixtures are never sent to a server or saved.
  let socket;
  const send = (msg) => socket.send(JSON.stringify(msg));
  const place = (dx, dy) => ({ x: x + dx, y: y + dy });
  const homes = [
    ['hut', -3, 0],
    ['hut', 0, -3],
    ['well', 2, -1],
    ['fire_pit', 1, 1],
    ['temple', -4, 2],
    ['lean_to', -3, -3],
    ['field', 1, -5],
    ['granary', 0, -7],
    ['loom', -5, -1],
    ['pen', 2, -4],
  ];
  const structures = homes.map(([kind, dx, dy], id) => ({
    id,
    kind,
    ...place(dx, dy),
    condition: 100,
    progress: 100,
    name: null,
    ownerId: null,
  }));
  const citizen = (i, dx, dy, action = null) => ({
    ...hello.dyn.humans[i % 2],
    id: 100 + i,
    ...place(dx, dy),
    action,
    appearance: { skin: i % 6, hair: i % 5, hairStyle: i % 6, clothingHue: (i * 43 + 7) % 360 },
  });
  const humans = [
    [0, 0],
    [0, -2, 'GATHER_WOOD'],
    [-1, 1],
    [-3, 1, 'FORAGE'],
    [2, 1, 'EAT'],
    [2, 0, 'REST'],
    [2, -3, 'READ'],
    [-1, 2, 'PRAY'],
    [-4, -2, 'BUILD'],
    [1, -1],
    [1, 0],
    [2, -2, 'TEACH'],
  ].map(([a, b, act], i) => citizen(i, a, b, act));
  humans[0].roles = ['king'];
  humans[2].stage = 'child';
  humans[7].roles = ['priest'];
  humans[9].stage = 'adolescent';
  const animals = [
    { id: 202, herdId: 1, kind: 'deer', state: 'graze', ...place(-6, 2) },
    { id: 203, herdId: 2, kind: 'goat', state: 'walk', ...place(3, -3) },
  ];
  const weather = { ...hello.dyn.weather, isNight: false, day: { ...hello.dyn.weather.day, sky: 'clear' } };
  await page.routeWebSocket(/\/ws\?world=/, (ws) => {
    socket = ws;
    send({
      ...hello,
      world: { ...hello.world, tick: 36 },
      dyn: { ...hello.dyn, humans, structures, animals, weather },
    });
    /** @type {import('@qh/contracts').SceneMsg} */
    const scene = {
      t: 'scene',
      tick: 36,
      full: true,
      structures: [{ id: 3, lit: true, peopleId: 1, builtTick: 0, crop: null }],
      herds: [{ id: 1, size: 2 }],
      nodes: [
        { id: 1, kind: 'berry_bush', fill: 2, ...place(3, 0) },
        { id: 2, kind: 'fruit_tree', fill: 2, ...place(-5, -3) },
      ],
    };
    send(scene);
  });
  await view(copy.id, humans.length);
  await page.keyboard.press('Equal');
  const day = await snap('village-fixture');
  send({ t: 'delta', tick: 103, weather: { ...weather, isNight: true } });
  const night = await snap('night-fixture');
  assert(!day.equals(night), 'Time of day must change the light');
  send({
    t: 'delta',
    tick: 36,
    weather: { ...weather, day: { ...weather.day, sky: 'rain', riverLevel: 0.2 } },
  });
  await snap('riverbed-fixture');
  await page.keyboard.press('KeyM');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Minus');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const crowd = Array.from({ length: 300 }, (_, i) => citizen(i, (i % 20) - 10, Math.floor(i / 20) - 7));
  send({ t: 'delta', tick: 36, humans: crowd, weather });
  await page.getByTestId('human-count').filter({ hasText: '300 people' }).waitFor();
  await wait(1200);
  await snap('crowd-fixture');
  const stats = await page.evaluate(async () => {
    const tasks = [];
    const observer = new PerformanceObserver((list) => {
      for (const t of list.getEntries()) tasks.push(t.duration);
    });
    observer.observe({ entryTypes: ['longtask'] });
    const start = performance.now();
    let frames = 0;
    while (performance.now() - start < 3000) {
      await new Promise(requestAnimationFrame);
      frames++;
    }
    observer.disconnect();
    return {
      fps: Math.round((frames * 1000) / (performance.now() - start)),
      maxLongTaskMs: Math.max(0, ...tasks),
    };
  });
  console.log('300-person fixture, headless Chromium', stats);
  assert.deepEqual(errors, []);
  console.log('Eco import, CSP, repeatable meadow, scene and lighting checks passed. See ' + out);
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit');
    server.kill('SIGTERM');
    await stopped;
  }
  rmSync(dir, { recursive: true, force: true });
}
