import { PRESETS } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../../testHelpers.js';

const KEY = 'test-key-abcdef1234';

describe('settings', () => {
  it('stores a provider key write-only and returns only hasKey/keyLast4', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const put = await t.app.inject({
        method: 'PUT',
        url: '/api/settings',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { ai: { preset: 'deepseek', key: { provider: 'deepseek', apiKey: KEY } } },
      });
      expect(put.statusCode).toBe(200);
      const get = await t.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie } });
      const body = get.json() as { keys: { deepseek: { hasKey: boolean; keyLast4: string | null } } };
      expect(body.keys.deepseek).toEqual({ hasKey: true, keyLast4: '1234' });

      // Deep scan: neither the raw key nor the field name appears anywhere in the response.
      expect(get.body).not.toContain(KEY);
      expect(get.body).not.toContain('apiKey');
      expect(put.body).not.toContain(KEY);
      expect(put.body).not.toContain('apiKey');

      // The stored ciphertext does not contain the plaintext bytes.
      const row = t.db.prepare("SELECT ciphertext FROM secrets WHERE name = 'deepseek'").get() as {
        ciphertext: Uint8Array;
      };
      expect(Buffer.from(row.ciphertext).toString('utf8')).not.toContain('abcdef1234');

      // No log line contains the key.
      expect(t.logLines.join('\n')).not.toContain(KEY);
    } finally {
      await t.close();
    }
  });

  it('a preset sets its routes', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const put = await t.app.inject({
        method: 'PUT',
        url: '/api/settings',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { ai: { preset: 'balanced' } },
      });
      expect(put.statusCode).toBe(200);
      const body = put.json() as { ai: { routes: unknown; preset: string } };
      expect(body.ai.preset).toBe('balanced');
      expect(body.ai.routes).toEqual(PRESETS.balanced);
    } finally {
      await t.close();
    }
  });

  it('a custom preset keeps the supplied routes', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const routes = {
        smart: { provider: 'anthropic' as const, model: 'claude-opus-5-5' },
        fast: { provider: 'deepseek' as const, model: 'deepseek-flash' },
        bulk: { provider: 'eco' as const, model: '' },
      };
      const put = await t.app.inject({
        method: 'PUT',
        url: '/api/settings',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { ai: { preset: 'custom', routes } },
      });
      const body = put.json() as { ai: { routes: unknown } };
      expect(body.ai.routes).toEqual(routes);
    } finally {
      await t.close();
    }
  });

  it('test-provider answers eco without calling anything', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/settings/test-provider',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { tier: 'fast' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true, model: 'eco', latencyMs: 0 });
    } finally {
      await t.close();
    }
  });

  it('test-provider for a paid tier answers 501 until P3', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      await t.app.inject({
        method: 'PUT',
        url: '/api/settings',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { ai: { preset: 'balanced' } },
      });
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/settings/test-provider',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { tier: 'fast' },
      });
      expect(res.statusCode).toBe(501);
      expect(res.json().error).toBe('not_implemented_until_P3');
    } finally {
      await t.close();
    }
  });

  it('settings require a session', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({ method: 'GET', url: '/api/settings' });
      expect(res.statusCode).toBe(401);
    } finally {
      await t.close();
    }
  });
});
