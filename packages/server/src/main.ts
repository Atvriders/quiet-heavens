import { bindHost, loadConfig } from './config.js';
import { ensureDataDir } from './boot.js';
import { openDb } from './db/db.js';
import { migrate } from './db/migrate.js';
import { loadOrCreateSecretKey } from './crypto/secretKey.js';
import { createApp } from './http/app.js';
import { WorldRegistry } from './world/registry.js';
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

const worlds = new WorldRegistry({ db, now: Date.now });
worlds.loadAll();
const app = createApp({ db, dataDir: config.dataDir, features: FEATURES, secretKey, log, worlds });
await registerSetupRoutes(app);
await registerAuthRoutes(app);
await registerSettingsRoutes(app);
await registerStatusRoutes(app);
await registerWorldRoutes(app);
await registerHumanRoutes(app);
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
