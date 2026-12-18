# P8.3 summary

Status: done.

- C-PERF targets measured; before/after in `perf.md`. All rows PASS:
  - sim 30 humans + 200 animals: 842 → 5,324 ticks/s median (target 2,400)
  - sim 300 humans: 35 → 676 ticks/s median (target 600; trials 534–838)
  - era S12: 2,691 ms CPU (target < 120 s)
  - WS 60 s at 20×: 1.70 deltas/s, p50 14.9 KB / max any 55.0 KB (targets ≤5/s, ≤64 KB)
  - server RSS 3 worlds: 320 MiB (target < 1 GB); soak RSS 288 MB
  - DB growth after pruning: 14.71 MB/100y (target < 50 MB/100y)
  - client long tasks 20× 60 humans 10 s: 0 > 200 ms (max 0 ms)
- Evidence: `perf.md`, `before-sim-30.log`, `before-sim-300.log`, `sim-30.log`, `sim-300.log`,
  `sim-no-humans.log`, `era.log`, `ws.log`, `soak.log`, `client.log`, `unit.log`.
- Added `e2e/world-perf.spec.ts` (client long-task observer). Extended
  `scripts/dev/bench-sim.mjs` with `--humans/--animals/--chunk/--trials` C-PERF modes while
  preserving the P1 no-human invocation.
- Unit tests: 498/498 pass; lint, typecheck, build, sweep clean.
