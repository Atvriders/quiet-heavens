import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import type { ProviderAdapter } from '@qh/mind';
import { createSession, getSession, SESSION_TTL_MS } from '../src/auth/sessions.js';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../src/testHelpers.js';
import { redact } from '../src/log.js';

const PLANTED = 'sk-planted-security-key-0123456789abcdef';
const PLAIN_PLANTED = 'planted-secret-without-a-known-prefix-1234';

function routeList(): Array<{ method: string; path: string }> {
  const dir = join(__dirname, '..', 'src', 'http', 'routes');
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  const out: Array<{ method: string; path: string }> = [];
  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8');
    for (const m of text.matchAll(/app\.(get|post|put|delete)(?:<[^(]*>)?\(\s*'([^']+)'/g)) {
      out.push({ method: m[1]!.toUpperCase(), path: m[2]! });
    }
  }
  return out;
}

function materialize(path: string): string {
  return path
    .replace(/:id\b/g, 'w_unknown00000')
    .replace(/:hid\b/g, '999999')
    .replace(/:tid\b/g, '999999')
    .replace(/:pid\b/g, '999999')
    .replace(/:kind\b/g, 'node')
    .replace(/:oid\b/g, '999999');
}

function expectUpgradeRefused(url: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    let settled = false;
    ws.on('unexpected-response', (_req, res) => {
      settled = true;
      resolve(res.statusCode ?? 0);
      res.destroy();
    });
    ws.on('open', () => {
      if (!settled) reject(new Error('upgrade unexpectedly succeeded'));
      ws.close();
    });
    ws.on('error', (err: NodeJS.ErrnoException) => {
      if (!settled && err.message.includes('Unexpected server response')) {
        settled = true;
        const m = /Unexpected server response: (\d+)/.exec(err.message);
        resolve(Number(m?.[1] ?? 0));
      } else if (!settled) {
        reject(err);
      }
    });
  });
}

describe('P8.1 security hardening', () => {
  it('redacts provider keys from a thrown error response and from the log', async () => {
    const adapters = () => {
      const boom: ProviderAdapter = {
        id: 'deepseek',
        async complete() {
          throw new Error(`provider exploded with key ${PLANTED} / ${PLAIN_PLANTED}`);
        },
      };
      const status = {
        smart: { provider: 'deepseek' as const, model: 'deepseek-chat', status: 'ok' as const },
        fast: { provider: 'deepseek' as const, model: 'deepseek-chat', status: 'ok' as const },
        bulk: { provider: 'deepseek' as const, model: 'deepseek-chat', status: 'ok' as const },
      };
      return { byTier: { smart: boom, fast: boom, bulk: boom }, status };
    };
    const t = await makeTestApp({ adapters });
    try {
      const cookie = await doSetup(t);
      // Plant both a key-shaped secret and a plain key in the store.
      t.app.qhStore.setKey('deepseek', PLANTED);
      t.app.qhStore.setKey('openai-compatible', PLAIN_PLANTED);
      await t.app.inject({
        method: 'PUT',
        url: '/api/settings',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { ai: { preset: 'deepseek' } },
      });
      // The provider error path returns the scrubbed message.
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/settings/test-provider',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { tier: 'fast' },
      });
      expect(res.statusCode).toBe(502);
      expect(res.body).not.toContain(PLANTED);
      expect(res.body).not.toContain(PLAIN_PLANTED);
      expect(res.body).toContain('[redacted]');

      // A thrown error that reaches the Fastify error handler is scrubbed too.
      t.mind.testProvider = async () => {
        throw new Error(`unexpected crash with ${PLANTED} and ${PLAIN_PLANTED}`);
      };
      const boom = await t.app.inject({
        method: 'POST',
        url: '/api/settings/test-provider',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { tier: 'fast' },
      });
      expect(boom.statusCode).toBe(500);
      expect(boom.body).not.toContain(PLANTED);
      expect(boom.body).not.toContain(PLAIN_PLANTED);
      expect(t.logLines.join('\n')).not.toContain(PLANTED);
      expect(t.logLines.join('\n')).not.toContain(PLAIN_PLANTED);
    } finally {
      await t.close();
    }
  });

  it('every registered route error path returns and logs no planted key', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      t.app.qhStore.setKey('deepseek', PLANTED);
      // Force failures in the registry to exercise the global error path.
      const realGet = t.worlds.get.bind(t.worlds);
      t.worlds.get = (id: string) => {
        if (id === 'w_boom00000000') throw new Error(`registry failure with ${PLANTED}`);
        return realGet(id);
      };
      const routes = routeList();
      expect(routes.length).toBeGreaterThan(35);
      for (const route of routes) {
        const headers: Record<string, string> = { origin: TEST_ORIGIN, cookie };
        const method = route.method;
        const res = await t.app.inject({
          method: method as 'GET' | 'POST' | 'PUT' | 'DELETE',
          url: materialize(route.path),
          headers,
          ...(method === 'GET' ? {} : { payload: { text: PLANTED, key: PLANTED, config: {} } }),
        });
        expect(res.body, `${route.method} ${route.path}`).not.toContain(PLANTED);
      }
      // The route sweep calls POST /api/auth/logout; sign in again for the
      // injected-failure request.
      const login = await t.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: TEST_ORIGIN },
        payload: { passphrase: 'correct horse battery' },
      });
      const freshCookie = login.cookies.find((c) => c.name === 'qh_session');
      expect(freshCookie).toBeDefined();
      const cookie2 = `qh_session=${freshCookie!.value}`;
      // And a route whose dependency throws planted key text.
      const thrown = await t.app.inject({
        method: 'GET',
        url: '/api/worlds/w_boom00000000',
        headers: { cookie: cookie2 },
      });
      expect(thrown.statusCode).toBe(500);
      expect(thrown.body).not.toContain(PLANTED);
      expect(t.logLines.join('\n')).not.toContain(PLANTED);
    } finally {
      await t.close();
    }
  }, 60_000);

  it('refuses a WebSocket upgrade without an Origin (and without a session)', async () => {
    const t = await makeTestApp();
    await t.app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { config: { seed: 1, size: 'S' } },
      });
      expect(created.statusCode).toBe(201);
      const worldId = created.json().id as string;
      const address = t.app.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const url = `ws://127.0.0.1:${port}/ws?world=${worldId}`;
      // no Origin header -> HTTP 403 before upgrade
      expect(await expectUpgradeRefused(url, { cookie })).toBe(403);
      // cross-origin -> HTTP 403 before upgrade
      expect(await expectUpgradeRefused(url, { cookie, origin: 'http://evil.example' })).toBe(403);
      // valid origin but no session cookie -> HTTP 401 before upgrade
      expect(await expectUpgradeRefused(url, { origin: `http://127.0.0.1:${port}` })).toBe(401);
    } finally {
      await t.close();
    }
  });

  it('rejects a session older than 30 days on a fake clock', async () => {
    const start = 1_700_000_000_000;
    let now = start;
    const t = await makeTestApp({ now: () => now });
    try {
      const cookie = await doSetup(t);
      const live = await t.app.inject({
        method: 'GET',
        url: '/api/settings',
        headers: { cookie },
      });
      expect(live.statusCode).toBe(200);
      now += SESSION_TTL_MS + 1;
      const expired = await t.app.inject({
        method: 'GET',
        url: '/api/settings',
        headers: { cookie },
      });
      expect(expired.statusCode).toBe(401);
      const count = t.db.prepare('SELECT COUNT(*) AS n FROM sessions').get() as { n: number };
      expect(count.n).toBe(0);

      // Even a tampered expires_at cannot extend a session past 30 days from
      // its creation timestamp.
      const fresh = createSession(t.db, now);
      t.db
        .prepare('UPDATE sessions SET created_at = ?, expires_at = ? WHERE id = ?')
        .run(new Date(now - SESSION_TTL_MS - 1).toISOString(), new Date(now + SESSION_TTL_MS).toISOString(), fresh.session.id);
      expect(getSession(t.db, fresh.cookieValue, now)).toBeNull();
    } finally {
      await t.close();
    }
  });

  it('redact() covers all provider key shapes', () => {
    expect(redact(`x ${PLANTED} y`)).not.toContain(PLANTED);
    const githubToken = ['ghp', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('_');
    expect(redact(`token ${githubToken}`)).not.toContain(githubToken);
  });
});
