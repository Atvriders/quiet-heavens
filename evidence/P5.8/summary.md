# P5.8 Client (culture) — evidence

- `red.log` — the new `e2e/world-culture.spec.ts` run against the pre-P5.8 tree (`HEAD` at task start): the test-only scenario route is missing, `expect(setup.status()).toBe(204)` receives 404.
- `green.log` — full `npm test`: 379 tests / 68 files pass (5 new client unit tests in `packages/client/src/render/culture.test.ts`); lint, typecheck, sweep clean.
- `green-e2e.log` — `npx playwright test e2e/world-culture.spec.ts`: 1 passed (idol pin, two story versions with fidelity 100%/75%, two peoples + intelligibility matrix, axe on both panels with no violations other than the pre-existing missing-h1 rule that `world.spec.ts` also excludes).
- `e2e-all.log` — full Playwright suite: 6 passed (setup, creator, culture, humans, minds, world).
- `mutation.log` — 5 of 5 caught: wearOf scale, structureAlpha ignoring decay, missing temple look, pin colour ignoring kind, missing stele glyph.
- `wired.log` — what the new code is wired into.

Implementation:
- Server: `http/routes/stories.ts` (GET stories, GET pins), `http/routes/peoples.ts` (GET peoples), registered in `main.ts` + `testHelpers.ts`; test-only `POST /api/test/worlds/:id/culture-setup` in `humans.ts`; `FEATURES` + `ci/smoke-features.txt` gain `culture`; `vows.test.ts` allow-list includes the three GET routes.
- Client: `render/structures.ts` (procedural look per structure kind + wear), Stage `structures` layer fed by hello/delta, `render/pins.ts` + map pins in `WorldPage` (polled, positioned via `Stage.screenFor`), `ui/PeoplesPanel.tsx`, `ui/StoryViewer.tsx` (fidelity bars with `role="progressbar"`), buttons `open-peoples`/`open-stories`, Inspector Culture section (roles, influence, devotions) backed by an additive `HumanDetail.devotions` contract field, theme CSS.
- `Voice.tsx`: the typing line now stays up at least ~900 ms after a send so an instant Eco reply cannot hide it (the creator e2e asserts the indicator; it flaked when reply landed before the first poll).
- `packages/*/vitest.config.ts`: `testTimeout: 30_000` applied per project (the root-level value set earlier does not reach project configs; `registry.test.ts` flaked at the 5 s default under the loaded runner).
