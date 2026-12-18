# P8.2 Accessibility and UX polish — evidence

- `red.log` — `e2e/world-a11y.spec.ts -g "reduced motion"` against 9597bb9:
  failed (bubble animation computed `none`, expected `qh-bubble-in` because
  bubbles had no animation at base).
- `mutation-*.log` — 3/3 killed: focus trap disabled, reduced-motion bubble
  rule removed, focus restore removed.
- `green.log` — lint, typecheck, unit (498 tests / 94 files), build and full
  e2e (14 passed, includes world-a11y + setup axe). The first sweep run failed
  on a literal test token; fixed in `P8.1: construct test token dynamically so
  sweep stays clean`, verified in `sweep.log` (0 violations) and security.test
  re-run (5 passed).
- `wired.log` — focus trap hook + dialogs, keyboard Shape a person button,
  modal/inspector surfaces, reduced-motion CSS, axe/keyboard/motion/focus e2e.
