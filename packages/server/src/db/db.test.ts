import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from './db.js';
import { migrate } from './migrate.js';

const EXPECTED_TABLES = [
  'chronicle', 'covenant_rules', 'events', 'inputs', 'ledger', 'llm_calls', 'memories', 'messages', 'meta',
  'mind_log', 'prayers', 'secrets', 'sessions', 'settings', 'snapshots', 'stats', 'threads', 'worlds',
].sort();

describe('db', () => {
  let dir: string;
  let db: Db;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'qh-db-'));
    db = openDb(join(dir, 'test.db'));
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('migrate creates exactly the C-DB tables', () => {
    migrate(db);
    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as Array<{ name: string }>;
    expect(rows.map((r) => r.name).sort()).toEqual(EXPECTED_TABLES);
  });

  it('migrate twice is a no-op', () => {
    migrate(db);
    db.prepare("INSERT INTO meta (key, value) VALUES ('probe', 'kept')").run();
    migrate(db);
    const probe = db.prepare("SELECT value FROM meta WHERE key = 'probe'").get() as { value: string };
    expect(probe.value).toBe('kept');
  });

  it('meta.schema_version is 1', () => {
    migrate(db);
    const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value: string };
    expect(row.value).toBe('1');
  });

  it('transactions roll back on error', () => {
    migrate(db);
    expect(() =>
      db.tx(() => {
        db.prepare("INSERT INTO meta (key, value) VALUES ('gone', 'x')").run();
        throw new Error('boom');
      }),
    ).toThrow('boom');
    const row = db.prepare("SELECT value FROM meta WHERE key = 'gone'").get();
    expect(row).toBeUndefined();
  });

  it('progress can be written after the migration', () => {
    migrate(db);
    db.prepare("INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES ('w', 1, 0, 'k', 's', '{}')").run();
    const n = db.prepare('SELECT COUNT(*) AS n FROM ledger').get() as { n: number };
    expect(n.n).toBe(1);
  });
});
