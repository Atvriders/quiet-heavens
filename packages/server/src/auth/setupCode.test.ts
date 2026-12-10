import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../db/db.js';
import { migrate } from '../db/migrate.js';
import { ensureSetupCode, logSetupCodeLine, SETUP_CODE_RE } from './setupCode.js';

const logs: string[] = [];
const logger = { info: (m: string) => logs.push(m), warn() {}, error() {} };

describe('setup code', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const c of cleanups) c();
    cleanups.length = 0;
    logs.length = 0;
  });

  function fresh(): { db: Db; dir: string } {
    const dir = mkdtempSync(join(tmpdir(), 'qh-code-'));
    const db = openDb(join(dir, 'x.db'));
    migrate(db);
    cleanups.push(() => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    });
    return { db, dir };
  }

  it('matches the code alphabet and shape', () => {
    const { db, dir } = fresh();
    const code = ensureSetupCode(db, dir, logger)!;
    expect(code).toMatch(SETUP_CODE_RE);
  });

  it('writes setup-code.txt with mode 0600', () => {
    const { db, dir } = fresh();
    const code = ensureSetupCode(db, dir, logger)!;
    const path = join(dir, 'setup-code.txt');
    expect(readFileSync(path, 'utf8').trim()).toBe(code);
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('logs the exact contract line', () => {
    const { db, dir } = fresh();
    const code = ensureSetupCode(db, dir, logger)!;
    expect(logs.at(-1)).toBe(`Quiet Heavens setup code: ${code}  (open http://<this-host>:3060 to finish setup)`);
    expect(logSetupCodeLine(code)).toBe(logs.at(-1));
  });

  it('two boots before setup produce different codes and the file holds the latest', () => {
    const { db, dir } = fresh();
    const a = ensureSetupCode(db, dir, logger)!;
    const b = ensureSetupCode(db, dir, logger)!;
    expect(a).not.toBe(b);
    expect(readFileSync(join(dir, 'setup-code.txt'), 'utf8').trim()).toBe(b);
  });

  it('returns null and removes the file once setup is done', () => {
    const { db, dir } = fresh();
    ensureSetupCode(db, dir, logger);
    db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('auth', '{}', 'now')").run();
    expect(ensureSetupCode(db, dir, logger)).toBeNull();
    expect(() => statSync(join(dir, 'setup-code.txt'))).toThrow();
  });
});
