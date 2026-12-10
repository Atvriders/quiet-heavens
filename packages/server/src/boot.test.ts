import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureServerBuild } from './testing/buildOnce.js';

const serverDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const distMain = join(serverDir, 'dist', 'main.js');
void repoRoot;
const PORT = 3160;

function ensureBuilt(): void {
  ensureServerBuild();
}

async function waitForHealth(base: string, ms: number): Promise<number | null> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return res.status;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

describe('boot', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const c of cleanups) c();
    cleanups.length = 0;
  });

  it('boots under --disable-warning without an ExperimentalWarning', async () => {
    ensureBuilt();
    const dir = mkdtempSync(join(tmpdir(), 'qh-boot-'));
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', distMain], {
      env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    cleanups.push(() => {
      child.kill('SIGKILL');
      rmSync(dir, { recursive: true, force: true });
    });
    const status = await waitForHealth(`http://127.0.0.1:${PORT}`, 15000);
    expect(status).toBe(200);
    expect(stderr).not.toContain('ExperimentalWarning');
  }, 60000);

  it('exits 1 naming DATA_DIR when DATA_DIR is not writable', async () => {
    ensureBuilt();
    const dir = mkdtempSync(join(tmpdir(), 'qh-ro-'));
    chmodSync(dir, 0o500);
    cleanups.push(() => {
      chmodSync(dir, 0o700);
      rmSync(dir, { recursive: true, force: true });
    });
    const { spawnSync } = await import('node:child_process');
    const res = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', distMain], {
      env: { ...process.env, PORT: '3161', DATA_DIR: dir, NODE_ENV: 'production' },
      encoding: 'utf8',
      timeout: 15000,
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('DATA_DIR');
  }, 60000);
});
