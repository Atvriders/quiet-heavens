import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const SCRYPT = { N: 2 ** 15, r: 8, p: 1, keyLen: 32, maxmem: 64 * 1024 * 1024 } as const;
export const MIN_PASSPHRASE_LENGTH = 10;

export interface ScryptRecord {
  algo: 'scrypt';
  N: number;
  r: number;
  p: number;
  salt: string; // base64
  hash: string; // base64
}

export function hashPassphrase(passphrase: string): ScryptRecord {
  const salt = randomBytes(16);
  const hash = scryptSync(passphrase, salt, SCRYPT.keyLen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT.maxmem,
  });
  return {
    algo: 'scrypt',
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    salt: salt.toString('base64'),
    hash: hash.toString('base64'),
  };
}

export function verifyPassphrase(passphrase: string, rec: ScryptRecord): boolean {
  const salt = Buffer.from(rec.salt, 'base64');
  const expected = Buffer.from(rec.hash, 'base64');
  const actual = scryptSync(passphrase, salt, expected.length, {
    N: rec.N,
    r: rec.r,
    p: rec.p,
    maxmem: SCRYPT.maxmem,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Serialized form stored in settings.auth: `scrypt$N$r$p$salt$hash`. */
export function serializeRecord(rec: ScryptRecord): string {
  return `scrypt$${rec.N}$${rec.r}$${rec.p}$${rec.salt}$${rec.hash}`;
}

export function parseRecord(text: string): ScryptRecord {
  const parts = text.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') throw new Error('bad auth record');
  return {
    algo: 'scrypt',
    N: Number(parts[1]),
    r: Number(parts[2]),
    p: Number(parts[3]),
    salt: parts[4]!,
    hash: parts[5]!,
  };
}
