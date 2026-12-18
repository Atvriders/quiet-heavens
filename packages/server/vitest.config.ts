import { defineConfig } from 'vitest/config';
import { alias } from '../../vitest.aliases';

export default defineConfig({
  resolve: { alias },
  test: { testTimeout: 30_000, name: '@qh/server', include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'test/**/*.test.ts'], environment: 'node' },
});
