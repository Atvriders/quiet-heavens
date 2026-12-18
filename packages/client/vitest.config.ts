import { defineConfig } from 'vitest/config';
import { alias } from '../../vitest.aliases';

export default defineConfig({
  resolve: { alias },
  test: { testTimeout: 30_000, name: '@qh/client', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'], environment: 'node' },
});
