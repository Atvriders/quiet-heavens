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

export function openDb(path: string): Db {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA busy_timeout = 5000');
  raw.exec('PRAGMA journal_mode = WAL');
  raw.exec('PRAGMA foreign_keys = ON');
  let depth = 0;
  return {
    raw,
    exec(sql: string) {
      raw.exec(sql);
    },
    prepare(sql: string): Stmt {
      const st = raw.prepare(sql);
      return {
        run: (...params: unknown[]) => st.run(...(params as never[])) as never,
        get: (...params: unknown[]) => st.get(...(params as never[])),
        all: (...params: unknown[]) => st.all(...(params as never[])),
      };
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
