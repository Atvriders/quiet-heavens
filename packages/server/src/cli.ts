import { createLogger } from './log.js';
import { loadConfig } from './config.js';
import { ensureDataDir } from './boot.js';
import { openDb } from './db/db.js';
import { migrate } from './db/migrate.js';
import { loadOrCreateSecretKey } from './crypto/secretKey.js';
import { ensureSetupCode } from './auth/setupCode.js';
import { deleteAllSessions } from './auth/sessions.js';
import { writeFileSync } from 'node:fs';
import { buildWorldFile, encodeWorldFile } from './export/export.js';

const log = createLogger(process.stdout);
const config = loadConfig(process.env);
const command = process.argv[2] ?? '';

function open() {
  ensureDataDir(config.dataDir);
  const db = openDb(`${config.dataDir}/quiet-heavens.db`);
  migrate(db);
  const secretKey = loadOrCreateSecretKey(config.dataDir);
  return { db, secretKey };
}

switch (command) {
  case 'reset-access': {
    const { db } = open();
    db.tx(() => {
      db.prepare("DELETE FROM settings WHERE key = 'auth'").run();
      deleteAllSessions(db);
    });
    const code = ensureSetupCode(db, config.dataDir, log);
    process.stdout.write(`Access reset. New setup code: ${code}\n`);
    db.close();
    break;
  }
  case 'list-worlds': {
    const { db } = open();
    const rows = db.prepare('SELECT id, name, tick, deleted FROM worlds ORDER BY created_at').all() as Array<{
      id: string;
      name: string;
      tick: number;
      deleted: number;
    }>;
    for (const r of rows) process.stdout.write(`${r.id}\t${r.name}\ttick ${r.tick}${r.deleted ? '\t(deleted)' : ''}\n`);
    db.close();
    break;
  }
  case 'export-world': {
    const id = process.argv[3];
    const file = process.argv[4];
    if (!id || !file) {
      process.stderr.write('usage: cli.js export-world <id> <file>\n');
      process.exit(2);
    }
    const { db } = open();
    const payload = buildWorldFile(db, id);
    if (!payload) {
      process.stderr.write(`no such world: ${id}\n`);
      db.close();
      process.exit(1);
    }
    // Same file the HTTP export serves (P7.5): snapshot + events + lore, no secrets.
    writeFileSync(file, encodeWorldFile(payload));
    process.stdout.write(`exported ${id} -> ${file}\n`);
    db.close();
    break;
  }
  default:
    process.stderr.write('commands: reset-access | list-worlds | export-world <id> <file>\n');
    process.exit(2);
}
