# Changelog

All notable releases of Quiet Heavens are recorded here.

## 1.1.0

Released as the annotated tag `v1.1.0` (image `ghcr.io/atvriders/quiet-heavens:1.1.0`).

### Faith under pressure

- **Prophecy contests:** a prophet who names the exact day of rain can be challenged
  by priests or other prophets; the contest resolves with respect, trust and
  offerings at stake, and the loser's followers waver.
- **Persecution:** priests can mark doors and burn huts of rival followers when
  offerings fall; followers may flee, recant or stand, and the Murmur presses the
  cost of keeping faith.
- **Revelation, wells and the exodus:** hidden water can be revealed in arid
  lands, dug for, and made into lasting wells; persecuted peoples can follow a
  leader on a night exodus to a new shore.
- **Relics:** broken, burned or abandoned inscriptions chip into relics that
  followers carry; tools of the dead pass to kin, and retellings preserve the
  original story longer.
- **Havens:** the maker can grant a dead messenger and their dead followers a
  separate world without Murmur, drought, wolves, aging, birth or death, where
  names and bonds carry over and former households raise homes beside a spring.
- **World pressure on screen:** marked doors, burned structures and exodus
  routes appear on the map; the Inspector shows relics and grants havens; the
  Ledger and Chronicle record pressure and haven acts.

### Eco, conversation and accessibility

- Eco speaks only written corpus fragments with recorded provenance
  (`parts: [{ fragmentId, text, slots }]`); generated word chains removed.
- 408 reply openers and follow-ups rewritten as whole natural sentences;
  entity echo and grounding clauses are corpus fragments; 1,568 new scene
  fragments; written voice rules and broadened intent understanding
  (held-out fixtures 34/34).
- First contact is `first` even when the person holds other stories; shared
  `contactState()` in contracts; open prayers, silence and repeat states
  delivered correctly; first reply never says "again".
- Readable and reachable controls: header Log out contrast, parchment world
  links, wrapping creator/miracle toolbar at laptop widths.
- Report corrections: GHCR package public, v1.0.0 quality and intent caveats
  recorded; C-ECO-R2 variety/repetition measured honestly and recorded as
  Known failures after three corpus-growth rounds.

## 1.0.0

Released as the annotated tag `v1.0.0` (image `ghcr.io/atvriders/quiet-heavens:1.0.0`).

The first complete release of Quiet Heavens: a self-hosted browser god-game where an unseen maker
can reach a living island only through text.

### Game

- Procedural island worlds (seeds, Small/Medium/Large sizes) with biomes, weather, seasons,
  riverbeds, fords, landmarks, and a discoverable sky/riverbed sigil.
- People with needs, temper, habits, bonds, families, kinship rules, life stages, work, building,
  and death; inspection of needs, plans, thoughts, memories, belief, and culture.
- Emergent peoples, languages, sound change and word drift, splits, mergers, and an
  understanding-across-tongues matrix.
- Stories that pass between holders, drift in fidelity, and decay over generations; the Murmur
  tempter with whisper pressure, perception, and its own thread.
- Creator tools: Voice (speech and commandments), Prayers inbox, Covenant, The Vows ledger,
  Charts, Peoples, Stories, Murmur, Messenger, Chronicle, Forecast, wonders, and shaping new
  people on the map.
- Vows and address modes, including speaking only through an age's irrevocably chosen messenger.
- Fast-forward ages of 1–1000 years with Creator silence, progress reporting, and chronicle
  entries.

### Minds and AI

- Six presets: Rich, Balanced, DeepSeek, Trio, Eco, and Custom routing per smart/fast/bulk tier,
  including OpenAI-compatible endpoints.
- Eco mode: local deterministic minds with the same schemas at zero cost and no network calls.
- Daily budget cap, conversation reserve, focal/active mind limits, request concurrency and rate
  limits, measured request shares in cost estimates, and provider connection tests.
- Per-pair level-of-detail conversation cooldowns and bounded mental context.

### Security and privacy

- Browser-only configuration; no `.env` file or secret files to edit.
- One-time setup code in logs and `/data/setup-code.txt`, constant-time setup comparison, scrypt
  passphrase hashing, login rate limiting, and 30-day HttpOnly session cookies.
- Write-only provider keys encrypted at rest with AES-256-GCM (HKDF-SHA256 derived key) and
  redacted from errors sent to the browser.
- Origin checks on state-changing requests and WebSocket upgrades, CSP and security headers, and
  trusted-proxy/network settings for reverse proxies and tunnels.
- Secret/LAN/host-path sweep over every tracked file, with a self-test wired into CI.

### Performance

- Spatial indexes for people and nodes; typed-array A* pathfinding with reusable heaps, generation
  stamps, passability/cost grids, reverse routes, and bounded path caching.
- Cached relationships, regard/tie lookups, context rendering, shared-word computation, daily
  environment/temperature caches, temporal caches, and filtered node lists.
- Rewritten social hourly pass with a dense pair-combination table; lazy habit RNG and active-habit
  caching; direct discovery-knower routing.
- Benchmarks, soak, WebSocket, and long-task evidence for P8 performance gates.

### Accessibility and experience

- Keyboard-accessible controls and dialogs with focus traps, screen-reader labels, ARIA live
  regions for status and errors, reduced-motion support, and accessible color contrast verified
  with axe checks.
- Responsive world view with map pins, speech bubbles, notifications, and onboarding wizards.

### Operations and release

- Single-service `docker-compose.yml` with named data volume, health check, graceful stop, and
  auto-restart; CI builds multi-architecture images and runs a compose smoke test.
- Maintenance CLI (`reset-access`, `list-worlds`, `export-world`), portable world export/import,
  and documented backup, restore, upgrade, passphrase recovery, and reverse-proxy setup.
- Production smoke script, release gate, player guide, operations guide, security policy, and
  changelog.
