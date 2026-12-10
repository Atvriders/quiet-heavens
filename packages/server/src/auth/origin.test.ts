import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';

describe('origin', () => {
  it('a state-changing request without Origin is refused', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        payload: { setupCode: t.code, passphrase: 'correct horse battery', ai: { preset: 'eco' } },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().error).toBe('bad_origin');
    } finally {
      await t.close();
    }
  });

  it('a foreign Origin is refused', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        headers: { origin: 'http://evil.test' },
        payload: { setupCode: t.code, passphrase: 'correct horse battery', ai: { preset: 'eco' } },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().error).toBe('bad_origin');
    } finally {
      await t.close();
    }
  });

  it('an Origin matching the Host passes', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/setup',
        headers: { origin: TEST_ORIGIN },
        payload: { setupCode: t.code, passphrase: 'correct horse battery', ai: { preset: 'eco' } },
      });
      expect(res.statusCode).toBe(204);
    } finally {
      await t.close();
    }
  });

  it('an entry in allowedOrigins is honoured', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      await t.app.inject({
        method: 'PUT',
        url: '/api/settings',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { network: { allowedOrigins: ['https://heavens.example'] } },
      });
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: 'https://heavens.example' },
        payload: { passphrase: 'wrong but allowed' },
      });
      expect(res.statusCode).not.toBe(403);
      expect(res.statusCode).toBe(401);
    } finally {
      await t.close();
    }
  });

  it('safe methods need no Origin', async () => {
    const t = await makeTestApp();
    try {
      const res = await t.app.inject({ method: 'GET', url: '/api/setup/state' });
      expect(res.statusCode).toBe(200);
    } finally {
      await t.close();
    }
  });
});
