import { readFileSync } from 'node:fs';
import type { APIRequestContext, BrowserContext } from '@playwright/test';

export const DATA_DIR = 'e2e/.tmp/run';
export const PASSPHRASE = 'correct horse battery';

/**
 * Signs in through the API (setup on a fresh data dir, otherwise login) and copies the
 * session cookie into the browser context. Keeps world specs independent of the setup UI.
 */
export async function apiSession(request: APIRequestContext, context: BrowserContext, baseURL: string): Promise<void> {
  const state = await (await request.get(`${baseURL}/api/setup/state`)).json() as { needsSetup: boolean };
  let res;
  if (state.needsSetup) {
    const code = readFileSync(`${DATA_DIR}/setup-code.txt`, 'utf8').trim();
    res = await request.post(`${baseURL}/api/setup`, {
      headers: { origin: baseURL },
      data: { setupCode: code, passphrase: PASSPHRASE, ai: { preset: 'eco' } },
    });
  } else {
    res = await request.post(`${baseURL}/api/auth/login`, {
      headers: { origin: baseURL },
      data: { passphrase: PASSPHRASE },
    });
  }
  if (res.status() !== 204) throw new Error(`session failed: ${res.status()} ${await res.text()}`);
  const cookies = (await request.storageState()).cookies;
  const session = cookies.find((c) => c.name === 'qh_session');
  if (!session) throw new Error('no session cookie');
  await context.addCookies([
    { name: 'qh_session', value: session.value, url: baseURL, httpOnly: true, sameSite: 'Lax' },
  ]);
}
