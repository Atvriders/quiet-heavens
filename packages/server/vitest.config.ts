import { defineConfig } from 'vitest/config';
import { alias } from '../../vitest.aliases';

export default defineConfig({
  resolve: { alias },
  test: { name: '@qh/server', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'], environment: 'node' },
});
