import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

export interface SecretRecord {
  iv: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
}

/** HKDF-SHA256(secret, salt='qh', info) → 32-byte key. */
export function deriveKey(secret: Buffer, info: 'secrets' | 'cookie'): Buffer {
  const out = hkdfSync('sha256', secret, Buffer.from('qh'), Buffer.from(info), 32);
  return Buffer.from(out);
}

export function encryptSecret(key: Buffer, text: string): SecretRecord {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { iv, tag, ciphertext };
}

export function decryptSecret(key: Buffer, rec: SecretRecord): string {
  const decipher = createDecipheriv('aes-256-gcm', key, rec.iv);
  decipher.setAuthTag(rec.tag);
  return Buffer.concat([decipher.update(rec.ciphertext), decipher.final()]).toString('utf8');
}
