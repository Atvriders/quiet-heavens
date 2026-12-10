import { createLogger } from './log.js';
import { loadConfig } from './config.js';
import { ensureDataDir } from './boot.js';
import { openDb } from './db/db.js';
import { migrate } from './db/migrate.js';
import { loadOrCreateSecretKey } from './crypto/secretKey.js';
import { ensureSetupCode } from './auth/setupCode.js';
import { deleteAllSessions } from './auth/sessions.js';
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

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
    const world = db.prepare('SELECT id, name, seed, config_json, created_at, tick FROM worlds WHERE id = ?').get(id) as
      | { id: string; name: string; seed: number; config_json: string; created_at: string; tick: number }
      | undefined;
    if (!world) {
      process.stderr.write(`no such world: ${id}\n`);
      db.close();
      process.exit(1);
    }
    const snap = db
      .prepare('SELECT tick, schema, data FROM snapshots WHERE world_id = ? ORDER BY tick DESC LIMIT 1')
      .get(id) as { tick: number; schema: number; data: Uint8Array } | undefined;
    const payload = {
      format: 'qhworld',
      version: 1,
      world,
      snapshot: snap ? { tick: snap.tick, schema: snap.schema, data: Buffer.from(snap.data).toString('base64') } : null,
    };
    writeFileSync(file, gzipSync(Buffer.from(JSON.stringify(payload))));
    process.stdout.write(`exported ${id} -> ${file}\n`);
    db.close();
    break;
  }
  default:
    process.stderr.write('commands: reset-access | list-worlds | export-world <id> <file>\n');
    process.exit(2);
}
