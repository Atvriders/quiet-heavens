import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { openDb, type Db } from '../db/db.js';
import { migrate } from '../db/migrate.js';
import { loadOrCreateSecretKey } from '../crypto/secretKey.js';

const rootPkg = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../package.json', import.meta.url)), 'utf8')) as {
  version: string;
};

describe('health', () => {
  let dir: string;
  let db: Db;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'qh-health-'));
    db = openDb(join(dir, 'x.db'));
    migrate(db);
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('GET /api/health answers with the contract fields', async () => {
    const app = createApp({ db, dataDir: dir, features: ['setup'], secretKey: loadOrCreateSecretKey(dir) });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.name).toBe('quiet-heavens');
    expect(body.version).toBe(rootPkg.version);
    expect(body.gitSha === 'unknown' || /^[0-9a-f]{40}$/.test(String(body.gitSha))).toBe(true);
    expect(body.features).toEqual(['setup']);
    expect(Number(body.uptimeS)).toBeGreaterThanOrEqual(0);
    await app.close();
  });
});
