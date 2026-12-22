import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS, DEFAULT_WORLD_CONFIG, type MindRequest } from '@qh/contracts';
import { Sim } from '@qh/sim';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureServerBuild } from '../src/testing/buildOnce.js';
import { makeTestApp } from '../src/testHelpers.js';
import { openDb } from '../src/db/db.js';
import { migrate } from '../src/db/migrate.js';
import type { MindService } from '../src/ai/mindService.js';
import { insertCreatorMessage, replayUndeliveredCreatorMessages } from '../src/world/durability.js';
import { WorldRunner } from '../src/world/registry.js';

const serverDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const distMain = join(serverDir, 'dist', 'main.js');
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A schema-valid REPLY output for the mock provider. */
const REPLY_JSON = JSON.stringify({
  reply: 'I hear you, Maker. The river is in my ears.',
  thought: 'The voice came from everywhere at once.',
  memory: { text: 'The Maker spoke to me of the river.', importance: 8 },
  conception: 'The Maker watches the river and us.',
  willDo: null,
  tellOthers: true,
  coin: [],
  tags: { mentionsCreator: true, stanceToCreator: 0.6, thinksOfCreator: true, signature: 'none', emotions: ['awe'] },
});

interface MockProvider {
  port: number;
  replyCalls: () => number;
  /** keeps every answer back until release(), so a crash can come before it */
  hold: () => void;
  release: () => void;
  close: () => Promise<void>;
}

async function startMockProvider(): Promise<MockProvider> {
  let replyCalls = 0;
  let released = Promise.resolve();
  let release = () => {};
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let userText = '';
      try {
        const body = JSON.parse(raw) as { messages?: Array<{ role: string; content: string }>; model?: string };
        userText = body.messages?.find((m) => m.role === 'user')?.content ?? '';
        if (userText.includes('Hear the river.')) replyCalls += 1;
        await released;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            id: 'mock-1',
            object: 'chat.completion',
            model: body.model ?? 'mock',
            choices: [{ index: 0, message: { role: 'assistant', content: REPLY_JSON }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 100, completion_tokens: 50 },
          }),
        );
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'bad request' }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    port,
    replyCalls: () => replyCalls,
    hold: () => {
      released = new Promise((resolve) => (release = resolve));
    },
    release: () => release(),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createNetServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

interface ServerProc {
  child: ChildProcess;
  base: string;
  stdout: () => string;
  kill9: () => Promise<void>;
}

async function startServer(dir: string, port: number, wantSetupCode: boolean): Promise<ServerProc> {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', distMain], {
    cwd: repoRoot,
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  let err = '';
  child.stdout?.on('data', (d: Buffer) => (out += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (err += d.toString()));
  const base = `http://127.0.0.1:${port}`;
  const until = Date.now() + 20_000;
  while (Date.now() < until) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) break;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  if (wantSetupCode) {
    const untilCode = Date.now() + 10_000;
    while (Date.now() < untilCode && !/setup code: ([A-Z0-9-]+)/i.test(out)) await sleep(50);
    if (!/setup code: ([A-Z0-9-]+)/i.test(out)) throw new Error(`no setup code in server output: ${out}\n${err}`);
  }
  return {
    child,
    base,
    stdout: () => out,
    kill9: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) return resolve();
        child.once('exit', () => resolve());
        child.kill('SIGKILL');
      }),
  };
}

interface ApiRes {
  status: number;
  body: unknown;
  cookie?: string;
}

async function api(
  base: string,
  cookie: string | null,
  method: string,
  path: string,
  payload?: unknown,
): Promise<ApiRes> {
  const headers: Record<string, string> = { origin: base };
  if (cookie) headers.cookie = cookie;
  if (payload !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  const setCookies = res.headers.getSetCookie?.() ?? [];
  const session = setCookies.find((c) => c.startsWith('qh_session='));
  return { status: res.status, body, ...(session ? { cookie: session.split(';')[0]! } : {}) };
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

describe('P7.6 durability replay (in-process)', () => {
  it('re-delivers undelivered Creator messages, reuses mind_log replies and never asks twice', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qh-dur-'));
    const db = openDb(join(dir, 'quiet-heavens.db'));
    migrate(db);
    try {
      const config = { ...DEFAULT_WORLD_CONFIG, seed: 5, size: 'S' as const, name: 'Durability' };
      const worldId = 'w_dur';
      const sim = Sim.create({ worldId, config });
      const [mx, my] = sim.state.map!.meadow;
      const created = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true });
      const humanId = created.humanId;
      const snapBytes = sim.snapshot();
      const iso = new Date(1_700_000_000_000).toISOString();
      db.prepare(
        'INSERT INTO worlds (id, name, seed, config_json, created_at, tick, speed, snapshot_tick, deleted) VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0)',
      ).run(worldId, config.name, config.seed, JSON.stringify(config), iso);
      db.prepare('INSERT INTO snapshots (world_id, tick, schema, data, created_at) VALUES (?, 0, 1, ?, ?)').run(
        worldId,
        Buffer.from(snapBytes),
        iso,
      );
      db.prepare('INSERT INTO threads (world_id, id, kind, participants_json, created_tick) VALUES (?, 1, ?, ?, 0)').run(
        worldId,
        'humans',
        JSON.stringify([humanId]),
      );
      insertCreatorMessage(db, {
        worldId,
        threadId: 1,
        tick: 0,
        participants: [humanId],
        text: 'Hear the river.',
        kind: 'speech',
        factId: null,
      });
      const submitted: MindRequest[] = [];
      let now = 1_700_000_000_000;
      const stubMind = {
        store: () => null,
        submit: (_w: string, reqs: MindRequest[]) => {
          for (const r of reqs) if (r.kind === 'REPLY') submitted.push(r);
        },
        drainResults: () => [],
        setWorldSeed: () => {},
        budgetCaps: () => ({ maxFocal: 6, maxActive: 18, maxRequestsPerMinute: 60 }),
        projectedUsdPerHour: () => 0,
        pacingUsdPerHour: () => 0,
        ecoMode: () => true,
      } as unknown as MindService;
      const host = { db, now: () => now, mind: stubMind };

      // Boot 1 after a crash: the message is replayed and the REPLY is requested once.
      const runner1 = new WorldRunner(host, worldId, iso, sim, config);
      expect(replayUndeliveredCreatorMessages(db, runner1, 0)).toBe(1);
      expect(submitted).toHaveLength(1);
      const req = submitted[0]!;
      expect(req.kind).toBe('REPLY');
      expect(req.payload.messageId).toBe(1);
      // The provider answered and its output is in mind_log.
      db.prepare(
        "INSERT INTO mind_log (world_id, request_id, kind, output_json, source, created_tick, applied_tick) VALUES (?, ?, 'REPLY', ?, 'llm', 0, NULL)",
      ).run(worldId, req.id, REPLY_JSON);

      // Boot 2 from the same snapshot (the reply never reached the snapshot):
      // the message replays again, but mind_log satisfies the REPLY.
      const runner2 = new WorldRunner(host, worldId, iso, Sim.restore(snapBytes), config);
      expect(replayUndeliveredCreatorMessages(db, runner2, 0)).toBe(1);
      expect(submitted, 'mind_log reply reused — provider not asked twice').toHaveLength(1);
      // Running past the hour boundary applies the reused reply and marks the message delivered.
      runner2.setSpeed(1);
      for (let i = 0; i < 100 && runner2.sim.tick < 6; i++) {
        now += 100;
        runner2.pump(now);
      }
      expect(runner2.sim.tick).toBeGreaterThanOrEqual(6);
      // One more pump at tick 6 runs the hour-boundary applyMinds pass.
      for (let i = 0; i < 10; i++) {
        now += 100;
        runner2.pump(now);
      }
      const msg = db.prepare('SELECT status, delivered_tick FROM messages WHERE world_id = ? AND id = 1').get(worldId) as {
        status: string;
        delivered_tick: number | null;
      };
      expect(msg.status).toBe('delivered');
      expect(msg.delivered_tick).toBeGreaterThanOrEqual(6);
      const replies = db
        .prepare("SELECT COUNT(*) AS n FROM messages WHERE world_id = ? AND author LIKE 'human:%'")
        .get(worldId) as { n: number };
      expect(replies.n).toBeGreaterThanOrEqual(1);
      expect(submitted).toHaveLength(1);
      const snaps = db.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE world_id = ?').get(worldId) as {
        n: number;
      };
      expect(snaps.n, 'the restored snapshot day is not auto-snapshotted again').toBe(1);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('P7.6 runner pacing and snapshot cadence', () => {
  it('advances steadily at 1x (2.4 ticks/s on a 100 ms timer) without re-snapshotting the restored day', async () => {
    let now = 1_700_000_000_000;
    const t = await makeTestApp({ now: () => now });
    try {
      const runner = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'S', name: 'Pacing' });
      runner.setSpeed(1);
      for (let i = 0; i < 30; i++) {
        now += 100;
        runner.pump(now);
      }
      expect(runner.sim.tick).toBe(7); // 3 s at 2.4 ticks/s = 7.2 ticks
      const snaps = t.db.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE world_id = ?').get(runner.id) as {
        n: number;
      };
      expect(snaps.n).toBe(1); // only the creation snapshot: still the same game day
    } finally {
      await t.close();
    }
  });
});

describe('P7.6 S16 crash recovery', () => {
  it('a message accepted with 200 survives kill -9, its reply is produced once and reused from mind_log after a second crash', async () => {
    ensureServerBuild();
    const dir = mkdtempSync(join(tmpdir(), 'qh-s16-'));
    const mock = await startMockProvider();
    cleanups.push(() => mock.close());
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const port = await freePort();

    // --- boot 1: setup, world, person, thread, one Creator message, then kill -9
    const s1 = await startServer(dir, port, true);
    cleanups.push(() => s1.kill9());
    const code = /setup code: ([A-Z0-9-]+)/i.exec(s1.stdout())![1]!;
    const setup = await api(s1.base, null, 'POST', '/api/setup', {
      setupCode: code,
      passphrase: 'correct horse battery',
      ai: {
        preset: 'custom',
        routes: {
          smart: { provider: 'openai-compatible', model: 'mock' },
          fast: { provider: 'openai-compatible', model: 'mock' },
          bulk: { provider: 'openai-compatible', model: 'mock' },
        },
        keys: { 'openai-compatible': 'sk-mock-key' },
        openaiCompatible: { baseUrl: `http://127.0.0.1:${mock.port}/v1`, jsonMode: 'json_object', sendMaxTokens: null },
      },
    });
    expect(setup.status, JSON.stringify(setup.body)).toBe(204);
    const cookie = setup.cookie!;
    expect(cookie.startsWith('qh_session=')).toBe(true);
    // Nothing may pause the world (and so save it) but this test.
    const autoPause = Object.fromEntries(Object.keys(DEFAULT_SETTINGS.ui.autoPause).map((k) => [k, false]));
    expect((await api(s1.base, cookie, 'PUT', '/api/settings', { ui: { autoPause } })).status).toBe(200);
    const created = await api(s1.base, cookie, 'POST', '/api/worlds', {
      config: { ...DEFAULT_WORLD_CONFIG, seed: 5, size: 'S', name: 'S16 isle' },
    });
    expect(created.status).toBe(201);
    const worldId = (created.body as { id: string }).id;
    const map = await api(s1.base, cookie, 'GET', `/api/worlds/${worldId}/map`);
    const [mx, my] = (map.body as { meadow: [number, number] }).meadow;
    const human = await api(s1.base, cookie, 'POST', `/api/worlds/${worldId}/humans`, {
      name: 'Ash',
      sex: 'F',
      x: mx,
      y: my,
      surprise: true,
    });
    expect(human.status).toBe(201);
    const humanId = (human.body as { humanId: number }).humanId;
    const thread = await api(s1.base, cookie, 'POST', `/api/worlds/${worldId}/threads`, {
      humanIds: [humanId],
    });
    expect(thread.status).toBe(200);
    const threadId = (thread.body as { id: number }).id;
    // Pause once so the snapshot includes the person and the thread before the
    // Creator speaks (a crash restores the last snapshot).
    await api(s1.base, cookie, 'POST', `/api/worlds/${worldId}/control`, { speed: 1 });
    await api(s1.base, cookie, 'POST', `/api/worlds/${worldId}/control`, { speed: 0 });
    mock.hold();
    const posted = await api(s1.base, cookie, 'POST', `/api/worlds/${worldId}/threads/${threadId}/messages`, {
      text: 'Hear the river.',
    });
    expect(posted.status).toBe(200);
    expect((posted.body as { status: string }).status).toBe('pending');
    await s1.kill9();
    // C-TALK: even a paused world asks at once, so the lost process may have asked already.
    const lost = mock.replyCalls();
    const ro0 = new DatabaseSync(join(dir, 'quiet-heavens.db'));
    const snapTick = (
      ro0.prepare('SELECT MAX(tick) AS t FROM snapshots WHERE world_id = ?').get(worldId) as { t: number }
    ).t;
    ro0.close();
    expect(snapTick).toBeGreaterThanOrEqual(0);

    // --- boot 2: the world resumes paused at the snapshot tick; the message is replayed
    const s2 = await startServer(dir, port, false);
    cleanups.push(() => s2.kill9());
    const world2 = await api(s2.base, cookie, 'GET', `/api/worlds/${worldId}`);
    expect(world2.status).toBe(200);
    expect((world2.body as { running: boolean }).running).toBe(false);
    expect((world2.body as { tick: number }).tick).toBe(snapTick);
    // the replay requests the reply again (mind_log has none yet)
    const untilReply = Date.now() + 15_000;
    while (Date.now() < untilReply && mock.replyCalls() === lost) await sleep(100);
    expect(mock.replyCalls()).toBe(lost + 1);
    const msgs2 = await api(s2.base, cookie, 'GET', `/api/worlds/${worldId}/threads/${threadId}/messages`);
    const creator2 = (msgs2.body as Array<{ author: { kind: string }; text: string; status: string }>).find(
      (m) => m.author.kind === 'creator' && m.text === 'Hear the river.',
    );
    expect(creator2, 'the creator message survived the crash').toBeDefined();
    expect(creator2!.status).toBe('pending');

    // let the world run past the next hour boundary: the reply applies
    const speed = await api(s2.base, cookie, 'POST', `/api/worlds/${worldId}/control`, { speed: 1 });
    expect(speed.status).toBe(200);
    mock.release();
    let delivered = false;
    const untilDelivered = Date.now() + 20_000;
    while (Date.now() < untilDelivered && !delivered) {
      await sleep(200);
      const m = await api(s2.base, cookie, 'GET', `/api/worlds/${worldId}/threads/${threadId}/messages`);
      const list = m.body as Array<{ author: { kind: string }; status: string; text: string }>;
      const c = list.find((x) => x.author.kind === 'creator' && x.text === 'Hear the river.');
      delivered = c?.status === 'delivered' && list.some((x) => x.author.kind === 'human');
    }
    expect(delivered, 'reply produced after restart').toBe(true);
    expect(mock.replyCalls()).toBe(lost + 1);
    await s2.kill9();

    // the crash left the reply in mind_log but the snapshot is still at the pause tick
    const ro = new DatabaseSync(join(dir, 'quiet-heavens.db'));
    try {
      const latestSnap = (
        ro.prepare('SELECT MAX(tick) AS t FROM snapshots WHERE world_id = ?').get(worldId) as { t: number }
      ).t;
      expect(latestSnap).toBe(snapTick);
      const msgRow = ro
        .prepare("SELECT delivered_tick FROM messages WHERE world_id = ? AND author = 'creator'")
        .get(worldId) as { delivered_tick: number | null };
      expect(msgRow.delivered_tick).toBeGreaterThan(snapTick);
      const logged = ro
        .prepare("SELECT COUNT(*) AS n FROM mind_log WHERE world_id = ? AND kind = 'REPLY'")
        .get(worldId) as { n: number };
      expect(logged.n).toBe(1);
    } finally {
      ro.close();
    }

    // --- boot 3: the message is replayed again, but its reply is reused from mind_log.
    // C-TALK: it lands without anyone pressing play, and (C-RESTART) it stands there once.
    const s3 = await startServer(dir, port, false);
    cleanups.push(() => s3.kill9());
    const world3 = await api(s3.base, cookie, 'GET', `/api/worlds/${worldId}`);
    expect((world3.body as { running: boolean }).running).toBe(false);
    expect((world3.body as { tick: number }).tick).toBe(snapTick);
    let deliveredAgain = false;
    const untilAgain = Date.now() + 20_000;
    while (Date.now() < untilAgain && !deliveredAgain) {
      await sleep(200);
      const m = await api(s3.base, cookie, 'GET', `/api/worlds/${worldId}/threads/${threadId}/messages`);
      const list = m.body as Array<{ author: { kind: string }; status: string; text: string }>;
      const c = list.find((x) => x.author.kind === 'creator' && x.text === 'Hear the river.');
      deliveredAgain = c?.status === 'delivered' && list.filter((x) => x.author.kind === 'human').length === 1;
    }
    expect(deliveredAgain, 'reused reply applied after the second restart').toBe(true);
    expect(mock.replyCalls(), 'the logged reply is reused, not requested twice').toBe(lost + 1);
    const still = await api(s3.base, cookie, 'GET', `/api/worlds/${worldId}`);
    expect(still.body).toMatchObject({ running: false, tick: snapTick });
    const ro2 = new DatabaseSync(join(dir, 'quiet-heavens.db'));
    try {
      const logged = ro2
        .prepare("SELECT COUNT(*) AS n FROM mind_log WHERE world_id = ? AND kind = 'REPLY'")
        .get(worldId) as { n: number };
      expect(logged.n).toBe(1);
    } finally {
      ro2.close();
    }
    await s3.kill9();
  }, 120_000);
});
