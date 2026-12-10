import { describe, expect, it } from 'vitest';
import { Rng, type RngState } from './rng.js';

describe('rng', () => {
  it('matches the locked C-RNG fixture for seed 1 / worldgen', () => {
    const r = Rng.fromSeed(1, 'worldgen');
    expect(r.next()).toBe(0.9294049604795873);
    expect(r.next()).toBe(0.867577503900975);
    expect(r.next()).toBe(0.3116426835767925);
  });

  it('the same seed and stream give an identical sequence of 1,000 values', () => {
    const a = Rng.fromSeed(42, 'weather');
    const b = Rng.fromSeed(42, 'weather');
    const av = Array.from({ length: 1000 }, () => a.next());
    const bv = Array.from({ length: 1000 }, () => b.next());
    expect(av).toEqual(bv);
  });

  it('a different stream differs within 3 values', () => {
    const a = Rng.fromSeed(42, 'weather');
    const b = Rng.fromSeed(42, 'ecology');
    let differs = false;
    for (let i = 0; i < 3; i++) {
      if (a.next() !== b.next()) differs = true;
    }
    expect(differs).toBe(true);
  });

  it('int(3,5) stays in [3,5] over 10,000 draws and hits all three values', () => {
    const r = Rng.fromSeed(7, 'misc');
    const hits = new Set<number>();
    for (let i = 0; i < 10000; i++) {
      const v = r.int(3, 5);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(5);
      hits.add(v);
    }
    expect([...hits].sort()).toEqual([3, 4, 5]);
  });

  it('state round-trip continues identically for 100 values', () => {
    const a = Rng.fromSeed(9, 'humans');
    for (let i = 0; i < 17; i++) a.next();
    const b = new Rng([...a.s] as RngState);
    const av = Array.from({ length: 100 }, () => a.next());
    const bv = Array.from({ length: 100 }, () => b.next());
    expect(av).toEqual(bv);
  });

  it('pick([]) throws', () => {
    const r = Rng.fromSeed(1, 'misc');
    expect(() => r.pick([])).toThrow();
  });

  it('no value is ever 1 or outside [0,1)', () => {
    const r = Rng.fromSeed(3, 'misc');
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
