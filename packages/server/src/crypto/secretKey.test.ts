import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadOrCreateSecretKey } from './secretKey.js';
import { deriveKey } from './secrets.js';

describe('secret key', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
    dirs.length = 0;
  });

  it('a fresh directory gets a 32-byte file with mode 0600', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qh-key-'));
    dirs.push(dir);
    const key = loadOrCreateSecretKey(dir);
    expect(key.length).toBe(32);
    const st = statSync(join(dir, 'secret.key'));
    expect(st.mode & 0o777).toBe(0o600);
  });

  it('a second call returns equal bytes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qh-key-'));
    dirs.push(dir);
    const a = loadOrCreateSecretKey(dir);
    const b = loadOrCreateSecretKey(dir);
    expect(b.equals(a)).toBe(true);
    expect(readFileSync(join(dir, 'secret.key')).equals(a)).toBe(true);
  });

  it('deriveKey returns 32-byte keys that differ per info', () => {
    const secret = Buffer.alloc(32, 7);
    const a = deriveKey(secret, 'secrets');
    const b = deriveKey(secret, 'cookie');
    expect(a.length).toBe(32);
    expect(b.length).toBe(32);
    expect(a.equals(b)).toBe(false);
  });
});
