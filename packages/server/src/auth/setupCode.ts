import { randomInt } from 'node:crypto';
import { chmodSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../db/db.js';
import type { Logger } from '../log.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1
export const SETUP_CODE_RE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export function generateSetupCode(): string {
  const pick = () => ALPHABET[randomInt(ALPHABET.length)];
  let s = '';
  for (let i = 0; i < 8; i++) s += pick();
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export function setupCodePath(dataDir: string): string {
  return join(dataDir, 'setup-code.txt');
}

/** Returns the code when setup is still pending; null once settings.auth exists. */
export function ensureSetupCode(db: Db, dataDir: string, log: Logger): string | null {
  const auth = db.prepare("SELECT value_json FROM settings WHERE key = 'auth'").get();
  if (auth) {
    const path = setupCodePath(dataDir);
    if (existsSync(path)) rmSync(path);
    return null;
  }
  const code = generateSetupCode();
  const path = setupCodePath(dataDir);
  writeFileSync(path, code + '\n', { mode: 0o600 });
  chmodSync(path, 0o600);
  log.info(`Quiet Heavens setup code: ${code}  (open http://<this-host>:3060 to finish setup)`);
  return code;
}

export function logSetupCodeLine(code: string): string {
  return `Quiet Heavens setup code: ${code}  (open http://<this-host>:3060 to finish setup)`;
}
