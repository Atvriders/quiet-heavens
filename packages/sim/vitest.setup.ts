import { setTimeout as delay } from 'node:timers/promises';
import { beforeEach } from 'vitest';

// Long synchronous simulations can occupy the worker for more than Vitest's
// 60-second reporting timeout. Let it receive pending progress acknowledgements
// before entering the next simulation, including the first one in a suite.
beforeEach(async () => {
  await delay(10);
});
