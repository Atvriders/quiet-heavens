import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Db } from './db.js';

export const SCHEMA_VERSION = '1';

export function migrationSql(): string {
  return readFileSync(fileURLToPath(new URL('./migrations/001_init.sql', import.meta.url)), 'utf8');
}

export function migrate(db: Db): void {
  const existing = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'").get();
  if (existing) {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
      | { value: string }
      | undefined;
    if (row?.value === SCHEMA_VERSION) return;
  }
  db.tx(() => {
    db.exec(migrationSql());
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)").run(SCHEMA_VERSION);
  });
}
