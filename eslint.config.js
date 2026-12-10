import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/** Determinism bans for the simulation package (C-RULES 1). */
const SIM_RESTRICTIONS = {
  'no-restricted-globals': [
    'error',
    { name: 'Date', message: 'packages/sim must not read the wall clock; use ticks.' },
    { name: 'performance', message: 'packages/sim must not read the clock; use ticks.' },
    { name: 'setTimeout', message: 'packages/sim must not use timers.' },
    { name: 'setInterval', message: 'packages/sim must not use timers.' },
    { name: 'setImmediate', message: 'packages/sim must not use timers.' },
    { name: 'queueMicrotask', message: 'packages/sim must not use scheduling.' },
    { name: 'crypto', message: 'packages/sim must not use crypto; use Rng streams.' },
  ],
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: 'packages/sim must use Rng streams, not Math.random.' },
    { object: 'Date', property: 'now', message: 'packages/sim must use ticks, not Date.now.' },
    { object: 'performance', property: 'now', message: 'packages/sim must use ticks, not performance.now.' },
    { object: 'process', property: 'hrtime', message: 'packages/sim must not read clocks.' },
  ],
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        { group: ['node:*'], message: 'packages/sim must not import node builtins.' },
        { group: ['fs', 'path', 'os', 'crypto', 'http', 'https', 'net', 'child_process', 'worker_threads'],
          message: 'packages/sim must not import node builtins.' },
      ],
    },
  ],
};

export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'e2e/.tmp/**',
      'coverage/**',
      'docs/**',
      'ci/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    rules: {
      'no-undef': 'off',
    },
  },
  {
    files: ['packages/sim/src/**/*.ts'],
    ignores: ['packages/sim/src/**/*.test.ts'],
    rules: SIM_RESTRICTIONS,
  },
];
