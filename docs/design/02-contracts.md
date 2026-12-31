# Quiet Heavens: Locked Contract (v1)

> This file is **authoritative** over the design and the plans.
> - **Formulas and code beat prose.** When a sentence and a formula or code block disagree, the formula or code wins. Record the mismatch in `PROGRESS.md`.
> - **Code blocks marked `verbatim`** are copied exactly into the named file.
> - **Other type blocks** may be **extended additively**: new optional fields, new union members marked `// ext:`. Record each extension in PROGRESS.md. Never rename or re-mean existing names.
> - **Changes.** If a locked item is wrong or impossible, follow START_HERE §1 rule 4: record it in `CONTRACT_CHANGE_REQUESTS.md`, apply the smallest deviation that keeps every other locked rule and test intact, list it under "Contract deviations" in PROGRESS.md, and continue. Claude reviews deviations afterwards; nobody's approval is awaited.

---

## C-STACK: repository, packages, toolchain

```
quiet-heavens/
  package.json            # private, "type":"module", npm workspaces ["packages/*"], engines.node ">=24 <25"
  package-lock.json
  tsconfig.base.json      # strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes:false, target ES2023, module NodeNext
  eslint.config.js        # flat config, typescript-eslint
  .prettierrc             # { "singleQuote": true, "printWidth": 110 }
  vitest.config.ts        # test.projects = ['packages/*'], resolve.alias @qh/* -> packages/*/src/index.ts, @qh/sim/testing -> packages/sim/src/testing.ts
  playwright.config.ts
  Dockerfile  docker-compose.yml  .dockerignore  .github/workflows/ci.yml  ci/
  scripts/                # smoke.mjs, live-acceptance.mjs, sweep-secrets.mjs
  e2e/                    # *.spec.ts
  docs/design/            # copies of 01–04 + plans (no local paths, no secrets)
  packages/
    contracts/ (@qh/contracts)  zod only
    sim/       (@qh/sim)        depends on @qh/contracts only; NO node:* imports, NO I/O
    mind/      (@qh/mind)       @qh/contracts, @anthropic-ai/sdk, zod
    server/    (@qh/server)     @qh/contracts, @qh/sim, @qh/mind, fastify, @fastify/static, @fastify/websocket, @fastify/cookie
    client/    (@qh/client)     @qh/contracts, react, react-dom, pixi.js, zustand, @fontsource/cormorant-garamond, @fontsource/inter
```

| Tool | Version rule |
|---|---|
| Node | 24.x everywhere (local default, CI `setup-node` 24, Docker `node:24-bookworm-slim`) |
| TypeScript | ^5.8 |
| zod | ^4 (use `z.toJSONSchema`) |
| vitest | ^3 |
| @playwright/test | ^1 (Chromium only) |
| fastify | ^5, plugins matching major |
| react / react-dom | ^19 · vite ^7 · @vitejs/plugin-react latest compatible |
| pixi.js | ^8 |
| zustand | ^5 |
| @anthropic-ai/sdk | latest at install time; pin exact version in package.json |
| eslint ^9 + typescript-eslint ^8, prettier ^3 | |

- **No native modules.** Persistence uses `node:sqlite` (`DatabaseSync`), run with `--disable-warning=ExperimentalWarning`. CI checks that production `node_modules` contain no `.node` binaries (O-CI).
- **Root scripts** (exact names): `lint`, `typecheck` (= `npm run typecheck --workspaces --if-present`), `test` (= `vitest run`), `build` (contracts → sim → mind → server → client, in that order), `e2e` (= `playwright test`), `dev` (server on 3060 + vite on 5180), `sweep` (= `node scripts/sweep-secrets.mjs`).
- **Package exports.** Each package's `package.json` has `"exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } }`, and its `src/index.ts` re-exports its public API.
- **Test hooks.** `@qh/sim` additionally exports `"./testing"` (→ `dist/testing.js`): `forceWeatherRegime(sim, regime, days)`, `stateHash(sim)`, `setChanceMultiplier(sim, key, x)` and `forceTension(sim, peopleId, value, days)`. Production code never imports it, which a lint rule enforces outside `*.test.ts` and the `NODE_ENV=test`-only server routes.

## C-RULES: global conventions (determinism and units)

1. **No hidden randomness or wall clock in the sim.** `packages/sim/src/**` never uses `Math.random`, `Date`, `performance`, `crypto`, timers or `node:*`. All randomness goes through `Rng` streams (C-RNG), and all time through ticks. ESLint `no-restricted-globals` / `no-restricted-properties` / `no-restricted-imports` enforce this for that path.
2. **Deterministic iteration.** Iterate entity collections in ascending id. Never iterate a `Map` or `Set` whose insertion order depends on non-deterministic input.
3. **Coordinates.** Tiles are integer `x` (east +) and `y` (south +), so north is −y. Positions are floats in tile units, with the tile centre at `x+0.5`. Neighbours are 8-directional, and a diagonal step costs ×√2.
4. **Isometric projection** (client only): `sx = (x − y) * 32`, `sy = (x + y) * 16`. Tiles are 64×32 px.
5. **Units.** Temperature in °C, precipitation in mm/day, money in USD, time in ticks. Needs and traits are numbers stored at full precision. Percentages exist only in views, as integers 0–100 (`Math.round`).
6. **IDs.**
   - `WorldId` matches `^w_[a-z2-7]{12}$` and is created by the server (crypto) outside the sim.
   - Every other id is a positive integer from a per-world counter of its own kind: humans, animals, nodes, structures, artifacts, peoples, settlements, deities, stories, rules, prayers, threads, messages, facts.
   - The mind request id is `${worldId}:${seq}`.
7. **Text limits.** Utterance ≤ 160 chars; memory text ≤ 280; prayer ≤ 200; Creator message ≤ 1,000; whisper ≤ 30 words.
8. **Secrets** are never logged, never serialized into snapshots, exports, events or `mind_log`, and never sent to the client.

## C-TIME (verbatim → `packages/contracts/src/time.ts`)

```ts
export const TICK_MINUTES = 10;
export const TICKS_PER_HOUR = 6;
export const TICKS_PER_DAY = 144;
export const DAYS_PER_SEASON = 30;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
export const DAYS_PER_YEAR = 120;
export const TICKS_PER_YEAR = 17_280;
/** tick 0 = Year 1, Spring, Day 1, 06:00 */
export const START_MINUTE_OF_DAY = 360;
/** ticks per real second for speed index 0..5 = pause, 1x, 5x, 20x, 100x, max(cap) */
export const SPEED_TICKS_PER_SECOND = [0, 2.4, 12, 48, 240, 2400] as const;
export type SpeedIndex = 0 | 1 | 2 | 3 | 4 | 5;
export const SUNRISE_MINUTE: Record<Season, number> = { spring: 360, summer: 300, autumn: 390, winter: 450 };
export const SUNSET_MINUTE: Record<Season, number> = { spring: 1140, summer: 1260, autumn: 1110, winter: 1020 };

export interface Calendar {
  tick: number;
  dayIndex: number;
  year: number;
  season: Season;
  dayOfYear: number; // 0..119
  dayOfSeason: number; // 1..30
  minuteOfDay: number; // 0..1439
  hour: number;
  minute: number;
  isNight: boolean;
}

export function calendarAt(tick: number): Calendar {
  const total = START_MINUTE_OF_DAY + tick * TICK_MINUTES;
  const dayIndex = Math.floor(total / 1440);
  const minuteOfDay = total - dayIndex * 1440;
  const dayOfYear = dayIndex % DAYS_PER_YEAR;
  const season = SEASONS[Math.floor(dayOfYear / DAYS_PER_SEASON)]!;
  return {
    tick,
    dayIndex,
    year: Math.floor(dayIndex / DAYS_PER_YEAR) + 1,
    season,
    dayOfYear,
    dayOfSeason: (dayOfYear % DAYS_PER_SEASON) + 1,
    minuteOfDay,
    hour: Math.floor(minuteOfDay / 60),
    minute: minuteOfDay % 60,
    isNight: minuteOfDay < SUNRISE_MINUTE[season] || minuteOfDay >= SUNSET_MINUTE[season],
  };
}

/** first tick at or after the given day/minute */
export function tickAt(dayIndex: number, minuteOfDay: number): number {
  return Math.ceil((dayIndex * 1440 + minuteOfDay - START_MINUTE_OF_DAY) / TICK_MINUTES);
}

export function ageYears(birthTick: number, tick: number): number {
  return (tick - birthTick) / TICKS_PER_YEAR;
}

/** true when [prevTick, tick] crosses a midnight */
export function crossesMidnight(prevTick: number, tick: number): boolean {
  return calendarAt(prevTick).dayIndex !== calendarAt(tick).dayIndex;
}
```

**Daily processing.** Faith, stats, regrowth, needs bookkeeping and conception all run **at the first tick of each new `dayIndex` (00:00)**, in this order: weather day roll → ecology regrowth → life (aging, conception, mortality) → metrics (faith, awareness) → stats row → snapshot (if due).

## C-RNG (verbatim → `packages/contracts/src/rng.ts`)

```ts
export type RngState = [number, number, number, number];

export function cyrb128(str: string): RngState {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** sfc32. State is plain data so it serializes into snapshots. */
export class Rng {
  constructor(public s: RngState) {}
  static fromSeed(seed: number, stream: string): Rng {
    return new Rng(cyrb128(`${seed >>> 0}|${stream}`));
  }
  next(): number {
    let [a, b, c, d] = this.s;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    this.s = [a >>> 0, b >>> 0, c >>> 0, d >>> 0];
    return (t >>> 0) / 4294967296;
  }
  int(min: number, maxInclusive: number): number {
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error('Rng.pick on empty array');
    return arr[Math.floor(this.next() * arr.length)]!;
  }
  normal(mean = 0, sd = 1): number {
    const u = 1 - this.next();
    const v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    const total = weights.reduce((s, w) => s + w, 0);
    let r = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i]!;
      if (r < 0) return items[i]!;
    }
    return items[items.length - 1]!;
  }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    }
    return arr;
  }
}

export const RNG_STREAMS = [
  'worldgen', 'weather', 'ecology', 'humans', 'utility', 'life', 'discovery', 'social',
  'lexicon', 'religion', 'murmur', 'era', 'facts', 'eco-mind', 'misc',
] as const;
export type RngStream = (typeof RNG_STREAMS)[number];
```

- **Fixture (verified 2026-12-09 by compiling the blocks above with `tsc --strict --noUncheckedIndexedAccess` and running them):** `Rng.fromSeed(1, 'worldgen')` yields first `0.9294049604795873`, then `0.867577503900975`, then `0.3116426835767925`. The P0.2 test asserts these exact literals. The same run confirmed:
  - `calendarAt(0)` = Year 1 spring day 1 06:00, not night;
  - `calendarAt(108)` = dayIndex 1, 00:00, night;
  - `tickAt(1, 0) === 108`;
  - glyph vertex counts are eye 7, tree 7, hand 9, wave 8, crown 7, key 8, star 6, moon 6, arrow 7, knot 8, door 8, flame 8.
- **Stream ownership.** Each subsystem uses only its own stream. Rolls for the mind layer's Eco templates use `'eco-mind'`.

## C-WORLDGEN

| Constant | Value |
|---|---|
| Sizes | S = 64, M = 96, L = 128 tiles square |
| Land fraction | 0.45–0.65 of tiles |
| Mountains + peaks | ≥ 4% of land; their centroid x > 0.6·size |
| Desert + scrub | ≥ 6% of land; centroid y > 0.6·size |
| Forest + dense forest | ≥ 15% of land; centroid y < 0.45·size |
| River | source elevation ≥ 0.7; mouth is 4-adjacent to ocean; length ≥ 0.5·size tiles; passes within 0.2·size of the map centre |
| Fords | 1–3; each has walkable land on both banks |
| Wide stretch | ≥ 5 consecutive river tiles where the river is 2 tiles wide; holds the riverbed sigil |
| Landmarks | 3–5, always including `violet_tree` within 8 tiles of the Meadow, pairwise ≥ 12 tiles apart |
| Meadow | grass tile ≤ 6 tiles from the river, ≤ 0.25·size from the centre, ≥ 1 ford within 20 tiles; founders default here |
| Peak | the highest-elevation tile (`peakTile`) |
| Stars | 600 (positions in [0,1)², magnitude 1–6) plus sigil stars (magnitude 1) |

```ts
// packages/contracts/src/world.ts (types; extend additively)
export const BIOMES = ['ocean', 'shallows', 'beach', 'grass', 'forest', 'dense_forest', 'scrub', 'desert',
  'hills', 'mountain', 'peak', 'river', 'ford', 'lake', 'marsh'] as const;
export type Biome = (typeof BIOMES)[number];
/** movement cost multiplier; null = impassable on foot */
export const BIOME_MOVE_COST: Record<Biome, number | null> = {
  ocean: null, shallows: null, beach: 1.2, grass: 1, forest: 1.4, dense_forest: 1.8, scrub: 1.2,
  desert: 1.5, hills: 1.6, mountain: 2.5, peak: 4, river: null, ford: 2, lake: null, marsh: 2.2,
};
export const FORD_FLOOD_LEVEL = 0.85; // fords impassable above this river level
export type WorldSize = 'S' | 'M' | 'L';
export const WORLD_SIZE_TILES: Record<WorldSize, number> = { S: 64, M: 96, L: 128 };

export const LANDMARK_KINDS = ['violet_tree', 'white_stone', 'twin_springs', 'echo_cave', 'hot_spring',
  'elder_oak', 'salt_flat', 'falls'] as const;
export type LandmarkKind = (typeof LANDMARK_KINDS)[number];
export interface LandmarkView { id: string; kind: LandmarkKind; displayName: string; x: number; y: number }
// displayName defaults: 'the Violet Tree','the White Stone','Twin Springs','the Echo Cave','the Hot Spring',
// 'the Elder Oak','the Salt Flat','the Falls'. violet_tree is a fruit tree (edible, violet leaves);
// twin_springs and hot_spring are water sources that never dry; echo_cave counts as shelter; hot_spring warms (+10/h).

export type AddressMode = 'anyone' | 'messenger';
export interface Vows { noWonders: boolean; addressMode: AddressMode }
export type KinshipRule = 'founders_exception' | 'strict';
export type CreationWindow = 'until_first_birth' | 'year_1' | 'always';

export interface WorldConfig {
  name: string;
  seed: number; // uint32
  size: WorldSize;
  vows: Vows;
  murmur: { enabled: boolean; name: string; whispersPerDay: 1 | 2 | 3 | 4 | 5 };
  memoryDecay: boolean;
  kinship: KinshipRule;
  creationWindow: CreationWindow;
  sigil: SigilSpec;
}
export const DEFAULT_WORLD_CONFIG: Omit<WorldConfig, 'seed'> = {
  name: 'Untitled world', size: 'M', vows: { noWonders: true, addressMode: 'anyone' },
  murmur: { enabled: true, name: 'the Murmur', whispersPerDay: 3 }, memoryDecay: true,
  kinship: 'founders_exception', creationWindow: 'until_first_birth', sigil: { kind: 'glyph', id: 'eye' },
};

export interface StarView { x: number; y: number; mag: number; sigil: boolean }
export interface StaticMap {
  size: number;
  seed: number;
  /** base64 of Uint8Array(size*size), row-major (y*size+x), value = index into BIOMES */
  biomes: string;
  /** base64 of Uint8Array(size*size), elevation 0..255 */
  elevation: string;
  landmarks: LandmarkView[];
  fords: Array<[number, number]>;
  meadow: [number, number];
  peak: [number, number];
  stars: StarView[];
  /** float tile coords of the riverbed sigil stones */
  riverbedSigil: Array<[number, number]>;
}
```

## C-SIGIL (verbatim → `packages/contracts/src/sigil.ts`)

The grid is 5×5, with points `[col,row]` from 0 to 4. A glyph is a list of strokes (polylines).
- **Constellation stars** are the glyph's distinct vertices, mapped into a 0.12×0.12 sky window placed at the world seed's chosen sky position.
- **Riverbed stones** are points every 0.5 grid units along the strokes, scaled into the wide stretch's bounding box.
- **A custom sigil** has 6–12 cells: the stars are the cells, and the stones are the cells only.

```ts
export const SIGIL_IDS = ['eye', 'tree', 'hand', 'wave', 'crown', 'key', 'star', 'moon', 'arrow', 'knot', 'door', 'flame'] as const;
export type SigilId = (typeof SIGIL_IDS)[number];
export type SigilSpec = { kind: 'glyph'; id: SigilId } | { kind: 'custom'; cells: Array<[number, number]> };
type P = [number, number];
export const SIGILS: Record<SigilId, P[][]> = {
  eye: [[[0, 2], [1, 1], [3, 1], [4, 2], [3, 3], [1, 3], [0, 2]], [[2, 2], [2, 2]]],
  tree: [[[2, 4], [2, 0]], [[0, 2], [2, 0], [4, 2]], [[1, 3], [2, 2], [3, 3]]],
  hand: [[[1, 4], [1, 1]], [[2, 4], [2, 0]], [[3, 4], [3, 1]], [[4, 4], [4, 2]], [[0, 3], [1, 4]]],
  wave: [[[0, 2], [1, 1], [2, 2], [3, 3], [4, 2]], [[0, 4], [1, 3], [2, 4], [3, 3]]],
  crown: [[[0, 4], [0, 1], [1, 3], [2, 0], [3, 3], [4, 1], [4, 4], [0, 4]]],
  key: [[[0, 1], [1, 0], [2, 1], [1, 2], [0, 1]], [[2, 1], [4, 1]], [[3, 1], [3, 2]], [[4, 1], [4, 3]]],
  star: [[[2, 0], [3, 4], [0, 1], [4, 1], [1, 4], [2, 0]], [[2, 2], [2, 2]]],
  moon: [[[3, 0], [1, 1], [0, 2], [1, 3], [3, 4]], [[3, 0], [2, 2], [3, 4]]],
  arrow: [[[0, 2], [4, 2]], [[2, 0], [4, 2], [2, 4]], [[0, 1], [1, 2], [0, 3]]],
  knot: [[[0, 0], [4, 4]], [[4, 0], [0, 4]], [[0, 2], [2, 0], [4, 2], [2, 4], [0, 2]]],
  door: [[[0, 4], [0, 0], [4, 0], [4, 4]], [[1, 4], [1, 1], [3, 1], [3, 4]]],
  flame: [[[2, 4], [0, 2], [2, 0], [4, 2], [2, 4]], [[2, 3], [1, 2], [2, 1], [3, 2], [2, 3]]],
};
export function sigilVertices(spec: SigilSpec): P[] {
  if (spec.kind === 'custom') return spec.cells.map(([c, r]) => [c, r] as P);
  const seen = new Set<string>();
  const out: P[] = [];
  for (const stroke of SIGILS[spec.id]) for (const p of stroke) {
    const k = `${p[0]},${p[1]}`;
    if (!seen.has(k)) { seen.add(k); out.push([p[0], p[1]]); }
  }
  return out;
}
```

## C-WEATHER

```ts
export type Sky = 'clear' | 'cloudy' | 'overcast' | 'fog' | 'rain' | 'storm' | 'snow';
export type Wind = 'N' | 'E' | 'S' | 'W';
export type Regime = 'normal' | 'wet' | 'dry' | 'drought';
export interface WeatherDay {
  dayIndex: number; regime: Regime; sky: Sky; precipMm: number; tMinC: number; tMaxC: number;
  wind: Wind; windStrength: 0 | 1 | 2 | 3;
  /** days until the next rain front starts (0 = today), null if none within 7 days */
  frontInDays: number | null;
  riverLevel: number; // 0..1, end of day
  override?: 'miracle_rain' | 'miracle_calm';
}
export interface WeatherNow { day: WeatherDay; tempC: number; isNight: boolean; lightning: boolean }
```

**Table generation** uses the `weather` stream in yearly blocks, and is deterministic for (seed, year).
1. **Baselines.** Sea-level tMean = {spring 13, summer 23, autumn 14, winter 4}; amplitude (tMax − tMin) = {9, 11, 8, 6}; daily noise N(0, 2.5). Tile temperature = sea-level − 12 × elevation01.
2. **Regime chain** (daily). Base matrix, rows are from-states and columns are [normal, wet, dry, drought]:
   - normal `[0.9908, 0.006, 0.003, 0.0002]`
   - wet `[0.03, 0.97, 0, 0]`
   - dry `[0.03, 0, 0.967, 0.003]`
   - drought `[0, 0, 0.03, 0.97]`

   Cycle: φ = sin(2π·dayIndex / (cycleYears·120)), where cycleYears = 7 + int(−2..2) is drawn once per world. When φ > 0.6, normal→dry and dry→drought ×3. When φ < −0.6, normal→wet ×3. Renormalize each row. A drought can't exit before 20 days and must exit (to `dry`) at 60.
   - **Warm-up.** Generation starts at dayIndex −60 in regime `normal`, so day 0 inherits a realistic `rain30` and river level. Days < 0 are never shown.
   - *Calibration* (Claude, 2026-12-09, these rules simulated literally over 150 seeds × 150 years; script in `review/weather_calibration.py`): mean 14.2 droughts per 150 years (5th–95th percentile 9–21), each lasting 20–60 days.
3. **Fronts.**
   - Daily rain probability = {spring .35, summer .20, autumn .40, winter .30} × regime factor {normal 1, wet 1.6, dry 0.4, drought 0.05}.
   - Within a year block, scan days. A **front starts** on day d with probability pRain/2 when no front ended in the previous 2 days. A front lasts int(1..3) rain days.
   - **Wind: one roll per front.** With probability 0.8, **all three** days before a front start are `W`; otherwise each of those three days is independently N or S. On all other days the wind is `E` with probability 0.7 in dry or drought, otherwise weighted E .3, W .3, N .2, S .2. *Calibration:* 80% of fronts have W on all three days before; W falls on 26% of other days.
4. **Rain days.** precip = 4 + 16·u. In summer a rain day becomes a `storm` with probability 0.15 (precip 20 + 25·u). When tMax < 2 the sky is `snow`.
5. **Dry days.** Sky = clear .55, cloudy .30, overcast .10, fog .05; fog only in spring or autumn.
6. **River level.** L_d = 0.9·L_{d−1} + 0.1·(1 − e^(−rain30/75)), with L = 0.6 at dayIndex −60. `rain30` = precipitation summed over the last 30 days (warm-up days count).
   - *Calibration:* L < 0.25 on 3.3% of normal-regime days, 22% of dry days and 50% of drought days. In a drought it is reached after a median of 19 days (90th percentile 33).
   - Floods (L > 0.85) happen on 2.4% of days. In 95% of worlds L stays ≥ 0.25 through the first week.
   - So the riverbed sigil is mostly a drought sight.
7. **Lightning fire.** On storm days in summer with regime dry, normal or drought, probability 0.05 that one forest tile within 20 tiles of a random point burns (ecology).
8. `frontInDays` is computed after generation. The Murmur sees `table[d .. d+7]`; the Creator sees all of it.

**Tests (P1):**
- seasonal mean temperatures within ±2 °C of the baselines over 50 years;
- droughts in 150 years: 5–25 for seed 1, and a mean of 9–20 over seeds 1–20; every drought lasts 20–60 days;
- ≥ 75% of fronts have `W` on all three previous days, **and** ≤ 40% of other days are `W`;
- L < 0.25 on ≤ 6% of normal-regime days; floods on ≤ 5% of days; L ≥ 0.25 through days 0–6 in ≥ 17 of seeds 1–20;
- a drought forced from day 0 brings L below 0.25 by day 35;
- identical tables for the same seed.

## C-ECOLOGY

| Resource | Biomes (density per land tile) | max | regrow/day by season (sp, su, au, wi) | item |
|---|---|---|---|---|
| berry_bush | grass .04, scrub .03, forest edge .05 | 20 | .5, 1, 1, 0 | berries |
| fruit_tree | forest .03, grass .01 | 30 | 0, .5, 2, 0 | fruit |
| wild_grain | grass .05 | 25 | 0, 1.5, .5, 0 | grain (also seed) |
| roots | grass .02, forest .02, scrub .02 | 10 | .3, .3, .3, .1 | roots |
| reeds | river-adjacent .3, marsh .5 | 30 | 1, 1, .3, 0 | reeds |
| clay | river bank .1 | ∞ | — | clay |
| flint | hills .05, scrub .03, mountain .05 | 15 | .05 all | flint |
| stone | hills .08, mountain .1, beach .02 | ∞ | — | stone (hidden flaws, C-REVELATION) |
| timber | forest 1, dense_forest 1 (per tile) | 10 | .02 all | wood |
| fish | each river segment of 8 tiles, lake, shallows | 40 | .5 × riverLevel all | fish |
| eggs | forest .02 | 6 | 1, 0, 0, 0 | eggs |

Regrowth multiplier by regime: wet 1.2, normal 1, dry 0.6, drought 0.2. Fire sets nodes on the tile to 0, and they resume regrowing after 30 days.

- **Wildfire.** A burning tile burns for 6 game hours, then spreads to each adjacent forest, dense_forest or grass tile with p 0.3 per game hour in dry or drought (0.1 in normal, 0 in wet). It spreads only while today's sky isn't rain, storm or snow, and rain puts every fire out.
- **Water-seeking.** Every herd drinks once a day. If no water (river, ford, lake, or a spring landmark) is within 15 tiles, the herd walks toward the nearest water. River tiles keep water at any level, so in droughts animals gather at the river.

| Animal | Habitat | Group | Carrying capacity (M; scale by area for S/L) | Notes |
|---|---|---|---|---|
| deer | grass, forest | herds 5–12 | 60 | hunt yields 6 meat; flee if a human is within 4 tiles (8 if hunted in the last 7 days) |
| goat | hills, mountain | herds 4–10 | 40 | hunt yields 4 meat; herdable after DOMESTICATION; milk 2/day/goat when penned |
| wolf | forest, hills | packs 3–6 | 12 | each pack kills 1 prey per 3 days; attacks a human only if pack hungry (no kill for 4 days), the human is alone (no human within 4 tiles), it is night, there is no fire within 3 tiles; p 0.02 per tick within 2 tiles; injury 20–60 health |
| fish | water nodes | — | node max | — |
| birds | ambient render only | — | — | — |

- **Animal AI** updates once per game hour (every 6 ticks).
- **Births** happen each spring: +30% of herd size, capped at the carrying capacity. Wolf packs gain +1 per spring if prey ≥ 30.
- **Starvation:** a herd with no grass tile within 10 tiles loses 10% per 10 days.

## C-HUMAN (types → `packages/contracts/src/human.ts`; extend additively)

```ts
export const TRAITS = ['curiosity', 'diligence', 'sociability', 'empathy', 'anxiety', 'pride', 'courage'] as const;
export type TraitName = (typeof TRAITS)[number];
export type Traits = Record<TraitName, number>; // 0..1
export const NEEDS = ['satiety', 'hydration', 'energy', 'warmth', 'health', 'social', 'safety'] as const;
export type NeedName = (typeof NEEDS)[number];
export type Needs = Record<NeedName, number>; // 0..100
export type Sex = 'F' | 'M';
export const LIFE_STAGES = ['infant', 'child', 'adolescent', 'adult', 'elder'] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];
export const LIFE_STAGE_START_YEARS: Record<LifeStage, number> = { infant: 0, child: 3, adolescent: 12, adult: 16, elder: 55 };
export interface Appearance { skin: number; hair: number; hairStyle: number; clothingHue: number } // 0..5,0..5,0..5,0..359
export const DEATH_CAUSES = ['starvation', 'dehydration', 'exposure', 'injury', 'illness', 'old_age', 'violence', 'drowning'] as const;
export type DeathCause = (typeof DEATH_CAUSES)[number];
export const SKILLS = ['foraging', 'hunting', 'fishing', 'building', 'crafting', 'farming', 'carving', 'healing', 'speaking'] as const;
export type Skill = (typeof SKILLS)[number];
export const ROLES = ['messenger', 'chief', 'priest', 'prophet', 'elder', 'healer', 'carver', 'ferryman', 'farmer', 'hunter'] as const;
export type Role = (typeof ROLES)[number]; // display at most 2, in this priority order
export type Lod = 'FOCAL' | 'ACTIVE' | 'BACKGROUND';

export interface HumanCreateInput {
  name: string; // 1..24 chars, letters/space/'-
  sex: Sex;
  traits?: Partial<Traits>;
  surprise?: boolean; // random traits from 'humans' stream
  ageYears?: number;  // 16..40, default 18: birthTick = now − ageYears·TICKS_PER_YEAR (may be negative)
  x: number;
  y: number;
}
export interface HumanView {
  id: number; name: string; sex: Sex; ageYears: number; stage: LifeStage; peopleId: number;
  x: number; y: number; action: ActionKind | null; lod: Lod; alive: boolean; roles: Role[];
  faith: number; awareness: 0 | 1 | 2 | 3; appearance: Appearance;
}
export interface RelationshipView {
  otherId: number; otherName: string; kin: Kin; bond: Bond;
  affinity: number; trust: number; respect: number; familiarity: number;
}
export type Kin = 'none' | 'parent' | 'child' | 'sibling' | 'partner' | 'grandparent' | 'grandchild' | 'cousin' | 'other_kin';
export type Bond = 'none' | 'friend' | 'partner' | 'rival';
export interface HumanDetail extends HumanView {
  birthTick: number; generation: number; parents: [number | null, number | null]; partnerId: number | null;
  children: number[]; householdId: number | null; traits: Traits; needs: Needs; mood: number;
  knowledge: Discovery[]; skills: Record<Skill, number>; inventory: Array<{ item: ItemKind; qty: number }>;
  plan: { summary: string; steps: string[]; madeTick: number; source: 'llm' | 'template' } | null;
  belief: BeliefView; relationships: RelationshipView[]; recentThoughts: Array<{ tick: number; text: string }>;
  pendingMind: number; deathTick: number | null; deathCause: DeathCause | null;
}
```

## C-NEEDS (per game hour = 6 ticks; apply per tick as rate/6)

| Need | Awake | Asleep | Restores |
|---|---|---|---|
| satiety | −1.5 | −0.8 | EAT: + item nutrition (C-ITEMS) |
| hydration | −2.2 | −1.2 | DRINK at water: +60 |
| energy | −4 | +12 | — |
| warmth | −0.6 × max(0, 12 − T_eff) | same | +15 within 2 tiles of a lit fire; +8 in shelter; +5 when T_eff ≥ 16 |
| health | −0.42 if satiety = 0; −1.25 if hydration = 0; −0.63 if warmth < 15; −0.21 if ill | same | +0.21 when satiety, hydration > 50, warmth > 40 and not ill (elders ×0.5) |
| social | −0.5 | 0 | +15 per conversation; +0.5 within 3 tiles of a household member |
| safety | +10 when no threat | +10 | events: wolf within 4 tiles −40, outdoors in a storm −20, mob within 8 tiles −50, violence witnessed −40 |

- **Clamping.** All needs clamp to [0,100].
- **Effective temperature.** T_eff = tile temperature + 5 (cloak) + 8 (in shelter) + 10 (Hot Spring within 2 tiles).
- **Mood** = 0.15·sat + 0.15·hyd + 0.10·energy + 0.10·warmth + 0.20·health + 0.15·social + 0.15·safety + emotionBias. emotionBias is in [−20, +20]: mind tags set it (joy/gratitude +10, grief/fear/anger −10, summed and clamped), and it decays 50% per day.
- **Infants** can't EAT, FORAGE or DRINK. CARE by an adolescent or adult gives +40 satiety and +40 hydration and takes 2 ticks. Children under 6 follow their nearest carer within 6 tiles.
- **Illness.** Daily chance 0.002 + 0.01·[warmth < 30] + 0.005·[≥ 6 people within 3 tiles], halved with MEDICINE in the people. It lasts 3–12 days and spreads to people within 2 tiles with p 0.05/day. Eating raw meat or fish gives p 0.05 of illness.

## C-LIFE

| Constant | Value |
|---|---|
| Fertile ages | F 16–45, M 16–65 |
| Conception | p 0.006 per day for a bonded couple in the same household, both health > 50 and satiety > 40, the woman not pregnant or postpartum |
| Gestation | 90 days; twins p 0.01 |
| Postpartum infertility | 120 days |
| Annual mortality hazard | h(a) = 0.0005·e^(0.08·a) + 0.04·[a < 1] + 0.01·[a < 5]; daily p = h/120; death cause `old_age` if a ≥ 50, else `illness` |
| Trait inheritance | child = clamp(mean(parents) + N(0, 0.12), 0, 1), per trait |
| Appearance inheritance | each feature taken from a random parent; mutation p 0.1 per feature |
| Generation | founders 1; child = max(parents) + 1 |
| Eco bond rule | both adults and unbonded, kinship allowed, affinity ≥ 60, familiarity ≥ 50 → p 0.05/day |
| Kinship (founders_exception) | never parent/child; siblings only if no eligible non-sibling adult of the opposite sex exists in the same people. `strict`: never siblings |
| Naming | NAME mind job by the mother (fallback: procedural from the people's phonology) |

## C-ACTIONS (→ `packages/contracts/src/actions.ts`)

```ts
export const ACTION_KINDS = [
  'MOVE', 'WANDER', 'EXPLORE', 'CLIMB', 'CROSS', 'FLEE', 'MIGRATE',
  'DRINK', 'EAT', 'SLEEP', 'REST', 'SIT', 'WARM',
  'FORAGE', 'HUNT', 'FISH', 'PLANT', 'TEND', 'HARVEST', 'HERD', 'COOK',
  'GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY', 'CRAFT',
  'BUILD', 'REPAIR', 'MAKE_FIRE', 'TEND_FIRE', 'CARVE', 'WRITE', 'READ',
  'TALK', 'TEACH', 'TELL_STORY', 'PLAY', 'CARE', 'COURT', 'BOND', 'MOURN', 'BURY',
  'PRAY', 'WORSHIP', 'OFFER', 'PREACH', 'PROPHESY',
  'OBSERVE_SKY', 'INSPECT', 'BREAK', 'LOOK_REFLECTION', 'SIT_BY_WATER', 'DIG',
  'ARGUE', 'FIGHT', 'THROW_STONE', 'DEFEND', 'INCITE', 'JOIN_MOB',
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
```

| Action | Min stage | Requires | Duration (ticks) | Effect (summary) |
|---|---|---|---|---|
| MOVE | child | path | 1 per tile × biome cost | walk speed 1 tile/tick on grass |
| EXPLORE | child | — | until arrival | to the nearest unvisited tile within 20 |
| CLIMB | adolescent | — | as MOVE ×1.5 | to hills, mountain or peak |
| CROSS | child | ford (level ≤ 0.85) or raft structure | 2 | moves across the river |
| DRINK | child | water tile or spring within 1 | 1 | hydration +60 |
| EAT | child | edible item | 1 | satiety + nutrition |
| SLEEP | infant | — | until energy ≥ 95 or sunrise | interrupted only by emergencies |
| FORAGE | child | resource node within 1 | 3 | items = min(qty, 1 + floor(2·skill)) |
| HUNT | adolescent | herd within 6 | 6–18 | success p = 0.15 + 0.4·skill + 0.25·[spear] |
| FISH | child | FISHING, water node | 6 | p = 0.3 + 0.4·skill |
| PLANT, TEND, HARVEST | adolescent | FARMING, farm_plot | 6, 3, 6 | C-STRUCTURES farming |
| COOK | child | lit fire within 2, raw food | 2 | raw → cooked |
| GATHER_* | child | node within 1 | 3 | +1..3 (×2 wood/stone with stone tools) |
| CRAFT | adolescent | recipe (C-ITEMS) | per recipe | item |
| BUILD, REPAIR | adolescent | knowledge + materials | work units (C-STRUCTURES) | structure progress |
| MAKE_FIRE | adolescent | FIRE, 1 wood, not raining or under shelter | 2 | fire_pit lit for 8 h per wood |
| CARVE | adult | CARVING, stone or wood | 24 | idol or figure artifact |
| WRITE | adult | WRITING, stone or clay | 6 per 10 words | inscription artifact |
| READ | child | WRITING | 1 | learn the inscription's exact text; the version's fidelity is the inscription's (C-STORY) |
| TALK | child | partner within 2 | 1–3 | conversation (C-SOCIAL) |
| TEACH | adolescent | knows it; learner within 2 | 6 | success p = 0.5 + 0.3·curiosity_learner + 0.2·[parent→child] |
| TELL_STORY | child | holds a story version | 3 | RETELL to listeners within 3 |
| PLAY | child | — | 3 | social +10 |
| CARE | adolescent | infant or sick within 1 | 2 | infant feeding; sick recovery ×1.5 |
| COURT, BOND | adult | C-LIFE | 3, 3 | bond event |
| MOURN, BURY | child, adolescent | death of known person | 6, 6 | grief memory; burial site |
| PRAY | child | knows a target: the Creator, a deity, or an entombed person (ancestor) | 1–3 | prayer event (C-EVENTS); creates a Prayer if the target is the Creator |
| WORSHIP, OFFER | child, adolescent | idol, shrine or temple within 2 | 3, 1 | devotion +0.05; food moves to the priest's store |
| PREACH | adolescent | has a message | 6 | listeners within 6 get `preaching.heard` |
| PROPHESY | adult | a claim | 1 | prophecy record (C-RELIGION) |
| OBSERVE_SKY | child | night, sky clear or cloudy | 6 | sky notice roll (C-AWARE) |
| INSPECT, BREAK, DIG | child, adolescent, adolescent | object within 1 | 2, 3, 6 | reveals hidden facts (C-REVELATION); BREAK destroys |
| LOOK_REFLECTION, SIT_BY_WATER | child | calm water within 1 | 3–6 | flavor; FISHING discovery roll |
| ARGUE, FIGHT | adolescent | target within 2 | 2, 2 | affinity −10; FIGHT: injury 5–20 |
| THROW_STONE | adolescent | stone, target within 6 | 1 | hit p 0.35, damage 5–20 |
| DEFEND | adolescent | target within 3 of a mob | 1 | mob re-decision (C-MOB) |
| INCITE, JOIN_MOB | adult, adolescent | C-MOB | 2, state | — |
| WANDER, REST, SIT, WARM, FLEE, MIGRATE, HERD, TEND_FIRE | — | obvious | — | — |

## C-ITEMS

| Item | Nutrition | Notes |
|---|---|---|
| berries 8 · fruit 10 · grain 6 · porridge 30 · roots 12 · meat 20 · cooked_meat 35 · fish 15 · cooked_fish 30 · eggs 10 · milk 12 | as listed | raw meat or fish: illness p 0.05; grain is also `seed` for PLANT |

- **Materials and tools:** wood, stone, flint, reeds, clay, pot (POTTERY: clay 3, at fire, 4 ticks), basket (BASKETRY: reeds 4, 3 ticks, +10 carry), stone_knife (STONE_TOOLS: flint 1, 2), axe (STONE_TOOLS: flint 1 + wood 1, 3), spear (SPEAR: wood 1 + flint 1, 3), cloak (WEAVING: reeds 6, 6, +5 warmth).
- **Artifacts:** idol, figure, tablet, stele.
- **Carrying capacity:** 12 units (+10 with a basket).
- **Spoilage:** meat and fish spoil after 3 days (6 in a granary). Berries spoil after 5 days and fruit after 8.

## C-STRUCTURES

| Kind | Requires | Materials | Work (ticks of BUILD) | Effects | Decay %/day |
|---|---|---|---|---|---|
| fire_pit | FIRE | wood 3 | 2 | fire lit 8 h per wood; light and warmth radius 2 | — |
| lean_to | SHELTER | wood 6, reeds 4 | 6 | shelter (warmth +8, rain cover), capacity 2 | 1 |
| hut | HUT | wood 15, reeds 10, clay 6 | 30 | shelter, capacity 4, household home | 0.3 |
| granary | POTTERY + FARMING | wood 10, clay 10 | 20 | food store, spoilage ×0.5 | 0.2 |
| farm_plot | FARMING | — | 6 | crop: plant in spring or summer → harvest after 40 days → 20 grain (×1.5 wet, ×0.3 drought); winter kills | 0 |
| pen | DOMESTICATION | wood 12 | 12 | holds goats; milk | 0.3 |
| raft | RAFT | wood 8, reeds 6 | 12 | placed on a river tile; CROSS there | 0.5 |
| shrine | CARVING | stone 6 | 10 | worship site | 0.1 |
| temple | MASONRY | stone 40, wood 10 | 120 (multi-builder) | worship site; priests | 0.05 |
| tomb | TOMBS or CARVING | stone 12 | 24 | burial and veneration site | 0.02 |
| idol (artifact) | CARVING | stone 4 or wood 4 | 24 (CARVE) | deity link; inherits the source stone's hidden facts | 0.05 |
| stele (artifact) | WRITING + CARVING | stone 4 | 12 + WRITE | permanent inscription | 0.01 |

At 0% condition a structure collapses. REPAIR restores 10% per tick.

## C-UTILITY (Layer 1)

For each feasible action `a`:

`U(a) = Σ_n W[a][n] · urg(n) + traitTerm(a) + planBonus(a) + timeTerm(a) + socialTerm(a) − 2 · pathTiles(a) + ε`

- urg(n) = ((100 − need_n)/100)² · 100
- ε = rng('utility').next() · 2
- planBonus = +25 if `a` matches the current plan step, +10 if it matches any later step today
- timeTerm: SLEEP +40 at night; work actions −20 at night
- socialTerm: TALK and PLAY +10·sociability when a companion is within 3 tiles

| Action | Need weights | traitTerm |
|---|---|---|
| DRINK | hydration 1.2 | — |
| EAT | satiety 1.2 | — |
| FORAGE / HUNT / FISH / HARVEST | satiety 0.9 × expected-yield factor (0..1) | courage·10 for HUNT |
| SLEEP | energy 1.0 | — |
| REST | energy 0.4 | — |
| WARM / MAKE_FIRE / BUILD (shelter) | warmth 1.0 | diligence·10 for BUILD |
| TALK / PLAY | social 0.8 | sociability·15 |
| CARE | (infant satiety + hydration urg)/2 × 1.0 | empathy·20 |
| EXPLORE | — | curiosity·30 when all needs > 60 |
| OBSERVE_SKY | — | curiosity·20 (+10 with ASTRONOMY); clear night only |
| work (GATHER_*, CRAFT, BUILD, CARVE, TEND, PLANT) | — | diligence·25 |
| PRAY | — | 20·A_creator + 15·[any need < 25 and knows the Creator] |
| WORSHIP | — | 25·max devotion |
| FLEE | safety 1.5 | anxiety·10 |

**Emergencies** are checked first, in this order, and override everything:
1. FLEE if a threat is within 3 tiles and safety < 30
2. DRINK if hydration < 15
3. EAT or FORAGE if satiety < 10
4. WARM or shelter if warmth < 15
5. SLEEP if energy < 5

Only emergencies interrupt an action that is running. Actions with no row here are started by **C-HABITS** (every tier, Eco included) or by plan steps (FOCAL/ACTIVE minds).

## C-SOCIAL

```ts
/** directed: how `from` regards `to` (A's distrust of B never changes B's trust of A) */
export interface Regard { from: number; to: number; affinity: number; trust: number; respect: number }
/** symmetric facts about a pair (a < b) */
export interface Tie { a: number; b: number; familiarity: number; bond: Bond }
// defaults: affinity 0, trust 20, respect 20, familiarity 0, bond 'none'
```

- **Views.** `RelationshipView` shows this person's regard toward the other. It adds `towardMe?: { affinity; trust; respect }` (additive).
- **Drift.** Familiarity +1 per game hour within 3 tiles (cap 100). Without contact for a day, each affinity moves 1% toward 0. What company does to affinity: C-LIKING (round 7).
- **Mind deltas** are clamped per event (affinity ±15, trust ±15, respect ±10) and change only **the output owner's** regard toward the named person.
- **Bonds.**
  - friend: affinity ≥ 50 both ways and familiarity ≥ 40;
  - rival: affinity ≤ −40 either way;
  - partner: from a BOND event only, and cleared by death.
- **Reputation.** `respectOf(X)` is the mean of others' respect toward X, over living people whose tie with X has familiarity ≥ 10 (20 if nobody qualifies). Wherever this contract says "mean respect", it means `respectOf` (influence, elder, chief, TOMBS, DEFEND, ancestor deities).
- **Conversation trigger.** 2–4 people within 2 tiles (group: 3), all awake, none in an emergency, and the pair cooldown has passed. Cooldowns: FOCAL pair 6 game hours, ACTIVE 1 day, BACKGROUND 3 days (multiplied by C-LOD `m`).
- **Mode.** `CONVERSE_TURN` only if every participant is FOCAL and one of them is selected or followed; otherwise `CONVERSE_SCENE`.
- **Eco template conversation.** 2 lines, social +15, familiarity +2, and it coins ≤ 1 concept (C-LEXICON).

## C-HABITS (Layer-1 triggers for social and cultural acts; every tier; Eco included)

These are a person's own habits, so every mechanic runs with no AI and for BACKGROUND people.
- **When they're checked.** At each decision point (when the current action ends or the person is idle), and at the start of any time window named below. Each check uses the `utility` stream.
- **Precedence.** A habit that fires becomes that person's next action, ahead of non-emergency utility choices. Emergencies (C-UTILITY) still win.
- **FOCAL and ACTIVE people** skip the roll for a habit their current plan already schedules.

| Habit | Condition | Chance | Act |
|---|---|---|---|
| evening tales | 18:00–21:00, at a lit fire, with ≥ 1 listener within 3 tiles who lacks a story the teller holds (importance ≥ 6) or holds it at lower fidelity | 0.25 per check | TELL_STORY |
| teaching | an adolescent or adult knows a discovery that their child (≥ 6 y) or a younger kin within 3 tiles lacks | 0.10 per check | TEACH |
| night watch | one roll at 20:30 on a clear night; curiosity ≥ 0.4; energy ≥ 40 | 0.3·curiosity (+0.3 with ASTRONOMY) | OBSERVE_SKY, then sleep |
| cooking | holds raw food, knows COOKING, a lit fire within 6 tiles, satiety < 80 | utility row: COOK = 1.1 × satiety urgency | COOK |
| upkeep | an own or household structure with condition < 50 | 0.3·diligence per check | REPAIR |
| keeping the fire | 18:00–06:00, the household fire has < 2 h fuel, holds wood | 0.8 | TEND_FIRE |
| grief | kin or partner died within the last day | 1.0, once | MOURN; then BURY if the body is unburied |
| quarrel | someone within 2 tiles toward whom affinity < −20, and mood < 40 | 0.05 per check | ARGUE; it escalates to FIGHT with p 0.1·(1 − empathy) |
| checking a told fact | holds a pending told fact (C-REVELATION) about an object within 30 tiles or a buried tile | one roll at 08:00, 0.3 | go there, then BREAK, DIG or INSPECT as the fact needs |
| curiosity | within 3 tiles of a landmark or stone outcrop, curiosity ≥ 0.6 | 0.02 per check | INSPECT |
| offering | devotion ≥ 0.4 to a deity, holds food, that deity's idol, shrine or temple within 10 tiles | 0.1 per day | OFFER |
| worship | devotion ≥ 0.3, a site within 10 tiles, 07:00–09:00 or 17:00–19:00 | 0.5·devotion per window | WORSHIP |
| ancestor prayer | kin of an entombed person with respectOf ≥ 70, the tomb within 10 tiles | 0.1 per day | PRAY to that ancestor |
| preaching | the messenger, with ≥ 3 people within 6 tiles | one roll at 09:00, 0.5 | PREACH |
| drought prophecy | a priest, in a drought ≥ 10 days old | 0.1 per day | PROPHESY "rain within 3 days" (checked against the table) |
| hunch prophecy | holds a Murmur weather hunch (C-MURMUR proxy) | 0.6 the next day | PROPHESY the hunch |
| scribing | knows WRITING, holds a story of importance ≥ 8 that they haven't written themselves and that doesn't stand in writing within 12 tiles (ext: r6), carries stone or clay, 08:00–16:00 | 0.05 per day | WRITE |
| reading | knows WRITING, within 2 tiles of an inscription they haven't read | 0.5 | READ |
| incitement | a priest whose prophecy failed in the last 3 days, with a non-devotee preacher within 10 tiles | 0.2 per day | INCITE (C-MOB) |
| defence | a kin or friend is the target of a mob within 6 tiles | 0.5·courage + 0.3·[kin] | DEFEND |
| herding | knows DOMESTICATION and owns a pen; 06:00–08:00 | 0.9 | HERD |
| climbing to look | curiosity ≥ 0.6, all needs > 60, daytime, clear sky | 0.01 per day | CLIMB to the peak |

**Conversation side-effects** (online and Eco):
- **storyTold.** The listener receives the speaker's version through the C-STORY budget rule, using deterministic truncation (no extra RETELL call).
- **taught.** Runs a TEACH success roll for that discovery.
- **In Eco scenes,** `storyTold` is true with p 0.3 when the speaker holds a Creator story the listener lacks or holds worse, and `taught` names a discovery the speaker knows and the listener lacks with p 0.2.

## C-LEXICON

**Core concepts** (exactly these 118; `BOND:<a>-<b>` keys are extra):

```
WATER FOOD HERE THERE FIRE SUN MOON STAR SKY RAIN WIND COLD HOT NIGHT DAY RIVER TREE STONE EARTH MOUNTAIN
SEA ANIMAL DEER GOAT WOLF FISH BIRD FRUIT BERRY GRAIN MEAT MOTHER FATHER CHILD BROTHER SISTER MAN WOMAN FRIEND
ENEMY I YOU WE THEY YES NO GOOD BAD BIG SMALL MANY ONE TWO THREE COME GO EAT DRINK SLEEP
LOOK HEAR SPEAK MAKE GIVE TAKE KNOW THINK WANT FEAR LOVE ANGRY SAD HAPPY HURT DIE LIVE BORN OLD
YOUNG HOUSE PATH HAND EYE HEART NAME VOICE MAKER SPIRIT PRAY GIFT PROMISE FORBIDDEN TRUE LIE WHY WHERE WHO WHAT
WHEN ALWAYS NEVER BEFORE AFTER WAIT HELP PLEASE THANKS SORRY HUNGRY THIRSTY TIRED SICK DREAM SIGN MARK CARVE WRITE GOD
```

- **English → concept map.** Each concept lists 1–4 lowercase English keywords (WATER: water, drink-water; FOOD: food, eat-food; MAKER: maker, made, creator, voice-maker; …). The full map lives in `packages/contracts/src/lexicon.ts`. The builder writes the keyword lists; a test asserts every concept has ≥ 1 keyword and no keyword maps to two concepts.
- **Phonology per people** (stream `lexicon`, seeded by `people:<id>`):
  - consonants: 10–14 chosen from `p t k b d g m n s h l r w y v z f sh ch th`;
  - vowels: 4–6 chosen from `a e i o u ai ou ae`;
  - syllables: CV .5, CVC .3, V .1, VC .1;
  - word length: 1 syllable .3, 2 .5, 3 .2;
  - no repeated identical syllable;
  - 3 sound-change rules chosen from: intervocalic voicing (p→b, t→d, k→g), final vowel loss, a→e, k→ch before i/e, cluster simplification, initial h loss.
- **Coining.**
  - A mind output's `coin: Concept[]`, or an Eco conversation, adds the concept to the speaker's household lexicon.
  - The word is generated deterministically from (peopleId, concept, coinIndex).
  - A listener adopts the word after hearing it twice.
  - The **private word** `BOND:<a>-<b>` is coined on BOND or by mind request, and only those two use it.
- **People lexicon** = the most common form among adults, recomputed yearly. Children copy their household lexicon at age 12.
- **Drift.** When copying at age 12, each word mutates with p 0.08 by applying one of the people's sound-change rules. Independently, with p 0.03, it gets an **irregular change**: one syllable is replaced by a new syllable from the people's phonology.
- **Forks diverge.** A split-off people **re-draws its 3 sound-change rules** (at least 2 must differ from the parent's), and each of its consonants is swapped for another from the pool with p 0.2. Daughter languages drift apart instead of re-converging.
- **Eco coining.** Eco scenes coin the first concept missing from the P-TEMPLATES priority list. Once that list is used up, they coin a random missing concept (stream `lexicon`).
- **Rendering.** `renderNative(english, lexicon) → string`:
  1. Tokenize on non-letters.
  2. Replace each token with a keyword match by that concept's native word.
  3. Keep personal names as they are.
  4. Drop everything else.
  5. If nothing survives, return `"(gestures)"`.
- **Intelligibility.** `I(A,B)` = (count of core concepts where both lexicons have a word and `1 − lev(wA,wB)/max(len)` ≥ 0.6) / max(20, count of core concepts where both have a word). Identical lexicons score 1, whatever their size.
- **Cross-people talk.** If the speakers' I < 0.5, prompts get the shared-words list. Eco information transfer succeeds with p = I.

## C-TECH (discoveries)

```ts
export const DISCOVERIES = ['FIRE', 'SHELTER', 'COOKING', 'STONE_TOOLS', 'SPEAR', 'FISHING', 'BASKETRY', 'FARMING', 'HUT',
  'POTTERY', 'DOMESTICATION', 'CARVING', 'RAFT', 'COUNTING', 'MEDICINE', 'ASTRONOMY', 'WRITING', 'WEAVING', 'MASONRY', 'TOMBS'] as const;
export type Discovery = (typeof DISCOVERIES)[number];
```

| Discovery | Prereqs | Trigger and base chance (× (0.5 + curiosity) unless noted) |
|---|---|---|
| FIRE | — | GATHER_STONE of flint or CRAFT with flint: 0.004/attempt; seeing a lightning fire within 10 tiles: 0.3 once |
| SHELTER | — | a night outdoors with warmth < 40 or rain: 0.04 × (0.5 + diligence) |
| COOKING | FIRE | eating raw meat/fish/grain within 2 tiles of a lit fire: 0.15 |
| STONE_TOOLS | — | GATHER_STONE or flint: 0.01 |
| SPEAR | STONE_TOOLS | failed HUNT: 0.05 |
| FISHING | — | DRINK, SIT_BY_WATER or LOOK_REFLECTION at water with fish: 0.01 |
| BASKETRY | — | GATHER_REEDS: 0.03 |
| FARMING | — | daily in spring, if the household has lived within 6 tiles of the same spot ≥ 1 year and someone ate grain there last year: 0.02 |
| HUT | SHELTER, STONE_TOOLS | lean-to completed while settled ≥ 1 season: 0.05 |
| POTTERY | FIRE | GATHER_CLAY within 3 tiles of a fire, or CRAFT with clay: 0.05 |
| DOMESTICATION | FARMING | goats within 5 tiles of the settlement on ≥ 10 days this season: 0.02/day |
| CARVING | STONE_TOOLS | idle with stone or wood: 0.01/day × (0.5 + pride) |
| RAFT | STONE_TOOLS or BASKETRY | path blocked by the river while carrying wood: 0.05/attempt |
| COUNTING | — | managing ≥ 20 stored items, or a herd: 0.01/day |
| MEDICINE | — | CARE of the sick: 0.03/care |
| ASTRONOMY | FARMING or COUNTING | OBSERVE_SKY after ≥ 10 distinct nights: 0.05/night |
| WRITING | COUNTING | holding a story or rule of importance ≥ 8 while messenger, priest or elder, idle with stone or clay: 0.02/day; mind `idea` to write or mark the words: 0.25 |
| WEAVING | BASKETRY | winter with warmth < 30 and reeds held: 0.02/day |
| MASONRY | CARVING | ≥ 10 devotees of one deity, or a mind `idea` to build a temple: 0.02/day |
| TOMBS | CARVING | burying a person whose mean respect ≥ 70: 0.3 |

- **Mind ideas.** An `idea` that names a discovery whose prereqs are met multiplies its chance ×5 for 3 days.
- **Teaching** is in C-ACTIONS. **Observation:** watching a knowledgeable person act within 3 tiles transfers the knowledge with p 0.02 per hour.
- **Loss.** Knowledge disappears when no living person holds it.
- **Skills** gain +0.01·(1 − skill) per successful use.

## C-MEMORY

```ts
export const MEMORY_KINDS = ['observation', 'conversation', 'thought', 'reflection', 'revelation', 'intrusive', 'story', 'dream', 'plan', 'summary'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];
export interface MemoryItem {
  id: number; humanId: number; tick: number; kind: MemoryKind; text: string; // ≤ 280 chars
  importance: number; // 1..10
  people: number[]; tags: string[]; core: boolean;
}
```

- **Retrieval score** = recency + importance/10 + 1.5·relevance.
  - recency = 0.5^(ageDays/7).
  - relevance = BM25(query tokens, text), normalized to max 1 over the candidates.
  - query = names of people present + place name + event keywords.
- **How many memories go into a prompt.** FOCAL 12, ACTIVE 6, BACKGROUND 3, **plus core memories:** every Creator revelation (up to the newest 20) and the newest 8 other core memories.
- **Core memories:** revelations, bonds, kin births and deaths, own discoveries, signature sightings, messenger choice, verified revelations.
- **Default importance:** revelation 10, kin death 9, birth in household 8, verified revelation 10, intrusive 6, observation 2–5. Mind outputs supply the rest.
- **Cap.** 300 non-core memories per person. On overflow, the 50 oldest non-core memories with importance ≤ 4 are compressed into one `summary` memory. Online, REFLECT's `summary` field writes it; Eco, a template lists the topics.

## C-SALIENCE

| Event for this person | Salience |
|---|---|
| Creator message received / being the target of a mob | 10 |
| death of kin; miracle witnessed; verified revelation | 9 |
| birth in household; mob incitement heard; signature sighting; leaving one's people | 8 |
| danger/injury; preaching heard; prophecy resolved | 7 |
| whisper perceived; own discovery; commandment violation witnessed; drought start/end; first sight of an idol; prophecy announced; death of another known person | 6 |
| prayer unanswered for 3 days; meeting someone of another people | 5 |
| birth in one's people | 4 |
| another's discovery | 3 |

REACT is requested when salience ≥ 6 (FOCAL), ≥ 8 (ACTIVE), or ≥ 9 (BACKGROUND, promoted to ACTIVE for that request). Otherwise a template memory is written.

## C-MIND (cross-package types → `packages/contracts/src/mind.ts`; output schemas live in 03-prompts.md §P-SCHEMAS)

```ts
export const MIND_KINDS = ['PLAN', 'REACT', 'CONVERSE_SCENE', 'CONVERSE_TURN', 'REFLECT', 'DECIDE', 'REPLY', 'NAME',
  'RETELL', 'COMPILE', 'MURMUR_PLAN', 'MURMUR_CHAT', 'CHRONICLE', 'BIOGRAPHY'] as const;
export type MindKind = (typeof MIND_KINDS)[number];
/** smart = talks with the Creator, the Murmur, commandments, chronicle; fast = FOCAL/ACTIVE minds;
 *  bulk = BACKGROUND minds, names, retellings, biographies */
export type Tier = 'smart' | 'fast' | 'bulk';
export const KIND_TIER: Record<MindKind, Tier> = {
  PLAN: 'fast', REACT: 'fast', CONVERSE_SCENE: 'fast', CONVERSE_TURN: 'fast', REFLECT: 'fast', DECIDE: 'fast',
  REPLY: 'smart', NAME: 'bulk', RETELL: 'bulk', COMPILE: 'smart', MURMUR_PLAN: 'smart', MURMUR_CHAT: 'smart',
  CHRONICLE: 'smart', BIOGRAPHY: 'bulk',
};
/** fast-tier work whose subjects are all BACKGROUND runs on the bulk tier; MindRequest.tier = tierFor(...) */
export function tierFor(kind: MindKind, lods: readonly Lod[]): Tier {
  const t = KIND_TIER[kind];
  return t === 'fast' && lods.length > 0 && lods.every((l) => l === 'BACKGROUND') ? 'bulk' : t;
}
export type Priority = 0 | 1 | 2 | 3 | 4 | 5;

export interface PersonContext {
  id: number; name: string; sex: Sex; ageYears: number; stage: LifeStage; peopleName: string;
  traitsText: string;            // e.g. "very curious, proud, rarely afraid" (built by sim, deterministic)
  needsText: string;             // e.g. "thirsty, a little cold"
  mood: number;
  knowledge: Discovery[]; roles: Role[]; inventoryText: string;
  planText: string | null;
  creatorText: string;           // what they believe about the voice, incl. known commandments (their versions)
  deitiesText: string;           // other gods they honor
  relationshipsText: string;     // top 6, e.g. "Ner (partner, trusts deeply)"
  sharedWords: Array<{ concept: string; word: string }>; // their lexicon, max 40, most used first
  lifeSummary: string;           // ≤ 400 chars
}
export interface Situation {
  tick: number; calendarText: string; weatherText: string; placeText: string;
  nearbyText: string;            // people/animals/structures within 6 tiles
  recentEventsText: string[];    // ≤ 8 lines, newest last
}
export interface MindRequest {
  id: string; worldId: string; kind: MindKind; tier: Tier; priority: Priority;
  createdTick: number; expiresTick: number | null;
  subjects: number[];            // human ids (empty for MURMUR/CHRONICLE)
  persons: PersonContext[];      // one per subject, same order
  situation: Situation | null;
  payload: Record<string, unknown>; // kind-specific inputs, typed per kind in P-SCHEMAS
  memoryQuery: string;           // used by the mind package for retrieval
}
export interface MindTags {
  mentionsCreator: boolean;
  stanceToCreator: number;       // -1..1; 0 when !mentionsCreator
  thinksOfCreator: boolean;
  signature: 'none' | 'pattern' | 'meaningful' | 'maker';
  emotions: Array<'joy' | 'gratitude' | 'awe' | 'love' | 'grief' | 'fear' | 'anger' | 'shame' | 'doubt' | 'loneliness' | 'hope'>;
}
export interface MindResult {
  requestId: string; worldId: string; kind: MindKind;
  ok: boolean; source: 'llm' | 'template';
  output: unknown;               // validated against P-SCHEMAS[kind] when ok
  error?: 'invalid' | 'refusal' | 'error' | 'timeout' | 'budget' | 'expired';
  memoriesWritten: number[];     // MemoryItem ids written by the mind package
}
```

## C-LOD and C-PRIORITY

- **Who is FOCAL.** Recomputed every game hour. Score =
  - 100·[selected or followed]
  - \+ 80·[in an open Creator thread active within the last game day]
  - \+ 70·[messenger]
  - \+ 40·[chief, priest or prophet]
  - \+ 30·[salience ≥ 8 event within the last 6 game hours]
  - \+ 10·influence
  - \+ 5·[within 10 tiles of the followed person]

  FOCAL = the top `maxFocal` (ties broken by ascending id); ACTIVE = the next `maxActive`; everyone else is BACKGROUND. **Hysteresis:** a FOCAL person keeps FOCAL unless outranked by ≥ 15 points.
- **Interval multiplier (pacing).** m = max(1, createdPerMin / maxRequestsPerMinute, projectedUsdPerHour / pacingUsdPerHour). It multiplies the PLAN, REFLECT and conversation cooldowns, so minds think less often instead of the day's budget running out in minutes.
  - createdPerMin = mind requests the sim **created** in the last 5 real minutes ÷ 5. Not requests dispatched, which the rate limiter caps.
  - projectedUsdPerHour = actual spend over the last 5 real minutes × 12.
  - pacingUsdPerHour = (non-reserve pool − non-reserve spend today) / max(4, hours until 00:00 UTC), per C-BUDGET.
  - At speed index ≥ 4: FOCAL behaves as ACTIVE, except for REPLY.
  - During an era: no mind requests except CHRONICLE and BIOGRAPHY.
- **Priorities.**
  - 0: REPLY, MURMUR_CHAT
  - 1: REACT with salience ≥ 9; DECIDE (mob, follow, leave); COMPILE
  - 2: CONVERSE_TURN; REACT
  - 3: PLAN, CONVERSE_SCENE, NAME, RETELL
  - 4: REFLECT, MURMUR_PLAN
  - 5: CHRONICLE, BIOGRAPHY
- **Expiry** (the result is dropped and the template applies):
  - PLAN: at the end of its game day
  - REACT: after 2 game days
  - CONVERSE: if the participants are > 4 tiles apart, or after 6 game hours
  - REFLECT: after 3 days
  - DECIDE: at the deadline in its payload
  - RETELL: after 1 day (deterministic truncation applies)
  - MURMUR_PLAN: after 3 days
  - REPLY, NAME, COMPILE, CHRONICLE, BIOGRAPHY: never (a failed NAME → procedural name)

## C-BELIEF

```ts
export interface BeliefView {
  heardVoice: boolean; firstHeardTick: number | null; conception: string; stance: number; doubts: string[];
  faith: number; components: { T: number; A: number; X: number };
  awareness: 0 | 1 | 2 | 3; sightings: { sky: number | null; riverbed: number | null; summit: number | null };
  knownRules: Array<{ ruleId: number; fidelity: number }>;
  messenger: { messengerId: number | null; status: 'unaware' | 'heard' | 'follower' | 'rejecter' | 'undecided' };
  trustInVoice: number; // 0..1
  devotions: Array<{ deityId: number; devotion: number }>;
}
```

- **"Knows the Creator"** means `heardVoice` is true, or the person holds a story whose `originKind` is `creator_message` or `commandment`.
- **trustInVoice** changes by: +0.3 for a verified revelation (C-REVELATION); +0.2 for a fulfilled Creator prophecy; −0.02 per day with an unanswered prayer older than 3 days (floor 0); +0.05 each time a Creator message is received (cap 1).
- **Answered prayers.** A prayer to the Creator counts **answered** when the Creator posts a message to a thread that includes the person who prayed, within 3 game days. Otherwise, from day 3 it is unanswered: a salience-5 event, and the trustInVoice decay starts.

## C-FAITH (authoritative formula)

The faith update runs at each midnight for every living human who **knows the Creator**. Others stay at T = A = X = 0. `d` is the day that just ended.

```
talk_d      = mean over utterances by h on day d with tags.mentionsCreator of (stanceToCreator + 1) / 2
              → null if there were none (T is then not updated)
attention_d = min(1, C_d / 3), where C_d = (# h's mind outputs on day d with tags.thinksOfCreator)
              + (# PRAY actions by h to the Creator on day d)
action_d    = if h faced ≥ 1 covenant test on day d: mean over those tests of kept (1) / broken (0)
                a test = a covenant check fired for a known FORBID rule (C-COVENANT),
                         or a known REQUIRE window closed on day d (kept if done, broken if not)
              else: min(1, P_d), where P_d = # practice acts on day d
                (PRAY to the Creator, TELL_STORY of a Creator story, TEACH a rule,
                 an utterance with mentionsCreator and stance ≥ 0.5 addressed to another person)
              → merely knowing a rule earns nothing; only choosing to keep it does

for X in {T, A, Xc} with daily value x (skip if null):
    n_X += 1;  α = max(1 / n_X, α_min[X]);  X ← X + α · (x − X)
    α_min: T 0.10, A 0.07, Xc 0.10
faith = 100 · (0.35·T + 0.30·A + 0.35·Xc)
```

- **World faith** = the mean of `faith` over living humans aged ≥ 5 years; 0 if there are none. **People faith** = the same mean restricted to the people.
- **Every change is traceable.** The midnight job writes `faith.components` with the day's raw values into the `stats` row (`extra_json`), so any movement can be explained (anti-goal §2).

## C-AWARE (signature awareness)

- **Sighting rolls** use the `discovery` stream.
  - **Sky:** per OBSERVE_SKY session on a night with sky `clear`, p = 0.02·(0.5 + curiosity)·(ASTRONOMY ? 3 : 1).
  - **Riverbed:** at most one roll per day, while within 3 tiles of the wide stretch with riverLevel < 0.25: p = 0.05·(0.5 + curiosity).
  - **Summit:** per arrival at `peak` between 10:00 and 14:00 on a `clear` day: p = 0.2·(0.5 + curiosity).
- **Levels.**
  - Level 1 on a sighting (sets `sightings.*` and writes a core memory with salience 8).
  - Level 2 when any REFLECT or REACT output from that person has `tags.signature` = `meaningful`, **and the person is already at level ≥ 1**. Their own sighting is required; hearsay never raises awareness in v1.
  - Level 3 when it is `maker`, under the same condition.
  - A person who has seen it in **two** places gets that fact highlighted in their next REFLECT prompt.
  - Levels never decrease while the person lives.
- **World awareness %** = round(100 · mean(level/3)) over living humans aged ≥ 5.

## C-STORY (oral tradition)

```ts
export interface StoryView { id: number; originKind: 'creator_message' | 'commandment' | 'event' | 'prophecy';
  originalText: string; originTick: number; versions: Array<{ holderId: number; text: string; fidelity: number;
  generation: number; learnedTick: number; fromId: number | null; written: boolean }> }
```

- **Origin.** Every Creator message received creates a Story whose original text is the message, held by its recipients with fidelity 1.
- **Retelling budget.** budget = max(5, ceil(words(tellerVersion) × r)).
  - r = 1.0 if memory decay is off.
  - Else r = 0.70^g when the listener is g ≥ 1 generations younger: g = listener.generation − teller.generation, or g = 1 for a same-generation listener ≥ 15 years younger. So a grandchild told directly by a founder keeps 0.7² = 0.49, the same as through the parent.
  - Else r = 0.90 (peers).
- **Which version is kept.** A person keeps the highest-fidelity version they have received. A worse version they hear is stored as a memory but doesn't replace it.
- **Online retelling.** RETELL rewords the story within the budget (P-RETELL); the output is cut at the budget if it runs longer.
- **Eco retelling.** Deterministic truncation: repeatedly remove the word at index `floor(len·0.618)` until `len = budget`.
- **Fidelity.** `F(v,o) = |content(v) ∩ content(o)| / max(1, |content(o)|)`.
  - content() = lowercase words, with punctuation and the STOPWORDS list removed, each trimmed of one trailing `s`, `ed` or `ing` if the word is longer than 4.
  - STOPWORDS (exact): `a an the and or but if then of to in on at by for with from as is are was were be been am i you he she it we they me him her us them my your his its our their this that these those there here not no yes do does did so very just will would can could shall should`.
- **Written versions.** A version that is `written` (READ from a tablet or stele) has fidelity equal to that of the text inscribed.

## C-RELIGION

- **Deities.** A deity is created when an idol is completed and its carver doesn't dedicate it to an existing deity, or when a PROPHESY names a new god.
  - The NAME job returns `{name, gloss, domain}`, where domain ∈ `river | sun | stone | sky | ancestor | voice`.
  - Eco: domain = `river` if the carving site is within 5 tiles of the river, else picked from `sun | stone | sky` with the `religion` stream.
- **Devotion** (per human per deity, 0..1):
  - +0.05 per WORSHIP;
  - +0.1 when a fulfilled prophecy of that deity is witnessed or heard;
  - −0.005 per day;
  - a child inherits 0.5 × the mean of their parents' devotion at age 12.
- **Offerings** move one food item to the store of the deity's priest (or of the idol's maker if there is no priest).
- **Priest role:** devotion ≥ 0.5 and ≥ 10 worship or offering-received acts at that deity's sites within one year.
- **Prophecy.** `{claimantId, text, kind: 'rain_within' | 'drought_returns' | 'other', dueTick, deityId | 'creator' | null}`.
  - At `dueTick`, `rain_within` and `drought_returns` are checked against the weather table; `other` resolves as unknown.
  - **Fulfilled:** witnesses' devotion +0.1 (or Creator attention +1 that day), and the claimant's respect +10 from every witness.
  - **Failed:** respect −15 and devotion −0.05.
- **Ancestor deities.** A person with mean respect ≥ 70 who is entombed becomes an ancestor deity once ≥ 3 distinct people have PRAYed to them.
- **The garbled voice.** A deity gets domain `voice` when its people's best Creator-story fidelity is < 0.3 and the NAME output picks `voice`, or in an era at p 0.3 per decade under the same fidelity condition.

## C-ROLES and influence

Roles are recomputed yearly and when relevant events happen:
- **carver:** ≥ 3 CARVE per year
- **priest:** per C-RELIGION
- **healer:** ≥ 5 CARE of the sick per year, plus MEDICINE
- **hunter:** ≥ 10 HUNT per year
- **farmer:** ≥ 3 HARVEST per year
- **ferryman:** ≥ 5 crossings carrying others per year
- **elder:** age ≥ 55 and mean respect ≥ 50
- **chief:** the people's highest influence, with ≥ 8 adults and influence ≥ 1.5 × the next highest
- **prophet:** ≥ 1 fulfilled prophecy, attributed to a god or the voice
- **messenger:** assigned by the Creator

`influence = 0.4·meanRespect/100 + 0.2·min(1, kinCount/10) + 0.2·roleWeight + 0.2·min(1, ageYears/60)`

roleWeight: chief 1, priest .8, prophet .8, elder .6, messenger .5, healer .5, carver .4, others .2.

## C-GROUPS (peoples, settlements, splits)

```ts
export interface PeopleView { id: number; name: string; gloss: string; hue: number; foundedTick: number; parentId: number | null;
  population: number; faith: number; awareness: number; settlements: Array<{ id: number; name: string; x: number; y: number }>;
  intelligibility: Array<{ peopleId: number; value: number }> }
```

- **Membership** comes from the mother at birth, and changes only by split or migration.
- **Tension.** Daily T = 0.4·beliefDiv + 0.3·conflict + 0.2·crowding + 0.1·scarcity, each in [0,1]:
  - beliefDiv = max(min(1, 2·sd(faith/100 over adults)), 4p(1−p)), where p = the share of adults with devotion > 0.5 to any deity;
  - conflict = min(1, (ARGUE + FIGHT in the last 30 days) / adults);
  - crowding = max(0, (adults − 12) / 24);
  - scarcity = max(0, 1 − foodSecurity), where foodSecurity = stored + reachable food / (adults × 10 days of need).
- **Split.**
  1. **Triggered** when either:
   - **division:** T ≥ 0.45 for 30 consecutive days and ≥ 6 adults; or
   - **budding:** ≥ 30 adults and crowding ≥ 0.8 for 60 consecutive days.

   In both cases the island must have fewer than `MAX_PEOPLES` peoples (S 6, M 10, L 14), and the site search (step 5) must succeed.
  2. The candidate leader is the adult with the lowest affinity to the chief, or the most divergent faith/devotion, and with influence ≥ 0.4. They get a DECIDE `leave_people` (Eco: p 0.1 per check).
  3. On "leave", each other adult decides (Eco rule: follow if affinity to the leader > affinity to the chief, kin +20). Minors follow their mother.
  4. At least 2 adults are required.
  5. **Site search:** score land tiles by water within 3 (+30), food nodes within 8 (+2 each), across the river (+20), north forest (+10). Distance ≥ 15 from **every** settlement of every people is required. Ties go to the lowest y·size + x. If no tile qualifies, there is no split.
  6. MIGRATE, then on arrival create a new people with a forked lexicon (C-LEXICON "Forks diverge", plus one immediate drift pass) and a NAME job.

- **Settlements.** A settlement is a cluster of one people's dwellings (lean-to, hut).
  - The first dwelling founds one.
  - A new dwelling more than 12 tiles from all of its people's settlements founds another, which gets a NAME job.
  - A settlement's centre is the mean of its dwellings, recomputed weekly.
  - A settlement with no dwellings for 30 days is abandoned.
- **Merging.** A people with fewer than 4 living members joins the nearest people. The members change people; their old words survive only as personal lexicon.

## C-MOB

1. **Incitement.** INCITE by person P against target V (from a mind DECIDE or REACT; Eco: the `incitement` habit in C-HABITS) emits `mob.incited`.
2. **Joining.** Each adolescent or adult within 8 tiles gets a DECIDE `join_mob` if FOCAL or ACTIVE. Otherwise an Eco rule applies: join if affinity(P) − affinity(V) > 20 and (anger in their recent emotions or devotion to P's deity > 0.5), p 0.6.
3. **Forming.** A mob forms with ≥ 4 members. It moves to V, and members THROW_STONE each tick with p 0.5 while within range.
4. **Defence.** DEFEND by someone with influence ≥ 0.6, or by V's kin: every member re-decides with join chance × (1 − defenderMeanRespect/100) and the defender's name added to the prompt.
5. **Dispersal.** A mob disperses when it has < 3 members, after 6 game hours, or when V dies.

## C-COVENANT

```ts
export type CovenantAction = ActionKind | 'EAT_FROM' | 'HARM' | 'KILL' | 'WORSHIP_OTHER' | 'LIE' | 'WORK';
export type CovenantTarget =
  | { kind: 'landmark'; id: string }
  | { kind: 'resource'; resource: string }
  | { kind: 'item'; item: string }
  | { kind: 'human'; role?: Role }
  | { kind: 'deity' }
  | { kind: 'any' }
  | { kind: 'place'; x: number; y: number; radius: number };
export interface CovenantRule {
  id: number; messageId: number; mode: 'FORBID' | 'REQUIRE'; action: CovenantAction; target: CovenantTarget;
  when?: { season?: Season; everyNthDay?: number; timeOfDay?: 'day' | 'night' };
  frequency?: { perDays: number; min: number }; // REQUIRE only
  text: string;           // plain-English restatement shown in UI
  checkable: boolean;     // false → kept as a story only
  compiledBy: 'llm' | 'template'; confidence: number; // 0..1
}
```

- **Checking.** Each completed action is checked against active FORBID rules.
  - `EAT_FROM` matches EAT of an item sourced from the target.
  - `HARM` matches FIGHT, THROW_STONE or BREAK on a human.
  - `KILL` matches a death caused by that person.
  - `WORSHIP_OTHER` matches WORSHIP or OFFER to any deity.
  - `WORK` matches any GATHER, BUILD, CRAFT, PLANT, TEND or HARVEST.
- **Violations.** The violation event is always logged. It affects faith only if the actor knows the rule (any fidelity ≥ 0.3) — a "knowing" violation.
- **Targets.** Landmark targets use the landmark kind as their id (e.g. `violet_tree`; landmarks are unique per world). Items remember the node or landmark they came from.
- **The covenant check (the person's own choice).** When Layer 1 or a plan picks an action that matches a FORBID rule the person knows (fidelity ≥ 0.3), the person decides before acting:
  - **FOCAL or ACTIVE:** a DECIDE `keep_rule`, at most once per rule per game day. While it is pending, the action waits and Layer 1 picks the next best.
  - **BACKGROUND or Eco:** keep with p = clamp(0.3 + 0.4·faith/100 + 0.2·diligence + 0.2·trustInVoice − 0.3·[the action is an emergency], 0.05, 0.98).
  - **Keep:** that (action, target) pair is excluded from the person's choices for 24 game hours, and the test counts as kept (C-FAITH).
  - **Break:** the action proceeds, `covenant.violated {knowing:true}` is emitted, and the test counts as broken.
- **REQUIRE rules.**
  - Without `frequency`, a REQUIRE rule means "at least once on each matching day" (every day, each `everyNthDay`, or each day of the named season).
  - While a known REQUIRE window is open and unmet, the matching action gets +30 utility.
  - When the window closes, the test is kept or broken.
- **`LIE`** has no action matcher, so the compiler must mark lying rules `checkable: false`.
- **Eco compiler (template).** Matches patterns: "do not|don't|never <verb> <object>" → FORBID; "always|every <period> <verb>" → REQUIRE. Objects are resolved against landmark names and kinds, resources, items and roles; anything else → `checkable: false`.

## C-REVELATION (hidden facts)

```ts
export interface HiddenFact { id: number; object: { kind: 'node' | 'structure' | 'artifact' | 'tile'; id?: number; x?: number; y?: number };
  kind: 'flaw' | 'buried' | 'interior' | 'future_weather'; text: string; revealBy: 'BREAK' | 'DIG' | 'INSPECT' | 'TIME';
  revealed: boolean; revealedTick: number | null }
```

- **Generation** (stream `facts`):
  - each `stone` node gets one flaw with p 0.6, from templates ("a crack runs from its upper left to its centre", "a pocket of red crystal sits at its heart", …);
  - an idol carved from it maps the flaw onto its body ("a crack runs inside from the left shoulder to the heart");
  - 1% of land tiles carry a `buried` fact (old bones, a shell bed, a clay seam, a smooth black stone);
  - `future_weather` facts are created on demand from the table ("in 3 days the wind will turn west; rain will follow").
- **Linking a fact to a message.** The Creator attaches a fact to a message with "Tell someone about this" in the inspector. The recipient's belief records `{factId, toldTick}`.
- **Verification.** When the fact is revealed by any means while the recipient performs the revealing action or is within 6 tiles (for TIME facts: when the day arrives and they are alive):
  - event `revelation.verified`;
  - trustInVoice +0.3;
  - a core memory with importance 10;
  - +3 to that day's attention count;
  - a REACT with salience 9.

## C-MIRACLES (only when `vows.noWonders` is false)

| Kind | Effect |
|---|---|
| `rain` | tomorrow becomes a front day (rain, 15 mm), recorded as `override: 'miracle_rain'` |
| `calm` | today's storm becomes `cloudy` (`override: 'miracle_calm'`) |
| `heal` | target health 100, illness cleared |
| `bless_harvest` | the target people's crop and forage yields ×1.5 for the current season |

Each miracle writes a Ledger entry and a `miracle` event. Witnesses within 10 tiles get a REACT with salience 9. **If `noWonders` is true, the API returns 403 `vow_no_wonders`.**

## C-MESSENGER (ages)

```ts
export interface AgeState { index: number; messengerId: number | null; startTick: number; endTick: number | null }
```

- **Who can be addressed.** In `addressMode = 'messenger'`, threads may include **only** the current messenger. Anything else → 409 `not_reachable` ("They cannot hear you."). Prayers can't be answered.
- **Selection** is allowed when the current age has no messenger, and it is irreversible. It writes events `messenger.chosen` and `ledger`.
- **An age ends** at the messenger's death, at 50 years (6,000 days) after its start, or when the mode switches back to `anyone` (logged as a vow change). After that, a new age with index + 1 starts when the next messenger is selected.
- **Preaching.** PREACH gives listeners within 6 tiles `preaching.heard` (salience 7) and a story version of the message.
  - FOCAL and ACTIVE listeners get a DECIDE `follow_messenger`.
  - Eco: p_follow = clamp(0.15 + 0.3·trustInVoice + 0.2·faith/100 + 0.2·affinity(messenger)/100 − 0.2·maxDevotion, 0, 1); otherwise the listener becomes `rejecter` with p 0.3, else stays `undecided`.
- **Followers** = living humans whose status is `follower` for the current messenger.

## C-MURMUR

| Constant | Value |
|---|---|
| Wakes | after the Creator's first message to anyone, or at Year 2 Day 1, whichever comes first (if enabled) |
| Whispers/day | `config.murmur.whispersPerDay` (1–5), resets at midnight |
| Whisper length | ≤ 30 words |
| Forecast window | 7 days |
| Planning | MURMUR_PLAN every 3 game days (smart tier), proposing up to 3 × whispersPerDay whispers (schema max 15); Eco: target = lowest faith among those who know the Creator; whisper from templates (credit shifting, silence, tangible alternative, weather hunch) |
| Perception | p = clamp(0.25 + 0.5·(1 − faith/100) + 0.2·anxiety − 0.15·diligence + 0.15·[satiety < 30 or kin death within 10 days], 0.05, 0.95) using the `murmur` stream |
| Knowledge | public events and utterances, needs, moods, relationships, expressed beliefs; **not** private thoughts, Creator threads or REFLECT outputs |
| Pressure | 10 · Σ over perceived whispers in the last 30 days of max(0, faithBefore − faithNow_or_after10d)/100, capped at 100 |

- **A perceived whisper** becomes an `intrusive` memory (importance 6) and is injected into the target's next mind request as "A thought rises in you: …". It has no source.
- **A whisper that isn't perceived** writes the event `whisper` with `perceived: false` ("dissolved").
- **Proxy prophecy.** A whisper that carries a forecast to an adult with pride > 0.6 and a priest/chief/prophet role, or ambition (influence ≥ 0.5), gives that person's next PLAN or REACT an `idea` hint ("announce what you sensed"). The mind decides whether to PROPHESY.

## C-ERA (aggregate model)

Per people *p*, stepped **per season**, with streams `era` and `weather`:

- **Food security.** foodSec = clamp(0.5 + 0.1·techFood + 0.3·wf − 0.4·crowd, 0, 1).
  - techFood = count of {FARMING, DOMESTICATION, FISHING, POTTERY, COOKING} known.
  - wf = the season's mean of {normal .3, wet .3, dry 0, drought −.5}.
  - crowd = max(0, pop / (60·settlements) − 1).
- **Demography.**
  - births = Poisson(fertileF × 0.45/4 × foodSec);
  - deaths per 5-year age band = Binomial(n, hAnnual(mid)/4 × (1 + 2·(1 − foodSec)));
  - epidemics: p 0.01 per year, during which deaths ×3.
- **Who knows the Creator.** κ is the share of members who know the Creator (C-BELIEF). Each year, κ ← clamp(κ·r^(1/25) + 0.02·ϕ, 0, 1), where ϕ is the active age's follower fraction (0 when there is none). μ and σ describe faith **among knowers only**; non-knowers are 0 by definition.
- **Faith among knowers (yearly).**
  - μ ← clamp(μ·r^(1/25) − 0.3·[Murmur awake] − 0.5·devShare + 10·ϕ, 0, 90).
  - r = 1 if memory decay is off; 0.95 if a Creator-story inscription exists; else 0.70.
  - σ ← σ + 0.1·(σ* − σ), with σ* = 8 + 20·devShare + 8·[Murmur awake] + 16·ϕ(1 − ϕ), clamped to [5, 40]. σ tracks the forces that divide people; it does not drift on its own.
- **Religion.**
  - A people with CARVING and no idol gains its first idol at p 0.2 per decade (devShare 0.05, priests 1).
  - devShare += 0.05·devShare·(1 − devShare/0.6) per year.
  - priests = max(1, round(0.05·devShare·pop)) once an idol exists.
  - A new cult appears at p 0.1 per decade when priests > 0.
- **An active age during an era.**
  - The messenger is a named notable: they age, and die by the C-LIFE hazard.
  - While the messenger lives, ϕ ← ϕ + 0.03·(1 − ϕ)·κ per year.
  - After the messenger's death, ϕ ← 0.98ϕ per year, and the age ends per C-MESSENGER.
- **Technology.** Per decade, each discovery with its prereqs met is gained at p 0.15·min(1, pop/20).
- **Language.** Every 25 years, one drift pass over the people's lexicon.
- **Awareness.** Per decade, p_notice = min(0.5, 0.02 × pop × (ASTRONOMY ? 0.05 : 0.01)). On success, one person reaches level 1. Each person at level ≥ 1 then gains a level at p 0.3 (to 2) or 0.1 (to 3) per decade, if ASTRONOMY and WRITING are known. Awareness counts are kept per age band and die with their band.
- **Island capacity.**
  - K_island = round(landTiles / 11.5), roughly 180 (S), 400 (M) or 700 (L).
  - The crowd term in foodSec becomes max(per-people crowd, max(0, totalPop/K_island − 0.8)/0.2).
  - Births are multiplied by max(0, 1 − totalPop/K_island).
- **Settlements.** A people gains a settlement (by site search, not a split) when pop > 60 × settlements, at p 0.3 per decade.
- **Splits.** Per decade, p 0.2 when all of these hold: pop > 60; σ/40 + crowd > 0.75; fewer than `MAX_PEOPLES` peoples (C-GROUPS); and the site search succeeds. Then 30% of each age band leaves, with a lexicon fork (C-LEXICON).
- **Merging.** A people below 4 members joins the nearest people.
- **Bounds (tests).** From 6 founders, 500 years end with 2..`MAX_PEOPLES` peoples and total population ≤ 1.1 × K_island.
- **Event list** (feeds the chronicle):
  - droughts from the table;
  - famines (foodSec < 0.3 for 2 seasons);
  - epidemics, splits;
  - temples (devShare > 0.3 with MASONRY and pop > 30);
  - prophets (drought with priests > 0, p 0.3);
  - awareness changes and technology gains;
  - notable deaths (chiefs).
- **Notable lineages.** Up to 5 family lines per people are tracked, by founder name.
- **Rematerialization** (§12 of the design):
  - total cap `ERA_REMATERIALIZE_MAX = 300`;
  - each person knows the Creator with probability κ; knowers' faith ~ N(μ, σ) clamped to 0..100, with T = A = X = faith/100 (n = 10); non-knowers 0;
  - ≤ 6 BIOGRAPHY notables per people;
  - huts = ceil(households/1), a temple if eligible, one idol per deity, tombs for ancestor deities.
- **Performance:** 500 years with ≤ 10 peoples in < 120 s CPU (S12).

## C-THEME (verbatim → `packages/client/src/theme.css`, CSS custom properties)

```css
:root {
  --qh-night: #10142a; --qh-indigo: #1b2142; --qh-indigo-2: #252c55;
  --qh-parchment: #efe4cc; --qh-parchment-2: #e3d4b4; --qh-sepia: #3b2f22; --qh-ink: #1a1712;
  --qh-gold: #c8a24a; --qh-gold-2: #e0c372; --qh-faith: #4fb3a5; --qh-murmur: #6b4fa3; --qh-ember: #c4553a;
  --qh-font-display: 'Cormorant Garamond', Georgia, serif; --qh-font-ui: 'Inter', system-ui, sans-serif;
  --qh-radius: 10px; --qh-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
}
```

Text contrast is ≥ 4.5:1 in every combination the UI uses (checked by axe in e2e).

**Art** (ext: r4): pictures may be drawn by hand or by a tool. They are original, stored in the repository and served by the game itself: no other site, no CDN.

## C-STRINGS (fixed UI copy)

| Key | Text |
|---|---|
| app.title | Quiet Heavens |
| setup.title | Wake the world |
| setup.code | Setup code (see the container log) |
| rail.voice / prayers / covenant / messenger / signature / ledger / chronicle / charts / forecast / peoples / settings | The Voice / Prayers / Covenant / Messenger / Signature / Ledger / Chronicle / Charts / Forecast / Peoples / Settings |
| time.fastforward | Let years pass… |
| error.not_reachable | They cannot hear you. |
| error.vow_no_wonders | You vowed: no wonders. |
| ai.eco | Eco (no AI, no cost) |
| ai.preset.* | Rich (Claude Opus 5.5) · Balanced (Opus 5.5 + Haiku 5.5) · DeepSeek · Trio (Opus + Haiku + DeepSeek) · Eco (no AI, no cost) · Custom |

## C-EVENTS (→ `packages/contracts/src/events.ts`; extend with `// ext:`)

Every event is `{ seq: number; tick: number; type: T; ...payload }`. `seq` is a per-world strictly increasing integer assigned by the sim.

```ts
export type SimEvent =
  | E<'day.started', { dayIndex: number }>
  | E<'weather.day', { day: WeatherDay }>
  | E<'human.created', { humanId: number }>
  | E<'human.born', { humanId: number; motherId: number; fatherId: number | null }>
  | E<'human.died', { humanId: number; cause: DeathCause }>
  | E<'human.bonded', { a: number; b: number }>
  | E<'human.discovered', { humanId: number; discovery: Discovery }>
  | E<'human.taught', { from: number; to: number; discovery: Discovery }>
  | E<'speech', { speakerId: number; toIds: number[]; english: string; native: string }>
  | E<'thought', { humanId: number; text: string }>
  | E<'words.coined', { peopleId: number; humanId: number; concept: string; word: string }>
  | E<'prayer', { prayerId: number | null; humanId: number; text: string; to: 'creator' | number }>
  | E<'creator.message', { threadId: number; messageId: number; toIds: number[]; text: string; kind: 'speech' | 'commandment'; factId: number | null }>
  | E<'creator.reply', { threadId: number; messageId: number; humanId: number; text: string; native: string }>
  | E<'covenant.compiled', { messageId: number; ruleIds: number[] }>
  | E<'covenant.violated', { ruleId: number; humanId: number; knowing: boolean }>
  | E<'murmur.awake', {}>
  | E<'whisper', { targetId: number; text: string; perceived: boolean }>
  | E<'structure.built', { structureId: number; kind: string; x: number; y: number }>
  | E<'artifact.made', { artifactId: number; kind: 'idol' | 'figure' | 'tablet' | 'stele'; makerId: number }>
  | E<'deity.born', { deityId: number; name: string; gloss: string; domain: string }>
  | E<'prophecy.claimed', { prophecyId: number; claimantId: number; text: string; dueTick: number }>
  | E<'prophecy.resolved', { prophecyId: number; fulfilled: boolean | null }>
  | E<'story.retold', { storyId: number; fromId: number; toId: number; fidelity: number }>
  | E<'signature.sighted', { humanId: number; where: 'sky' | 'riverbed' | 'summit' }>
  | E<'awareness.changed', { humanId: number; level: 0 | 1 | 2 | 3 }>
  | E<'people.founded', { peopleId: number; parentId: number | null; leaderId: number | null; memberIds: number[] }>
  | E<'mob.incited', { inciterId: number; targetId: number }>
  | E<'mob.formed', { mobId: number; memberIds: number[]; targetId: number }>
  | E<'mob.dispersed', { mobId: number; reason: 'defended' | 'timeout' | 'target_dead' | 'too_few' }>
  | E<'preaching.heard', { messengerId: number; listenerIds: number[] }>
  | E<'messenger.chosen', { humanId: number; ageIndex: number }>
  | E<'follower.changed', { humanId: number; status: 'heard' | 'follower' | 'rejecter' | 'undecided' }>
  | E<'inscription.made', { artifactId: number; text: string; makerId: number }>
  | E<'revelation.verified', { humanId: number; factId: number }>
  | E<'fact.revealed', { factId: number; byHumanId: number | null }>
  | E<'miracle', { kind: 'rain' | 'calm' | 'heal' | 'bless_harvest'; targetId: number | null }>
  | E<'vow.changed', { vow: 'noWonders' | 'addressMode'; from: string; to: string }>
  | E<'era.started', { fromYear: number; toYear: number }>
  | E<'era.finished', { fromYear: number; toYear: number; population: number }>
  | E<'autopause', { reason: string }>;
type E<T extends string, P> = { seq: number; tick: number; type: T } & P;
```

**The Ledger** is the subset with types `creator.*`, `covenant.compiled`, `miracle`, `vow.changed`, `messenger.chosen`, `era.*`, plus the server-side ledger rows (C-DB) for human creation and world settings.

## C-SIM (public API of `@qh/sim`; signatures locked)

```ts
export interface SimInit { worldId: string; config: WorldConfig }
export class Sim {
  static create(init: SimInit): Sim;                          // generates the world (deterministic from config.seed)
  static restore(snapshot: Uint8Array): Sim;                  // inverse of snapshot()
  snapshot(): Uint8Array;                                     // JSON → gzip-free bytes (server compresses); includes RNG states, counters, pending mind-request ids
  get tick(): number;
  step(ticks: number): SimEvent[];                            // advance; never awaits; returns events in seq order
  createHuman(input: HumanCreateInput): { humanId: number; events: SimEvent[] }; // throws SimError('creation_window_closed' | 'invalid_tile' | 'invalid_input')
  deliverCreatorMessage(m: { threadId: number; messageId: number; toIds: number[]; text: string; kind: 'speech' | 'commandment'; factId: number | null }): SimEvent[];
  applyCovenant(rules: CovenantRule[]): SimEvent[];
  performMiracle(kind: 'rain' | 'calm' | 'heal' | 'bless_harvest', targetId: number | null): SimEvent[];
  setAddressMode(mode: AddressMode): SimEvent[];
  chooseMessenger(humanId: number): SimEvent[];               // throws SimError('not_allowed')
  setFocus(followedId: number | null, selectedId: number | null, openThreadHumanIds: number[]): void; // feeds C-LOD
  drainMindRequests(): MindRequest[];                         // requests created since last drain
  applyMindResult(r: MindResult): SimEvent[];                 // validated output or template fallback
  runEra(years: number, onProgress?: (fraction: number) => void): { events: SimEvent[]; mindRequests: MindRequest[] }; // C-ERA; synchronous; BIOGRAPHY/CHRONICLE requests returned
  views: {
    staticMap(): StaticMap; humans(): HumanView[]; human(id: number): HumanDetail; peoples(): PeopleView[];
    stats(): StatsView; weatherNow(): WeatherNow; forecast(days: number): WeatherDay[]; stories(): StoryView[];
    covenant(): CovenantRule[]; age(): AgeState; murmur(): MurmurView; hiddenFacts(objectRef: HiddenFact['object']): HiddenFact[];
    dynamicSnapshot(): DynamicSnapshot;                       // C-WS hello payload
  };
}
export interface StatsView { tick: number; calendar: Calendar; faith: number; awareness: number; population: number;
  followers: number | null; murmurPressure: number | null; peoples: number }
export interface MurmurView { awake: boolean; name: string; whispersToday: number; pressure: number;
  recent: Array<{ tick: number; targetId: number; text: string; perceived: boolean }> }
```

The server is the only caller of `Sim`. Memories are **not** stored in the sim: the sim emits `MindRequest`s and events, and the mind package owns memory text (C-MEMORY), writing through the server. Test hooks live in `@qh/sim/testing` (C-STACK).

**When mind results apply (determinism, G6).** The server applies mind results only at game-hour boundaries (every 6 ticks). Before stepping across a boundary, it calls `applyMindResult` for every result that has arrived.
- **Eco and scripted results** are ready immediately, so a request created during hour H is always applied at the start of hour H+1. **Eco runs are therefore deterministic.**
- **The Eco engine** seeds itself per request, `Rng.fromSeed(worldSeed, 'eco-mind|' + request.id)`, and holds no shared stream state.
- **Live results** apply at the first boundary after they arrive, which can't be predicted, so that tick is recorded in `mind_log.applied_tick`. Every Creator action is recorded in `inputs` with its tick. A live run can be **replayed** exactly: restore a snapshot, then re-apply the inputs and logged results at their recorded ticks.

**Crash recovery (S16).**
1. A Creator message is committed to `messages` with status `pending` before its HTTP 200 is sent.
2. After a restore, every message whose `delivered_tick` is null or later than the snapshot tick is delivered again.
3. Its reply is taken from `mind_log` if it is already there; otherwise it is requested again.

## C-API (REST; JSON; cookie `qh_session`; all under `/api`)

| Method & path | Auth | Request → Response |
|---|---|---|
| GET `/health` | none | → `{ ok: true, name: 'quiet-heavens', version: string, gitSha: string, uptimeS: number, features: string[] }`. `features` names the capability groups that are wired in: `setup` (P0), `worlds` (P1), `humans` (P2), `minds` (P3), `creator` (P4), `culture` (P5), `murmur` (P6), `ages` (P7) |
| GET `/setup/state` | none | → `{ needsSetup: boolean }` |
| POST `/setup` | none (setup code) | `{ setupCode, passphrase (≥ 10 chars), ai: AiSettingsInput }` → 204 + cookie; 403 `bad_setup_code`; 409 `already_setup` |
| POST `/auth/login` | none | `{ passphrase }` → 204 + cookie; 401; 429 after 5 failures per 10 min per IP |
| POST `/auth/logout` | session | → 204 |
| GET / PUT `/settings` | session | → `SettingsView` / partial `SettingsInput` → `SettingsView` (keys never returned; `{ hasKey, keyLast4 }`) |
| POST `/settings/test-provider` | session | `{ tier: 'fast' \| 'smart' }` → `{ ok, model, latencyMs, error? }` (one tiny real call; counts toward the budget) |
| GET `/status` | session | → `{ worlds: Array<{ id, name, running, speed, tick, ticksPerSec }>, ai: AiStatus }` |
| GET / POST `/worlds` | session | → `WorldSummary[]` / `{ config: WorldConfig }` → `WorldSummary` |
| GET / DELETE `/worlds/:id` | session | → `WorldSummary` / 204 |
| GET `/worlds/:id/map` | session | → `StaticMap` (the same object the WS `hello` carries; used by smoke.mjs) |
| POST `/worlds/:id/control` | session | `{ speed: SpeedIndex }` or `{ fastForwardYears: number }` → `WorldSummary` |
| POST `/worlds/:id/humans` | session | `HumanCreateInput` → `HumanView`; 409 `creation_window_closed` |
| GET `/worlds/:id/humans/:hid` | session | → `HumanDetail` |
| GET `/worlds/:id/humans/:hid/memories?before=<id>&limit=50` | session | → `{ items: MemoryItem[], next: number \| null }` |
| GET / POST `/worlds/:id/threads` | session | → `ThreadView[]` / `{ humanIds: number[] } \| { murmur: true }` → `ThreadView`; 409 `not_reachable` |
| GET / POST `/worlds/:id/threads/:tid/messages` | session | → `MessageView[]` / `{ text, kind: 'speech' \| 'commandment', factId?: number }` → `MessageView` (status `pending` until the reply) |
| GET `/worlds/:id/prayers?status=open` | session | → `PrayerView[]` |
| POST `/worlds/:id/prayers/:pid/dismiss` | session | → 204 |
| GET `/worlds/:id/covenant` | session | → `CovenantRule[]` |
| POST `/worlds/:id/address-mode` | session | `{ mode }` → `AgeState` |
| POST `/worlds/:id/messenger` | session | `{ humanId }` → `AgeState`; 409 `not_allowed` |
| POST `/worlds/:id/miracles` | session | `{ kind, targetId? }` → `LedgerEntry`; 403 `vow_no_wonders` |
| GET `/worlds/:id/ledger?before&limit` · `/chronicle?before&limit` | session | → paged lists |
| GET `/worlds/:id/stats/series?metric=faith\|awareness\|population&scope=world\|people:<id>\|human:<id>&from&to` | session | → `Array<{ dayIndex, value }>` |
| GET `/worlds/:id/forecast?days=1..240` · `/stories` · `/peoples` · `/objects/:kind/:oid/facts` | session | → views |
| GET `/worlds/:id/export` | session | → `application/gzip` file `<name>.qhworld.json.gz` |
| POST `/worlds/import` | session | gz body → `WorldSummary` (always a new id) |

- **Errors** are `{ error: string, message: string }` with the status codes above.
- **CSRF.** Every state-changing route rejects requests whose `Origin` doesn't match the host or `settings.network.allowedOrigins` (403 `bad_origin`).

## C-VIEWS (shared view types → `packages/contracts/src/api.ts`; extend additively)

```ts
export interface WorldSummary {
  id: string; name: string; seed: number; size: WorldSize; createdAt: string;
  tick: number; year: number; season: Season; dayOfSeason: number; speed: SpeedIndex; running: boolean;
  population: number; eraRunning: boolean; murmurAwake: boolean;
}
export interface ThreadView {
  id: number; kind: 'humans' | 'murmur'; participants: Array<{ id: number; name: string; alive: boolean }>;
  lastMessageTick: number | null; pending: number; // messages awaiting replies
}
export interface MessageView {
  id: number; threadId: number; tick: number;
  author: { kind: 'creator' } | { kind: 'human'; humanId: number; name: string } | { kind: 'murmur' };
  kind: 'speech' | 'commandment' | 'reply'; text: string; native: string | null;
  status: 'pending' | 'delivered' | 'failed'; factId: number | null;
}
export interface PrayerView {
  id: number; humanId: number; humanName: string; tick: number; text: string;
  status: 'open' | 'answered' | 'dismissed'; context: { needsText: string; placeText: string; eventText: string | null };
}
export interface LedgerEntry { seq: number; tick: number; kind: string; summary: string; details: Record<string, unknown> }
export interface AnimalView { id: number; kind: 'deer' | 'goat' | 'wolf'; x: number; y: number; herdId: number;
  state: 'graze' | 'walk' | 'flee' | 'drink' | 'sleep' | 'hunt' }
export interface StructureView { id: number; kind: string; x: number; y: number; condition: number; progress: number;
  name: string | null; ownerId: number | null }
export interface DynamicSnapshot { humans: HumanView[]; animals: AnimalView[]; structures: StructureView[];
  weather: WeatherNow; age: AgeState; murmur: MurmurView }
export interface ProviderKeyView { hasKey: boolean; keyLast4: string | null }
export type SettingsView = Settings & { keys: Record<Exclude<ProviderId, 'eco'>, ProviderKeyView> };
export type SettingsInput = {
  ai?: Partial<Omit<Settings['ai'], 'budget' | 'prices'>> & { budget?: Partial<Settings['ai']['budget']>;
    prices?: Settings['ai']['prices']; key?: { provider: Exclude<ProviderId, 'eco'>; apiKey: string } };
  network?: Partial<Settings['network']>; ui?: Partial<Settings['ui']>;
};
```

`SettingsView` never contains a key. `SettingsInput.ai.key` is write-only, and `PUT /settings` returns the updated `SettingsView` (P0.4 deep-scan test).

**Changed in P14.9:** `BurnedStructureView` gains optional `by?: 'water' | 'quake'`; when it is missing the building burned, as in older worlds.

## C-WS (WebSocket `/ws?world=<id>`, cookie auth, protocol 1)

**Server → client:**

```ts
export type ServerMsg =
  | { t: 'hello'; protocol: 1; world: WorldSummary; map: StaticMap; dyn: DynamicSnapshot; stats: StatsView }
  | { t: 'delta'; tick: number; humans?: HumanView[]; animals?: AnimalView[]; structures?: StructureView[];
      removed?: { humans?: number[]; animals?: number[]; structures?: number[] }; weather?: WeatherNow }
  | { t: 'stats'; stats: StatsView }
  | { t: 'event'; event: SimEvent }
  | { t: 'chat'; threadId: number; message: MessageView }
  | { t: 'typing'; threadId: number; humanId: number | 'murmur'; on: boolean }
  | { t: 'prayer'; prayer: PrayerView }
  | { t: 'ai'; status: AiStatus }
  | { t: 'speed'; speed: SpeedIndex }
  | { t: 'era'; fraction: number; year: number }
  | { t: 'error'; code: string; message: string };
export type ClientMsg =
  | { t: 'focus'; followedId: number | null; selectedId: number | null }
  | { t: 'ping' };
```

- **Rates.** At most 5 `delta` per second per world, sent only for entities that changed. `stats` at most 1 per second.
- **Speech, thought, whisper and prayer events** go out as `event` messages, and thoughts and whispers are Creator-only by nature. `DynamicSnapshot` = `{ humans, animals, structures, weather, age, murmur }`.

## C-SETTINGS (→ `packages/contracts/src/settings.ts`)

```ts
export type ProviderId = 'anthropic' | 'deepseek' | 'openai-compatible' | 'eco';
export type PaidProviderId = Exclude<ProviderId, 'eco'>;
export type PresetId = 'rich' | 'balanced' | 'deepseek' | 'trio' | 'eco' | 'custom';
export interface TierRoute { provider: ProviderId; model: string } // model '' for eco
export type Routes = Record<Tier, TierRoute>;                       // Tier from ./mind.js
export interface ModelPrice { inPerM: number; cachedInPerM: number; cacheWritePerM: number; outPerM: number }

const OPUS: TierRoute = { provider: 'anthropic', model: 'claude-opus-5-5' };
const HAIKU: TierRoute = { provider: 'anthropic', model: 'claude-haiku-5-5' };
const DS_PRO: TierRoute = { provider: 'deepseek', model: 'deepseek-v4-pro' };
const DS_FLASH: TierRoute = { provider: 'deepseek', model: 'deepseek-flash' };
const ECO: TierRoute = { provider: 'eco', model: '' };
export const PRESETS: Record<Exclude<PresetId, 'custom'>, Routes> = {
  rich: { smart: OPUS, fast: OPUS, bulk: OPUS },               // Claude Opus 5.5 everywhere
  balanced: { smart: OPUS, fast: HAIKU, bulk: HAIKU },         // Opus 5.5 talks with you, Haiku 5.5 does everyday thinking
  deepseek: { smart: DS_PRO, fast: DS_FLASH, bulk: DS_FLASH }, // DeepSeek only
  trio: { smart: OPUS, fast: HAIKU, bulk: DS_FLASH },          // all three at once
  eco: { smart: ECO, fast: ECO, bulk: ECO },                   // no AI API at all (C-ECO)
};
export interface AiSettingsInput {                // body.ai of POST /api/setup
  preset: PresetId;
  routes?: Routes;                                // required when preset = 'custom'
  keys?: Partial<Record<PaidProviderId, string>>; // write-only
  deepseekBaseUrl?: string;
  openaiCompatible?: { baseUrl: string; jsonMode: 'json_object' | 'none'; sendMaxTokens: number | null };
}
export interface Settings {
  ai: {
    preset: PresetId;
    routes: Routes;                               // PRESETS[preset] unless 'custom'
    endpoints: { deepseek: { baseUrl: string };
                 openaiCompatible: { baseUrl: string; jsonMode: 'json_object' | 'none'; sendMaxTokens: number | null } };
    budget: { dailyCapUsd: number; reservePct: number; maxConcurrent: number; maxRequestsPerMinute: number; maxFocal: number; maxActive: number };
    prices: Record<string, ModelPrice>;           // key = model id
    eco: { everyoneFocal: boolean; typingDelay: boolean };
  };
  network: { trustProxy: boolean; trustedProxies: string[]; allowedOrigins: string[] };
  ui: { autoPause: Record<'prayer' | 'birth' | 'death' | 'discovery' | 'whisper' | 'split' | 'follower' | 'awareness', boolean>;
        showThoughts: boolean; translate: boolean; reducedMotion: boolean };
}
export const DEFAULT_SETTINGS: Settings = {
  ai: {
    preset: 'rich',
    routes: PRESETS.rich,
    endpoints: { deepseek: { baseUrl: 'https://api.deepseek.com' },
                 openaiCompatible: { baseUrl: 'http://localhost:11434/v1', jsonMode: 'json_object', sendMaxTokens: null } },
    budget: { dailyCapUsd: 3, reservePct: 20, maxConcurrent: 8, maxRequestsPerMinute: 60, maxFocal: 6, maxActive: 18 },
    prices: {
      'claude-opus-5-5': { inPerM: 4, cachedInPerM: 0.2, cacheWritePerM: 5, outPerM: 20 },
      'claude-sonnet-5-5': { inPerM: 2, cachedInPerM: 0.1, cacheWritePerM: 2.5, outPerM: 10 },
      'claude-haiku-5-5': { inPerM: 0.1, cachedInPerM: 0.01, cacheWritePerM: 0.125, outPerM: 0.5 },
      'deepseek-flash': { inPerM: 0.14, cachedInPerM: 0.0028, cacheWritePerM: 0.14, outPerM: 0.28 },
      'deepseek-v4-pro': { inPerM: 0.435, cachedInPerM: 0.003625, cacheWritePerM: 0.435, outPerM: 0.87 },
    },
    eco: { everyoneFocal: true, typingDelay: true },
  },
  network: { trustProxy: false, trustedProxies: [], allowedOrigins: [] },
  ui: { autoPause: { prayer: true, birth: false, death: true, discovery: true, whisper: true, split: true, follower: true, awareness: true },
        showThoughts: true, translate: true, reducedMotion: false },
};
```

- **Prices are defaults, labelled in the UI "verify with your provider".** The DeepSeek and Haiku cache prices are estimates. DeepSeek charges 2× at peak hours, which the UI notes and doesn't model.
- **Presets.** The setup wizard and Settings → AI offer Rich, Balanced, DeepSeek, Trio, Eco and Custom. Custom picks a provider and model for each tier, including OpenAI-compatible or local servers.
  - Switching preset is allowed at any time, and minds keep their memories.
  - Anthropic model choices for Custom: `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, or free text. DeepSeek: `deepseek-flash`, `deepseek-v4-pro`, or free text.
- **Keys.** There is one key per paid provider, and Trio needs both an Anthropic and a DeepSeek key. A tier whose provider has no working key runs on **Eco** and AiStatus says so. It never silently switches to a different paid provider.
- **Cost estimate.** Each preset card shows an estimated $/hour at 1× with 6 focal minds:
  - formula: Σ over tiers of share × 30 requests/min × (2,000 cached + 1,000 uncached input + 700 output tokens) × that tier's model prices;
  - shares start at smart 0.02, fast 0.55, bulk 0.43, and are replaced by the world's measured shares once it runs;
  - Eco tiers cost 0.
- **Estimates with the default prices:** Rich ≈ $33; Balanced ≈ $1.50 (its Opus conversations and Murmur planning add ≈ $0.66 on top of ≈ $0.83 of Haiku); DeepSeek ≈ $0.64 before reasoning tokens; Trio ≈ $1.40; Eco $0.

## C-ECO (the Eco engine: full minds with no AI API)

**Goal.** With the `eco` preset, or any tier routed to Eco, every mind kind still produces output that reads like the AI's: specific to the moment, in character, varied, responsive to the Creator's words, and never repetitive. It uses no network, no model and costs nothing.
- It lives in `@qh/mind/src/eco/`.
- It is deterministic, so it doubles as the engine the tests use.
- It returns the **same schema-valid JSON** as a provider (P-SCHEMAS), so the sim cannot tell the difference.

**Pipeline per request**
1. **Features.** `extractFeatures(request, memories)` builds a flat record:
   - kind, event class (from the REACT payload or recent events), salience band;
   - **profile**: the person's two strongest traits mapped to 1 of 12 profiles (curious, curious_proud, gentle, gentle_anxious, proud, proud_brave, anxious, sociable, diligent, brave, quiet, balanced);
   - faith band (unknowing, doubting, low, mid, high), stance sign, awareness level;
   - the most urgent need word or "content"; mood band; weather (clear, rain, storm, drought, snow, fog); season; time of day; life stage; role; tech era (foraging, settled, farming, writing);
   - the relationship to each other participant (partner, parent, child, sibling, friend, rival, stranger, other-people);
   - for REPLY and MURMUR_CHAT, the Creator message analysis (below);
   - the **slot values** available: names, place, landmark, deity, the person's name for the voice, recent event nouns, a discovery, a story excerpt, their shared native words.
2. **Selection.** The corpus holds **fragments** with `when` conditions, `tags` and a weight. For each output part, candidates whose conditions all hold are scored, and one is picked with the request's own RNG, `Rng.fromSeed(worldSeed, 'eco-mind|' + request.id)`. Score = weight × specificity × freshness:
   - specificity: ×1.5 per matched condition beyond the first;
   - freshness: ×0.1 if this person used the fragment in the last 30 game days, ×0.3 if anyone in their people used it in the last 7.
3. **Composition.** Outputs are assembled from parts in order. For example, a REPLY = opener (profile × intent) + core (intent × contact state) + an optional follow-up (profile × faith band). A conversation = opener → 1–3 topic beats → responses → closer. Fragments carry `joins` tags, so incompatible parts never combine; a grateful opener never meets a hostile core.
4. **Slots and grammar.**
   - Fragments contain `{slots}` and `#rules#`. A small seeded grammar (Tracery-style) expands the rules into phrasing variants (`#water#` → water / the river / the cold water).
   - A fragment whose slot has no live value is ineligible, so output never shows `undefined` or a raw placeholder.
5. **Voice.** Each person has a **voice profile**, seeded from their id and traits, which post-processes text:
   - sentence length: terse people drop clauses;
   - a few personal words and tics; exclamations for the sociable; "…" hesitations for the anxious;
   - `voiceName`, how they address the Creator ("Voice", "Maker", "the One Above", "Sky-that-speaks", …), chosen per people and kept;
   - children draw from simpler fragments (stage filter).
6. **Tags.** Every fragment declares mentionsCreator, a stance range, thinksOfCreator, emotions and a signature level, so faith, awareness, the covenant and the Murmur work exactly as with AI. The stance within the range is jittered by the profile.

**Understanding the Creator (REPLY, MURMUR_CHAT), with no model**
- **Question type** (who/what/where/why/how/when/yes-no/none), from cue words and `?`.
- **Intent**, by ordered rules with pattern lists in `eco/nlu/intents.ts`:
  identity_claim · origin_question · greeting · command · commandment · comfort · praise_blessing · rebuke_threat · revelation (a fact is attached, or the words "inside/under/hidden") · prophecy (rain, days, wind) · ask_prayer_or_tell_others · life_question (food, children, partner, pain) · other_gods · apology · test_of_faith ("would you…", "if I…") · small_talk · unclear.
- **Entities:** living people's names, landmarks, places, deities, concept nouns (via the C-LEXICON keyword map), numbers and days.
- **Sentiment**, lexicon-based, from −1 to 1.
- **Conversation state** from the thread: `first`, `repeat`, `after_silence` (≥ 30 game days), or `after_unanswered` (after unanswered prayers). It also tracks what they asked last time, so a follow-up answers or presses the point again.
- **In-character comprehension.** For `unclear` intent, or a message full of words their people lack, the reply shows partial understanding and echoes the entities it did catch ("You speak of the river… and of me? I do not understand all of it."). This fits the fiction (meaning arrives, not words) and avoids non-sequiturs.

**Kinds covered (all 14)**

| Kind | How Eco produces it |
|---|---|
| PLAN | intentions from Layer-1 utility, habits, role, today's weather and events; a morning-thought fragment; a prayer from needs and the person's conception |
| REACT | event-class fragments (40+ classes) × profile |
| CONVERSE_SCENE / TURN | beats: an opener (relationship × mood), then 1–3 topic beats chosen by salience (the 14 topics: shared need, food, weather, the season, a place or landmark, a recent event, the voice, a child, work, a story, an idol, the messenger, grief, gossip about a third person), listener responses (profile × relationship × stance), and a closer. Lines carry per-line mentionsCreator and stance; storyTold and taught follow C-HABITS |
| REFLECT | insights composed from the person's own event log for the day (what they did, who they met, what happened); belief updates by rule (conception drifts toward their recent stance; doubts from unanswered prayers; signature interpretation per C-AWARE) |
| DECIDE | the Eco rules in each contract section, plus a reason fragment |
| REPLY | as above |
| NAME | phonology |
| RETELL | truncation plus light paraphrase: grammar synonym swaps only, never adding a content word |
| COMPILE | the pattern compiler (C-COVENANT) |
| MURMUR_PLAN | C-MURMUR targeting; whispers built from the target's **actual** recent events (credit shifting names their real achievement; "silence" names their real unanswered prayer) |
| MURMUR_CHAT | mood × the Creator's intent |
| CHRONICLE, BIOGRAPHY | CHRONICLE: whole written lines about what happened (C-ECO-R5 §6). BIOGRAPHY: prose from the facts of a life |

**Corpus format** (`packages/mind/eco/corpus/*.yaml`; validated at build; committed; original English text only)

```yaml
- id: reply.identity.curious.core.1        # unique
  kind: REPLY
  part: core                               # opener | core | followup | line | thought | prayer | memory | insight | whisper | sentence | reason
  when: { intent: identity_claim, contact: first, profile: [curious, curious_proud] }   # lists = any-of
  text: "If you made the {creator_noun}, then where do you stand? #ask_proof#"
  tags: { mentionsCreator: true, stance: [-0.2, 0.3], thinksOfCreator: true, emotions: [doubt] }
  joins: [questioning]
  weight: 1
```

- **Grammar rules** live in `eco/corpus/grammar.yaml`.
- **The slot catalog** (`eco/slots.ts`): `{name}` `{other}` `{partner}` `{child}` `{place}` `{landmark}` `{deity}` `{voice_name}` `{creator_noun}` (a noun from the Creator's message) `{need}` `{weather}` `{season}` `{event}` `{discovery}` `{story_excerpt}` `{native:CONCEPT}`.
- **Style rules** (enforced by the validator):
  - plain words, ≤ 20 words per line;
  - no modern concepts (a blocklist: money, city, book, machine, science, phone, …);
  - no real-world religion or scripture phrasing;
  - no romance or sexual content; violence only as plain fact;
  - original lines only.

**Coverage minimums.** The corpus validator fails the build if any cell is short.

| Area | Minimum |
|---|---|
| REPLY | openers: 17 intents × 12 profiles, ≥ 2 each · cores: 17 intents × 4 contact states, ≥ 4 each · follow-ups: 12 profiles × 5 faith bands, ≥ 2 each |
| Scenes | openers: 8 relationships × 4 mood bands, ≥ 3 each · topic beats: 14 topics × 3 stance bands, ≥ 6 each · responses: 12 profiles × 3 stance bands, ≥ 3 each · closers ≥ 20 |
| REACT | 40 event classes × 4 profile groups, ≥ 3 each |
| PLAN | morning thoughts: 12 profiles × 6 need states, ≥ 2 each · prayers: 5 faith bands × 6 need/event states, ≥ 3 each |
| REFLECT | ≥ 30 insight frames per tech era |
| Murmur | whispers: 8 tactics × 4 situations, ≥ 4 each · chat: 5 moods × 8 Creator intents, ≥ 2 each |
| Chronicle | ≥ 2 lines for everything it can tell (`CHRONICLE_WHATS`), ≥ 1 for the first of each craft (C-ECO-R5 §6) |
| Total | ≥ 3,000 fragments |

**"Feels equal": the measured quality gate (P8.6).** Run 30 game days of Eco on seed 1 with 6 founders. All of these must hold:
- **Repetition:** no person repeats an identical spoken line within 30 game days, and < 5% of all lines repeat anywhere.
- **Variety:** distinct-2 (unique bigrams ÷ bigrams) over all spoken lines ≥ 0.6.
- **Grounding:** ≥ 70% of conversation lines, and ≥ 90% of REPLYs, contain a slot filled from live state (a name, place, event, need, or a noun from the Creator's message).
- **Understanding:** on the 60 labelled messages in `eco/fixtures/creator-messages.yaml`, the detected intent matches ≥ 85%. Every reply to a message with a main entity mentions that entity.
- **Consistency:** each person's stance in REPLY and talk correlates with their faith (Spearman ≥ 0.5).
- **Pacing:** with `eco.typingDelay` on, a REPLY appears after 1.2–4 s (scaled by its length) with the typing indicator, as a provider's reply would. It is off in tests.
- **Optional blind check** (paid, ≤ $2; it runs only if the owner's written approval is already recorded in PROGRESS.md, otherwise it is recorded as not run): an LLM judge sees 40 pairs (Eco vs. AI output for the same requests) and tries to pick the AI one. Target: ≤ 65% correct.

**Corpus authoring.** The builder writes the corpus as part of tasks P3.8, P4.9, P5.9, P6.5 and P7.8, following the style rules. A helper, `scripts/eco/draft.mjs`, may draft fragments with a paid model **only if the owner's written approval is already recorded in PROGRESS.md, with a $5 cap**. Without it, the builder writes every fragment by hand and carries on. Every drafted fragment must still pass the validator and the builder's own review. **The runtime never calls a model in Eco.**

## C-PROVIDERS (the `@qh/mind` adapter contract)

```ts
export interface CompletionRequest {
  kind: MindKind; tier: Tier; model: string;
  system: { stable: string; persona: string | null }; // stable: identical bytes across calls (cache prefix)
  user: string; schemaName: string; jsonSchema: Record<string, unknown>; effort: 'low' | 'medium';
}
export interface CompletionResult {
  text: string; refusal: boolean; model: string; latencyMs: number;
  usage: { inputTokens: number; cachedInputTokens: number; cacheWriteTokens: number; outputTokens: number; reasoningTokens: number };
}
export interface ProviderAdapter {
  readonly id: ProviderId;
  complete(req: CompletionRequest, signal: AbortSignal): Promise<CompletionResult>;
}
```

- **anthropic.** Official `@anthropic-ai/sdk`: `new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 })`. The key comes **from settings, never from the environment**.
  - For models whose id contains `opus` or `sonnet`: `client.beta.messages.create({ model, max_tokens: 8000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', system: [...], messages: [{ role: 'user', content: user }], output_config: { effort, format: { type: 'json_schema', schema: jsonSchema } } })`.
  - For other models (Haiku): `client.messages.create` with the same body minus `betas` and `fallbacks`.
  - `system` = `[{ type: 'text', text: stable, cache_control: { type: 'ephemeral' } }, …(persona ? [{ type: 'text', text: persona, cache_control: { type: 'ephemeral' } }] : [])]`.
  - **Never send** `temperature`, `top_p`, `top_k`, `thinking` (the default is adaptive) or an assistant prefill.
  - effort: `low` for the fast tier, `medium` for the smart tier.
  - Text = concatenation of the `text` blocks. `stop_reason === 'refusal'` → `refusal: true`.
  - Usage: `input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`.
  - Errors use the SDK's typed classes: `AuthenticationError` → provider status `bad_key`; `RateLimitError` → retry after the delay; `BadRequestError` → `invalid` (logged with the message, never the key).
- **deepseek / openai-compatible.** `fetch(baseUrl + '/chat/completions')` with `Authorization: Bearer <key>` and body `{ model, messages: [{ role: 'system', content: stable + '\n\n' + (persona ?? '') }, { role: 'user', content: user }], response_format: { type: 'json_object' }, stream: false }`.
  - DeepSeek's prompt must contain the word "json"; the P-* templates do.
  - **Never send `max_tokens` to DeepSeek.** openai-compatible sends it only if `sendMaxTokens` is set, and omits `response_format` when `jsonMode` is `none`.
  - Timeout 120 s.
  - Usage: `prompt_tokens`, `prompt_cache_hit_tokens` (DeepSeek) or `prompt_tokens_details.cached_tokens` → cached; `completion_tokens`; `completion_tokens_details.reasoning_tokens`.
- **eco.** No network and no model. The Eco engine (C-ECO) produces schema-valid output deterministically, seeded per request (`eco-mind`).
- **Routing.** The MindService keeps one adapter per tier, chosen by `settings.ai.routes[tier]`. `MindRequest.tier` comes from `tierFor(kind, lods)`. A tier whose provider lacks a working key is served by Eco, and `AiStatus.routes[tier].status` says why.
- **Validation** (all providers):
  1. Extract the first JSON object.
  2. Validate it with the zod schema.
  3. On failure, run one repair call (P-REPAIR) to the same model.
  4. If that fails too, use the template and set `error: 'invalid'`.
- **JSON Schema** for providers = `toProviderJsonSchema(zod)`. It calls `z.toJSONSchema`, then strips `minimum`, `maximum`, `exclusive*`, `minLength`, `maxLength`, `minItems`, `maxItems`, `pattern`, `format`, `default` and `$schema`, and sets `additionalProperties: false` and `required` = all keys on every object. Ranges are enforced by zod after parsing.

## C-BUDGET (governor)

- **The cap is hard.** Nothing is ever dispatched that could take spentToday above `dailyCapUsd`.
- **Two pools.** `reservePct` (default 20%) of the cap is kept for priority 0: REPLY and MURMUR_CHAT, the player's own conversations. Every other kind may use only the non-reserve pool, while priority 0 may use both.
- **Estimates.** estimated cost = (expected input tokens × in price + E_out × out price) / 1e6. E_out is the 95th percentile of actual output tokens (thinking and reasoning included) over the last 50 calls of that (model, kind), starting at 2,500.
- **Admission.** A request is allowed only if spentToday + Σ estimates of in-flight requests + its own estimate ≤ 0.97 × its pool's limit. Otherwise it becomes the template result with `error: 'budget'`. The actual cost is booked when the call returns.
- **Eco is free.** Requests routed to Eco bypass the governor: no estimate, no pool, no paid rate limit, and they don't count toward pacing.
  - Their only limit is CPU: at most 600 Eco requests per real second (C-LOD uses 36,000 per minute as the Eco rate).
  - When every tier is Eco and `ai.eco.everyoneFocal` is on (the default), every person gets FOCAL cognition intervals, and the maxFocal and maxActive caps don't apply.
- **Dispatch** is a sliding window: never more than `maxConcurrent` in flight. Requests are never all submitted up front (a known overspend bug pattern).
- **Rate limit.** A token bucket allows `maxRequestsPerMinute`.
- **Modes:**
  - `normal` below 80% of the non-reserve pool;
  - `degraded` from 80% of it (maxFocal/2, maxActive/2, intervals ×2);
  - `stopped` when the non-reserve pool is spent (only priority 0 continues, from the reserve);
  - `exhausted` at the cap: everything uses templates, and the UI shows "Today's AI budget is spent";
  - `unavailable` when a routed provider can't be reached or its key is bad (that tier falls back to Eco).
- **Accounting.** The actual cost from usage is recorded in `llm_calls`. `spentToday` = the sum since 00:00 UTC.
- `AiStatus = { preset, routes: Record<Tier, { provider, model, status: 'ok' | 'no_key' | 'bad_key' | 'error' }>, mode: 'normal' | 'degraded' | 'stopped' | 'exhausted' | 'eco' | 'unavailable', queueDepth, inFlight, spentTodayUsd, capUsd, rpm, cacheHitRate, lastError: string | null }`. `mode` is `eco` when every tier routes to Eco.

## C-DB (SQLite schema v1 → `packages/server/src/db/migrations/001_init.sql`)

```sql
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);           -- 'schema_version' = '1'
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);  -- keys: ai, network, ui, auth
CREATE TABLE secrets (name TEXT PRIMARY KEY, iv BLOB NOT NULL, tag BLOB NOT NULL, ciphertext BLOB NOT NULL,
  last4 TEXT NOT NULL, updated_at TEXT NOT NULL);                       -- names: 'anthropic', 'deepseek', 'openai-compatible'
CREATE TABLE sessions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT NOT NULL, seed INTEGER NOT NULL, config_json TEXT NOT NULL,
  created_at TEXT NOT NULL, tick INTEGER NOT NULL DEFAULT 0, speed INTEGER NOT NULL DEFAULT 0,
  snapshot_tick INTEGER, deleted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE snapshots (world_id TEXT NOT NULL, tick INTEGER NOT NULL, schema INTEGER NOT NULL, data BLOB NOT NULL,
  created_at TEXT NOT NULL, PRIMARY KEY (world_id, tick));             -- keep newest 3 per world
CREATE TABLE events (world_id TEXT NOT NULL, seq INTEGER NOT NULL, tick INTEGER NOT NULL, type TEXT NOT NULL,
  payload_json TEXT NOT NULL, PRIMARY KEY (world_id, seq));
CREATE INDEX events_type ON events (world_id, type, tick);
CREATE TABLE memories (world_id TEXT NOT NULL, id INTEGER NOT NULL, human_id INTEGER NOT NULL, tick INTEGER NOT NULL,
  kind TEXT NOT NULL, text TEXT NOT NULL, importance INTEGER NOT NULL, people_json TEXT NOT NULL, tags_json TEXT NOT NULL,
  core INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (world_id, id));
CREATE INDEX memories_human ON memories (world_id, human_id, tick);
CREATE TABLE threads (world_id TEXT NOT NULL, id INTEGER NOT NULL, kind TEXT NOT NULL, participants_json TEXT NOT NULL,
  created_tick INTEGER NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE messages (world_id TEXT NOT NULL, id INTEGER NOT NULL, thread_id INTEGER NOT NULL, tick INTEGER NOT NULL,
  author TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, native TEXT, fact_id INTEGER, status TEXT NOT NULL,
  delivered_tick INTEGER, PRIMARY KEY (world_id, id));                 -- author: 'creator' | 'human:<id>' | 'murmur'
CREATE TABLE inputs (world_id TEXT NOT NULL, seq INTEGER NOT NULL, tick INTEGER NOT NULL, kind TEXT NOT NULL,
  payload_json TEXT NOT NULL, PRIMARY KEY (world_id, seq));            -- every Creator action, for replay
CREATE TABLE prayers (world_id TEXT NOT NULL, id INTEGER NOT NULL, human_id INTEGER NOT NULL, tick INTEGER NOT NULL,
  text TEXT NOT NULL, status TEXT NOT NULL, context_json TEXT NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE covenant_rules (world_id TEXT NOT NULL, id INTEGER NOT NULL, message_id INTEGER NOT NULL,
  rule_json TEXT NOT NULL, created_tick INTEGER NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE ledger (world_id TEXT NOT NULL, seq INTEGER NOT NULL, tick INTEGER NOT NULL, kind TEXT NOT NULL,
  summary TEXT NOT NULL, details_json TEXT NOT NULL, PRIMARY KEY (world_id, seq));
CREATE TABLE chronicle (world_id TEXT NOT NULL, id INTEGER NOT NULL, tick_from INTEGER NOT NULL, tick_to INTEGER NOT NULL,
  scope TEXT NOT NULL, people_id INTEGER, text TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE stats (world_id TEXT NOT NULL, day_index INTEGER NOT NULL, scope TEXT NOT NULL, faith REAL NOT NULL,
  awareness REAL NOT NULL, population INTEGER NOT NULL, extra_json TEXT NOT NULL, PRIMARY KEY (world_id, day_index, scope));
CREATE TABLE llm_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, world_id TEXT, request_id TEXT, kind TEXT NOT NULL,
  tier TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL, input_tokens INTEGER NOT NULL,
  cached_input_tokens INTEGER NOT NULL, cache_write_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL,
  reasoning_tokens INTEGER NOT NULL, cost_usd REAL NOT NULL, latency_ms INTEGER NOT NULL, created_at TEXT NOT NULL, error TEXT);
CREATE INDEX llm_calls_created ON llm_calls (created_at);
CREATE TABLE mind_log (world_id TEXT NOT NULL, request_id TEXT NOT NULL, kind TEXT NOT NULL, output_json TEXT NOT NULL,
  source TEXT NOT NULL, created_tick INTEGER NOT NULL, applied_tick INTEGER,
  PRIMARY KEY (world_id, request_id));                                 -- replay; prune > 60 game days
```

- **Retention.** `stats` rows with scope `human:*` are kept for 2 game years; world and people stats are kept forever. Events of type `speech`, `thought` and `weather.day` are pruned after 5 game years (their summaries live in the chronicle).
- **Write batching.** Writes happen in transactions batched per runner chunk.

## C-PERF (targets, measured in P7/P8)

| Target | Value |
|---|---|
| Sim, 30 humans + 200 animals, M map, AI excluded | ≥ 2,400 ticks/s single thread on the dev box; the test asks for half of it on GitHub's machines (r4) |
| Sim, 300 humans | ≥ 600 ticks/s |
| Era 500 years, ≤ 10 peoples | < 120 s CPU |
| WS | ≤ 5 deltas/s, typical message ≤ 64 KB |
| Server RSS, 3 worlds loaded | < 1 GB |
| DB growth | < 50 MB per 100 game years after pruning |
| Client | no long task > 200 ms during 10 s at 20× with 60 humans (Playwright long-task observer) |

---

# Round 2 contracts (added 2026-12-18)

These sections are locked in the same way as the rest of this file. Types are extended additively and marked `// ext: r2`.

## C-ECO-R2 (written sentences only)

1. **Provenance.**
   - Every displayed Eco unit (scene line, turn, reply, prayer, thought, whisper, Murmur-chat line, reaction line, chronicle and biography sentence) is one corpus fragment, or whole fragments joined with single spaces.
   - Each fragment is rendered only by: one `#rule#` choice per rule reference, `{slot}` fills, sentence-start capitalisation, the voice rules (§3) and clipWords.
   - The Eco result records `parts: Array<{ fragmentId: string; text: string; slots: Record<string, string> }>` (ext: r2).
2. **Corpus rules** (enforced by `scripts/eco/check-lines.mjs`, locked):
   - C1: no clause after a sentence end (`".,"`, `".;"`).
   - C2: at least 2 written words in every sentence fragment; frames wrapping `{text}` are exempt.
   - C3: at most 2 `#rule#` per fragment, and never two in a row.
   - C4: unique ids. C5: no unknown rules.
   - G1: no rule option contains a rule. G2: at most 60 options per rule.
3. **Voice** (replaces the post-processing in C-ECO step 5):
   - **Tic:** p 0.08 with ≥ 4 words; a sentence-opening `"<Tic>, "`. Lowercase the old first word only if it is a function word.
   - **Anxious:** p 0.25; a final "." becomes "…", and a line with no final mark gets "…".
   - **Sociable:** p 0.2; a final "." becomes "!".
   - **Terse:** the first clause (≥ 3 words) kept and ended with ".".
   - **Clip:** a line clipped by the stage limit ends with "…".
4. **Variety, honestly.**
   - The C-ECO thresholds are unchanged.
   - Selection prefers fragments the speaker and listener haven't used in 30 days (the existing recentFragments penalty).
   - If distinct-2 stays < 0.6 with the written corpus after 3 recorded rounds of corpus growth, it is a Known failure with its measured value. It is never met by changing displayed text.
5. **Hygiene of displayed text** (check-lines H0–H7): no glued clause, no lowercase sentence start, no run-on "… us You …", no doubled space, no space before punctuation, no doubled article ("the the"), no stacked end marks.

## C-CONTEST (named-day prophecies)

```ts
// ext: r2 — Prophecy gains:
//   kind: … | 'rain_on'          (rain falls on the named day; checked against the weather table)
//   exactDay?: boolean; contesterId?: number | null; witnessIds?: number[] (cap 200)
```

1. **Naming a day.**
   - A messenger holding a told, unexpired `future_weather` fact (C-REVELATION) about rain PROPHESIES it as `rain_on` with `exactDay: true`, the first time ≥ 3 adults are within 6 tiles.
   - Eco: p 0.8 per such occasion. FOCAL/ACTIVE: their PLAN may choose it.
   - Any adult may also claim `rain_on` (a guess). Priests in a drought keep their C-HABITS `rain_within` claims.
2. **Contest.**
   - Who: a priest of another deity, or a prophet with ≥ 1 fulfilled prophecy, who hears an `exactDay` claim (within 6 tiles, or by story within 1 day).
   - FOCAL/ACTIVE: DECIDE `contest_prophecy` (P-DECIDE). Eco: contest with p = clamp(0.3 + 0.4·pride + 0.3·[own prophecy pending or failed within 30 days], 0, 0.95).
   - Effect: event `prophecy.contested {prophecyId, contesterId}`. At most one contester per prophecy (the first).
3. **Witnesses:** everyone within 8 tiles of the claim or of the contest, plus anyone who hears its story before `dueTick`. They are stored in `witnessIds`.
4. **Resolution** (in addition to C-RELIGION), at `dueTick`. The winner is the claimant if fulfilled, otherwise the contester (if any).
   - **Every witness:**
     - respect(winner) +10 extra, respect(loser) −15 extra;
     - a memory with importance 8 ("I remember who named the day").
   - **If the claimant is the current messenger and it was fulfilled:**
     - each witness who isn't a follower gets one DECIDE `follow_messenger` (Eco: p_follow + 0.25, once per prophecy);
     - witnesses' devotion to the contester's deity −0.1;
     - trustInVoice +0.1 for witnesses who had heard the message.
   - **Offerings:** for 60 days, a witness's OFFER probability toward the loser's deity is × 0.5.
5. **Telling the day is information, not a miracle.** It is allowed under "No wonders" and logged like any revelation.

## C-PERSECUTION (the tally, marked doors, burnings)

```ts
// ext: r2
export interface Persecution { id: number; persecutorId: number; counterId: number | null; targets: number[];
  done: number[]; startedTick: number; endedTick: number | null;
  endReason: 'list_done' | 'persecutor_dead' | 'targets_gone' | 'timeout' | null }
// ACTION_KINDS gains 'MARK_DOOR' and 'BURN' (ext: r2). FollowerStatus gains 'recanted' (ext: r2).
```

1. **Trigger** (checked daily for each priest or chief P).
   - **Conditions:**
     - offerings P received in the last 30 days ≤ 0.6 × those in days 31–60;
     - the current messenger has ≥ 3 living followers within 30 tiles of P's main worship site or settlement;
     - no persecution by P is running.
   - **Decision:**
     - FOCAL/ACTIVE: DECIDE `persecute`.
     - Eco: p 0.05 per day (0.1 if P perceived a `make_it_cost` whisper in the last 7 days), and only if P's pride ≥ 0.4 or anger is in P's recent emotions.
2. **The tally.**
   - **Counter:** someone in P's people must know COUNTING; the counter is the one with the highest affinity to P (P themself if they know it). With no counter, there is no persecution.
   - **Targets:** living followers known to P's people, meaning they preached, were seen at preaching, or were witnessed following.
   - **Order:** by stake, highest first, ties by id. stake = 3·[owns a dwelling] + 2·[owns a raft, pen or granary] + 1·(household members who aren't followers) + 2·[role ferryman, healer, farmer, hunter or carver].
   - Emits `persecution.list`.
3. **Marking** (at most one target per night, at 22:00).
   - **Agents:** up to 4 adults with devotion ≥ 0.5 to P's deity and affinity(P) ≥ 20, nearest first.
   - The agents walk to the next target's dwelling and MARK_DOOR (1 tick): `persecution.marked`.
   - **Effect on the target and their household:** an emotion of fear, a memory with importance 8, and a DECIDE `recant_or_stand` within 1 game day.
4. **Burning.**
   - **When:** two nights after marking, if the target is still a follower.
   - **Who and what:** the agents BURN the target's highest-stake structure (dwelling > raft > pen > granary). BURN needs FIRE known by an agent and takes 2 ticks.
   - **Effect:**
     - the condition drops to 0 and the structure collapses; the items stored in it are lost;
     - event `persecution.burned`;
     - witnesses within 10 tiles get a REACT with salience 8.
   - **Defence:** a kin adult with affinity ≥ 60 may DEFEND (C-MOB rule 4; Eco p 0.3). If they defend, the burning is put off by one night with p 0.5.
5. **Violence.** If the target is the age's first follower or holds the ferryman role, P INCITEs a mob against them the next night with p 0.5, and C-MOB applies. A death is logged and goes into the Chronicle.
6. **Fear.** Each non-follower who witnessed a marking or burning in the last 60 days has p_follow × 0.5.
7. **End:** `persecution.ended` when every target is done, recanted, dead or gone; when P dies; when the targets left (C-EXODUS); or after 120 days.
8. **The Creator sees it all** (events, Ledger) and can't stop it: the vows hold. With "No wonders" off, the C-MIRACLES remain available.

### Recant or stand
- **The decision:** DECIDE `recant_or_stand` with the options recant, stand and flee.
- **Eco rule:**
  - p_recant = clamp(0.2 + 0.4·fear + 0.1·stake + 0.2·[a household member isn't a follower] − 0.35·trustInVoice − 0.3·faith/100 − 0.2·[holds a relic], 0.05, 0.95);
  - otherwise flee with p 0.15 (move to the messenger's household);
  - otherwise stand.
- **Recant:**
  - status becomes `recanted` (`follower.changed`);
  - the person goes to P's site and OFFERs if they hold food;
  - devotion to P's deity +0.2; P's respect from witnesses +5;
  - they are removed from the tally and their property is spared;
  - a memory with importance 9;
  - Eco can't make them a follower again for 1 year.
- **Stand:**
  - still a follower; respect +10 from every other follower;
  - a memory with importance 9;
  - p_recant at a later marking −0.15.

## C-EXODUS (and hidden water)

1. **Water facts** (C-REVELATION, ext: r2: `HiddenFact.kind` gains `'water'`).
   - **Placement** (worldgen, stream `facts`):
     - in each desert or scrub cluster of ≥ 30 tiles, with p 0.7, a `water` fact on the tile north of a stone node or rock (its noon shadow);
     - at least one in the largest such cluster if the island has any desert.
   - **Text:** "water lies under the rock; dig at the foot of its noon shadow". It is revealed by DIG.
   - **When revealed:** the tile becomes a permanent water source (DRINK there), and WELL can be built on it.
2. **Structure `well`** (C-STRUCTURES, ext: r2).
   - Requires a revealed water tile; no technology; work 12 ticks.
   - Effect: a permanent water source, drinkable and reachable from adjacent tiles. Decay 0.1%/day.
3. **Trigger.**
   - **Who decides:** the messenger, or, if dead, the most respected follower: DECIDE `lead_exodus` (Eco p 0.4/day).
   - **When:**
     - a follower's dwelling burned or a follower died to a mob in the last 10 days;
     - and either the leader holds a told `water` fact, or the Creator sent the leader a message containing a compass direction in the last 3 days.
4. **Destination.**
   - The told water fact's tile.
   - Otherwise, the best tile by the C-GROUPS site score with distance ≥ 25 from every settlement of every people. Add +30 when within ±45° of a direction the Creator named.
5. **Who goes.**
   - Each follower decides `join_exodus`. Eco: go if (marked, burned, or kin of someone going) with p 0.85, otherwise p 0.4.
   - Minors follow their mother; recanted people never go.
   - Each goer takes their goats (a pen's herd follows) and what they carry.
6. **Travel.**
   - MIGRATE as a group.
   - In desert or scrub in summer, they move only between 20:00 and 07:00 and REST by day within 2 tiles of shade (a stone node or a tree).
   - Thirst ×1.5 by day in the desert.
7. **Arrival.**
   - At a water fact they DIG first, which reveals it (`revelation.verified` for whoever was told).
   - They BUILD a well, then found a settlement (C-GROUPS).
   - If the group has adults from more than one people, or is led by the messenger, a new people forms with a forked lexicon and a NAME job.
   - Events: `exodus.departed`, `exodus.arrived`.
8. **Skills travel with people.** A discovery known only by those left behind isn't known in the new people until someone rediscovers it or is taught it (C-TECH).

## C-RELICS

```ts
// ext: r2 — Item gains:
//   relic?: { kind: 'stone' | 'tool'; label: string; storyId: number | null; giverId: number | null;
//             holders: number[] }
```

1. **Stone chips.** When an inscribed stele, or an idol whose story a follower holds, is broken, burned or left behind by an exodus, the first follower within 6 tiles takes a chip (Eco p 0.9). It is labelled "a chip of {object name}" and linked to that story.
2. **Parting tools.** At an exodus departure, or on a parent's deathbed, a parent may GIVE a child the tool they used most (Eco p 0.5). It is labelled "{giver}'s {tool}".
3. **Effects while held:**
   - the holder's retelling of the linked story has no fidelity loss (C-STORY);
   - the holder's p_recant −0.2;
   - at death the relic passes to the closest kin (C-LIFE inheritance), and `holders` grows.
4. **Era:** each people keeps a count of relics per linked story through a fast-forward.

## C-HAVEN (a world for the faithful dead)

```ts
// ext: r2
export interface HavenLink { havenWorldId: string; parentWorldId: string; humanIds: number[]; grantedTick: number }
// WorldConfig gains kind?: 'world' | 'haven' and parentWorldId?: string (ext: r2)
```

1. **Who can receive one:** a dead messenger, and the dead followers of that messenger's age. Each person is in at most one haven, and each messenger has at most one haven.
2. **Grant.**
   - The dead person's inspector shows "Give them a haven". The Creator picks companions from the eligible dead (up to 12).
   - `POST /api/worlds/:id/havens {humanIds}` → 201 `{havenWorldId}`. The Ledger records `haven.granted`.
   - In the original world nobody comes back: nothing changes there.
3. **The haven world.**
   - **Identity:** a new world with `kind: 'haven'`, named "Haven of {name}", with seed = hash(parent seed, humanId), size S.
   - **Rules:**
     - no Murmur, no droughts in its weather table, no wolves;
     - memory decay off, aging off, births off, creation closed;
     - address mode "anyone"; the vows are inherited.
   - **The people:**
     - each is re-created as an adult at min(age at death, 35);
     - they keep their name, sex, traits and profile;
     - their top 20 memories by importance become core memories;
     - their relationships with each other are kept;
     - faith = max(faith, 80), trustInVoice = max(trust, 0.8), and their conception of the Creator is copied.
   - **The place:** they start together in a meadow by a spring, one hut per former household.
4. **Use.** It appears in the Worlds list marked "Haven" and is linked from the dead person's inspector. It runs like any world, and the Creator can talk with its people. A haven can't grant havens.

## C-MURMUR (ext: r2)
- **A ninth Eco tactic, `make_it_cost`:**
  - **Target:** a priest or chief whose offerings fell by ≥ 40% while the messenger gained followers.
  - **Whispers:** urge a tally and a lesson by fear, written as original lines (≥ 4 per situation).
  - **Effect:** perceiving one doubles that person's persecution chance for 7 days (C-PERSECUTION rule 1).
- The coverage minimum becomes 9 tactics × 4 situations, ≥ 4 each.

## Round 2 events (ext: r2; add to `WorldEvent`)
```ts
  | E<'prophecy.contested', { prophecyId: number; contesterId: number }>
  | E<'persecution.list', { persecutionId: number; persecutorId: number; counterId: number | null; targetIds: number[] }>
  | E<'persecution.marked', { persecutionId: number; targetId: number; structureId: number }>
  | E<'persecution.burned', { persecutionId: number; targetId: number; structureId: number }>
  | E<'persecution.ended', { persecutionId: number; reason: 'list_done' | 'persecutor_dead' | 'targets_gone' | 'timeout' }>
  | E<'exodus.departed', { leaderId: number; memberIds: number[]; toX: number; toY: number }>
  | E<'exodus.arrived', { leaderId: number; memberIds: number[]; settlementId: number | null; peopleId: number | null }>
  | E<'relic.made', { itemId: number; holderId: number; label: string }>
  | E<'haven.granted', { havenWorldId: string; humanIds: number[] }>
```

---

# Round 3 contracts (added 2026-12-19)

Locked like the rest of this file. Types extend additively and are marked `// ext: r3`.

## C-ECO-R3 (hand-written speech)

1. **The corpus.**
   - The files in `round3/locked/packages/mind/eco/corpus/` (`r3-*.yaml`, hand-written by Claude) replace **every** fragment of these kinds and parts: CONVERSE_SCENE opener/beat/response/closer, CONVERSE_TURN line, REPLY (all parts), PLAN prayer, MURMUR_PLAN whisper and MURMUR_CHAT line.
   - Delete the old fragments of those kinds: `scene-r2.yaml`, the matching parts of `scene.yaml`, the REPLY parts of `reply.yaml`, the prayers in `plan.yaml`, `whisper.yaml` and `murmur-chat.yaml`. Keep CONVERSE_SCENE memory, PLAN thought and every other kind.
   - The r3 files are locked: never edit them. `scripts/eco/locked-corpus.test.ts` checks their hashes.
   - The `r3-15-events-e4.yaml` file adds REACT, CHRONICLE and DECIDE text for the round-3 events.
   - **Loading.** The corpus loader reads **every** `*.yaml` in the corpus folder (grammar first). The fixed `FILES`
     list in `corpus.ts` goes: it would ignore the r3 files and crash on a deleted one.
   - **Building.** The mind build clears `dist/eco/corpus` before copying. `cpSync` never removes stale files, so a deleted
     `scene-r2.yaml` would otherwise still ship and still be selected.
2. **No generators.** Every corpus script that writes lines (`generate-*`, `author-*`, `grow-*`, `finish-*`, `fix-event-frames`) is deleted. `scripts/eco/no-generators.test.ts` (locked) fails if one comes back or if any source writes into the corpus folder.
3. **Validator changes** (`validateCorpus.ts`):
   - REPLY openers are keyed by `profile` only: 12 profiles × ≥ 6.
   - New REPLY `situation` part: 8 situations × ≥ 4.
   - Cores stay 17 intents × 4 contacts ≥ 4, and follow-ups 12 × 5 ≥ 2.
   - REPLY ground, thought, memory and insight parts are no longer used: remove them.
   - `MODERN_BLOCKLIST` drops `king`, `queen` and `kingdom` (kingdoms exist, C-KINGDOM). Every other minimum is unchanged.
4. **The reply composer.**
   - **Parts:** a reply is a **core** (intent × contact), plus at most **one** of these, in priority order:
     1. a **situation** line, when the speaker has a situation (§5), with p 0.5;
     2. an **echo**, when the Creator's message names a person, landmark, place or deity. `{entities}` holds those **names only**, joined with "and"; concept keywords are never echoed;
     3. a **follow-up** (profile × faith band), with p 0.4.
   - **Opener:** a short reply opener (profile) is put first with p 0.35.
   - **Length:** at most 3 sentences and 200 characters. Never clip: drop optional parts until it fits.
   - **No memories:** a reply never pastes in memory, event or story text.
5. **Situations** (feature `situation`, the most recent that applies, absent when none):
   - `marked`: their door was marked in the last 60 days;
   - `burned`: their home was burned in the last 120 days;
   - `exiled`: they live in a settlement founded by an exodus;
   - `persecuted`: they are on a running tally;
   - `haven`: they live in a haven world;
   - `witnessed_sign`: they saw a sign in the last 30 days;
   - `servant`: status `servant` or `temple_servant`;
   - `hunted`: they are the target of a running hunt.
   
   A fragment with `when.situation` matches only that situation. check-lines C8 fails any REPLY that claims such an event without one.
5b. **Scene shape and freshness.**
   - A scene opens with an opener with p 0.6, and ends with a closer with p 0.5: people often just start or stop.
   - Freshness: a fragment used by anyone of the speaker's people in the last 30 days scores × 0.1 (was × 0.3); own use stays × 0.1.
   - Claude measured these three changes on the seed-1 30-day world with the r3 corpus:
     - distinct-2 0.33 → 0.39;
     - exact-repeat share 44% → 39%;
     - per-person repeats 10 → 4;
     - no line used more than 4 times.
6a. **Exclamations.**
   - The sociable "!" (C-ECO-R2 §3) applies only to openers and closers, or to fragments tagged `joy` or `hope`.
   - Musing, doubtful or sad lines keep their full stop: "…if that means anything!" read wrong in Claude's sample.
6b. **Slot values in speech are lowercase common words.** `{achievement}` and `{discovery}` read "farming", never "FARMING".
6. **Voice:** a tic is a sentence-opening `"<Tic>, "`. Lowercase the old first word unless it is "I" or a name (a slot-filled name). check-lines H8 fails "Maybe, Keep…".
7. **Speech never uses `{event}` or `{story_excerpt}`.** These slots hold memory sentences. They stay for REFLECT, REACT memory and the Chronicle.
8. **Variety is reported, not gated** (a contract change by Claude, the contract's author, 2026-12-19).
   - **Why:** the C-ECO figures "< 5% repeated anywhere", "distinct-2 ≥ 0.6" and "grounding ≥ 70%" were written in v1 without measuring what hand-written lines can reach. A 30-day, 6-person world speaks about 1,900 conversation lines; under 5% repeats would need about as many distinct lines in a few busy cells.
   - **What the figures did:** round 1 met them with word salad, and round 2 with generated combinations.
   - **From round 3:**
     - repetition (per person and anywhere), variety and grounding are **measured and reported** in every phase report and in ROUND3_REPORT.md, but are not pass/fail gates;
     - the Eco quality gate is structural (`eco:check` with check-lines C1–C9 and H0–H8, held-out understanding ≥ 85%) plus a person reading the 40 samples: Claude at review, or the paid blind check if the owner approves it.
   - **Baseline** (Claude's measurement, r3 corpus, v1.1.0 engine plus §5b): distinct-2 0.39, repeats 39%, conversation grounding 35%.

## C-INTERVENTIONS (world, not people)

- **New vow `worldNotPeople`** (ext: r3; default off; switching it is logged as a vow change). While it is on, a miracle that targets a person (`heal`) is refused with 409 `vow_world_not_people`. Changing the world stays allowed: rain, calm, bless harvest, signs and the Herald.
- **Counter:** `WorldView.interventions: number` (ext: r3).
  - +1 for each miracle, each sign, the Herald's creation, and each Herald idea delivered. Messages are not interventions.
  - Shown in the stats bar as "Interventions N". Each one is a Ledger entry: event `intervention.counted {kind, refId}`.

## C-SIGNS (moving a thing)

1. **When it's allowed:** only while `vows.noWonders` is false.
2. **The act:**
   - The Creator picks a movable object with a history: an idol, a stele, a relic item, or a stone node that holds a hidden fact. They also pick a destination tile on land or in the shallows.
   - `POST /api/worlds/:id/signs {objectId, x, y}` → 201. It emits `sign.moved {objectId, fromX, fromY, toX, toY}`, a Ledger entry, and interventions +1.
   - The object keeps all its facts and stories.
3. **Recognition.** Anyone within 3 tiles who knows the object (saw it before, holds a story or fact about it, or knows its flaw) gets REACT `sign_seen` (salience 9) and a memory with importance 9.
   - If they prayed for a sign in the last 30 days, or hold a story of the voice: trustInVoice +0.3 and faith +10.
   - If their awareness level is ≥ 1 (C-AWARE): awareness +1.
   - Someone who doesn't know the object sees only "a stone where none was" (REACT salience 3).

## C-HERALD

1. **Creation:**
   - The Creator may create the Herald once per world, while `noWonders` is false. Event `herald.created`; interventions +1.
   - The Murmur learns of it: its next MURMUR_CHAT reply uses intent `greeting` with `heraldKnown: true` available to the corpus.
2. **An idea.**
   - Each night the Creator may give the Herald one idea (≤ 20 words, the Creator's own text) and one target (any living person).
   - `POST /api/worlds/:id/herald {targetId, text}`.
   - At 22:00 the Herald delivers it, and interventions +1.
3. **Perception** (stream `herald`): p = clamp(0.3 + 0.3·curiosity + 0.2·[need or mood band low or worse] + 0.2·(1 − pressure/100), 0.05, 0.95).
   - **Perceived:**
     - an `intrusive` memory with importance 7, "An idea came in the night: <text>", with no source;
     - injected into the next mind request as "An idea came to you in the night: …";
     - Eco: DECIDE `accept_idea` with p = clamp(0.2 + 0.3·curiosity + 0.2·influence + 0.2·[the idea names an action they can do], 0, 0.9). On accept, the idea's command (parsed like a Creator `command`) becomes a PLAN intention.
   - **Not perceived:** event `herald.dissolved`.
4. **The Herald adds nothing.** It has no body, no voice of its own and no corpus of its own. Its text is exactly the Creator's.

## C-CANON (recitation, copies, a closed canon, rescue)

1. **Recitation** (C-HABITS ext: r3 `recitation`).
   - **Condition:** a settlement holds an inscribed stele of a dead messenger's message, or of a Creator message.
   - **The gathering:** at dawn, adults within 10 tiles gather (p 0.5 each) and hear it read. This emits `recitation`, at most once per settlement per day.
   - **Effect:** attendees' fidelity for that inscription's story is set to 1.0.
2. **Copies.**
   - **Making one:** someone who knows WRITING may COPY an inscription onto a `tablet` (artifact, ext: r3).
   - **Fidelity:** f = parent fidelity − 0.03 − 0.05·(1 − diligence). Dropped or swapped words follow C-STORY.
   - **Checking it:** CHECK_COPY (ext: r3 action) compares a tablet with its original within 2 tiles.
     - If they differ: event `copy_error_found`, curiosity +0.05 for the checker, respect +5 from witnesses, and the copy is corrected to 1.0.
     - A clean check emits nothing.
3. **A closed canon.**
   - **When:** ≥ 60% of a people's adults hold a dead messenger's story with fidelity ≥ 0.8, and its elder or priest has devotion ≥ 0.6 to that story. Those people get belief `voiceFinished: true` (ext: r3).
   - **The challenge:** when a new messenger preaches to them, each elder gets DECIDE `denounce_messenger` (Eco p = clamp(0.3 + 0.4·pride + 0.2·devotion, 0, 0.95)).
   - **Denounced:**
     - event `messenger_denounced`;
     - listeners' p_follow × 0.3 for 60 days;
     - one witness may INCITE a mob against the messenger (C-MOB) with p 0.3.
4. **Rescue.**
   - **Trigger:** a mob forms against a messenger or a follower.
   - **Who:** people within 10 tiles who have affinity ≥ 30 to the target, or who witnessed the target's verified truth (a copy check or a sign), or who are servants. Each gets DECIDE `rescue_messenger` (Eco p 0.15, at most 3 rescuers).
   - **Effect:** rescuers pull the target away, and the mob disperses with reason `target_gone` (ext: r3 dispersal reason). Event `rescued`.

## C-KINGDOM (kings, servants, tribute, missionaries, a hunt)

1. **A kingdom.**
   - **When:** a people has population ≥ 60, its chief has passed from parent to child at least twice, and a founder's tomb exists.
   - **Effect:** the chief becomes `king` (roleWeight 1.2), and succession goes to the king's eldest living child. Event `kingdom.founded`; the people's name may gain a NAME job.
   - **Divine right:** if the founding ancestor heard the voice, the house claims "the voice speaks through this house". Subjects' p_follow for any messenger is then × 0.5 unless the king follows.
2. **Servants.**
   - **Who can be made servants:** a people within 25 tiles of a kingdom, whose population is < 0.4 × the kingdom's.
   - **When:** during scarcity (the kingdom's foodSecurity < 0.5) or a feud. The king may DECIDE `make_servants` (Eco p 0.02 per day).
   - **What it means:** that people's adults get status `servant` (ext: r3):
     - the food, wood and stone they gather go to the kingdom's store;
     - they don't MIGRATE away (Eco);
     - their affinity to the kingdom's people −20.
   
   Event `made_servants`. It ends if the kingdom's population falls below 30.
3. **Tribute of persons.**
   - **Who decides:** a priest who perceived a Murmur `fear` whisper in the last 30 days, with pride ≥ 0.5 and devotion ≥ 0.7, may DECIDE `take_tribute` at the start of spring (Eco p 0.3).
   - **Effect:** one young adult (16–25) from the poorest household of the priest's people becomes a `temple_servant` (ext: r3). They live and work at the temple and are not harmed.
   - Event `taken_to_serve`. Witnesses feel fear; the household grieves.
4. **Missionaries.**
   - **When:** another people's faith in the voice is ≥ 30% and differs from the claim of a king or priest. That king or priest may DECIDE `send_missionary` (Eco p 0.05 per season).
   - **What happens:** an adult with devotion ≥ 0.6 travels to that people's main settlement and PREACHes their version. Event `missionary_preached`.
   - **Effect on listeners:** devotion to the missionary's deity or claim +0.05 (p by affinity). Followers of the current messenger are unaffected.
5. **A hunt.**
   - **Trigger:** when a messenger preaches within 10 tiles of the king's settlement against the king's claim.
   - **The decision:** the king may DECIDE `hunt_fugitive` (Eco p 0.5). Up to 6 loyal adults search for up to 30 days. Event `hunt.started`.
   - **Punishment:** each day, households within 6 tiles of the messenger's last sighting, and known followers' households, are punished with p 0.3: their adults become servants for one season. Event `household_punished`.
   - **Hiding:** a follower or sympathiser may DECIDE `hide_messenger` (Eco p = clamp(0.2 + 0.4·affinity/100 + 0.2·faith/100, 0, 0.9)). A hidden messenger is not found that day.
   - **End:** event `hunt.ended {reason: 'found' | 'timeout' | 'king_dead'}`. If found, the messenger is taken to the king's settlement as a servant, not killed.
6. **The Creator cannot move a person** while `worldNotPeople` is on, and never moves one without `noWonders` off. The Creator can only advise, through words or the Herald.

## C-STRUCTURES (ext: r3)

| Kind | Requires | Materials | Work | Effects | Decay %/day |
|---|---|---|---|---|---|
| ship | CARVING + RAFT | wood 80, reeds 20 | 240 (multi-builder) | Built on land. When water reaches its tile it floats and carries up to 30 people (the flood comes in a later round) | 0.05 |
| tablet (artifact) | WRITING | clay 2 | 6 + COPY | A portable copy of an inscription (C-CANON) | 0.02 |

Completing a ship emits the usual structure-built event; its REACT class is `ship_built`.

**Corpus mapping (r3).** The locked `r3-15-events-e4.yaml` supplies REACT `line`/`memory` and CHRONICLE `sentence`
fragments for these 11 classes:
- `sign_seen`, `herald_idea` (a perceived Herald idea), `recitation`, `copy_error_found`, `messenger_denounced`;
- `missionary_preached`, `taken_to_serve`, `made_servants`, `household_punished`, `rescued`, `ship_built`.

It also supplies DECIDE `reason` fragments for `denounce_messenger`, `hide_messenger`, `rescue_messenger`,
`accept_idea`, `send_missionary` and `take_tribute`. `make_servants` and `hunt_fugitive` use the existing profile
reasons.

Add the 11 classes to the event-class map and to `CHRONICLE_EVENT_TYPES`.

## Round 3 events (ext: r3; add to `WorldEvent`)
```ts
  | E<'intervention.counted', { kind: 'miracle' | 'sign' | 'herald' | 'herald_idea'; refId: number }>
  | E<'sign.moved', { objectId: number; fromX: number; fromY: number; toX: number; toY: number }>
  | E<'herald.created', {}>
  | E<'herald.delivered', { targetId: number; perceived: boolean }>
  | E<'recitation', { settlementId: number; storyId: number; attendeeIds: number[] }>
  | E<'copy_error_found', { checkerId: number; tabletId: number }>
  | E<'messenger_denounced', { elderId: number; messengerId: number }>
  | E<'rescued', { targetId: number; rescuerIds: number[] }>
  | E<'kingdom.founded', { peopleId: number; kingId: number }>
  | E<'made_servants', { kingdomPeopleId: number; servantPeopleId: number }>
  | E<'taken_to_serve', { priestId: number; personId: number }>
  | E<'missionary_preached', { missionaryId: number; peopleId: number }>
  | E<'hunt.started', { kingId: number; targetId: number }>
  | E<'household_punished', { householdIds: number[]; huntId: number }>
  | E<'hunt.ended', { huntId: number; reason: 'found' | 'timeout' | 'king_dead' }>
```

---

# Round 4 contracts (added 2026-12-22)

Locked like the rest of this file. The tests in the `r4` folders of the packages check them. Types extend additively and
are marked `// ext: r4`. Where a rule here differs from an older one, this one wins; the older rules it replaces are listed
at the end.

## C-SURVIVAL (people keep themselves alive)

On v1.2.0, 37 of 48 founders were dead by day 60 of their first season. These were code faults, not hard needs.

1. **Routes.** A stored route leaves out the start tile and includes the goal. The same route walked backwards therefore drops its own start and ends on the new goal.
2. **Stuck walks.** A walk that has not moved the walker for 6 ticks is dropped, so the person chooses again.
3. **BUILD needs something to build:** a well site, work beside the builder that is paid for or can be paid for, or a shelter they know how to build and can pay for. A lean-to costs 6 wood and 4 reeds, or 6 wood alone ("brush"). A BUILD with nothing to build ends at once.
4. **A roof near home.** Someone with warmth below 75 who knows SHELTER, and has no lean-to or hut within 12 tiles of home, gathers wood to 6 and then builds one.
5. **Unchanged:** the C-NEEDS rates, and FIRE stays a discovery.
6. **A warm place** is the nearer of a lit fire and a roof; a fire may be up to 6 tiles further, because it warms faster. WARM has range 1: a person steps in under the roof. When freezing, they go to a warm place within 10 tiles, else light a fire where they stand if they can.
7. **Your own hearth.** The habit `keeping_fire` tends the fire pit within 3 tiles of home, not the first one in the world. With none there, it lights one beside home when warmth is below 80, or when no fire pit stands within 12 tiles of home.
8. **Small children.** People feed their own household's babies first, wherever they are, when food or water is below 70. They help a neighbour's only within 8 tiles and below 40.
9. **Buildings are not walls.** Huts, shrines and tombs can be walked through. In v1.2.0 they became walls after a restart. A ford closes when the river level is **above** 0.85; v1.2.0 had this the wrong way round.
10. **Weakened people** (health below 45) eat and drink to 65 before they rest, because health only comes back above 50 food and 50 water.
11. **Acceptance:** 24 worlds of two founders, left alone: at least 45 of 48 alive on day 60 and on day 120. Measured: 48.

## C-ERA-R4 (a village survives a time skip)

On v1.2.0 most of a village died within weeks of every era.

1. **What winters teach.** During an era, a people without SHELTER learns it in its first winter, and one without FIRE with p 0.5 per year. Both are written to the era history.
2. **Homes for everyone.** When an era ends, a people lives in ceil(population ÷ 50) settlements (`ERA_SITE_PEOPLE`), with new ones placed by the site search until each has about 50 people or the island has no room. Households fill them evenly. Every settlement has a name in the people's language, never one already in use; none is called "a new settlement".
3. **Belongings.** Nobody starts again with empty hands. From age 12 a person has 8 roots (`ERA_FOOD_IN_HAND`), 4 wood, 2 stones and one of each thing their people know how to make: knife and axe, basket, pot, cloak. Children of 3 to 11 have 8 roots.
4. **Acceptance:** in four worlds, at least 95 of 100 people alive a season after a 60-year era, and nobody dead of thirst. A village also lives through its first whole winter (`winter.test.ts`). Measured over a full year: 422 people became 435 after 60-year eras, and 1,800 became 1,851 after 180 years.

## C-KINGDOM-R4 (kingdoms can happen)

On v1.2.0 no world ever founded one.

1. **Who leads.**
   - Roles are chosen every 120 days, which is one year. v1.2.0 used 360 days, so "yearly" meant every third year.
   - After a chief dies, the chief's grown children count 1.5 times (`HEIR_BONUS`) in the next choice.
   - A ruler from another family does not reset the count of parent-to-child passings.
2. **Time skips carry the ruling houses** (`era/chiefs.ts`):
   - each year of rule adds a parent-to-child passing with p 0.02;
   - a people of 60 or more that knows TOMBS has built a tomb for its founder;
   - the new chief wears an old kingdom's crown;
   - servitude of people long dead is over.
3. **One people, one crown.** A people has at most one kingdom. The crown goes to the king's eldest living child, else to the most influential adult. A kingdom ends when its people is gone.
4. **Servants live too.** They keep what they live on: 8 units of food and 6 wood (`SERVANT_KEEPS`). What they gather beyond that, and all stone, goes to the kingdom's store. In v1.2.0 everything went there, nobody ever takes from it, and 9 of 10 servants starved within twenty days.
5. **Measured** over 24 worlds: 0 kingdoms after 60 years, 5 after 120, 15 after 180.

## C-RELICS-R4 (a relic stays)

A relic is never used up, burned, eaten or thrown away: `removeItem` passes it over, also when its holder needs room or a stone. In v1.2.0 a village lost two or three of its twenty in 40 days.

## C-NLU-R4 (messages are understood from examples)

The old ordered patterns got 40% of 1,659 varied messages right. They are gone.

1. **What it learns from:** `packages/mind/eco/nlu/intent-examples.yaml` (1,659 messages, at least 90 for each of the 17 kinds) and `word-groups.yaml` (30 groups). Both are locked and hand-written.
2. **How:** `src/eco/nlu/intent.ts` (locked) trains a small word-based reader when the server starts, in about half a second, offline, with no AI. The same files always give the same reader.
3. **Unsure:** below confidence 0.3 the message is `unclear`, and people say that they didn't follow.
4. **One reader everywhere:** `intentOf` calls it for people, the Murmur and the reports.
5. **The build** copies `eco/nlu` to `dist/eco/nlu`, as it does the corpus.
6. **Never** add a fixture or held-out message to the examples, and never edit them to pass a test.

## C-ECO-R4 (speech that fits)

1. **A line is said whole or not at all.** No voice shortens a line, and nothing is clipped to a length. A single line has at most 160 characters and a reply at most 200; a longer choice is passed over.
2. **Ages.** Babies say at most 4 words, children 7 and adolescents 12, chosen from lines that fit. Babies and children use the lines written for them (`when.stage`). They answer with the core alone, and a baby says nothing when something happens. Thoughts, memories and insights have no word limit.
3. **Temperament is a preference.** Quiet, brave and diligent people, and one in five of the rest, prefer lines of up to 8 words (longer ones × 0.3). Feelings follow temperament, so brave people seldom speak of fear and gentle people seldom of anger (the table in `voice.ts`).
4. **Tics.** `"<Tic>, "` with p 0.08, only before a plain statement of 4 or more words that starts with a word in `TIC_STARTS`. Never before a question, an order, a name or an interjection. The tics are: well, so, still, you see, look, listen, mind you.
5. **No repeats** (`src/eco/recent.ts`, one per world, kept by the server from the engine's own answer).
   - A person does not say a line again within 30 days.
   - Nobody of their people says it within 3 days, and it scores × 0.1 for 30 days.
   - When every fitting line was used, an optional part is left out, and a required part takes the line used longest ago.
   - Over 500 or more spoken lines, at most 1% may be heard again within 3 days, and at most 1% from the same person within 30 days. `eco:check` fails above that (F1 and F2).
6. **Replies.** An unclear message that names somebody gets a line about them (`echo`); nothing is added to an unclear reply. Reply openers say which kinds of message they suit.
7. **People talk about what they know** (`src/eco/known.ts`).
   - A request carries `PersonContext.peopleKnowledge`: every discovery that somebody alive in that people knows.
   - A line that mentions fire, a roof, fish, a pot, writing and so on is offered only when the speaker's people know one of the discoveries it depends on. What the event, the Creator's message or the things close by name can always be talked about.
   - The Murmur's whispers follow the same rule, using what anybody alive knows (`payload.known`).
   - A request without `peopleKnowledge` is not filtered.
8. **The corpus** is locked, rounds 3 and 4 together (`scripts/eco/locked-corpus.json`). `check-lines.mjs` (v4) also fails any shortened line.
9. **The Eco engine stands in whenever no AI can answer:** no key yet, a failed call, two unusable answers in a row, or a spent budget. In v1.2.0 an old stub answered instead: nobody replied, no commandment became a rule, the Murmur was silent, and everybody thought "The day is mine to use."
10. **Twelve characters, all of them reachable.** `profileOf` (`src/eco/profiles.ts`) reads the simulation's own trait words and ranks them in the order they are given. When none stands out, the person is quiet or balanced. In v1.2.0 five of the twelve never appeared.

## C-MURMUR-R4 (the Murmur has moods)

1. **It does not repeat itself.** It gets its own last 10 replies and avoids them. It has at least 3 lines for each kind of message in each of its 5 moods, and 5 more per mood that fit any message.
2. **Its mood moves.** With p 0.6 a message pulls it to the mood in `MOOD_PULL`: threats and orders to defiant; praise, greetings and small talk to amused; questions and signs to curious; comfort and apologies to weary; claims to be the maker to cold. Otherwise it keeps its mood. In v1.2.0 it never left "cold".
3. **Whispers.** It gets its last 30 whispers and avoids them. A whisper is at most 30 words; one that is longer with its facts filled in is not chosen, and nothing is cut.
4. **The Herald is news once.** Only its next answer after the Herald is made speaks of it (`murmur.heraldNews`). In v1.2.0 it greeted the Herald for ever.

## C-SPEED (top speed runs, and Pause answers at once)

After an era, v1.2.0 crawled at top speed (6 days in 66 seconds with 30 people), and the server could stop answering for 9 seconds or more.

1. **One commit per pump.** Everything one turn of the timer writes is one transaction.
2. **A turn has 80 ms** (`TURN_MS`). It always does at least one game hour; what it didn't reach waits for the next turn. Requests, the page and Pause are answered in between.
3. **SQLite:** `synchronous = NORMAL`, `wal_autocheckpoint = 4000`, and prepared statements are reused.
   - **The trade-off:** a power cut may lose the last moments. A crash of the app loses nothing, and a world resumes from its last snapshot anyway.
4. **Eco builds no prompt.** The Eco branch comes before `renderRequest`.
5. **Acceptance** (12 people with Eco minds, a new world): at top speed the server answers within half a second, and Pause lands at once.
6. **Measured** with one server on one computer, Eco minds, after a 60-year era:

   | | v1.2.0 | Now |
   |---|---|---|
   | Lived at top speed | 30 people: 6 days in 66 s | 73 people: 46 days in 40 s; 131 people: 18 days in 40 s |
   | Any answer of the server meanwhile | up to 9.4 s | mostly 0.1–0.2 s, at worst 1.5 s |
   | Pause | up to 39 s | 0.13 s with 79 people; about 0.3 s with 300, at worst 1 s |

   What is left of the waiting is mostly the save, which grows with the number of people.

## C-AUTOPAUSE (the game says why it stopped)

In v1.2.0 the page stopped the world for every birth and death by a rule of its own, most switches did nothing, and time could stop while the play button stayed lit.

1. **The server decides**, in one place: `packages/server/src/world/autoPause.ts`. The page never pauses by itself. The event `autopause` is no longer sent.
2. **What is news:**

   | Trigger (`ui.autoPause`) | When |
   |---|---|
   | `prayer` | a prayer to the Creator, unless another one from the last 30 days is still waiting |
   | `death` | every death while 20 or fewer live; after that only a messenger, chief, king, priest or prophet |
   | `split` | a people parts from another |
   | `awareness` | someone sees further than anyone else alive |
   | `follower` | the messenger's 1st, 2nd, 3rd, 10th, 25th, 50th, 100th and 250th follower; each person counts once |
   | `whisper` | someone heard the Murmur; once in 30 days |
   | `discovery` | nobody else alive knows it |
   | `birth` | every birth; this one is **off** by default |

   When several happen in the same hour, the first in this table is shown.
3. **The player is told.** `PauseNews {trigger, tick, humanId, prayerId, text, resumeSpeed}` in `packages/contracts/src/news.ts`. It travels in:
   - `WorldSummary.pausedBy`, so in `hello.world` and `GET /worlds/:id`;
   - the WebSocket message `{t: 'speed', speed, pausedBy}`, now sent on **every** change of speed, whoever made it.

   It is null while the world runs or when the player paused it.
4. **The sentence** comes from `newsText(event, nameOf)`: "Ash prayed to you.", "Cedar has died of thirst.", "Ash has worked out how to make fire." It uses names, never ids. The page's notices use the same function.
5. Nothing that happens during a time skip pauses the world.
6. **The world stops at the tick of its reason,** not at the end of the hour, and nothing that a mind has answered lands after that.
7. **One switch at a time.** `PUT /api/settings` may carry a single switch of `ui.autoPause`; the others keep their values.
8. **Measured,** with all switches as they come: 9 pauses in the first 122 days of a new world, and 7 in 40 days of a village of 78, every one with its reason. v1.2.0 stopped 25 times in 29 days.

## C-TEXT (nothing is cut inside a word)

`clipText(text, max)` in `packages/contracts/src/strings.ts` ends a long text after a whole word and adds "…". Memories, quotes, life stories and the inbox use it. Never use `.slice(0, n)` on text that somebody will read.

## C-TALK (people answer while the game is paused)

In v1.2.0 a paused world was silent: a message written during a pause, or in a world that had never been started, got no answer.

1. **What may land while time stands still:** the results of `REPLY`, `COMPILE` and `MURMUR_CHAT` (`CONVERSATION` in `registry.ts`). Only the Creator's own words ask for these. Every other result waits for the next game hour, and no time passes.
2. **Each answer is saved with a snapshot in the same commit,** so a restart keeps what was said and nobody answers twice.
3. **The timer runs for every world:** from the first message in a new world, and for all worlds when the server starts.
4. **A message has at most 2,000 characters** (`MESSAGE_MAX` in `strings.ts`, for the page's box and the server alike). A longer one gets status 400, `invalid_input`: "A message can have at most 2000 characters." In v1.2.0 one very long message could stop the server for ten seconds.

## C-ASK (a plain question gets a plain answer)

In v1.2.0 an Eco world dodged every plain question: "How old are you?" got "Since you ask, I'm content, and nobody else has noticed." The game knows the answer.

1. **What counts as a plain question** (`asksIn` in `packages/mind/src/eco/ask.ts`): name, age, hunger, thirst, tiredness, cold, illness, fear, loneliness, what they need, what they are doing, where they are and live, partner, children, parents, siblings, family, friends, rivals, somebody by name and where that one is, mood, their people and how many they are, food, what they can do, pregnancy.
   - The whole sentence has to be that question, or a part of it between commas, "and" or "or". Greetings, the person's own name and small words don't matter: "Hi Ash, are you still very hungry today, my child?" is one, "Are you hungry for the truth?" is not.
   - Before a question mark, the words that people leave out are filled in: "Hungry?", "Need anything?", "Any children?", "And your mother?". Without the mark only "you hungry" and what starts with "any", "need", "got" or "everything" is read that way; "Good." and "Sleep well, Ash." ask nothing.
   - "Tell me about yourself." asks for the name and the age.
   - At most three count in one message. What else the message says is understood by itself (C-NLU-R4) and gets its answer after them.
2. **What is true** (`factsFor` in `packages/sim/src/creator/facts.ts`): every `REPLY` request carries `payload.facts` (`PersonFacts` in `mind.ts`), read from the world when the message arrives. Reading changes nothing.
   - A friend has affinity 30 or more, a rival −20 or less. Family is neither.
   - Of two people with one name, the living one is meant, then the closer one.
3. **The answer** (`answersTo`, then `reply` in `engine.ts`): `ASK_STATES` lists, for every question, everything that can be true. A need below 30 is "yes", below 55 "some", else "no".
   - Each of these has at least 3 written lines (`REPLY/answer`): one of a single sentence, and one that a child can say.
   - Whoever hears the voice for the first time starts with a line of surprise (`REPLY/surprise`). After a single answer comes, with p 0.3, a word about being asked (`REPLY/aside`), never after a line that ends with a question.
   - All of it together keeps to 3 sentences and 200 characters. Babies babble.
   - A request without `facts` is answered as before.
4. **An AI model is told the same,** in one line of the prompt (P-REPLY, `factsText`), so it doesn't have to invent it.

## C-RESTART (a crash does not break a world)

A world goes on from its last snapshot. In v1.2.0, if a message had been answered since then, the server crashed every time that world was played again.

1. **What was written about the lost time is taken back** before the world goes on: people's and the Murmur's messages, events, prayers, memories and ledger rows after the snapshot. The Creator's own messages and commandments stay and take effect again. A haven's people keep the memories of their old life.
2. **An answer the AI had already given is used again,** for the message it belongs to and not by its number, so nothing is paid for twice.
3. **What the Creator does is saved at once,** in the same commit: a person shaped, a miracle, a sign, the Herald, a vow, the messenger, a prayer put away. In v1.2.0 the people shaped in a world that had not been started yet were gone after a crash.

## C-VIEW-R4 (what a picture needs)

For the graphics of a later release. The page must also work without it.

1. **The message** is `SceneMsg` in `packages/contracts/src/scene.ts`, which describes every field. It only reads the world.
2. **When:** whole after `hello`, then at most once a second with only what changed. A row is always complete and replaces the row with its id. `removed` lists ids; `wildfires` has none and is always the whole list.
3. **A pause shows the final state.** When the speed becomes 0, `delta`, `stats` and `scene` are sent at once, with the tick at which the world stopped.
4. **Nothing is lost:** `delta` goes out at most five times a second, `stats`, `scene` and `ai` at most once, and the last one of a burst is always sent (`ws/atMost.ts`).
5. **Events** go to the page as they happen when their type is in `PAGE_EVENT_TYPES` (46 types).

## C-DAYS (people live their day)

In v1.2.0 people were alive but did not live: they slept by day, hardly walked, stood in heaps, and took no notice of what they had planned. These rules are in `packages/sim/src/humans/days.ts` unless another file is named.

### 1. One clock

- Night is 21:00 to 06:00 by the clock the player sees (`START_MINUTE_OF_DAY`). In v1.2.0 the body's clock ran six hours behind it.
- Sleep lasts until energy is 95 and, at night, until a rising time between 05:30 and 06:50; the diligent rise first. By day people get up as soon as they are rested. Thirst below 15, hunger below 10 or warmth below 15 wakes a sleeper who can do something about it.
- A bed is the nearest roof within 12 tiles, else a burning fire, else where they are.

### 2. Going places

- `EXPLORE` walks to a tile they have not seen, 6 to 12 tiles from home (children 2 to 6), near enough to be home by 18:00. Nobody goes when it is below 5 °C.
- Newcomers look around: +30 until they have been out twice.

### 3. Enough is enough

- **People gather only what they have a use for** (`GATHERING`): 8 wood; 2 stones, or 4 when they know writing; 2 flint while there is an edge to make or to find out about; 4 reeds, or 6 for a cloak; 3 clay for a pot.
- **One walk brings home all they still want,** with room left for a day's food (8 units). For wood they go when half of it is gone. They choose among the 8 nearest places within 14 tiles that hold enough.
- **`FORAGE`** brings 8 units and up to 4 more with skill, half again in a blessed season, but no more than they can carry (at least 4). It takes one unit from the plant.
- **`CRAFT`** makes only what they know, can pay for and don't have. Who does not know both fire and stone tools can try things out: three chances each time.
- **A new roof** is wanted where there is less than one for every five people within 8 tiles.

### 4. What is planned and decided is done

- A plan's steps are followed in their order (`followPlan` in `utility.ts`), each from its part of the day on and at its own target, after needs, the way home and sleep. A step that can't be done is dropped, and so is the day's work that is left at 18:00.
- `PlanStep.fate` is `begun`, `done` or `dropped`. The inspector shows " (now)", " (done)" or " (not today)".
- What a mind decides in `REACT` and `REPLY` is done to the one it named (`Human.forcedTarget`), not to the nearest.
- **Without a model** (`eco/plans.ts`), a plan puts first what presses, then 1 to 3 wishes that suit the person's character, age, season, weather, knowledge and belongings.

### 5. Not the same thing all day

- Each time something has been done since midnight, it is worth 4 less, and `EXPLORE` 12 less. Sitting in the evening costs nothing.
- From 17:00 people sit together round the nearest hearth within 12 tiles of home: 26, plus up to 8 for the sociable.

### 6. Company

- `TALK` lasts an hour and does both of them good: social +15, familiarity +2, affinity +2. What they say is the conversation scene's; there is no canned sentence.
- `TEACH` teaches. `ARGUE` and `FIGHT` cost both 10 affinity. A fight also injures by 5 to 20, never below health 10.

### 7. A place of one's own

- Who settles down where somebody already is, or on a hearth, takes a free tile beside them, or else on the other side of what they came for, at most two tiles away.
- What people set up stands on dry ground of its own (`openGround`): a roof where they stand or beside them, a fire beside them and never under anybody. Two buildings never share a tile.

### 8. Whoever moves away stays there

- `moveIn` gives a new home to everybody who moves: a couple (one home for both), a split, an exodus, a persecuted household. A child's home is its mother's. In v1.2.0 whoever had left walked back the first evening.

### 9. Habits get their roll

- A habit that rolls at one moment of the day waits up to 120 minutes for somebody who is busy then.
- A habit that is due once a day acts once a day.
- People who know fire keep a hearth: `keeping_fire` runs from 18:00 to 06:00.

### Measured, with Eco minds

| | v1.2.0 | Now: 8 new worlds, 60 days | Now: 4 villages after 60 years, 20 days |
|---|---|---|---|
| Alive | 64 → 20 and 401 → 253 | 64 → 64 | 405 → 405 |
| Asleep | 62% at 09:00, 12% at 22:00 | 87–100% from 22:00 to 05:00, nobody from 08:00 to 20:00 | the same |
| Tiles walked a day | 4.9 and 12.4 | 29 | 29 |
| Sharing a tile by day | 73% and 78% | 2% | 9% |
| Kinds of acts a day | 4.1 and 4.5 | 6.6 | 6.9 |
| Within 3 tiles of a hearth in the evening | 32% and 25% | 82% | 92% |

## C-PAGE-R4 (the page says why it stopped)

In v1.2.0 the page stopped the world by a rule of its own, its banner said "Paused: death.", and "Dismiss" hid the banner but left the world standing.

1. **The banner** (`ui/PauseBanner.tsx`, `data-testid="autopause"`) shows while `pausedBy` is not null and the speed is 0: "Paused: " and then its text. It has these buttons:
   - `autopause-go` "Go on": sets the speed to `resumeSpeed`. **Space** does the same;
   - `autopause-open` "Read the prayer", only when `prayerId` is set: opens the Prayers panel at that prayer (`aria-current="true"`);
   - `autopause-stop` "Don't stop for this again": sets `ui.autoPause[trigger]` to false through `PUT /api/settings`, then goes on.

   It comes back after a reload, because `hello.world` carries `pausedBy`, and it goes away when the speed rises above 0, whoever raised it.
2. **The page never pauses the world by itself,** and it shows only the speed the server tells it (`hello` and `speed`), never the one that was just asked for. A request the server turns down is shown in a line of its own (`data-testid="refused"`).
3. **Settings:** a section "When the game pauses by itself", with one switch for each of the 8 triggers (`data-testid="autopause-<trigger>"`), saved with the page's button.
4. **Notices** (`data-testid="toast"`) are for births, deaths, discoveries and new peoples. They use `newsText` with names and never show an id. The page keeps every name it has seen, so somebody who has just died still has one.
   - `human.discovered` carries `first` (`// ext: r4`): nobody else alive knew it. Being taught sends the same event with `first: false`, and is no news.
5. **Prayers:** the button `prayer-answer` "Answer" opens the Voice with the person who prayed.
6. **Two panels, two names.** The panel that lists the Creator's acts is **The Ledger** (button "Ledger", heading "The Ledger", with one line under it: "Everything you have done here, in order."). "The Vows" stays the name of the panel with the vows. The string `ledger.vows` is gone.
7. **Peoples** have their own colours: `hue` is a number of degrees from 0 to 360, used as it is.
8. **The message box** in `Voice.tsx` takes at most `MESSAGE_MAX` characters.

## Older rules replaced in round 4

| Older rule | Now |
|---|---|
| C-ECO step 5 and C-ECO-R2 §3: terse people stop after a clause; lines are clipped to the age's word count | C-ECO-R4 §1–§3 |
| C-ECO-R3 §5b, freshness (own use × 0.1, people's use × 0.1) | C-ECO-R4 §5 |
| C-ECO-R3 §6, the tic list and where tics may go | C-ECO-R4 §4 |
| C-ECO-R3 §8, repetition "reported, not gated" | gated, C-ECO-R4 §5 |
| C-ECO, the ordered intent patterns | C-NLU-R4 |
| C-HERALD §1, "its next MURMUR_CHAT reply uses intent greeting" | C-MURMUR-R4 §4 |
| C-HABITS `keeping_fire`; C-ACTIONS ranges and conditions of BUILD and WARM | C-SURVIVAL §3, §6, §7; C-DAYS §9 |
| C-UTILITY: the plan's bonus, the scores of work, company and exploring; the night | C-DAYS §1–§5 |
| C-ACTIONS: SLEEP, EXPLORE, WANDER, TALK, TEACH, ARGUE, FIGHT, CRAFT, and what FORAGE and the GATHER acts bring | C-DAYS §1–§6 |
| C-HABITS: when a roll at one moment or once a day is made | C-DAYS §9 |
| C-KINGDOM §2: all that servants gather goes to the store | C-KINGDOM-R4 §4 |
| C-MIND: every result lands on a game hour | C-TALK §1, for the three kinds named there |
| C-WS: `stats` once a second, `delta` five times a second, nothing while paused | C-VIEW-R4 §3 and §4 |
| C-ROLES, the yearly choice of roles | C-KINGDOM-R4 §1 |
| C-ERA, rematerialization | C-ERA-R4 |
| C-EVENTS `autopause`; C-SETTINGS auto-pause; C-WS `speed` | C-AUTOPAUSE |
| C-STRINGS `ledger.vows`: the Ledger under the heading "The Vows" | C-PAGE-R4 §6 |
| C-THEME: no art files at all | art may be drawn by hand or by a tool, original, stored in the repository and served by the game itself; no other site, no CDN |

## Round 5 rule tags (C-RELIABILITY, C-CONVERSATION, C-HERDING, C-CONSTRUCTION, C-FARMING, C-FOOD, C-SOCIETY, C-HISTORY, C-FAMILY, C-PAGE-R5, C-FARM)

Round 5 adds the civilisation systems and their additive contracts without changing the existing API shapes: discoveries and construction sites, farming/food economy, complete human actions and plan outcomes, family and relationships, grounded conversation and promises, religion and Murmur pressures, societies (labour, culture, exchange, territory), evidence-backed history and chronicle continuity, Codex data contracts, per-world fault isolation/diagnostics, and autonomous gameplay validation. The full field/event/endpoint handoff for Codex is in `CODEX_SIMULATION_HANDOFF.md`; the Round 5 validation report is `ROUND5_REPORT.md`.

**Large populations (C-UTILITY).** Above 80 living people in a world, a background person tries a shorter daily routine on three of every four decision turns, staggered by person. Urgent needs, care and plans still come first. If the routine finds no action, normal scoring takes over. People you follow always use normal scoring.

## C-ECO-R5 (talk that answers, a chronicle that tells)

Replaces what C-ECO, C-ECO-R3 §5b and C-ECO-R4 say about the same things. Tests: `packages/mind/src/r5/lines.test.ts`, `packages/mind/src/eco/chronicle.test.ts`, `packages/sim/src/round5/talk.test.ts`, `packages/sim/src/round5/names.test.ts`.

1. **Two people take turns.** Whoever did not speak last raises the next topic and the other one answers. Only what is theirs alone (their need, their child, a word to the messenger or the prophet) may be brought up by the one who has just spoken. No line comes twice in a talk.
2. **Answers of their own.** `when.to` holds the id of the line that a response answers. A line that has such answers gets one of them, or none; the general responses are for the others.
3. **What stays of a talk** is a written line (part `memory`) or, when none is left, what the other one really said: `Lark said: "…"`. It carries no mark (`mentionsCreator`, `thinksOfCreator`, emotions): marks become faith and mood, and those must not depend on how many lines there are. The same holds for thoughts and insights.
4. **Who talks.** A `CONVERSE_SCENE` request carries `tie` (what the two are to each other) and `littleOnes` (a small child of each, or null). `{child}`, `{partner}` and `{need}` belong to the speaker. A line about a need (`when.need`) is only for somebody who has it. In Eco mode the followed person has whole talks like everybody else.
5. **What happened.** `readEvent` turns the simulation's own sentences into a class, a side (`to_me`, `by_me` or neither) and the words a line may use (`{other}`, `{discovery}`). Lines with `when.side` go first. A new sentence in `mind/salience.ts` needs an entry there and lines of its own.
6. **The chronicle.** `readHappening` (`eco/chronicle.ts`) does the same for everything the simulation writes into a chronicle. Things of one kind are told together (`when.many`), a people named in the sentence before is "they" (`when.again`), and exact lines (`when.craft`, `when.cause`, `when.wonder`) go before general ones. A season has at most 7 sentences and an age 9, chosen by weight and told in the order of time, 1,200 characters in all. Every sentence is one written line, and every name, number and word in it comes from the events.
7. **Names.** Whoever names a people, a place, a god or a child gets a question and three words of the people. A name is made of pieces of those words, and `fitsAsName` keeps out words that would turn a sentence into nonsense ("I", "On", "The"). A refused name changes nothing else in the world.
8. **On the page** the lines of one talk appear one after the other, 1.8 seconds apart.
9. **Counted by what fits.** The validator counts the lines that really fit a person in each situation, not the lines in a file.

---

# Round 6 contracts (added 2026-12-26)

Types and texts: `packages/contracts/src/wonders.ts`. Where an older section says something else about the same thing, this one counts. The numbers were measured on grown worlds of 60 to 170 people with Eco minds; change one only with a new measurement.

## C-SUMMIT (the sign can be seen from the top)

On 55 of 72 measured islands the highest tile is river, so nobody could ever stand on it, and CLIMB had no goal on any island.

1. **The summit** is the highest tile of land that can be reached on foot from the meadow at river level 0.5 (ties: smallest y, then smallest x). It is worked out from the map, so old worlds have one too. `summitOf(state)` in `packages/sim/src/metrics/summit.ts`; `StaticMap.summit` carries it.
2. **The third place of the sign** is within 1 tile of the summit, from 10:00 to 14:59 under a clear sky, at most one roll a day per person, with the chance C-AWARE gives for the summit.
3. **CLIMB** leads to the summit and is possible for every healthy person from 12 years on who can walk there. The climber sets out so that they stand there about 11:00, and in any case before 14:00.
4. **Whoever has seen the sign looks for it elsewhere.** On a clear morning somebody with curiosity ≥ 0.5 who has never seen it climbs with chance 0.01 a day; whoever has seen it in one place with 0.1, after two places with 0.35, whatever their curiosity. Nobody climbs with a need below 40 or once they have seen it from there.
5. **Showing it.** Somebody with awareness 2 or 3 who sets out to a place of the sign takes up to three adults with them who trust them (trust ≥ 60 or partner, parent, child, friend). Each of them rolls for themselves with five times the chance. Being told about it still raises nobody's awareness.

## C-WONDERS (what the Creator can do)

Replaces C-MIRACLES. `WONDERS` is the only list of wonders: the server's check, the page's buttons, the counter, the history and Eco mode read it.

1. **One door.** `Sim.performWonder(req: WonderRequest): SimEvent[]` does all of them. `performMiracle(kind, targetId)` stays as the short form of it. `POST /api/worlds/:id/miracles` takes a `WonderRequest` and returns the Ledger row.
2. **Refusals**, the first that applies: `vow_no_wonders`, `bad_kind`, `vow_world_not_people` (for `onPeople`), `needs_person` (nobody chosen, or the person is dead), `needs_place` (no whole x and y, off the map, or water), `bad_choice` (`size`, `waitDays`, `picture`), then what the table below says. `SimError.code` is that name; status and sentence come from `WONDER_REFUSALS`. A refused wonder changes nothing and is not counted.
3. **People react when they can see it,** not when the button is pressed: rain when it rains, a dream after the night, dark noon at noon. Until then it waits in `state.wonderNotices`.
4. **Who reacts:** everybody whom `seen` names and who is at least 3 years old. The chosen person first and then those who are followed or near (LOD, then distance, then id) get a REACT request with `eventText = event`, salience 9 and priority 0, **at most 12 for one wonder**. Everybody else gets a memory with the sentence (kind `observation`, importance 7, tags `wonder` and the id). All of them: `emotionBias` +6 (`harsh`: −6 and safety −25), and trustInVoice +0.02 if they have heard the voice. Wherever this chapter says "mood", it means `emotionBias` (−20 to 20, it halves daily): `needs.mood` is worked out from it.
5. **Habit.** The same wonder again within 30 days: half of the requests, mood and trust, and half again each further time.
6. **Prayers and promises:** `PRAYER_MIRACLE_WORDS` and `MIRACLE_WORDS` have words for every wonder that can answer one. The `miracle` event says how many were answered and kept.
7. **History and Ledger:** "A wonder of {noun} was seen.", or for `seen: 'one'` "{name} was given {noun}." The Ledger adds for whom or where: "Rain, for Ash.", "Spring, at 34, 51." (the label of `WONDERS`).

| Wonder | What it does |
|---|---|
| `rain` | Tomorrow it rains, 15 mm. The river levels after it are reckoned again. |
| `calm` | Today's storm or rain ends (`cloudy`, wind 0). |
| `storm` | From now until tomorrow midnight: `storm`, wind 3, 30 mm a day, river reckoned again. Lean-tos and huts under the open sky lose 25 and 10 condition a day. |
| `dry_spell` | 30 days from tomorrow: `drought`, clear, no rain. The river sinks as if it had not rained for 30 days, so it is below 0.25 within 12 days. People notice after five days. |
| `dark_noon` | The next 11:00 to 14:00: `WeatherNow.dark`, and the sky is clear for these hours. Everybody awake outside sees the sky; each rolls once for the sign with chance 0.05 × (0.5 + curiosity), three times that with ASTRONOMY. |
| `guiding_light` | A light over the tile, five nights (20:00 to 5:00), in `DynamicSnapshot.lights`. At 7:00 after each of these nights, people from 16 on with curiosity ≥ 0.4, within 40 tiles and with no need below 40 go there with chance 0.25 × curiosity, at most 8 a day; they INSPECT what lies within 3 tiles. |
| `rainbow` | Until 19:00, or tomorrow from 8:00 when it is later than 17:00. Everybody outside: mood +10 and safety +20, once a day. |
| `spring` | The tile becomes a water source for good, like a well (`place_taken` when anything stands there). |
| `dry_way` | No flood: for 24 hours every river tile can be crossed on foot at the cost of a ford, and the riverbed can be read as at level 0 (`WeatherNow.day.riverLevel` is 0 for that day). In a flood: C-FLOOD §8. |
| `high_water`, `low_water` | C-FLOOD. |
| `bless_harvest` | As before. |
| `plenty` | Berries, fruit, roots, grain, eggs, reeds and fish within 8 tiles are at their maximum, also in winter and after a fire. |
| `wonder_tree` | A node `wonder_tree` with 12 fruit that grows 1.5 back a day in every season. People forage there as at a fruit tree (`place_taken`). |
| `call_herd` | The nearest wild herd of deer or goats walks to the tile, 3 tiles an hour, and stays within 5 tiles for 5 days. With no wild herd alive, a new herd of 2 deer. |
| `turn_wolves` | Every pack within 25 tiles of a home walks, 3 tiles an hour, to land it can reach that is at least 30 tiles from every home (or as far away as the island allows) and stays there for 20 days. |
| `lightning` | The tile burns if it can. A building on it loses 60 condition, an idol on it breaks, and those devoted to its god doubt. Nobody is hurt by the bolt itself. |
| `quake` | Buildings within 10 tiles lose 20 to 40 condition (graves, steles and fields none). One node of stone and one of clay appear there, and one buried fact comes to light if there is any. |
| `heal` | As before; `not_possible` when nobody is ill or hurt (health below 60) and nobody is chosen. |
| `bless_child` | The woman of the couple conceives now, if both are of age and she is not with child; else `not_possible`. |
| `open_eyes` | The first discovery in the order of `DISCOVERY_DEFS` that they don't know and whose prerequisites they know; `not_possible` when there is none. |
| `dream` | At the end of the next sleep a memory of kind `dream`, importance 8, with the text from `DREAMS`. `high_ground`: they climb to the summit within 5 days and know it as a refuge. `rising_water`: safety −20, and they are warned (C-REFUGE) if a great water has been called. `ship`: DECIDE `accept_idea` with "build a ship". `sign_place`: they go to a place of the sign that they have not seen, within 5 days or when it can be seen. `lost_one`: the dead relative or friend they were closest to; mood +20; `not_possible` when they have lost nobody. `peace`: safety 100, mood +10. |
| `shield` | 10 days: no illness begins, thrown stones and fights do no harm, warmth does not fall below 40, and water does not drown them (`HumanView.shielded`). |

## C-COUNTER (what was done, counted by kind)

1. `INTERVENTION_ACTS` are what counts. `recordIntervention(state, act, …)` adds 1 to `state.interventions` and to `state.interventionTally[act]` (`count`, `firstTick`, `lastTick`) and emits `intervention.counted` with `act`. The sum over all acts plus `uncounted` is always `total`.
2. **What came of it.** Each act is kept in `state.acts` (the newest 500): tick, act, target, place, `witnesses`, prayers answered, promises kept, and the world's faith before it. Ten days later its faith then is added. If a time skip passed over that day it stays unknown, and the page says nothing about it.
3. `GET /api/worlds/:id/interventions?before=&limit=` returns an `InterventionsView`, newest first, with the Ledger's `seq`. Acts older than the 500 come from the Ledger with what it knows.
4. **Older worlds** are counted once, when they are opened: each `intervention.counted` row of the Ledger is one act; one of kind `miracle` takes its kind from the `miracle` row right before it. What can't be found is `uncounted`. The total does not change.
5. Signs moved and acts of the herald are counted in the same way, with their target and place. The counter survives a restart, a time skip and a duplicate of the world. A haven starts at 0.

## C-FLOOD (the great water)

1. **Calling it.** `high_water` with `size` and `waitDays` sets `state.flood`. It starts to rise at the 06:00 that is `waitDays` days away. While there is one, `high_water` is refused with `flood_running`, and so is a time skip (`POST /api/worlds/:id/control` with `fastForwardYears`: 409). `low_water` without one: `no_flood`. While it still waits, `low_water` calls it off (`flood.over` with `days: 0`), and whoever had already gone aboard or uphill is at home again within the hour; later it starts to fall now and is gone after 3 days.
2. **The level** is a height on the scale of `StaticMap.elevation`. Sort the heights of all land tiles; part p of the way to the crest covers the lowest `share × p` of them, so the edge moves evenly. It is set once an hour. A land tile is covered when `underWater(height, level)`. The biomes in `FLOOD_WATER_BIOMES` stay water. `FloodEstimate.crest` is the height for a size before anybody has called it. `state.flood.revision` goes up when the covered tiles change; every cache of paths, water and nodes depends on it (`floodKey(state)`).
3. **Covered land:** nobody can start a path across it, except wading through water that is at most 2 heights deep at three times the cost. Wild food there is gone and does not grow. Stores float away, fires go out, fields lose their crop. Buildings of wood, reed or clay lose 10 condition a day, stone ones 2; graves, steles, wells, canals and ships none.
4. **The great water can be drunk,** and it brings fish: every fifth tile of land along its edge is a fishing place with 8 fish, wherever the edge is now.
5. **Dry land comes in pieces.** `landPieces(state)` numbers them. People only choose food, water, work and company on their own piece (`pieceAt`, `onPiece`).
6. **People leave in time.** Whose home will be covered within 12 hours moves it to the nearest land that stays dry for 36 hours, a whole household to the same place, and lives there until the old home is dry again. Whoever of them has a home that stays dry to the end stays there (the first people of a world are one household wherever they were set down). Whoever stands on land that will be covered within 2 hours goes there at once. (Not 12 hours: water to drink and fish are always at the edge, and people died of thirst when they were sent away from it.) In water deeper than 2 they swim towards land, one tile a tick, and lose 8 health each time; whoever dies of it has drowned.
7. **Animals** walk uphill from 12 hours ahead. Herds that the water reaches lose a fifth an hour, but never the last two of a kind on the island.
8. **`dry_way`** in a flood: from the chosen person (or the largest group on a smaller piece) a path 3 tiles wide to the nearest larger piece of dry land. It can be walked for 24 hours. Whoever still stands on it then is in the water (§6). `not_possible` when there is only one piece.
9. **While the water stands** (`waterStands(state)`) no trek leaves, no village is founded and no two merge. (A founding village was put down on covered land, and 119 people drowned at once.)
10. **Afterwards** wild plants on land that was covered grow twice as fast for 60 days, and fields sown there within a year give a quarter more (`DynamicSnapshot.silt` for the 60 days). The history says nothing when the water is called, for nobody can see that; it tells of it when it comes and when it has gone (`WATER_HISTORY`). `flood.over` is news and a story (origin `event`, importance 10) that every survivor over 6 years holds and hands on. **Changed in P14.9:** from `riseTick` on, deaths from `WATER_DEATHS = ['drowning', 'starvation', 'dehydration', 'exposure']` (`packages/contracts/src/wonders.ts`) count as `lost`; old age does not. **Changed in the review of round 6:** the other numbers of `flood.over`, of the story and of the history tell where everybody was when the water began to fall (`state.flood.turn`). Counted at the very end they left out the ships, which have landed by then, and everybody who is at home again.
11. **The numbers** (measured on ten worlds with Eco minds): with nobody warned, 55 to 90 of 100 people of a village of 100 to 170 live through `great`, 73 on average; 90 or more through `lowlands`; nearly everybody through `shores`, and of a village of up to 12 through all three. Hunger kills, not the water. **Food that lies on dry land decides everything:** with 5 units for each person 88 to 99 of 100 live, with 10 units 96 to 99. What people only carry on them does not help.

## C-REFUGE (those who know, and their doors)

"A village" is a settlement with the people of its `peopleId` whose homes are within 8 tiles of it. "Its refuge" is the nearest land, in steps on foot, that stays dry at the crest and has at least 12 dry tiles around it; within 60 steps, else it has none.

1. **Who knows** (from 6 years on). `state.flood.warned[id] = { tick, by, fromId, sure, choice }`, `sure` from 0 to 1, `choice` null until §2. By `voice`: a message that `speaksOfFlood(text)`, heard after the calling or in the 120 days before (`state.heardOfWater[id]` keeps the tick until then); sure = 0.3 + 0.5 × trustInVoice + 0.2 × faith / 100. By `dream` (`rising_water`) 0.5 + 0.3 × trustInVoice. By `idea` 0.4 (an idea about the ship, the high ground or the water that they accept). By a `person` who knows, at the end of a talk, a story or a sermon: their sure × (0.4 + 0.6 × trust in them / 100). By `sight` 1, as soon as covered land is within 10 tiles. Knowing it better replaces knowing it less. Event `flood.warned` the first time only.
2. **What they do.** Each adult who is warned decides once, and again when their `sure` has grown by 0.2 or more: DECIDE `great_water`, at most 12 requests a day in one world, the surest first; for everybody else a roll in the simulation with the same chances. What they decided stands when the second question gets no answer, and when nothing but `stay` is left to choose.
   - `build_ship`: a ship is already begun in the village, or no great ship is finished and 20 days are left (30 when nobody there knows CARVING and RAFT).
   - `build_house`: the same with a high house and 8 days (14 when nobody there knows HUT), and the village has a refuge.
   - `carry_up`: 2 days are left and the village has a refuge.
   - `stay`: always, with chance 1 − sure (at least 0.05). The rest goes to the others in the ratio 3 : 3 : 2; what the village has already begun counts three times.
3. **Building.** One ship and one high house at a time per village. What they need is written into the building when it is begun (`s.required`, `s.data.work`). An ordinary ship (80 wood, 20 reeds) is no refuge.

   | | wood | reeds | stone | work | who has never built one |
   |---|---|---|---|---|---|
   | the ship for the great water (`ship`, `s.data.great = 1`, `GREAT_SHIP`) | 200 | 40 | – | 3600 | twice the work; its builders have learned CARVING and RAFT when it is done |
   | `high_house` (decay 0.1 a day) | 120 | – | 40 | 2400 | twice the work; its builders have learned HUT when it is done |

   Measured with everybody helping: a ship takes a village of 21 to 39 people 5 to 10 days, one of 10 people 33 days, twice as long without the knowledge; a high house 2 to 6 days. The ship stands at home, on land that the crest covers; the high house stands at the refuge. Those who chose it give it at least half of their waking hours until it is done. Then, and with `carry_up` at once, they bring food there: into the ship, the house (240 units each) or piles at the refuge, until 10 units lie there for each of them.
4. **The door.** Whoever did most of the work owns it and decides DECIDE `door_rule` when it is finished: `everyone` 0.4 + 0.6 × empathy, `own_people` 0.3 + 0.4 × pride, `same_belief` 0.6 × faith / 100, `helpers` 0.2 + 0.3 × diligence, in proportion. `s.refuge = { rule, ownerId, helpers, guests, turnedAway }`, event `refuge.rule`. A message to the owner that `asksToOpen(text)` lets them decide again, with 0.5 × trustInVoice more for `everyone`. The Creator can't set the rule.
5. **Going in.** From 12 hours before their home is covered, people go to the ship or house they helped to build, else to the nearest finished one within 20 tiles of their home. Children under 12 and the owner's family (partner, parents, children) always come in, and so does everybody the rule names, until all places are taken (30 on a ship, 40 in a house; the owner's family and the helpers have the first choice until 2 hours before; a place is only kept for somebody who is still outside and comes to this door). Who is let in is a guest (`refuge.entered`, once). Whoever the rule or the places keep out is `refuge.turned_away`, once at each door: affinity and trust towards the owner −40, a memory of importance 8, and they go to high ground (C-FLOOD §6). **From there they try the next door:** once an hour they look for one that has room, that they can reach on dry land and that has not sent them away, within 20 tiles of their home or of where they stand. Whoever comes when their home is already covered chooses in the same way, from the doors near home. When the owner changes the rule, those it kept out and would let in now come to the door once more. The next `high_water` starts with empty lists.
6. **Aboard** a ship people stay on its tile (`HumanView.refugeId`, their x and y are the ship's). They eat from its store, drink, fish, talk, tell stories, pray, sleep dry and warm. The ship floats while its tile is covered (`floating`); each hour it moves with chance 0.3 one tile with the wind, over covered land only. When the water has left its tile it has landed (`ship.landed`, once in each flood). From a day later everybody goes ashore as soon as their own home is dry (`refuge.left`, once). Not all at the same hour: whoever left while their home was still covered found nothing to eat and came back, hour after hour. A **high house** is the home of its guests until the water falls and their own home is dry, at the latest until the water is gone: they sleep there, eat from its store, and come and go; `refugeId` is set while they are inside.
7. **The Murmur** uses the tactics `fear` and `grievance` on people who are warned; a whisper that is heard takes 0.2 from their `sure`.
8. **A promise** that the water will not come again (`promisesNoFlood(text)`) is broken by the next `high_water`: `promise.broken`, trustInVoice −0.3 for everybody who holds it.
9. **What the player sees:** `FloodEstimate.warned` and `.places`, `FloodView.warned` (how many know), `HumanDetail.greatWater` (what somebody knows and has decided), `FloodView.counts` (`aboard`, `inside`, `high`, `home`, `lost`; everybody alive is in exactly one of the first four), `StructureView.refuge`, and `flood.over` with the same numbers as they were when the water began to fall.

## C-ECO-R6 (the right line about a wonder or the water)

Eco people must react to all of this as an AI would. The engine's side is finished in the start version; the lines are written by hand (`codex/ECO_LINES.md`). A part that has no line yet is open: people then say something that fits any moment, and `validateCorpus` counts it in `counts.pending`. For the release that has to be 0.

1. **Moments.** The `event` of a wonder and of `WATER_MOMENTS` are the only sentences used as `eventText` of a REACT request; Eco knows by them what happened (`NEW_REACT_MOMENTS`). For each of the `WATER_MOMENTS` at most 12 people a day are asked in one world, those concerned first; everybody else concerned gets the sentence as a memory (kind `observation`, importance 7, tag `great_water`).
2. **Decisions** `great_water` and `door_rule` carry `payload.chances`, one number for each option. Eco draws by them and gives a reason written for that choice (`when.decision` and `when.choice`).
3. **What the water is to somebody:** `PersonContext.water` is `before` for those who know of it, `during` while land is covered, `after` for 30 days. Every second thought is then about it (`when.water`), and it is a topic of talk (`topic: great_water` with `when.water`). An AI model reads it in `Situation.weatherText`.
4. **Answers to the Creator** about it: `when.about` is `great_water` (it is coming), `no_flood` (never again) or `open_door`.
5. **The Murmur** works on those who know (`water: 'before'` in its list of people), with `fear`, `grievance` and `tangible`.
6. **The chronicle** reads the sentences of `WATER_HISTORY` and "{name} was given {noun}." in the history.


---

# Round 7 contracts (added 2026-12-29)

Types: `packages/contracts/src/talk.ts`. Where an older section says something else about the same thing, this one counts. In version 2.1.1 an Eco person gave a fitting answer to about one question in eight, never understood "Why?", and never did what they were asked. C-MATTERS to C-GROUNDWORK are finished in the start version of round 7, and so are the two readers `foretoldIn` (C-FORETOLD §1) and `dealIn` (C-DEAL §1). The rest of C-QUARREL to C-GOSSIP is built in P15.

## C-MATTERS (people who answer)

1. **An answer is about one matter and one side of it.** A *matter* is something that can be talked about (`world.sea`, `day.before`, `person`, `event.storm`). A *facet* is what is asked about it (`FACETS`: what, who, where, when, why, how, much, feel, next, is, more, if). A *state* is what is true of it (`why/hungry`, `is/no`). The three together are a *cell*, and only a cell has lines. All cells stand in `packages/mind/eco/talk/matters.txt`; its head explains the format.
2. **Reading** (`packages/mind/src/eco/talk/read.ts`). A message is taken apart into sentences. Each is compared with the written ways to ask (`eco/talk/ways/*.txt`) and by its words and its form. A short "Why?", "Who?" or "And then?" asks for another side of what was said last. The ways are the reader's only teacher: the more there are, the more it understands.
3. **Thinking** (`think/`). A sentence becomes one or more thoughts: a cell and the true words for its slots. They are taken from `TalkFacts` and `PersonFacts` and from nowhere else. Not knowing something is a cell too. Tastes and small opinions that no fact decides are drawn once per person and stay the same.
4. **Saying** (`say.ts`). A sentence is one written line of the cell, whole and unchanged. Nobody uses a line twice in 30 days, and seldom one that somebody has used in the last 3 days. Lines for a kind of person or mood (`[old]`, `[sad]`) go first. An answer has at most 200 characters and 3 sentences, a line of more than 20 words stands alone, and children speak in short lines (C-ECO-R4 §2). Where none is short enough, a child takes one that is up to 1.7 times as long, and for what nobody says in few words, like a story, one of up to three times. Only a baby has nothing to say then. A line that names an invention (`known.txt`) waits until the village has made it.
5. **Several questions in one message:** at most three are answered, the most important first and in the order in which they were asked. The set questions of C-ASK (name, age, what they are doing …) keep their older lines where those are better (`SET_QUESTIONS`, `NEW_FIRST`, `EITHER`).
6. **What stays of it** is `TalkLeft`: how the conversation stands (`TalkState`: matter, side, whom it was about, their own open question, what was asked lately, the voice's name and what it told about itself, words it explained, what still hurts), how the message felt (`tone`), what they have agreed to do, and the words for later. The simulation stores it (`Human.talk`) and hands it back with the next message.
7. **AI modes** are untouched. `payload.talk` and `payload.news` never go into a prompt, `SCHEMAS` is as before, and only `ECO_SCHEMAS` knows `left` and `told`.
8. **Getting ready** takes longer with every way, so the server does it in slices of 10 ms (`inSlices(prepareTalk(data))`); whoever needs it before does the rest at once. Lines are read when their cell is first needed.
9. **How it is measured:** `eco/fixtures/heard.txt` has sentences that must always be understood, `read.test.ts` asks every fifth way without having learned it, and the kit's `round7/judge.mjs` holds whole conversations in three worlds and counts the answers that fit.

## C-TALKFACTS (what somebody can truthfully say)

1. `talkFacts(state, h, message)` (`packages/sim/src/talk/facts.ts`) only reads the world. It goes with every REPLY request as `payload.talk`.
2. **Of others only what somebody can know:** what they are doing within 6 tiles, where they are within 24 tiles for people of the same village, of strangers only what can be seen. Feelings are the speaker's own.
3. **What cannot be done now** (`lacks`): for each act that takes something, why this person could not do it at this moment (C-ERRAND §5). `errand.step` is what they are about to do for a request of the voice when something has to come first.
4. **Room:** at most 20 people (whoever the message names first, then family, friends, rivals, leaders, whoever was in the strongest moments), 24 moments of their life, 8 pieces of village news of the last 60 days, the last 6 things the voice said, 4 promises, 6 announcements.

## C-DIARY (what people remember of their days)

1. **Days:** today and the seven days before, counted from midnight to midnight. Of each day up to six kinds of work that were done to their end: how often, with whom, where, what they brought home (0 when it was nothing) and why. Eating, sleeping and the like are kept, walking about is not.
2. **Life:** the 24 strongest moments (`MOMENT_KINDS`), each with a weight from 0 to 10. The lightest is forgotten first, and one kind of small thing never crowds out the others.
3. **News:** `state.tidings`, the last 12 things of weight 5 or more of each people.
4. It decides nothing and draws no random numbers: with it and without it a world in which nobody speaks runs in the same way. It never looks for neighbours through `social/spatial.ts`, whose index is made at its first use in a tick and then stays. The dead leave no diary behind.

## C-ERRAND (they do what you ask)

1. Whoever agrees to a request (`act` in `matters.txt`) goes at once, or at six the next morning when it is night, when the voice said "tomorrow", or when they said so. Whether they agree depends on what they think of the voice (C-ATTITUDE), their needs, their age, what they know, and on §5.
2. `Human.errand` puts the act before their own wishes, but never tears them out of sleep, flight, a burial, care or a meal. When something came between, they take it up again as soon as they are free and an hour has passed. They give up after four tries in a row that led to nothing, or after a day; for a building after four days.
3. **They tell how it went,** once, in the words that were chosen when they agreed: `done` with what they really brought (`{got}`), `lacking` with the reason (`{why}`), or `failed`. It arrives in the same conversation. Whoever comes home from hunting or fishing with nothing goes again, up to four times; for anything else that should bring something, twice.
4. An AI model says what somebody does in `willDo`, as before.
5. **What has to come first** (`packages/sim/src/talk/means.ts`). `nextStep(state, h, act, target)` returns the next thing to do for an act: the act itself as soon as it can begin, before that what it takes, or the name of what there is no help for (`LACKS`). For a fire they fetch wood, for a hunt they walk to the herd, for a meal they catch something, fetch wood, light a fire and cook. After each step they ask again. It is the only place that knows what an act needs: whatever sends people to do something for the voice goes through it, and a new act or a new need goes in there.
   - They go up to 40 tiles for it, not in the cold (`tooFarInTheCold`), and not in the evening for something they could not come back from before dark: then `late` puts it off to first light.
   - `BUILD` goes on until the building stands (`Errand.siteId`), whoever lays the last stone.
   - `lacksOf(state, h)` asks it for every act that takes something, with `look = true`, and changes nothing. So nobody promises what cannot be done: the answer is the cell of the lack (`ask.hunt/what/game`) or, for all requests together, `ask.any/what/lack` with `{lack}`; "Why?" afterwards gets `why/lack`. Where there is no holy place, "Worship your gods" becomes a prayer (`ask.worship/what/instead`).

6. **Taking it back** (`packages/mind/src/eco/talk/callOff.ts`). "Stop", "You don't have to go fishing any more", "The deal is off": `TalkLeft.off` says what is over, the `errand` or the `deal`, and `callOff` ends it at once; nobody comes back with a report. "Never mind", "Forget it" and "I changed my mind" can mean anything, so they count only while the request is what they talk about. "Don't build a hut" changes nothing for somebody who is fishing, "No, don't" answers whoever has just asked for advice, and a new wish in the same message simply takes the place of the old. They answer with `ask.any/is`, or with `ask.stop/what` when they are in the middle of it. Their part of a deal takes the deal with it. Whoever has already done their part does not let the voice out of it: `deal/next/late`. What stands half built stays, and others may finish it.

Up to the first draft of this section people only tried the act itself and gave up when it could not begin: of twelve who agreed to build, none ever did, and of thirteen who agreed to write, two. It also showed an old fault. FORAGE took from whichever bush stood beside somebody and not from the one they had gone to, so that one in three who went for seed came home with berries. Now it takes from where they went (in every mode).

## C-ATTITUDE (what you say and do decides how they stand to you)

Eco only (`packages/mind/src/eco/talk/attitude.ts`); an AI model judges for itself. Up to 2.1.1 the stance of an Eco person after a message followed from their faith alone: whoever had just met the voice stood at −0.59 after a day of friendly talk, exactly as after a day of insults, and refused every second request.

1. **How a message feels** (`toneIn`). A matter in `matters.txt` may carry `tone warm` (0.5), `kind` (0.2), `cool` (−0.25) or `cruel` (−0.9). The harshest word of a message counts, and when there is none the kindest; where the matters say nothing, the older reader's intent does. Being asked about their life at all is worth 0.05. The same kind word again within a day is worth less than half. The proud are moved less, the soft-hearted more.
2. **What the voice has earned** (`earned`): their trust, but by words alone only up to 0.35, and 0.15 more for each deed that they know of (a wonder they saw, a promise that was kept, an announcement that came true, at most four). Taken off: a broken promise 0.25, each cruel word that still hurts 0.3, and more than half of the trust that was lost. Faith moves it a little.
3. **How they stand to it afterwards** (`stanceAfter`): two thirds of what they thought before, one third of what the voice has earned, and a part of the tone. Kind words lift them at most 0.25 above what it has earned, so flattery alone wins nobody. The result is their new `belief.stance`, and through it C-FAITH.
4. **What hurts** (`TalkState.hurt`): a message of −0.5 or less (`CRUEL`) counts one, up to five. "I am sorry" halves it, ten days take one away, and a kind word takes nothing away.
5. **What follows.** `belief(k)` is doubting below −0.2, devoted above 0.15 with a faith of 60 (or above 0.5 with a trust of 0.5), otherwise unsure; of those who hardly know the voice some doubt it by nature. The doubting refuse about 55 of 100 requests, the unsure 16, the devoted 3, and as long as cruel words hurt 25 more; then they say that this is why (`ask.any/what/hurt`, `why/hurt`, `voice.trust/feel/hurt`).
6. **In the world:** every message brings 0.05 of trust, a cruel one costs 0.15, and "cruel words came from the sky" stays a reason to doubt until it is made good. In every mode "you have been silent when I called" is now only said by somebody who has called; the others say "I hardly know you yet".
7. When villagers talk about the voice among themselves, whoever has heard it speaks from their own stance, and their faith colours it only a little (`tagsFor` in `eco/tags.ts`).
8. **Measured** with eight grown people of one village, four messages a day for six days, then ten requests to each: neutral questions stance 0.47 and 70 of 80 agreed, warm words 0.68 and 74, nothing but "I love you" 0.60 and 74, insults −1.0 and 16, one insult among four messages −1.0 and 16. The voice's first words to a stranger: 63.

## C-TELL (speaking without being asked)

`tellTheVoice(state, h, text, spoken, asked)` (`packages/sim/src/talk/tell.ts`) is the only way for people to say something to the voice by themselves. How an errand went always comes (`asked`). Everything else is rare: a person once a day, a world six times a day; whatever is refused is not said later either. The text is a complete written line, chosen when the voice spoke, and goes to the conversation in which it spoke.

## C-TALK-PAGE (what the page shows beside a conversation)

1. `GET /api/worlds/:id/humans/:hid/talk` returns a `TalkView`: what the person is doing for the voice (`errand`, "building a temple"), whether they wait for an answer (`waits`), what is still open between the two (`open`: promises, deals, announcements) and three to five things worth saying (`ask`). It changes nothing. The page asks when a conversation opens and after each message.
2. `ask` comes from `suggestionsFor`: written ways to ask, chosen by what happened to this person and what was said last. Each of them is read back first, so nobody is offered a question that is not understood. While somebody is busy for the voice, the last one takes that back (C-ERRAND §6). While the ways are still being read after a start it is empty, and the page shows its own questions.
3. `ThreadView.lastReply` is the newest message that is not the player's, so the page can show who has spoken since it was last looked at.

## C-LIKING (whom somebody takes to)

In every mode. Up to 2.1.1 each hour in company made two people like each other half a point more, up to the maximum, and one friendly sentence of a mind lifted any dislike to 0. After two months nearly everybody was everybody's best friend. Questions about friends and enemies had no real answer, and nobody ever fell out.

1. **Sympathy.** `sympathy(state, a, b)` (`packages/sim/src/social/liking.ts`) is what `a` comes to feel for `b` when nothing special happens, from −15 to 100: 16, plus an accident of hearts (−55 to 55, fixed for each pair by the seed of the world), plus their natures (people who are alike, the kind and the modest are liked more), plus 65 for a partner, 45 for parents, children and siblings and 15 for one household, plus 1 for each person that the island has fewer than 24. It is worked out whenever it is needed, stored nowhere, and draws no random numbers.
2. **An hour within 3 tiles** moves affinity towards it, by 0.5 up (0.05 while it is below 0) or by 0.15 down, and never past it. Apart, affinity fades by 1% a day as before. This replaces the +0.5 an hour that no contract had asked for.
3. **A good talk,** and every kind change from a mind, counts for less the further affinity is beyond sympathy, and for nothing at 40 beyond it. A change for the worse counts in full, down to −100.
4. **Friends** whose affinity falls below 25 on one side are friends no longer. Rivals make peace as before: company brings them 4 each time, and both have to be back at 0.
5. **Singles** court whom they like best of those within 16 tiles, each tile counting against them, and no longer whoever stands nearest. One of a couple is jealous at most once in 6 days.
6. **Measured** with Eco minds in the ten worlds of `round6/worlds`. Over 200 days 2.1.1 ends with 1,277 people (126 born, 26 died), the start of round 7 with 1,265 (115 born, 27 died). After 60 days a grown person in the eight villages had 24 to 153 friends in 2.1.1 (medians) and disliked nobody; now it is 3 to 14 friends, 12 to 52 people they like (30 or more) and 4 to 18 they do not (−5 or less). Nobody argued in either. That is the work of C-QUARREL.

Two faults that came to light with it are mended. A tie that began in company was unknown to `tieNeighbors` until the world was opened again, so that nobody ever thought of making peace with a rival. And in worlds without a flood the way back was the way there reversed, so that somebody could walk another, equally long way after a restart; now `PathFinder` works out both directions in every world.

## C-GROUNDWORK (what every change has to keep)

1. **A world that was saved and opened again goes on exactly like one that ran on,** person for person and tile for tile. Up to 2.1.1 it did not: a note of the nearest bushes was kept for two days, and an opened world had lost it. So an answer may be kept only as long as it cannot have become wrong, and whoever makes it wrong says so:
   - `setBond` is the only way to change a bond, and `rivalsOf` the way to look for rivals;
   - whatever moves a building calls `structureMoved(state)`;
   - whatever changes the `traits` of somebody who lives calls `natureChanged(state)`;
   - whatever makes an empty bush, tree or spring bear again calls `nodesGrew(state)`; `invalidateNodeGrid` does that as well.
2. **What only looks changes nothing.** The index of neighbours (`social/spatial.ts`) is made when it is first needed in a tick and stays as it is until the next. Something that only observes would make it earlier than the world itself does, so it uses `lookAround`.
3. **Things of one kind are built alike** (`core/shapes.ts`): people with their needs, traits, skills, beliefs, actions and belongings, buildings, bushes, ties, regards. Each has all its fields from the start and in one order, the optional ones `undefined`. A new field goes into its builder there, and a field is emptied with `= undefined`, never with `delete`. Places are whole tiles and are written with `| 0`. Up to 2.1.1 people came in up to 25 builds, and every look at one of them took several times as long.
4. **Nobody searches all ties or all regards of the world** for one pair: `tieBetween`, `regardBetween`, `tieNeighbors`, `rivalsOf` know where it is. A village of 160 people has 13,500 ties after 135 days. Up to 2.1.1 one such search stood in the choice of a small child to look after, for each child and each idle adult, and a day cost 3.7 seconds after 200 days instead of 0.3.
5. `core/nearest.test.ts` and `core/shapes.test.ts` watch over this, and `round7/probe.mjs` in the kit plays 150 days and compares the first with the last. **Measured** against 2.1.1 with diary, conversations and liking included: 300 people 409 steps a second instead of 295, 30 people 3,202 instead of 2,657, grown villages a sixth to a quarter faster, and less than half the garbage (73 MB a day with 300 people instead of 158).

## C-LINES (a hundred times as many)

1. The texts are plain files: `eco/talk/lines/<matter>.txt` and `eco/talk/ways/*.txt` for what is said to the voice and what it can ask, `eco/corpus/r5-*.yaml` for everything else. Code never contains a sentence.
2. They are written by the writer of round 7 (the kit's `round7/write.mjs`), which hands a model one small piece after the other, has every line read by a second reader who does not know what it was written for, and stores what passes. The rules are in `round7/WAYS.md` and `round7/LINES.md`. `scripts/eco/talk-lines.mjs` checks each file, also in the test suite: length, slots, claims about relatives or the past that nothing guarantees, and no line twice or nearly twice.
3. A cell never runs out: it asks for more lines the more often it is used, so writing can go on for as long as somebody wants.
4. **More lines take room, not time.** What is said to the voice is read matter by matter, when it is first needed: with 1.3 million lines the game starts as quickly as before and answers in 9 ms instead of 6. `eco/corpus` is read whole at every start, so there the writer goes up to ten times as much (187,000 lines: one second and 150 MB more) and gives everything after that to the answers. A choice in `engine.ts` looks at no more than 500 of the lines that fit (`ENOUGH`; today at most 250 fit any moment), drawn anew each time. Never walk through all fragments for one choice. `many.test.ts` watches over it with forty times the text.

## C-QUARREL (people fall out, for a reason, and make up)

The habit `quarrel` needs a dislike below −20, and nothing brings that about: C-LIKING ends at −15. So nobody ever quarrels, in 200 days and ten worlds not once. This holds in every mode, with or without AI.

1. **Causes** (`QUARREL_CAUSES`). `causeOf(state, x, y)` says what `x` could be angry with `y` about at this moment, or null. The first that is true counts:
   - `food`: `x` has satiety below 50 and nothing to eat with them, and `y` carries at least 4 units of food;
   - `love`: `x` was jealous of `y` within the last 3 days (`relationship.jealousy`; the tie of the couple then says over whom, beside `pangTick`), or both are free, of one sex, and fond (affinity ≥ 25) of the same free person;
   - `work`: from noon on. `x` has worked on a building today or yesterday. `y`, of the same people, healthy and with energy above 40, is doing no work at this moment, has done none today, and has not lifted a hand for a building in the last three days (BUILD, REPAIR, GATHER_WOOD, _STONE, _REEDS, _CLAY; the diaries know);
   - `voice`: `x` has heard the voice, one of the two trusts it (≥ 0.7) and the other does not (≤ 0.25), and they have talked within the last hour.
2. **Falling out.** Once an hour, for each two people from 16 years on who know each other (familiarity ≥ 10), are awake and stand within 3 tiles: chance `c × (1.2 − empathy of x) × (2 when the mood of x is below 40)`, with c = 0.03 for `food`, 0.2 for `love`, 0.12 for `work` and 0.1 for `voice`. Then `x` goes to `y` and they ARGUE. The event and the diary's `thing` have the cause, and `tie.quarrel = { tick, cause, by }` stands until it is over.
   - The same two quarrel at most once in 10 days, nobody more than once in 5 days, and one people at most once a day.
   - While a quarrel is open the two have no small talk (no CONVERSE), and being near each other warms nobody.
   - ARGUE costs both 10 affinity and 6 trust as before. One quarrel alone makes nobody a rival, neither at once nor at the next midnight: a tie with an open quarrel is left alone by `relationshipDramaDaily`.
3. **Making up.** From the next morning on, once a day when both are well and within 24 tiles: `0.05 + 0.25 × empathy` of the kinder one, + 0.2 when they are family, partners or friends; less than a third of it (× 0.3) while one of them dislikes the other. The kinder one walks over (TALK), and `makePeace(state, a, b)` gives both back 12 affinity and 8 trust, empties `tie.quarrel` and emits `relationship.reconciled`. After `food` they bring something to eat. A quarrel that nobody ended in 20 days is over without a word, and when one of them then feels −10 or less, they are rivals.
4. `ask.makeup` and the advice of C-ADVICE lead to the same `makePeace`; the other one agrees with `0.4 + 0.5 × empathy`, else the errand has failed. "You should forgive them" names nobody: it is whoever they have an open quarrel with, else whoever they like least (−10 or less). When there is nobody they say so (`village.cold/who/none`), and nobody sets out.
5. **What they say about it.** The words are there already: `person.quarrel/why/<cause>`, and for `food` and `work` a second cell `<cause>_got` for the one the other was angry with (`Moment.part` is `did` for whoever began it and `got` for the other; the answerer picks the cell from `Moment.thing`). All that is missing is the cause itself: whoever calls the quarrel gives it to the event, and `talk/diary.ts` writes it as `thing`. The page gets an open quarrel as `RelationshipView.quarrel`, with its cause and since when.
6. **Balance,** measured in the ten worlds of `round6/worlds` over 60 days with Eco minds, on average and compared with the start version: 3 to 8 quarrels for 100 grown people in 10 days; at least 70 of 100 quarrels are made up within 20 days; at most 1 fight for 100 grown people in 10 days; at most 3 more rivals for 100 grown people at the end (6 after 200 days: they add up); at least nine tenths of the friendships in the middle one of the grown villages; as many people at the end, within 3 of 100 (5 after 200 days, where chance alone makes one or two). Trials with the numbers above came to 4.1 and 4.4 quarrels, 85 and 89 of 100 made up and about one more rival after 60 days, and to 5.2, 89 and 4.7 after 200. The first numbers on paper had been wrong: people there are hardly ever really hungry, so nobody quarrelled about food, and where a new village was hungry for weeks, everybody did, every day.

## C-FORETOLD (what the voice announces)

"It will rain tomorrow", "A storm is coming", "Ash will have a child": the world proves the voice right or wrong, and people notice. In every mode; only the words in §4 are Eco's.

1. **Reading** is finished: `foretoldIn(text, people)` (`packages/contracts/src/foretold.ts`) returns `{ what, who, days } | null`: a kind of `FORETOLD`; for a birth or a death whose it is (an id, `'you'`, or null for anybody); and the days until then (today and tonight 0, tomorrow 1, this week 7, null when nothing is said). Questions, conditions ("if you build …", "… or I will …"), wishes, memories, what is already happening and the death of everybody announce nothing. `foretold.test.ts` (locked) has the sentences. The answer to such a message is the same as without it; only `left.foretold` comes with it.
2. **Keeping:** `Human.foretold`, at most 6, of them 3 open. It can come true until the end of the named day, without a day for 10 days, `dry` not before 5. Announcing again what is still open changes nothing.
3. **Coming true** is judged by what happens in the world, whoever caused it: a wonder counts, and so does ordinary rain. What is already there when the voice speaks does not count, only when it comes anew; `dry`, said on a wet day, is about the days that follow. `rain`: a day with rain; `storm`: a stormy day; `dry`: no rain until the end; `dark`, `rainbow`: `WeatherNow`; `light`: `guiding_light` or another light in the night; `water`: the great water covers land; `birth`: a child of this person, or anybody's in their people; `death`: this person, or anybody of their people; `wolves`: a pack within 12 tiles of their home; `herd`: deer or goats within 8 tiles of it.
4. **What it does,** once for each person who was told and lives: event `foretold.resolved`; a memory ("The voice said that it would rain, and it rained."), a moment `came_true`; trustInVoice +0.08, or −0.06 and a doubt when it did not come. The same kind again within 30 days counts half, and half again each further time. Eco people come and say so (C-TELL) in the words of `TalkLeft.foretold`, for a death that did not come `next/spared`. These words belong to the announcement of the same message (`messageId`): while the world stands still several can be made at one tick.
5. **"Was I right?"** is answered from `VoiceKnown.foretold` (`event.foretold`).
6. **"I promise that it will rain tomorrow"** is both, a promise (`creator/promises.ts`) and an announcement, and each keeps its own memory. But one broken word costs one doubt: when the announcement has already cost one, the promise adds none.

## C-WORKS (a temple, because you asked for one)

1. "Build me a temple", "a shrine", "a boat": whoever agrees begins it. A temple needs MASONRY in the village (adults within 24 tiles of their home), a shrine CARVING, a ship CARVING and RAFT, a raft RAFT. For a temple that nobody can build they offer a shrine, for a ship a raft.
2. The answer (`ask.temple`, `ask.boat`): `yes`, `no` as for other requests, `no_skill`, `busy` when something is already being built there (one site at a time), `there` when one stands within 18 tiles.
3. `left.errand` has `act: 'BUILD'` and `target: 'temple'`. `takeErrand` begins the site with `planSite` and keeps it in `Errand.siteId`; from there on it is an errand like any other building (C-ERRAND §5: `toBuild` fetches what this site still needs), only that they have 30 days, and that whoever agreed gives it at most four hours of a day (24 ticks of work and of fetching for it): then it rests until six the next morning. The others help as with every site. In a village of eighty a temple stands after a day or two, on an island with six grown people it takes weeks, so nobody says how long it will take. It is done when the building stands. The report comes in the words of `next/done`, `next/lacking` or `next/failed`, and "How far is my temple?" gets `is/going`.
4. A building that was asked for belongs to the voice: `s.data.forVoice` is the id of whoever agreed, and the page gets it as `StructureView.forVoice`. The card of the building and the history say so ("Rowan had a temple built for the voice."), and Rowan gains 5 faith.

## C-DEAL (you do this, I do that)

1. **Reading** is finished: `dealIn(message, talk, me, data, index)` (`packages/mind/src/eco/talk/deals.ts`) returns `{ first, ask, who, wonder } | null`. It finds the two halves in one sentence, or in two that follow each other: a request that can be done (`ask` is its matter, `who` whom it is aimed at), and a wonder of `WONDERS` that the voice offers, and says who begins. "If you don't …, I will …" is a threat and no deal, "I will send rain. Go fishing." are two things. `deals.test.ts` (locked) has the sentences. It is asked before the message is read sentence by sentence; when it finds a deal, the deal is the answer.
2. **The answer** is a cell of `deal`: `first` (they begin), `after` (the voice begins, or they want to see it first because they do not trust the voice), `no`, `cannot` (nobody ever showed them how: `talk.lacks` says `how`), `doubt`. For every other lack the answer is the one of C-ERRAND §5, `ask.any/what/lack`, with its "Why?". An agreement leaves `left.deal`.
3. **Keeping it:** `Human.deal`, one at a time. While one is open, a new one is answered with `is/open` and leaves nothing. When they begin, it is an errand whose `done` says that it is now the voice's turn. When the voice begins, they wait, and do their part as soon as they have seen the wonder. The wonder is seen when it is done to them or where they are, or when the same thing comes by itself (C-FORETOLD §3). Only their part of the deal settles it (`Errand.forDeal`). What else the voice asks for in between is done as well, and after it they turn to their part (again); the same thing asked once more is still the one deal.
4. **The voice's part:** after 3 days without it they say `late`, once. After 10 days it is a broken promise: trustInVoice −0.1, a doubt, a moment `broken`, and it stands in `VoiceKnown.promises` as `broken`, so that C-ATTITUDE counts it. When it comes, they say `kept`: +0.08, a moment `kept`; a deed for C-ATTITUDE is the wonder itself. If the voice was to begin and did not, the deal is over after 10 days and costs nothing.
5. **Afterwards** they know for 30 days how it ended (`TalkFacts.lastDeal`). "What about our deal?" is then answered with `next/kept`, with `next/late` when the voice never did its part, with `next/failed` when they could not do theirs, or with `is/off` when it was called off (C-ERRAND §6).

## C-ADVICE (they ask you what to do)

1. `doubtsOf(state, h)` finds what somebody really could be unsure about on this day (`DOUBTS`), the most pressing first, at most three: `makeup` (an open quarrel), `gift` (somebody within 8 tiles with satiety below 60 and nothing to eat with them, and they carry 4 units of food), `court` (somebody they like at 25 or more, both free, as COURT asks for), `teach` (a child, brother or sister from 6 years on who does not know something they know), `build` (no roof of their own), `hunt` (food for less than 3 days and a herd they can reach), `rest` (energy below 35), `explore` (curiosity from 0.6 on and no need below 50).
2. When somebody asks a question of their own (C-MATTERS), every second one is one of these, when there is one that does not stand in `TalkState.asked` and is no more than 10 days old there. `TalkState.waits.who` says whom it is about.
3. **"Yes" is an errand** (C-ERRAND §5: nobody asks about something that stands in their `lacks`), "no" is respected, anything else gets `more/other`. The errand ends with `then`: `peace` (C-QUARREL §4) or `gift` (one or two units of what they carry, event `food.shared`). Afterwards they come back and say how it went (`next/done`, `next/failed` of `turn.advice_…`).

## C-GOSSIP (news goes from mouth to mouth)

1. **Whoever stands near sees it.** When two quarrel, come to blows, make up or become partners, the people from 6 years on who are awake within 6 tiles get the same moment with `part: 'saw'`, the two in `who`, and weight 4. It only writes into diaries.
2. In Eco mode a talk of two people (CONVERSE_SCENE) can carry `payload.news` (`NewsKnown`): something that one of them knows and that happened in the last 5 days, of weight 4 or more, not about the listener. There is one in four of ten talks for which there is something to tell. What happened to somebody else goes before what happened to the teller, then the heaviest, then the freshest; nobody tells the same kind of thing twice in two days. (More than nine of ten talks have something to tell, and in most of them it would otherwise be "I learned to …".)
3. **In the scene** it is one of the topics: `gossip.tell` (`saw` or `own`), then the other one's `gossip.react` by what it is and whom it is about: `knew`, `glad`, `sorry`, `spite`, `envy`, `plain`; sometimes `gossip.more`, and `gossip.end` instead of a goodbye. `{event}` is the same small true sentence that is told to the voice (`momentText`), but there "you" is the voice. Among themselves they say "the voice kept its word", "I heard the voice for the first time". The answer has `told: true`.
4. **Then the other one knows it,** too: the moment goes into their diary with `part: 'saw'` and 2 less weight, and nobody tells them again. Because it is real knowledge, somebody can answer the voice with it, and news dies out by itself.

## P15.9: all of it together (added 2026-12-30)

No rule, shape, number or limit in the contracts above changed in P15.9. The
work of P15.9 is that all of Round 7 is played together in ten worlds over
200 days, and that the quarantine implementation is faster without changing
any outcome: the two directions of a work quarrel, free-love ties, the social
random draws and the order of the quarrel rolls were checked against HEAD on
the 300-person, M6-60 and S3-120 worlds and match exactly (`evidence/P15.9/
notes.md`). Measured over those worlds: balance **IN BALANCE** (142 s;
3.6 quarrels per 100 grown in 10 days, 462 of 523 made up in 20 days, 0.00
fights, 2.3 more rivals, 99 % friendships, 101.3 % people); active worlds:
400 announcements per grown world, deals kept/broken 59/120 in S6-60, 66–80
kept of 113–147 in the grown worlds, no sentence over 1.52 % of answers;
probe 109 of 109; old worlds 1.0.0–2.1.1 load, run 20 days, restore with
`ok: true` and no missing fields. Speed in the latest run: 300 people
3180 ms vs 2859 ms (+11 %, over the 8 % limit and recorded as known and not
solved), M6-60 +1 % and S3-120 +7 % (both ok).
