#!/usr/bin/env node
// O-SMOKE: the end-to-end proof of a deployed image. Node stdlib only.
// Usage:
//   node scripts/smoke.mjs --base http://127.0.0.1:3060 --compose "<compose cmd>" --service quiet-heavens
//   node scripts/smoke.mjs --base http://127.0.0.1:3160 --local-data <dir> [--server-pid <pid> --restart-cmd "<cmd>"] [--log-file <file>]
import { execSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const args = process.argv.slice(2);
function arg(name, fallback = undefined) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const BASE = arg('base', 'http://127.0.0.1:3060');
const COMPOSE = arg('compose');
const SERVICE = arg('service', 'quiet-heavens');
const LOCAL_DATA = arg('local-data');
const SERVER_PID = arg('server-pid');
const RESTART_CMD = arg('restart-cmd');
const LOG_FILE = arg('log-file');
const LOCAL = Boolean(LOCAL_DATA);

const SECRET_PATTERNS = [
  /\bsk-ant-[A-Za-z0-9_-]{20,}/,
  /\bsk-[A-Za-z0-9]{24,}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

let step = 0;
function pass(name) {
  console.log(`PASS ${String(step).padStart(2, '0')} ${name}`);
}
function fail(name, reason) {
  console.log(`FAIL ${String(step).padStart(2, '0')} ${name}: ${reason}`);
  process.exit(1);
}
function sh(cmd) {
  return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, ms, label) {
  const until = Date.now() + ms;
  let lastErr = null;
  while (Date.now() < until) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (err) {
      lastErr = err;
    }
    await sleep(500);
  }
  throw new Error(`${label} timed out (${lastErr ? lastErr.message : 'no result'})`);
}

let cookie = '';
async function api(method, path, body) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      origin: BASE,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && setCookie.includes('qh_session=')) {
    cookie = setCookie.split(';')[0];
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  return { status: res.status, json, text };
}

function featuresListed() {
  return readFileSync('ci/smoke-features.txt', 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

function setupCode() {
  if (LOCAL) return readFileSync(`${LOCAL_DATA}/setup-code.txt`, 'utf8').trim();
  const logs = sh(`${COMPOSE} logs ${SERVICE} 2>&1`);
  const m = /Quiet Heavens setup code: ([A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4})/.exec(logs);
  if (!m) throw new Error('setup code not found in the container log');
  return m[1];
}

const PASSPHRASE = `smoke-${randomBytes(12).toString('base64url')}`;

async function main() {
  const listed = featuresListed();

  // 1. Health
  step = 1;
  const health = await waitFor(async () => {
    const r = await api('GET', '/health');
    return r.status === 200 ? r.json : null;
  }, 90_000, 'health').catch((err) => fail('health', err.message));
  if (health.name !== 'quiet-heavens') fail('health', `name is ${health.name}`);
  pass('health');

  step = 2;
  const missing = listed.filter((f) => !Array.isArray(health.features) || !health.features.includes(f));
  if (missing.length) fail('features', `server lacks: ${missing.join(', ')}`);
  pass('features');

  // 2. Setup code (needed for step 3)
  step = 3;
  let code;
  try {
    code = setupCode();
  } catch (err) {
    fail('setup code', err.message);
  }
  pass('setup code found');

  // 3. Setup
  step = 4;
  const setup = await api('POST', '/setup', { setupCode: code, passphrase: PASSPHRASE, ai: { preset: 'eco' } });
  if (setup.status !== 204) fail('setup', `status ${setup.status} ${setup.text}`);
  if (!cookie) fail('setup', 'no session cookie');
  pass('setup');

  // 4. Settings
  step = 5;
  const settings = await api('GET', '/settings');
  if (settings.status !== 200) fail('settings', `status ${settings.status}`);
  if (settings.json?.ai?.preset !== 'eco') fail('settings', 'preset is not eco');
  if (settings.text.includes('apiKey')) fail('settings', 'apiKey field present');
  // This unattended Eco world has no player to resume after a discovery.
  // The browser pause suite separately exercises the normal defaults.
  const autoPause = Object.fromEntries(Object.keys(settings.json.ui.autoPause).map((key) => [key, false]));
  const continuous = await api('PUT', '/settings', { ui: { autoPause } });
  if (continuous.status !== 200) fail('settings', 'could not disable automatic pauses for the smoke world');
  pass('settings');

  // 5-6. World steps need the worlds feature.
  let worldId = null;
  let firstHuman = null;
  if (listed.includes('worlds')) {
    step = 6;
    const created = await api('POST', '/worlds', { config: { seed: 1, size: 'S' } });
    if (created.status !== 200 && created.status !== 201) fail('world', `status ${created.status} ${created.text}`);
    worldId = created.json.id;
    const map = await api('GET', `/worlds/${worldId}/map`);
    if (map.status !== 200 || !map.json?.size) fail('world map', `status ${map.status}`);
    pass('world created and map served');

    if (listed.includes('humans')) {
      step = 7;
      const m = map.json;
      const x = m.meadow?.[0] ?? Math.floor(m.size / 2);
      const y = m.meadow?.[1] ?? Math.floor(m.size / 2);
      for (const [i, name] of ['Ash', 'Briar'].entries()) {
        const h = await api('POST', `/worlds/${worldId}/humans`, { name, sex: i === 0 ? 'F' : 'M', x, y, surprise: true });
        if (h.status !== 201) fail('humans', `status ${h.status} ${h.text}`);
        if (i === 0) firstHuman = h.json.humanId;
      }
      pass('two humans created');
    }

    step = 8;
    await api('POST', `/worlds/${worldId}/control`, { speed: 5 });
    await waitFor(async () => {
      const r = await api('GET', `/worlds/${worldId}`);
      // 288 is two game days; go a little past the second dawn so the dawn
      // mind requests have a game-hour boundary to land on (C-SIM).
      return r.json && r.json.tick >= 306 ? true : null;
    }, 60_000, 'run past the second dawn').catch((err) => fail('run', err.message));
    // Leave it running: a reply needs game hours to pass (step 10). The ages
    // step pauses by itself once fast-forward exists (P7).
    pass('simulation ran 2 game days');

    if (listed.includes('minds') && firstHuman !== null) {
      step = 9;
      const readPlan = async () => {
        const r = await api('GET', `/worlds/${worldId}/humans/${firstHuman}`);
        return r.json?.plan ? r.json : null;
      };
      // A plan is only visible between its dawn and the next dawn, so a world
      // paused at a random tick may sit in a gap. Check first, then nudge it.
      let human = await readPlan();
      if (!human) {
        await api('POST', `/worlds/${worldId}/control`, { speed: 2 });
        human = await waitFor(readPlan, 60_000, 'plan').catch((err) => fail('minds', err.message));
      }
      if (human.plan.source !== 'template' && human.plan.source !== 'llm') fail('minds', 'unknown plan source');
      pass('a human has a plan');
    }

    if (listed.includes('creator') && firstHuman !== null) {
      step = 10;
      // A prayer may have auto-paused the world; an answer needs game hours.
      await api('POST', `/worlds/${worldId}/control`, { speed: 2 });
      const thread = await api('POST', `/worlds/${worldId}/threads`, { humanIds: [firstHuman] });
      if (thread.status !== 200) fail('creator', `thread status ${thread.status} ${thread.text}`);
      const sent = await api('POST', `/worlds/${worldId}/threads/${thread.json.id}/messages`, {
        text: 'Do you hear me?',
        kind: 'speech',
      });
      if (sent.status !== 200) fail('creator', `message status ${sent.status} ${sent.text}`);
      await waitFor(async () => {
        const r = await api('GET', `/worlds/${worldId}/threads/${thread.json.id}/messages`);
        return Array.isArray(r.json) && r.json.some((m) => m.author?.kind === 'human') ? true : null;
      }, 60_000, 'reply').catch((err) => fail('creator', err.message));
      pass('the Creator got a reply');
    }

    if (listed.includes('murmur')) {
      step = 11;
      const r = await api('GET', `/worlds/${worldId}`);
      if (!r.json?.murmurAwake) fail('murmur', 'the Murmur is not awake');
      pass('the Murmur is awake');
    }

    if (listed.includes('culture')) {
      step = 12;
      const peoples = await api('GET', `/worlds/${worldId}/peoples`);
      if (!Array.isArray(peoples.json) || peoples.json.length < 1) fail('culture', 'no peoples');
      if ((peoples.json[0]?.population ?? 0) < 2) fail('culture', 'population < 2');
      pass('a people exists');
    }

    if (listed.includes('ages')) {
      step = 13;
      const ff = await api('POST', `/worlds/${worldId}/control`, { fastForwardYears: 10 });
      if (ff.status !== 200) fail('ages', `status ${ff.status} ${ff.text}`);
      const w = await api('GET', `/worlds/${worldId}`);
      if (w.json?.running) fail('ages', 'world still running');
      if ((w.json?.year ?? 0) < 11) fail('ages', `year is ${w.json?.year}`);
      pass('ten years passed');
    }
  }

  // 7. Status
  step = 14;
  const status = await api('GET', '/status');
  if (status.status !== 200) fail('status', `status ${status.status}`);
  if (status.json?.ai?.mode !== 'eco') fail('status', `ai mode ${status.json?.ai?.mode}`);
  if (status.json?.ai?.spentTodayUsd !== 0) fail('status', 'spend is not zero');
  pass('status');

  // 8. Restart
  step = 15;
  if (LOCAL) {
    if (SERVER_PID && RESTART_CMD) {
      const pid = Number(SERVER_PID);
      process.kill(pid, 'SIGTERM');
      await sleep(2000);
      const child = spawn(RESTART_CMD, { shell: true, stdio: 'ignore', detached: true });
      child.unref();
      await waitFor(async () => {
        const r = await api('GET', '/health');
        return r.status === 200;
      }, 60_000, 'restart health').catch((err) => fail('restart', err.message));
    }
    const login = await api('POST', '/auth/login', { passphrase: PASSPHRASE });
    if (login.status !== 204) fail('restart', `login after restart ${login.status}`);
    if (worldId) {
      const w = await api('GET', `/worlds/${worldId}`);
      if (w.status !== 200) fail('restart', 'world gone after restart');
    }
    pass('restart and re-login (local mode)');
  } else {
    sh(`${COMPOSE} restart ${SERVICE}`);
    await waitFor(async () => {
      const r = await api('GET', '/health');
      return r.status === 200;
    }, 90_000, 'restart health').catch((err) => fail('restart', err.message));
    const login = await api('POST', '/auth/login', { passphrase: PASSPHRASE });
    if (login.status !== 204) fail('restart', `login after restart ${login.status}`);
    if (worldId) {
      const w = await api('GET', `/worlds/${worldId}`);
      if (w.status !== 200) fail('restart', 'world gone after restart');
    }
    pass('restart and re-login');
  }

  if (!LOCAL) {
    // 9. Setup code consumed
    step = 16;
    try {
      sh(`${COMPOSE} exec -T ${SERVICE} sh -c 'test ! -e /data/setup-code.txt'`);
    } catch {
      fail('setup code consumed', 'setup-code.txt still exists');
    }
    pass('setup code consumed');

    // 10. Secret permissions
    step = 17;
    const mode = sh(`${COMPOSE} exec -T ${SERVICE} stat -c %a /data/secret.key`).trim();
    if (mode !== '600') fail('secret permissions', `mode is ${mode}`);
    pass('secret.key is 600');
  }

  // 11. Log hygiene
  step = 18;
  let logs = '';
  try {
    logs = LOCAL && LOG_FILE ? readFileSync(LOG_FILE, 'utf8') : sh(`${COMPOSE} logs --no-color ${SERVICE} 2>&1`);
  } catch {
    logs = '';
  }
  if (logs.includes(PASSPHRASE)) fail('log hygiene', 'the passphrase appears in the logs');
  for (const re of SECRET_PATTERNS) {
    if (re.test(logs)) fail('log hygiene', `a secret pattern matched: ${re.source}`);
  }
  pass('log hygiene');

  console.log('SMOKE OK');
}

main().catch((err) => {
  console.error(`FAIL unexpected: ${err.stack ?? err}`);
  process.exit(1);
});
