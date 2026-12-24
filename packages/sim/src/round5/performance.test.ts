import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../../../', import.meta.url));

// Run the actual benchmark with production JS. Vitest instruments modules, and
// a fresh checkout runs these tests before npm run build creates dist.
it('C-PERF row 2: a 300-person village keeps the v1.3.0 throughput floor', async () => {
  const parent = join(root, '.tmp');
  await mkdir(parent, { recursive: true });
  const cwd = await mkdtemp(join(parent, 'performance-'));
  const copy = (file: string, to = file) => cp(join(root, file), join(cwd, to), { recursive: true });
  try {
    await copy('tsconfig.base.json');
    const bench = 'scripts/dev/bench-sim.mjs';
    await copy(bench);
    for (const pkg of ['contracts', 'sim']) {
      const path = 'packages/' + pkg;
      for (const file of ['src', 'package.json', 'tsconfig.json', 'tsconfig.build.json'])
        await copy(path + '/' + file);
      await run(
        process.execPath,
        [join(root, 'node_modules/typescript/bin/tsc'), '-p', path + '/tsconfig.build.json', '--noCheck'],
        { cwd },
      );
    }
    const local = join(cwd, 'node_modules/@qh/contracts');
    await copy('packages/contracts/package.json', 'node_modules/@qh/contracts/package.json');
    await cp(join(cwd, 'packages/contracts/dist'), join(local, 'dist'), { recursive: true });
    // Row 1 also allows half throughput on the shared GitHub runners.
    const floor = process.env.GITHUB_ACTIONS ? 146 : 292;
    const { stdout } = await run(
      process.execPath,
      [bench, '--humans', '300', '--trials', '3', '--target', String(floor)],
      { cwd },
    );
    const median = stdout.split('\n').find((line) => line.includes('median of 3'));
    console.log(median);
    expect(median).toContain('300 humans');
    expect(Number(median?.match(/-> (\d+) ticks/)?.[1])).toBeGreaterThanOrEqual(floor);
  } finally {
    await rm(cwd, { recursive: true });
  }
}, 90000);
