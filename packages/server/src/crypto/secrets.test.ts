import { describe, expect, it } from 'vitest';
import { decryptSecret, deriveKey, encryptSecret } from './secrets.js';

const key = deriveKey(Buffer.alloc(32, 3), 'secrets');

describe('secrets', () => {
  it('round-trips a key', () => {
    const rec = encryptSecret(key, 'sk-test-abcdef1234');
    expect(decryptSecret(key, rec)).toBe('sk-test-abcdef1234');
  });

  it('does not store the plaintext in the ciphertext', () => {
    const rec = encryptSecret(key, 'sk-test-abcdef1234');
    expect(rec.ciphertext.toString('utf8')).not.toContain('abcdef1234');
  });

  it('flipping one ciphertext byte makes decrypt throw', () => {
    const rec = encryptSecret(key, 'sk-test-abcdef1234');
    const flipped = Buffer.from(rec.ciphertext);
    flipped[0] = flipped[0]! ^ 0xff;
    expect(() => decryptSecret(key, { ...rec, ciphertext: flipped })).toThrow();
  });

  it('and flipping the tag throws too', () => {
    const rec = encryptSecret(key, 'x');
    const tag = Buffer.from(rec.tag);
    tag[0] = tag[0]! ^ 0x01;
    expect(() => decryptSecret(key, { ...rec, tag })).toThrow();
  });

  it('two encryptions of the same text differ (fresh IV)', () => {
    const a = encryptSecret(key, 'same');
    const b = encryptSecret(key, 'same');
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
  });
});
