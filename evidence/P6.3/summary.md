# P6.3 Proxy prophecy — evidence

- `red.log` — `packages/sim/src/murmur/proxy.test.ts` + the extended server murmur test against `e216c59`: fail (module/export missing, hint absent).
- `green.log` — full `npm test`: 414 tests / 74 files; lint, typecheck clean.
- `mutation.log` — 9/9 caught: pride check gone, ambition threshold 0.9, children eligible, any tactic arms the hint, dissolved whisper arms the hint (after adding the direct guard check), hint never consumed, personContext drops ideaHint, planned PROPHESY never spoken, prompt context omits the idea hint.
- `wired.log` — contract, prompt, sim context, whisper placement, request consumption and planned-PROPHESY execution.

Tests (4 sim + 1 server):
- **Eligibility:** proud priest / proud chief / ambitious nobody eligible; humble priest, proud nobody, child ineligible.
- **Hint:** perceived weather whisper to an eligible priest arms PROXY_IDEA_HINT; fear whisper, ineligible target, dissolved whisper (direct guard call) and direct maybeAttachProxyIdea(false) do not; personContext exposes ideaHint; next PLAN carries it and consumes it; next REACT consumes it too.
- **Chain:** weather whisper → hint → PLAN prompt contains `An idea keeps returning: "…"` (MockProvider, server test; ineligible person's prompt does not) → scripted PLAN with PROPHESY → the sim performs the PROPHESY → `prophecy.claimed` (kind rain_within, text "rain within 3 days", dueTick = claim + 3 days, both nearby witnesses) → forecast table has rain → `prophecy.resolved {fulfilled:true}` at the first daily tick at/after dueTick → witnesses' devotion +0.1 (0.2 − 0.005 midnight decay + 0.1 = 0.295) and claimant's respect +10 for each witness.
- **Flake fix:** mindService.test.ts pump sanity bound raised 2000 → 5000 ms (it flaked at 2.28 s under load; the assertion is a sanity bound, the semantic checks below it are unchanged).
