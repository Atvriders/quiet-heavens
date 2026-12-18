import { defineConfig } from 'vitest/config';
import { alias } from './vitest.aliases';

export default defineConfig({
  resolve: { alias },
  test: {
    // Wall-clock suites (real sockets, HTTP apps, 3-day sims) under a loaded
    // parallel runner: a 5 s default produces flakes, not failures (S1, route
    // tests). Assertions are unchanged.
    testTimeout: 30_000,
    projects: [
      'packages/*',
      {
        extends: true,
        test: { name: 'scripts', include: ['scripts/**/*.test.ts'], environment: 'node' },
      },
    ],
  },
});
