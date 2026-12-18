import { defineConfig } from 'vitest/config';
import { availableParallelism } from 'node:os';
import { alias } from './vitest.aliases';

export default defineConfig({
  resolve: { alias },
  test: {
    // Wall-clock suites (real sockets, HTTP apps, 3-day sims) under a loaded
    // parallel runner: a 5 s default produces flakes, not failures (S1, route
    // tests). Assertions are unchanged.
    testTimeout: 30_000,
    // Cap parallelism: the sim/era files are CPU-bound and a saturated runner
    // starves the worker/main RPC (onTaskUpdate timed out under 36 workers).
    maxWorkers: Math.max(2, Math.min(8, availableParallelism() - 2)),
    projects: [
      'packages/*',
      {
        extends: true,
        test: { name: 'scripts', include: ['scripts/**/*.test.ts'], environment: 'node' },
      },
    ],
  },
});
