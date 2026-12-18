# P8.1 Security hardening — evidence

- `red.log` — security.test.ts against 29ef42e: 5/5 failed (unscrubbed provider
  error, route error leak, WS upgrade accepted without Origin, tampered session
  accepted, hyphenated key not redacted).
- `mutation-*.log` — 5/5 killed (raw error handler log, exact-key scrub off,
  session created_at check off, WS preValidation removed, hyphenated sk regex).
- `audit.log` — `npm audit --omit=dev`: found 0 vulnerabilities.
- `e2e-sec.log` — new `e2e/world-security.spec.ts` (production CSP across pages
  and all panels): 1 passed; full e2e run in `green.log`.
- `green.log` — lint, typecheck, sweep, 498 tests / 94 files, build, 10 e2e passed.
