import { describe, expect, it } from 'vitest';
import { KIND_TIER, MIND_KINDS, tierFor } from './mind.js';

describe('mind kinds', () => {
  it('KIND_TIER has a key for every MIND_KINDS member', () => {
    for (const kind of MIND_KINDS) expect(KIND_TIER[kind], kind).toBeDefined();
    expect(Object.keys(KIND_TIER).sort()).toEqual([...MIND_KINDS].sort());
  });

  it('smart kinds are the ones that talk with the Creator or write history', () => {
    expect(KIND_TIER.REPLY).toBe('smart');
    expect(KIND_TIER.MURMUR_PLAN).toBe('smart');
    expect(KIND_TIER.COMPILE).toBe('smart');
    expect(KIND_TIER.CHRONICLE).toBe('smart');
    expect(KIND_TIER.BIOGRAPHY).toBe('bulk');
  });

  it('all-BACKGROUND fast work runs on the bulk tier', () => {
    expect(tierFor('PLAN', ['BACKGROUND', 'BACKGROUND'])).toBe('bulk');
    expect(tierFor('PLAN', ['FOCAL'])).toBe('fast');
    expect(tierFor('REPLY', ['BACKGROUND'])).toBe('smart');
    expect(tierFor('PLAN', [])).toBe('fast');
  });
});
