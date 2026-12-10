import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SECRET_KEY_BYTES = 32;

/** Reads DATA_DIR/secret.key, creating it (32 random bytes, mode 0600) when absent. */
export function loadOrCreateSecretKey(dataDir: string): Buffer {
  mkdirSync(dataDir, { recursive: true });
  const path = join(dataDir, 'secret.key');
  if (existsSync(path)) {
    const buf = readFileSync(path);
    if (buf.length !== SECRET_KEY_BYTES) throw new Error(`secret.key has ${buf.length} bytes, expected ${SECRET_KEY_BYTES}`);
    return buf;
  }
  const key = randomBytes(SECRET_KEY_BYTES);
  writeFileSync(path, key, { mode: 0o600, flag: 'wx' });
  chmodSync(path, 0o600);
  return key;
}
