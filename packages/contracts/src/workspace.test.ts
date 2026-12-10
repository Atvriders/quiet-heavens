import { describe, expect, it } from 'vitest';

describe('workspace', () => {
  it('every @qh package resolves through the vitest alias', async () => {
    await expect(import('@qh/contracts')).resolves.toBeDefined();
    await expect(import('@qh/sim')).resolves.toBeDefined();
    await expect(import('@qh/sim/testing')).resolves.toBeDefined();
    await expect(import('@qh/mind')).resolves.toBeDefined();
    await expect(import('@qh/server')).resolves.toBeDefined();
    await expect(import('@qh/client')).resolves.toBeDefined();
  });
});
