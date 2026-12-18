import { describe, expect, it } from 'vitest';
import { MAX_TYPING_DELAY_MS, MIN_TYPING_DELAY_MS, replyTypingDelayMs } from './typingDelay.js';

describe('C-ECO reply typing delay', () => {
  it('is bounded to 1.2–4 s and scales with reply length', () => {
    expect(replyTypingDelayMs('')).toBe(MIN_TYPING_DELAY_MS);
    expect(replyTypingDelayMs('short')).toBe(MIN_TYPING_DELAY_MS);
    const medium = replyTypingDelayMs('x'.repeat(60));
    const long = replyTypingDelayMs('x'.repeat(110));
    expect(medium).toBeGreaterThan(MIN_TYPING_DELAY_MS);
    expect(long).toBeGreaterThan(medium);
    expect(long).toBeLessThanOrEqual(MAX_TYPING_DELAY_MS);
    expect(replyTypingDelayMs('x'.repeat(400))).toBe(MAX_TYPING_DELAY_MS);
  });
});
