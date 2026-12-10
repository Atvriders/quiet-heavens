import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../testHelpers.js';
import { SECURITY_HEADERS } from './security.js';

describe('security headers', () => {
  it('every response carries the three contract headers with exact values', async () => {
    const t = await makeTestApp();
    try {
      for (const url of ['/api/health', '/api/setup/state', '/api/does-not-exist']) {
        const res = await t.app.inject({ method: 'GET', url });
        expect(res.headers['content-security-policy']).toBe(SECURITY_HEADERS['content-security-policy']);
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['referrer-policy']).toBe('no-referrer');
      }
    } finally {
      await t.close();
    }
  });

  it('the CSP forbids framing and inline scripts', () => {
    expect(SECURITY_HEADERS['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(SECURITY_HEADERS['content-security-policy']).toContain("script-src 'self'");
    expect(SECURITY_HEADERS['content-security-policy']).not.toContain("script-src 'self' 'unsafe-inline'");
  });
});
