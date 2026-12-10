import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = fileURLToPath(new URL('../..', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));

const lockDir = join(tmpdir(), 'qh-server-build-lock');

/**
 * Some server tests must run the built server. `npm test` runs before `npm run build` in CI,
 * and test files run in parallel, so the build is done once behind a lock file.
 */
export function ensureServerBuild(timeoutMs = 180_000): void {
  const ready = () =>
    existsSync(join(serverDir, 'dist', 'main.js')) && existsSync(join(serverDir, 'dist', 'db', 'migrations', '001_init.sql'));
  if (ready()) return;
  const started = Date.now();
  let owns = false;
  while (!owns) {
    try {
      mkdirSync(lockDir);
      owns = true;
    } catch {
      if (ready()) return;
      if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for another test to build the server');
      execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},250)']);
    }
  }
  try {
    if (!ready()) {
      execFileSync('npm', ['run', 'build', '-w', '@qh/contracts', '-w', '@qh/sim', '-w', '@qh/mind', '-w', '@qh/server'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}
