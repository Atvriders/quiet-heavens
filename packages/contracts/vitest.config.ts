import { defineConfig } from 'vitest/config';
import { alias } from '../../vitest.aliases';

export default defineConfig({
  resolve: { alias },
  test: { name: '@qh/contracts', include: ['src/**/*.test.ts'], environment: 'node' },
});
