import { describe, expect, it } from 'vitest';
import {
  DISSOLVE_MS,
  MURMUR_INK,
  RIPPLE_MS,
  dissolveAlpha,
  dissolveRadius,
  rippleAlpha,
  rippleLifetimeMs,
  rippleRadius,
} from './murmur.js';

describe('P6.4 murmur rendering', () => {
  it('keeps the violet shadow and its brighter ripple distinct from the Herald', () => {
    expect(MURMUR_INK.shadow).toBe('#6b4fa3');
    expect(MURMUR_INK.rim).not.toBe(MURMUR_INK.shadow);
    for (const ink of Object.values(MURMUR_INK)) {
      const blue = parseInt(ink.slice(5, 7), 16);
      expect(blue).toBeGreaterThan(parseInt(ink.slice(1, 3), 16));
      expect(blue).toBeGreaterThan(parseInt(ink.slice(3, 5), 16));
    }
  });

  it('a perceived whisper ripples outward and fades to nothing', () => {
    expect(rippleAlpha(0)).toBeGreaterThan(rippleAlpha(RIPPLE_MS / 2));
    expect(rippleAlpha(RIPPLE_MS / 2)).toBeGreaterThan(rippleAlpha(RIPPLE_MS));
    expect(rippleAlpha(RIPPLE_MS)).toBe(0);
    expect(rippleRadius(RIPPLE_MS / 2)).toBeGreaterThan(rippleRadius(0));
    expect(rippleLifetimeMs(true)).toBe(RIPPLE_MS);
  });

  it('reduced motion keeps the ripple and the dissolve still and brief', () => {
    expect(rippleAlpha(100, true)).toBe(rippleAlpha(1000, true));
    expect(rippleAlpha(1500, true)).toBeGreaterThan(0);
    expect(rippleAlpha(RIPPLE_MS, true)).toBe(0);
    expect(rippleRadius(100, true)).toBe(rippleRadius(1000, true));
    expect(dissolveAlpha(100, true)).toBe(dissolveAlpha(800, true));
    expect(dissolveAlpha(DISSOLVE_MS, true)).toBe(0);
  });

  it('a dissolved whisper fades without rippling', () => {
    expect(dissolveAlpha(0)).toBeGreaterThan(dissolveAlpha(DISSOLVE_MS * 0.5));
    expect(dissolveAlpha(DISSOLVE_MS)).toBe(0);
    expect(dissolveRadius(DISSOLVE_MS * 0.5)).toBeLessThan(dissolveRadius(0));
    expect(rippleLifetimeMs(false)).toBe(DISSOLVE_MS);
  });
});
