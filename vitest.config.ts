import { defineConfig } from 'vitest/config';
import { alias } from './vitest.aliases';

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      'packages/*',
      {
        extends: true,
        test: { name: 'scripts', include: ['scripts/**/*.test.ts'], environment: 'node' },
      },
    ],
  },
});
