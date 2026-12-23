import { expect, test } from '@playwright/test';
import { apiSession } from './helpers/setup';
import { enableEco } from './helpers/grove';

// The setup project's last step checks the provider form. Restore local minds
// before any world in the full browser suite can advance its clock.
test('start gameplay tests with local Eco minds', async ({ request, context }) => {
  const base = 'http://127.0.0.1:3160';
  await apiSession(request, context, base);
  await enableEco(request);
  expect((await (await request.get(base + '/api/settings')).json()).ai.preset).toBe('eco');
});
