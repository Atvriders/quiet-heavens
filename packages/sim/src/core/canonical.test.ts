import { describe, expect, it } from 'vitest';
import { canonicalStringify, fnv1a64Hex } from './canonical.js';

describe('canonical json and hash', () => {
  it('sorts object keys recursively', () => {
    expect(canonicalStringify({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });

  it('keeps array order', () => {
    expect(canonicalStringify([3, 1, 2])).toBe('[3,1,2]');
  });

  it('hashes identically for equal structures in a different key order', () => {
    expect(fnv1a64Hex(canonicalStringify({ x: 1, y: 2 }))).toBe(fnv1a64Hex(canonicalStringify({ y: 2, x: 1 })));
  });

  it('hashes differently for different values', () => {
    expect(fnv1a64Hex(canonicalStringify({ x: 1 }))).not.toBe(fnv1a64Hex(canonicalStringify({ x: 2 })));
  });

  it('produces 16 hex chars', () => {
    expect(fnv1a64Hex('quiet heavens')).toMatch(/^[0-9a-f]{16}$/);
  });
});
