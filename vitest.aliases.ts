import { fileURLToPath } from 'node:url';

/** Shared vitest aliases: tests run against package sources, never dist.
 *  Order matters: the more specific `@qh/sim/testing` must come before `@qh/sim`. */
export const alias = {
  '@qh/sim/testing': fileURLToPath(new URL('./packages/sim/src/testing.ts', import.meta.url)),
  '@qh/contracts': fileURLToPath(new URL('./packages/contracts/src/index.ts', import.meta.url)),
  '@qh/sim': fileURLToPath(new URL('./packages/sim/src/index.ts', import.meta.url)),
  '@qh/mind': fileURLToPath(new URL('./packages/mind/src/index.ts', import.meta.url)),
  '@qh/server': fileURLToPath(new URL('./packages/server/src/index.ts', import.meta.url)),
  '@qh/client': fileURLToPath(new URL('./packages/client/src/index.ts', import.meta.url)),
};
