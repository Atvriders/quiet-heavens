import { bindHost, loadConfig } from './config.js';
import { ensureDataDir } from './boot.js';
import { openDb } from './db/db.js';
import { migrate } from './db/migrate.js';
import { loadOrCreateSecretKey } from './crypto/secretKey.js';
import { createApp } from './http/app.js';
import { WorldRegistry, type RunnerHost } from './world/registry.js';
import { registerWsHub } from './ws/hub.js';
import { createLogger } from './log.js';
import { FEATURES } from './features.js';
import { ensureSetupCode } from './auth/setupCode.js';
import { registerSetupRoutes } from './http/routes/setup.js';
import { registerAuthRoutes } from './http/routes/auth.js';
import { registerWorldRoutes } from './http/routes/worlds.js';
import { registerHumanRoutes } from './http/routes/humans.js';
import { registerStatusRoutes } from './http/routes/status.js';
import { registerSettingsRoutes } from './http/routes/settings.js';
import { registerStatic } from './http/static.js';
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

const log = createLogger(process.stdout);
const config = loadConfig(process.env);

try {
  ensureDataDir(config.dataDir);
} catch (err) {
  const message = `DATA_DIR is not usable: ${config.dataDir} (${(err as Error).message})`;
  log.error(message);
  process.stderr.write(message + '\n');
  process.exit(1);
}

const db = openDb(`${config.dataDir}/quiet-heavens.db`);
migrate(db);
const secretKey = loadOrCreateSecretKey(config.dataDir);
ensureSetupCode(db, config.dataDir, log);

const runnerHost: RunnerHost = { db, now: Date.now };
const worlds = new WorldRegistry(runnerHost);
const app = createApp({ db, dataDir: config.dataDir, features: FEATURES, secretKey, log, worlds });
const mind = new MindService({
  db,
  settings: () => app.qhStore.get(),
  // keys come only from settings, decrypted in memory for the call
  decryptKey: (provider) => (provider === 'eco' ? null : app.qhStore.getKey(provider)),
});
app.qhMind = mind;
runnerHost.mind = mind;
app.qhThreads = new ThreadService(db, (id) => worlds.get(id) ?? undefined);
runnerHost.settings = () => app.qhStore.get();
worlds.loadAll();
// C-TALK: paused worlds still answer the Creator, also what was asked before the restart.
for (const world of worlds.list()) world.start();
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
await registerStatic(app);

const host = bindHost(config.nodeEnv);
await app.listen({ port: config.port, host });
log.info('Quiet Heavens listening', { host, port: config.port });

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info('shutting down', { signal });
  try {
    worlds.closeAll();
    await app.close();
  } finally {
    db.close();
  }
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
