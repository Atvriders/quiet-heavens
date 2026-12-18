import { randomBytes } from 'node:crypto';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

export function newWorldId(): string {
  const bytes = randomBytes(12);
  let id = 'w_';
  for (let i = 0; i < 12; i++) id += ID_ALPHABET[bytes[i]! % 32];
  return id;
}
