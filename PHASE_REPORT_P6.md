# Phase 6 — The Murmur

Commit `P6: murmur` (all of P6.1–P6.5 squashed; pushed 2026-12-18).

## Gate

| Check | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 432 passed / 78 files |
| build | `npm run build` | exit 0 |
| browser | `npx playwright test` | 7 passed |
| rehearsal | `node scripts/smoke.mjs --local-data …` | 15 PASS, exit 0 (step 11 "the Murmur is awake") |

Evidence: `evidence/GATE-P6/`. CI: run for `6580c8e` (recorded in PROGRESS when
complete). Scenario: **S5** (whispers to the least-faithful founder, one logged
perception roll, intrusive thought in the next prompt, dissolved never in any
prompt, pressure > 0). Live provider checks: live check not run (no approval).

## What landed

- **P6.1 Core.** WorldState.murmur (queue, whispers, chat, mood, budget
  counters, publicLog), silent wake at Year 2 Day 1 or on the first
  creator.message, C-MURMUR perception formula with one `murmur`-stream roll
  per whisper logged in the `whisper` event, intrusive memory (importance 6)
  and one-shot `payload.intrusive` injection (`A thought rises in you: "…"`),
  pressure from perceived whispers only, daily budget with queue carry, the
  `murmur` feature and smoke step 11.
- **P6.2 Planning and digest.** Public-only digest (roles, needs, mood, faith,
  expressed beliefs, last public utterances, public event log; never REFLECT
  insights, Creator threads or private thoughts), 7-day forecast, MURMUR_PLAN
  every 3 game days (priority 4, whispersAvailable = 3 × whispersPerDay),
  interleaved 3-day schedule, `faithAfter10d` outcomes at day + 10, Eco plan
  template bank targeting the lowest-faith knower.
- **P6.3 Proxy prophecy.** Eligibility (adult, pride > 0.6 with
  priest/chief/prophet role, or influence ≥ 0.5), weather whisper arms
  `PROXY_IDEA_HINT` for the next PLAN/REACT only, prompt line `An idea keeps
  returning: "…"`, planned PROPHESY executed by the utility loop, claim →
  dueTick resolution against the forecast table → witnesses' devotion +0.1
  and claimant's respect +10.
- **P6.4 Chat and client.** Murmur thread `{murmur:true}`, priority-0
  MURMUR_CHAT on every message, reply row (author `murmur`) + ledger
  `murmur.reply` + delivered status + WS typing on/off, `GET
  /worlds/:id/murmur`, MurmurPanel (awake, pressure, whispers with
  perceived/dissolved and faith before → after), Creator-only violet shadow
  and whisper ripple/dissolve (reduced-motion aware), the Murmur thread in the
  Voice, `e2e/world-murmur.spec.ts`.
- **P6.5 Eco Murmur.** `whisper.yaml` (160: 8 tactics × 4 situations, fact
  templates for credit/silence) and `murmur-chat.yaml` (80: 5 moods × 8
  intents); credit whispers name the target's real latest achievement,
  silence whispers their real open prayer; ≤ 30 words, never the Murmur's
  name, never graphic; chat chosen by mood × intent; validator enforces the
  cells (2,700 fragments).

## Deviations and notes

1. **New events/contract fields (additive).** `murmur.reply` event (+ ledger
   type); `MurmurView.recent` gains targetName/dissolved/faithBefore/faithAfter10d;
   `PersonContext.ideaHint`; `MurmurPlanPayload` gains people details,
   forecastHint, mood; slots `achievement` and `prayer` added to the Eco slot
   catalog.
2. **Public event log** (`state.publicLog`, cap 80) is recorded in `Sim.step`
   from a whitelist of public events; whispers and Creator messages are
   excluded by construction.
3. **`e2e/world-murmur.spec.ts`** (not `murmur.spec.ts`) so the serial suite
   runs `setup.spec.ts` first.
4. **Planned PROPHESY execution.** The utility AI had no PROPHESY candidate;
   a planned PROPHESY (armed by the proxy idea) is now started by `decide`
   once needs allow.
5. **Flake fix.** `mindService.test.ts` pump sanity bound 2000 → 5000 ms (it
   flaked at 2.28 s under load; the semantic assertions are unchanged).
6. **`ecoMurmurPlan`/`ecoMurmurChat` keep a no-corpus fallback** so the P6.2
   template-bank tests stay meaningful while the engine always passes the
   corpus.

## Next

P7 — Ages: the aggregate era model, fast-forward, the Ages client and the
`ages` feature.
