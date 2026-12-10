import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeTestApp, TEST_ORIGIN } from '../../testHelpers.js';

describe('setup', () => {
  it('rejects a wrong setup code with 403 bad_setup_code', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        headers: { origin: TEST_ORIGIN },
        payload: { setupCode: 'AAAA-BBBB', passphrase: 'correct horse battery', ai: { preset: 'eco' } },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().error).toBe('bad_setup_code');
    } finally {
      await t.close();
    }
  });

  it('rejects a passphrase shorter than 10 with 400 weak_passphrase', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        headers: { origin: TEST_ORIGIN },
        payload: { setupCode: t.code, passphrase: 'short', ai: { preset: 'eco' } },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('weak_passphrase');
    } finally {
      await t.close();
    }
  });

  it('accepts a valid setup with a session cookie, then consumes the code', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        headers: { origin: TEST_ORIGIN },
        payload: { setupCode: t.code, passphrase: 'correct horse battery', ai: { preset: 'eco' } },
      });
      expect(res.statusCode).toBe(204);
      const setCookie = String(res.headers['set-cookie']);
      expect(setCookie).toContain('qh_session=');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(existsSync(join(t.dir, 'setup-code.txt'))).toBe(false);

      const auth = t.db.prepare("SELECT value_json FROM settings WHERE key = 'auth'").get() as { value_json: string };
      const rec = JSON.parse(auth.value_json) as { record: string };
      expect(rec.record.startsWith('scrypt$')).toBe(true);
      expect(rec.record).not.toContain('correct horse battery');

      const state = await t.app.inject({ method: 'GET', url: '/api/setup/state' });
      expect(state.json()).toEqual({ needsSetup: false });
    } finally {
      await t.close();
    }
  });

  it('a second setup answers 409 already_setup', async () => {
    const t = await makeTestApp();
    try {
      const first = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        headers: { origin: TEST_ORIGIN },
        payload: { setupCode: t.code, passphrase: 'correct horse battery', ai: { preset: 'eco' } },
      });
      expect(first.statusCode).toBe(204);
      const second = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        headers: { origin: TEST_ORIGIN },
        payload: { setupCode: t.code, passphrase: 'another passphrase', ai: { preset: 'eco' } },
      });
      expect(second.statusCode).toBe(409);
      expect(second.json().error).toBe('already_setup');
    } finally {
      await t.close();
    }
  });

  it('setup with the eco preset stores eco routes and needs no key', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await (await import('../../testHelpers.js')).doSetup(t);
      const res = await t.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie } });
      const body = res.json() as { ai: { preset: string; routes: { smart: { provider: string } } }; keys: unknown };
      expect(body.ai.preset).toBe('eco');
      expect(body.ai.routes.smart.provider).toBe('eco');
    } finally {
      await t.close();
    }
  });
});
