import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../../testHelpers.js';

describe('login', () => {
  it('wrong passphrase → 401', async () => {
    const t = await makeTestApp();
    try {
      await doSetup(t);
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: TEST_ORIGIN },
        payload: { passphrase: 'wrong passphrase' },
      });
      expect(res.statusCode).toBe(401);
    } finally {
      await t.close();
    }
  });

  it('five wrong attempts then a sixth within 10 minutes → 429 (injectable clock)', async () => {
    let nowMs = 1_000_000;
    const t = await makeTestApp({ now: () => nowMs });
    try {
      await doSetup(t);
      for (let i = 0; i < 5; i++) {
        const res = await t.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          headers: { origin: TEST_ORIGIN },
          payload: { passphrase: `wrong-${i}` },
        });
        expect(res.statusCode).toBe(401);
        nowMs += 1000;
      }
      const sixth = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: TEST_ORIGIN },
        payload: { passphrase: 'correct horse battery' },
      });
      expect(sixth.statusCode).toBe(429);
      // after the window passes, the right passphrase works again
      nowMs += 11 * 60 * 1000;
      const later = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: TEST_ORIGIN },
        payload: { passphrase: 'correct horse battery' },
      });
      expect(later.statusCode).toBe(204);
    } finally {
      await t.close();
    }
  });

  it('logout stops the cookie from working', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const before = await t.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie } });
      expect(before.statusCode).toBe(200);
      const out = await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie, origin: TEST_ORIGIN } });
      expect(out.statusCode).toBe(204);
      const after = await t.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie } });
      expect(after.statusCode).toBe(401);
    } finally {
      await t.close();
    }
  });

  it('a good login yields a fresh working cookie', async () => {
    const t = await makeTestApp();
    try {
      await doSetup(t);
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: TEST_ORIGIN },
        payload: { passphrase: 'correct horse battery' },
      });
      expect(res.statusCode).toBe(204);
      const cookie = `qh_session=${res.cookies.find((c) => c.name === 'qh_session')!.value}`;
      const settings = await t.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie } });
      expect(settings.statusCode).toBe(200);
    } finally {
      await t.close();
    }
  });
});
