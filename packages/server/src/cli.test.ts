import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureServerBuild } from './testing/buildOnce.js';
import { openDb } from './db/db.js';
import { migrate } from './db/migrate.js';

const serverDir = fileURLToPath(new URL('..', import.meta.url));

describe('cli', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const c of cleanups) c();
    cleanups.length = 0;
  });

  it('reset-access clears auth and sessions, prints a new code, keeps AI settings', async () => {
    ensureServerBuild();
    const dir = mkdtempSync(join(tmpdir(), 'qh-cli-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));

    const db = openDb(join(dir, 'quiet-heavens.db'));
    migrate(db);
    db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('auth', ?, 'now')").run(
      JSON.stringify({ record: 'scrypt$1$2$3$c2FsdA==$aGFzaA==' }),
    );
    db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('ai', ?, 'now')").run(
      JSON.stringify({ preset: 'eco' }),
    );
    db.prepare("INSERT INTO sessions (id, created_at, expires_at) VALUES ('s1', 'now', 'later')").run();
    db.close();

    const out = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', join(serverDir, 'dist', 'cli.js'), 'reset-access'], {
      env: { ...process.env, DATA_DIR: dir, NODE_ENV: 'production' },
      encoding: 'utf8',
    });
    expect(out).toMatch(/New setup code: [A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}/);
    const codeFile = readFileSync(join(dir, 'setup-code.txt'), 'utf8').trim();
    expect(out).toContain(codeFile);

    const db2 = openDb(join(dir, 'quiet-heavens.db'));
    cleanups.push(() => db2.close());
    expect(db2.prepare("SELECT value_json FROM settings WHERE key = 'auth'").get()).toBeUndefined();
    const sessions = db2.prepare('SELECT COUNT(*) AS n FROM sessions').get() as { n: number };
    expect(sessions.n).toBe(0);
    const ai = db2.prepare("SELECT value_json FROM settings WHERE key = 'ai'").get() as { value_json: string };
    expect(JSON.parse(ai.value_json).preset).toBe('eco');
  }, 60000);
});
