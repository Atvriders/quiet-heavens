import { defineConfig } from '@playwright/test';
import { rmSync } from 'node:fs';

// Fresh data directory for every e2e run: the setup code must be new each time.
// The config module is loaded in the runner AND in every worker; only the runner may wipe it,
// otherwise a worker would delete the setup code after the server has started.
if (process.env.TEST_WORKER_INDEX === undefined) rmSync('e2e/.tmp', { recursive: true, force: true });

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  // On GitHub a failed test stands on the page of the run, readable without a login, and ci.yml keeps the report.
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3160',
    trace: 'retain-on-failure',
  },
  // P9.7: the locked readability spec also calls apiSession; keep the one
  // pristine-setup test first so setup.spec.ts still exercises /setup.
  projects: [
    { name: 'setup', testMatch: /setup\.spec\.ts$/ },
    { name: 'features', testIgnore: /setup\.spec\.ts$/, dependencies: ['setup'] },
  ],
  webServer: {
    command: 'npm run build && node --disable-warning=ExperimentalWarning packages/server/dist/main.js',
    url: 'http://127.0.0.1:3160/api/health',
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: '3160',
      QH_TEST_DATA_DIR: 'e2e/.tmp/run',
    },
  },
});
