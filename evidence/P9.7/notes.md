# P9.7 readable and reachable controls

- `packages/client/src/theme.css`: scoped header secondary button text to `var(--qh-parchment)` with gold border (Log out now readable against both firmament gradient stops); scoped parchment-panel links to `var(--qh-sepia)` with underline (world names readable on Worlds page); the world toolbar rows (`qh-view-toggles`, including the miracle buttons) now wrap and `qh-creator-bar` has `overflow-x: auto`. Existing C-THEME tokens unchanged; contrast only raised.
- `playwright.config.ts`: setup project runs `setup.spec.ts` before the features project so the locked `readability.spec.ts` (which also calls `apiSession`) does not consume the pristine setup state; all existing e2e specs unchanged.
- Full e2e: 17 passed (`e2e-full.log`), including locked readability at 1280×800 and 1440×900 and all axe/keyboard/reduced-motion/focus checks.

Screenshots saved and visually inspected:
- `worlds-1280.png`, `worlds-1440.png`: header nav and Log out are clearly legible on the dark bar; world-name links are dark, underlined and readable on parchment.
- `world-1280.png`, `world-1440.png`: all creator/miracle buttons are visible and reachable; at 1280×800 the row wraps with rain/calm/heal/bless harvest on the next line; at 1440×900 the miracles wrap onto a second row. Time bar and toolbar remain within the viewport.
