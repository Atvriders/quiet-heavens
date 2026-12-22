import { DatabaseSync } from 'node:sqlite';

export interface Stmt {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface Db {
  exec(sql: string): void;
  prepare(sql: string): Stmt;
  tx<T>(fn: () => T): T;
  close(): void;
  readonly raw: DatabaseSync;
}

/** Statements kept ready per connection; a safety limit, the server uses far fewer different ones. */
const PREPARED_KEPT = 500;

export function openDb(path: string): Db {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA busy_timeout = 5000');
  raw.exec('PRAGMA journal_mode = WAL');
  // C-SPEED: with WAL this is safe against corruption. A power cut can lose the last moments, and a world
  // resumes from its last snapshot anyway, but the disk is no longer synced for every single write.
  raw.exec('PRAGMA synchronous = NORMAL');
  // Copy the log back into the main file every 16 MB instead of every 4 MB: that copy is what waits for the disk.
  raw.exec('PRAGMA wal_autocheckpoint = 4000');
  raw.exec('PRAGMA foreign_keys = ON');
  let depth = 0;
  // C-SPEED: the pump asks for the same few statements thousands of times a second, so each is prepared once.
  const prepared = new Map<string, Stmt>();
  return {
    raw,
    exec(sql: string) {
      raw.exec(sql);
    },
    prepare(sql: string): Stmt {
      const known = prepared.get(sql);
      if (known) return known;
      const st = raw.prepare(sql);
      const stmt: Stmt = {
        run: (...params: unknown[]) => st.run(...(params as never[])) as never,
        get: (...params: unknown[]) => st.get(...(params as never[])),
        all: (...params: unknown[]) => st.all(...(params as never[])),
      };
      if (prepared.size >= PREPARED_KEPT) prepared.clear();
      prepared.set(sql, stmt);
      return stmt;
    },
    tx<T>(fn: () => T): T {
      if (depth > 0) return fn();
      depth++;
      try {
        raw.exec('BEGIN');
        const out = fn();
        raw.exec('COMMIT');
        return out;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      } finally {
        depth--;
      }
    },
    close() {
      raw.close();
    },
  };
}
