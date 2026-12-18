#!/usr/bin/env node
// P8.5: live acceptance runner.
//
// Starts a temporary local Quiet Heavens server (NODE_ENV=test, so the
// test-only drought hook exists), drives the API through S1 (seed 1, two
// founders, 3 game days), S2 (one Creator message and reply), and S4 (forced
// drought for 10 game days). Records llm_calls totals from the temp database,
// three sample mind_log outputs (PLAN, conversation, REPLY), and faith and
// awareness numbers.
//
// Default dry run uses a local scripted OpenAI-compatible mock endpoint with no
// external keys or paid calls. A live run requires --provider <anthropic|
// deepseek|openai-compatible> --key-file <path> from the owner's written
// approval, and enforces a hard cap of at most $1.00 (default 1.00).
//
// Usage:
//   node scripts/live-acceptance.mjs [--mock] [--report <file>]
//   node scripts/live-acceptance.mjs --provider deepseek --key-file <path> [--cap 1]
//   node scripts/live-acceptance.mjs --provider openai-compatible \
//        --key-file <path> --base-url http://127.0.0.1:PORT/v1 --model NAME
//
// Requires `npm run build` first. No keys or auth cookies are ever printed.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PASSPHRASE = 'live-acceptance-passphrase';
const MOCK_PLACEHOLDER = 'local-mock-placeholder-not-a-secret';

function fail(message) {
  console.error(`live-acceptance: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const out = { provider: 'mock', cap: 1 };
  const takesValue = new Set([
    '--provider',
    '--key-file',
    '--cap',
    '--model',
    '--smart-model',
    '--fast-model',
    '--bulk-model',
    '--base-url',
    '--report',
  ]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--mock') {
      out.provider = 'mock';
      continue;
    }
    if (a === '--help' || a === '-h') {
      out.help = true;
      continue;
    }
    if (!a.startsWith('--')) fail(`unknown argument: ${a}`);
    if (!takesValue.has(a)) fail(`unknown option: ${a}`);
    const v = argv[++i];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    const key = a.slice(2);
    out[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage:
  node scripts/live-acceptance.mjs [--mock] [--report <file>]
  node scripts/live-acceptance.mjs --provider anthropic --key-file <path> [--cap 1]
  node scripts/live-acceptance.mjs --provider deepseek --key-file <path> [--cap 1]
  node scripts/live-acceptance.mjs --provider openai-compatible --key-file <path> --base-url <url> --model <name> [--report <file>]
Options: --smart-model, --fast-model, --bulk-model, --base-url, --cap (max 1.00), --report`);
  process.exit(0);
}

const provider = String(args.provider ?? 'mock');
const isMock = provider === 'mock';
if (!['mock', 'anthropic', 'deepseek', 'openai-compatible'].includes(provider)) {
  fail(`unsupported provider: ${provider}`);
}
const cap = Number(args.cap);
if (!Number.isFinite(cap) || cap <= 0 || cap > 1) fail('--cap must be greater than 0 and at most 1.00');
if (!isMock && !args.keyFile) fail(`--key-file is required for provider ${provider}`);
if (isMock && args.keyFile) fail('--key-file is only for a live provider, not --mock');

let keyText = null;
if (!isMock) {
  if (!existsSync(args.keyFile)) fail('key file does not exist');
  keyText = readFileSync(args.keyFile, 'utf8').trim();
  if (!keyText) fail('key file is empty');
}

let routes;
let endpointBaseUrl = null;
const models = {
  smart: args.smartModel ?? args.model ?? null,
  fast: args.fastModel ?? args.model ?? null,
  bulk: args.bulkModel ?? args.model ?? null,
};
if (isMock) {
  models.smart = 'mock-smart';
  models.fast = 'mock-fast';
  models.bulk = 'mock-bulk';
  routes = Object.fromEntries(
    ['smart', 'fast', 'bulk'].map((tier) => [tier, { provider: 'openai-compatible', model: models[tier] }]),
  );
} else if (provider === 'anthropic') {
  models.smart ??= 'claude-opus-5-5';
  models.fast ??= 'claude-haiku-5-5';
  models.bulk ??= 'claude-haiku-5-5';
  routes = Object.fromEntries(['smart', 'fast', 'bulk'].map((tier) => [tier, { provider: 'anthropic', model: models[tier] }]));
} else if (provider === 'deepseek') {
  models.smart ??= 'deepseek-v4-pro';
  models.fast ??= 'deepseek-flash';
  models.bulk ??= 'deepseek-flash';
  routes = Object.fromEntries(['smart', 'fast', 'bulk'].map((tier) => [tier, { provider: 'deepseek', model: models[tier] }]));
  if (args.baseUrl) endpointBaseUrl = args.baseUrl;
} else {
  if (!args.baseUrl) fail('--base-url is required for openai-compatible');
  if (!models.smart || !models.fast || !models.bulk) fail('--model (or per-tier models) is required for openai-compatible');
  endpointBaseUrl = args.baseUrl;
  routes = Object.fromEntries(
    ['smart', 'fast', 'bulk'].map((tier) => [tier, { provider: 'openai-compatible', model: models[tier] }]),
  );
}

if (!existsSync(path.join(ROOT, 'packages/server/dist/main.js'))) {
  fail('build first with `npm run build`');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

// ---------------------------------------------------------------------------
// Scripted local mock provider (OpenAI-compatible /chat/completions)
// ---------------------------------------------------------------------------
function extractSchemaHint(user) {
  const marker = 'Answer in JSON:';
  const idx = user.lastIndexOf(marker);
  if (idx < 0) return {};
  const tail = user.slice(idx + marker.length).trim();
  const start = tail.indexOf('{');
  const end = tail.lastIndexOf('}');
  if (start < 0 || end <= start) return {};
  try {
    return JSON.parse(tail.slice(start, end + 1));
  } catch {
    return {};
  }
}

function mockOutputFor(user) {
  const tags = {
    mentionsCreator: false,
    stanceToCreator: 0,
    thinksOfCreator: false,
    signature: 'none',
    emotions: [],
  };
  if (user.includes('Decide what you mean to do today')) {
    return {
      thought: 'The morning is clear; I will do what keeps me alive.',
      intentions: [
        { action: 'DRINK', target: null, when: 'morning', why: 'thirst comes first' },
        { action: 'EAT', target: null, when: 'midday', why: 'food is needed' },
        { action: 'EXPLORE', target: null, when: 'afternoon', why: 'there is ground to learn' },
        { action: 'SLEEP', target: null, when: 'night', why: 'night is for rest' },
      ],
      prayer: null,
      prayerTo: null,
      idea: null,
      coin: [],
      tags,
    };
  }
  if (user.includes('Something has just happened:')) {
    return {
      thought: 'This will be remembered.',
      says: [],
      memory: { text: 'Something happened today worth keeping.', importance: 5 },
      prayer: null,
      prayerTo: null,
      decision: null,
      beliefUpdate: { conception: null, doubt: null },
      relationshipChanges: [],
      idea: null,
      coin: [],
      tags,
    };
  }
  if (user.includes('These people are together now:')) {
    const m = /These people are together now: ([^.]+)\./.exec(user);
    const names = (m?.[1] ?? 'Ash, Birch')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const a = names[0] ?? 'Ash';
    const b = names[1] ?? a;
    const outcomes = [
      {
        name: a,
        memory: { text: `Talked with ${b} by the river.`, importance: 3 },
        relationshipChanges: [{ name: b, affinity: 2, trust: 1, respect: 0 }],
        taught: null,
        storyTold: false,
        tags,
      },
    ];
    if (b !== a) {
      outcomes.push({
        name: b,
        memory: { text: `Talked with ${a} by the river.`, importance: 3 },
        relationshipChanges: [{ name: a, affinity: 2, trust: 1, respect: 0 }],
        taught: null,
        storyTold: false,
        tags,
      });
    }
    return {
      lines: [
        { speaker: a, text: 'The sky is wide today, and the water is low.', gesture: 'points to the river', mentionsCreator: false, stance: 0 },
        { speaker: b, text: 'It is. We should walk together and watch the clouds.', gesture: null, mentionsCreator: false, stance: 0 },
      ],
      coined: [
        { concept: 'cloud', by: a },
        { concept: 'water', by: b },
      ],
      outcomes,
    };
  }
  if (user.includes('Say your next line (or end the conversation).')) {
    return {
      says: 'I hear you, and I will remember it.',
      gesture: null,
      thought: 'There is more here than weather.',
      endConversation: false,
      memory: { text: 'We spoke under the open sky.', importance: 4 },
      relationshipChanges: [],
      coin: [],
      tags,
    };
  }
  if (user.includes('The voice that is not a sound has come into you.')) {
    const m = /It means: "([^"]*)"/.exec(user);
    const heard = (m?.[1] ?? 'a voice').slice(0, 80);
    return {
      reply: 'I hear the voice that is not a sound. I will keep its words in me.',
      thought: 'Something has spoken that has no mouth.',
      memory: { text: `The voice said: ${heard}`, importance: 9 },
      conception: 'a voice that is not a sound, yet meaning',
      willDo: null,
      tellOthers: true,
      coin: [],
      tags: {
        mentionsCreator: true,
        stanceToCreator: 0.7,
        thinksOfCreator: true,
        signature: 'pattern',
        emotions: ['awe', 'hope'],
      },
    };
  }
  if (user.includes('You must choose now:')) {
    const m = /Options: - ([^:\n]+):/.exec(user);
    return {
      choice: (m?.[1] ?? 'a').trim().slice(0, 40),
      reason: 'It is the safer road.',
      says: null,
      tags,
    };
  }
  // Other kinds: the prompt's schema hint is a schema-valid example.
  return extractSchemaHint(user);
}

function startMockProvider() {
  let calls = 0;
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end('{"error":"not found"}');
        return;
      }
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const system = String(messages.find((m) => m.role === 'system')?.content ?? '');
      const user = String(messages.find((m) => m.role === 'user')?.content ?? '');
      const output = mockOutputFor(user);
      const content = JSON.stringify(output);
      calls++;
      const promptTokens = Math.max(1, Math.ceil((system.length + user.length) / 4));
      const completionTokens = Math.max(1, Math.ceil(content.length / 4));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: `mock-${calls}`,
          object: 'chat.completion',
          model: String(body.model ?? 'mock'),
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          usage: {
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: promptTokens + completionTokens,
          },
        }),
      );
    } catch {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end('{"error":"mock failure"}');
    }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, port, callCount: () => calls });
    });
  });
}

// ---------------------------------------------------------------------------
// Server + API helpers
// ---------------------------------------------------------------------------
async function waitForHealth(base, proc) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    // Do not include the server log: it contains the one-time setup code.
    if (proc.exitCode !== null) throw new Error(`server exited early (${proc.exitCode})`);
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      /* not listening yet */
    }
    await sleep(150);
  }
  throw new Error('server did not become healthy');
}

function makeApi(base) {
  let cookie = '';
  return async function api(method, apiPath, body) {
    const headers = { origin: base };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (cookie) headers.cookie = cookie;
    const res = await fetch(`${base}${apiPath}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const pair = sc.split(';')[0];
      if (pair.startsWith('qh_session=')) cookie = pair;
    }
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`${method} ${apiPath} -> ${res.status}: ${text.slice(0, 200)}`);
    }
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  };
}

async function main() {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'qh-live-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let mock = null;
  if (isMock) mock = await startMockProvider();
  if (isMock) {
    endpointBaseUrl = `http://127.0.0.1:${mock.port}/v1`;
  }

  const server = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'packages/server/dist/main.js'],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        QH_TEST_DATA_DIR: dataDir,
        PORT: String(port),
      },
      // Never echo the server log: it contains the setup code.
      stdio: ['ignore', 'ignore', 'ignore'],
    },
  );

  try {
    await waitForHealth(base, server);
    const codePath = path.join(dataDir, 'setup-code.txt');
    const codeDeadline = Date.now() + 15_000;
    let setupCode = '';
    while (Date.now() < codeDeadline) {
      if (existsSync(codePath)) {
        setupCode = readFileSync(codePath, 'utf8').trim();
        if (setupCode) break;
      }
      await sleep(100);
    }
    if (!setupCode) throw new Error('setup code did not appear');

    const api = makeApi(base);
    const routesForSetup = routes;
    const setupAi = {
      preset: 'custom',
      routes: routesForSetup,
      ...(endpointBaseUrl
        ? { openaiCompatible: { baseUrl: endpointBaseUrl, jsonMode: 'json_object', sendMaxTokens: null } }
        : {}),
      ...(provider === 'deepseek' && endpointBaseUrl ? { deepseekBaseUrl: endpointBaseUrl } : {}),
      keys: Object.fromEntries(
        [...new Set(Object.values(routesForSetup).map((r) => r.provider))]
          .filter((p) => p !== 'eco')
          .map((p) => [p, isMock ? MOCK_PLACEHOLDER : keyText]),
      ),
    };
    await api('POST', '/api/setup', { setupCode, passphrase: PASSPHRASE, ai: setupAi });

    // Enforce the hard cap and keep the run short. Mock models are priced at $0
    // so the dry run's ledger totals are honest while still exercising the
    // budget governor and llm_calls ledger.
    const prices = isMock
      ? Object.fromEntries(
          Object.values(models).map((m) => [
            m,
            { inPerM: 0, cachedInPerM: 0, cacheWritePerM: 0, outPerM: 0 },
          ]),
        )
      : undefined;
    const budget = {
      dailyCapUsd: cap,
      reservePct: 0,
      maxConcurrent: 4,
      maxRequestsPerMinute: 60,
      maxFocal: 3,
      maxActive: 6,
    };
    await api('PUT', '/api/settings', { ai: { budget, ...(prices ? { prices } : {}) } });

    const world = await api('POST', '/api/worlds', {
      config: {
        name: 'Live acceptance',
        seed: 1,
        size: 'S',
        vows: { noWonders: false, addressMode: 'anyone' },
        murmur: { enabled: false },
      },
    });
    const worldId = world.id;
    const map = await api('GET', `/api/worlds/${worldId}/map`);
    const [mx, my] = map.meadow;
    const founders = [
      { name: 'Ash', sex: 'F', ageYears: 22, offsets: [[0, 0]] },
      { name: 'Birch', sex: 'M', ageYears: 24, offsets: [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]] },
    ];
    for (const founder of founders) {
      let placed = false;
      for (const [dx, dy] of founder.offsets) {
        try {
          await api('POST', `/api/worlds/${worldId}/humans`, {
            name: founder.name,
            sex: founder.sex,
            ageYears: founder.ageYears,
            x: mx + dx,
            y: my + dy,
            surprise: true,
          });
          placed = true;
          break;
        } catch {
          /* try the next neighbouring land tile */
        }
      }
      if (!placed) throw new Error(`could not place founder ${founder.name}`);
    }
    const humansAfterCreate = await api('GET', `/api/worlds/${worldId}/humans`);
    if (humansAfterCreate.length < 2) throw new Error('founders were not created');

    async function getWorld() {
      return api('GET', `/api/worlds/${worldId}`);
    }

    async function runUntilTick(targetTick, timeoutMs = 120_000) {
      const before = await getWorld();
      await api('POST', `/api/worlds/${worldId}/control`, { speed: 4 });
      const deadline = Date.now() + timeoutMs;
      let now = before;
      while (now.tick < targetTick) {
        if (Date.now() > deadline) throw new Error(`timed out waiting for tick ${targetTick} (at ${now.tick})`);
        await sleep(80);
        now = await getWorld();
      }
      await api('POST', `/api/worlds/${worldId}/control`, { speed: 0 });
      return { startTick: before.tick, endTick: now.tick };
    }

    async function settleAi(timeoutMs = 120_000) {
      await api('POST', `/api/worlds/${worldId}/control`, { speed: 1 });
      const deadline = Date.now() + timeoutMs;
      let status = null;
      while (true) {
        status = await api('GET', '/api/status');
        const ai = status.ai;
        if ((ai.queueDepth ?? 0) === 0 && (ai.inFlight ?? 0) === 0) break;
        if (Date.now() > deadline) throw new Error('timed out waiting for AI queue to drain');
        await sleep(250);
      }
      // Let any completed results apply on a game-hour boundary.
      await api('POST', `/api/worlds/${worldId}/control`, { speed: 2 });
      await sleep(600);
      await api('POST', `/api/worlds/${worldId}/control`, { speed: 0 });
      return status.ai;
    }

    async function statsLast() {
      const faith = await api('GET', `/api/worlds/${worldId}/stats/series?metric=faith&scope=world`);
      const awareness = await api('GET', `/api/worlds/${worldId}/stats/series?metric=awareness&scope=world`);
      return {
        faith: faith.length ? faith[faith.length - 1].value : 0,
        awareness: awareness.length ? awareness[awareness.length - 1].value : 0,
        stat_days: faith.length,
      };
    }

    // ---- S1: First light — seed 1, two founders, 3 game days ----
    const s1Run = await runUntilTick(3 * 144 + 6);
    const s1Ai = await settleAi();
    const s1World = await getWorld();
    const s1Humans = await api('GET', `/api/worlds/${worldId}/humans`);
    const s1Stats = await statsLast();
    const s1 = {
      world_id: worldId,
      start_tick: s1Run.startTick,
      end_tick: s1World.tick,
      game_days: Math.floor(s1World.tick / 144),
      population: s1World.population,
      alive: s1Humans.filter((h) => h.alive).length,
      ai_mode: s1Ai.mode,
      ...s1Stats,
    };

    // ---- S2: First contact — one Creator message to one founder ----
    const founder = s1Humans.find((h) => h.alive) ?? s1Humans[0];
    if (!founder) throw new Error('no founder to message');
    const thread = await api('POST', `/api/worlds/${worldId}/threads`, { humanIds: [founder.id] });
    const creatorText = 'Ash, I am here. Do not be afraid of the dry days.';
    await api('POST', `/api/worlds/${worldId}/threads/${thread.id}/messages`, {
      text: creatorText,
      kind: 'speech',
    });
    await api('POST', `/api/worlds/${worldId}/control`, { speed: 2 });
    let replyMessage = null;
    {
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        const messages = await api('GET', `/api/worlds/${worldId}/threads/${thread.id}/messages`);
        const threads = await api('GET', `/api/worlds/${worldId}/threads`);
        const threadNow = threads.find((t) => t.id === thread.id);
        const found = messages.find((m) => m.kind === 'reply' || m.author?.kind === 'human');
        if (found && (threadNow?.pending ?? 0) === 0) {
          replyMessage = found;
          break;
        }
        await sleep(300);
      }
      await api('POST', `/api/worlds/${worldId}/control`, { speed: 0 });
      if (!replyMessage) throw new Error('S2 timed out waiting for a reply');
    }
    const afterReplyWorld = await getWorld();
    const nextMidnightTick = (Math.floor(afterReplyWorld.tick / 144) + 1) * 144 + 12;
    await runUntilTick(nextMidnightTick);
    const s2Ai = await settleAi();
    const s2Messages = await api('GET', `/api/worlds/${worldId}/threads/${thread.id}/messages`);
    const s2Ledger = await api('GET', `/api/worlds/${worldId}/ledger`);
    const s2Stats = await statsLast();
    const s2 = {
      founder: { id: founder.id, name: founder.name },
      thread_id: thread.id,
      creator_message: creatorText,
      reply: replyMessage.text,
      reply_status: replyMessage.status,
      message_count: s2Messages.length,
      ledger_message_entries: s2Ledger.filter((e) => String(e.kind).includes('creator')).length,
      ai_mode: s2Ai.mode,
      ...s2Stats,
    };

    // ---- S4: Drought — forced test hook, then 10 game days ----
    const beforeDrought = await getWorld();
    await api('POST', `/api/test/worlds/${worldId}/drought`);
    const droughtRun = await runUntilTick(beforeDrought.tick + 10 * 144);
    const s4Ai = await settleAi();
    const s4World = await getWorld();
    const s4Stats = await statsLast();
    const prayers = await api('GET', `/api/worlds/${worldId}/prayers?status=all`);
    const s4Founder = await api('GET', `/api/worlds/${worldId}/humans/${founder.id}`);
    const s4 = {
      drought_hook_status: 204,
      start_tick: droughtRun.startTick,
      end_tick: s4World.tick,
      game_days: Math.floor((s4World.tick - droughtRun.startTick) / 144),
      population: s4World.population,
      prayers_total: prayers.length,
      founder_hydration: s4Founder.needs?.hydration ?? null,
      ai_mode: s4Ai.mode,
      ...s4Stats,
    };

    const finalStats = await statsLast();
    // Stop the server cleanly before reading the SQLite ledger.
    await api('POST', `/api/worlds/${worldId}/control`, { speed: 0 });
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

    const dbPath = path.join(dataDir, 'quiet-heavens.db');
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const totals = db
      .prepare(
        `SELECT COUNT(*) AS rows,
                COALESCE(SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END), 0) AS ok_rows,
                COALESCE(SUM(CASE WHEN status <> 'ok' THEN 1 ELSE 0 END), 0) AS failed_rows,
                COALESCE(SUM(input_tokens), 0) AS input_tokens,
                COALESCE(SUM(cached_input_tokens), 0) AS cached_input_tokens,
                COALESCE(SUM(cache_write_tokens), 0) AS cache_write_tokens,
                COALESCE(SUM(output_tokens), 0) AS output_tokens,
                COALESCE(SUM(reasoning_tokens), 0) AS reasoning_tokens,
                COALESCE(SUM(cost_usd), 0) AS cost_usd
           FROM llm_calls WHERE world_id = ?`,
      )
      .get(worldId);
    const byKind = db
      .prepare(
        `SELECT kind, COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS cost_usd,
                COALESCE(SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END), 0) AS ok_calls
           FROM llm_calls WHERE world_id = ? GROUP BY kind ORDER BY kind`,
      )
      .all(worldId);
    const byModel = db
      .prepare(
        `SELECT provider, model, tier, COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS cost_usd
           FROM llm_calls WHERE world_id = ? GROUP BY provider, model, tier ORDER BY provider, model, tier`,
      )
      .all(worldId);
    const mindRows = db
      .prepare(
        'SELECT kind, output_json, source, created_tick, applied_tick FROM mind_log WHERE world_id = ? ORDER BY created_tick, rowid',
      )
      .all(worldId);
    db.close();

    const llmCalls = {
      rows: Number(totals.rows),
      ok_rows: Number(totals.ok_rows),
      failed_rows: Number(totals.failed_rows),
      input_tokens: Number(totals.input_tokens),
      cached_input_tokens: Number(totals.cached_input_tokens),
      cache_write_tokens: Number(totals.cache_write_tokens),
      output_tokens: Number(totals.output_tokens),
      reasoning_tokens: Number(totals.reasoning_tokens),
      cost_usd: Math.round(Number(totals.cost_usd) * 1e6) / 1e6,
      by_kind: byKind.map((r) => ({
        kind: r.kind,
        calls: Number(r.calls),
        ok_calls: Number(r.ok_calls),
        cost_usd: Math.round(Number(r.cost_usd) * 1e6) / 1e6,
      })),
      by_model: byModel.map((r) => ({
        provider: r.provider,
        model: r.model,
        tier: r.tier,
        calls: Number(r.calls),
        cost_usd: Math.round(Number(r.cost_usd) * 1e6) / 1e6,
      })),
    };

    function pickSample(predicate) {
      for (let i = mindRows.length - 1; i >= 0; i--) {
        const row = mindRows[i];
        if (!predicate(row)) continue;
        try {
          return {
            kind: row.kind,
            source: row.source,
            created_tick: row.created_tick,
            applied_tick: row.applied_tick,
            output: JSON.parse(row.output_json),
          };
        } catch {
          /* ignore malformed row */
        }
      }
      return null;
    }
    const conversationKinds = new Set(['CONVERSE_SCENE', 'CONVERSE_TURN']);
    const samples = {
      plan: pickSample((r) => r.kind === 'PLAN' && r.source === 'llm') ?? pickSample((r) => r.kind === 'PLAN'),
      conversation:
        pickSample((r) => conversationKinds.has(r.kind) && r.source === 'llm') ??
        pickSample((r) => conversationKinds.has(r.kind)),
      reply: pickSample((r) => r.kind === 'REPLY' && r.source === 'llm') ?? pickSample((r) => r.kind === 'REPLY'),
    };

    const mockCalls = mock ? mock.callCount() : null;
    const checks = {
      s1_ran_at_least_3_days: s1.game_days >= 3,
      s2_reply_received: Boolean(replyMessage?.text),
      s2_ledger_has_messages: s2.ledger_message_entries >= 2,
      s4_ran_10_days: s4.game_days >= 10,
      s4_founder_found: Boolean(s4Founder?.name),
      samples_present: Boolean(samples.plan && samples.conversation && samples.reply),
      llm_calls_recorded: llmCalls.rows > 0,
      budget_under_cap: llmCalls.cost_usd <= cap + 1e-9,
      ...(isMock ? { mock_calls_recorded: mockCalls > 0 } : {}),
    };
    const report = {
      status: Object.values(checks).every(Boolean) ? 'ok' : 'failed',
      mode: isMock ? 'dry-run-mock' : 'live',
      provider,
      cap_usd: cap,
      keys: isMock ? 'none — local scripted mock endpoint (placeholder token only)' : 'provided via --key-file (not shown)',
      routes: Object.fromEntries(
        ['smart', 'fast', 'bulk'].map((tier) => [tier, { provider: routes[tier].provider, model: routes[tier].model }]),
      ),
      mock_calls: mockCalls,
      stages: { s1, s2, s4 },
      faith_awareness: { after_s1: s1Stats, after_s2: s2Stats, after_s4: s4Stats, final: finalStats },
      llm_calls: llmCalls,
      samples,
      checks,
    };

    const text = JSON.stringify(report, null, 2);
    if (args.report) {
      const reportPath = path.resolve(ROOT, args.report);
      mkdirSync(path.dirname(reportPath), { recursive: true });
      writeFileSync(reportPath, text + '\n');
    }
    console.log(text);
    if (report.status !== 'ok') process.exitCode = 1;
  } finally {
    if (mock) {
      await new Promise((resolve) => mock.server.close(() => resolve()));
    }
    if (server.exitCode === null) {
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
    }
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  // Never dump the server log here: it contains the one-time setup code.
  console.error(`live-acceptance: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
