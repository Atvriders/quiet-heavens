import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { openDb, type Db } from './db/db.js';
import { migrate } from './db/migrate.js';
import { loadOrCreateSecretKey } from './crypto/secretKey.js';
import { createApp } from './http/app.js';
import { registerSetupRoutes } from './http/routes/setup.js';
import { registerAuthRoutes } from './http/routes/auth.js';
import { registerWorldRoutes } from './http/routes/worlds.js';
import { registerHumanRoutes } from './http/routes/humans.js';
import { WorldRegistry, type RunnerHost } from './world/registry.js';
import { registerWsHub } from './ws/hub.js';
import { registerStatusRoutes } from './http/routes/status.js';
import { registerSettingsRoutes } from './http/routes/settings.js';
import { ensureSetupCode } from './auth/setupCode.js';
import { registerMemoryRoutes } from './http/routes/memories.js';
import { registerTalkRoutes } from './http/routes/talk.js';
import { registerThreadRoutes } from './http/routes/threads.js';
import { registerPrayerRoutes } from './http/routes/prayers.js';
import { registerCovenantRoutes } from './http/routes/covenant.js';
import { registerStatsRoutes } from './http/routes/stats.js';
import { registerObjectRoutes } from './http/routes/objects.js';
import { registerCreatorActRoutes } from './http/routes/creatorActs.js';
import { registerLedgerRoutes } from './http/routes/ledger.js';
import { registerStoryRoutes } from './http/routes/stories.js';
import { registerPeopleRoutes } from './http/routes/peoples.js';
import { registerMurmurRoutes } from './http/routes/murmur.js';
import { registerChronicleRoutes } from './http/routes/chronicle.js';
import { registerExportRoutes } from './http/routes/exportImport.js';
import { registerHavenRoutes } from './world/havens.js';
import { ThreadService } from './creator/threads.js';
import { MindService } from './ai/mindService.js';
import type { Adapters } from '@qh/mind';
import { FEATURES } from './features.js';
import type { Logger } from './log.js';

export const TEST_ORIGIN = 'http://localhost:80';

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  worlds: WorldRegistry;
  mind: MindService;
  threads: ThreadService;
  dir: string;
  logLines: string[];
  code: string;
  close(): Promise<void>;
}

export async function makeTestApp(
  opts: {
    now?: () => number;
    worlds?: WorldRegistry;
    adapters?: () => Adapters;
    runnerHost?: RunnerHost;
  } = {},
): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), 'qh-app-'));
  const db = openDb(join(dir, 'test.db'));
  migrate(db);
  const secretKey = loadOrCreateSecretKey(dir);
  const logLines: string[] = [];
  const log: Logger = {
    info: (m, f) => logLines.push(f ? `${m} ${JSON.stringify(f)}` : m),
    warn: (m, f) => logLines.push(f ? `${m} ${JSON.stringify(f)}` : m),
    error: (m, f) => logLines.push(f ? `${m} ${JSON.stringify(f)}` : m),
  };
  const code = ensureSetupCode(db, dir, log) ?? '';
  const host: RunnerHost = opts.runnerHost ?? { db, now: opts.now ?? Date.now };
  const app = createApp({
    db,
    dataDir: dir,
    features: [...FEATURES],
    secretKey,
    log,
    now: opts.now,
    worlds: opts.worlds ?? new WorldRegistry(host),
  });
  await registerSetupRoutes(app);
  await registerAuthRoutes(app);
  await registerSettingsRoutes(app);
await registerStatusRoutes(app);
await registerWorldRoutes(app);
await registerHumanRoutes(app);
await registerMemoryRoutes(app);
await registerThreadRoutes(app);
await registerTalkRoutes(app);
await registerPrayerRoutes(app);
await registerCovenantRoutes(app);
await registerStatsRoutes(app);
await registerObjectRoutes(app);
await registerCreatorActRoutes(app);
await registerLedgerRoutes(app);
await registerStoryRoutes(app);
await registerPeopleRoutes(app);
await registerMurmurRoutes(app);
await registerChronicleRoutes(app);
await registerExportRoutes(app);
await registerHavenRoutes(app);
await registerWsHub(app);
  const mind = new MindService({
    db,
    settings: () => app.qhStore.get(),
    decryptKey: (provider) => (provider === 'eco' ? null : app.qhStore.getKey(provider)),
    ...(opts.now ? { clock: opts.now } : {}),
    ...(opts.adapters ? { adapters: opts.adapters } : {}),
  });
  app.qhMind = mind;
  app.qhThreads = new ThreadService(db, (id) => app.qhWorlds.get(id) ?? undefined);
  host.mind = mind;
  host.settings = () => app.qhStore.get();
  await app.ready();
  let closed = false;
  return {
    app,
    db,
    worlds: app.qhWorlds,
    mind,
    threads: app.qhThreads as ThreadService,
    dir,
    logLines,
    code,
    async close() {
      if (closed) return;
      closed = true;
      app.qhWorlds.closeAll();
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Runs setup and returns the session cookie header value. */
export async function doSetup(t: TestApp, passphrase = 'correct horse battery'): Promise<string> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/setup',
    headers: { origin: TEST_ORIGIN },
    payload: { setupCode: t.code, passphrase, ai: { preset: 'eco' } },
  });
  if (res.statusCode !== 204) throw new Error(`setup failed: ${res.statusCode} ${res.body}`);
  const cookie = res.cookies.find((c) => c.name === 'qh_session');
  if (!cookie) throw new Error('no session cookie');
  return `qh_session=${cookie.value}`;
}
