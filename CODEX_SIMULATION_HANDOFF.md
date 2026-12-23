# Round 5 — Simulation Data Handoff for Codex

This handoff documents the additive simulation data, events and API fields made
available by DeepSeek's Round 5 work. **Codex owns the visual/frontend
implementation.** No files under `packages/client/` or visual assets were
modified by these changes.

## Compatibility rules

- All new fields are optional additions to existing contracts. Existing fields,
  endpoints, event names and payload shapes are preserved.
- Existing saves/snapshots remain loadable; new optional fields are filled by
  simulation systems when they become known.
- Do not infer data that is absent. For example, settle boundaries exist only
  after a settlement has a claimed radius, and animal ownership exists only
  after a herd is herded at a pen.
- `HistoricalEventView`, `DeityView`, `SettlementView`, `TradeLinkView`,
  `TerritoryDisputeView`, `CropStageView`, `PenHerdView` and related types are
  exported from `@qh/contracts` (new file: `packages/contracts/src/history.ts`).

## 1. What is now available (and where it lives)

### Deity names, identities and religious life

**Endpoints**

- `GET /api/worlds/:id/deities` → `DeityView[]`
- `GET /api/worlds/:id/peoples` → each `PeopleView` now also carries:
  - `deities?: DeityView[]`
  - `religiousLeaders?: ReligiousLeaderView[]`
- `GET /api/worlds/:id/humans/:hid` → `HumanDetail` now carries:
  - `religiousAffiliation?: number | null` (deity id)
  - `religiousAffiliationName?: string | null`

`DeityView` already had `id`, `name`, `gloss`, `domain`, `peopleId`,
`bornTick`. Additive fields:

```ts
interface DeityView {
  // existing fields ...
  origin?: { kind: 'idol'; artifactId: number }
         | { kind: 'ancestor'; humanId: number }
         | { kind: 'prophecy'; humanId: number };
  store?: Array<{ item: string; qty: number }>;
  followers?: number;       // living people affiliated by conversion or >= 0.5 devotion
  priests?: number[];       // living humans meeting isPriest() for this deity
  prophets?: number[];      // living prophets affiliated/devoted to this deity
}
```

`ReligiousLeaderView`:

```ts
interface ReligiousLeaderView {
  humanId: number;
  name: string;
  role: 'priest' | 'prophet';
  deityIds: number[]; // deities served/affiliated; may be empty
}
```

Relevant event: `deity.converted { humanId, deityId }`.

Example `GET /api/worlds/w1/deities` payload:

```json
[
  {
    "id": 1,
    "name": "River Mother",
    "gloss": "the river",
    "domain": "river",
    "peopleId": 1,
    "bornTick": 0,
    "origin": { "kind": "idol", "artifactId": 3 },
    "store": [{ "item": "grain", "qty": 2 }],
    "followers": 4,
    "priests": [12],
    "prophets": []
  }
]
```

### Ordinary fights with participant IDs

`human.fought` and `human.argued` already exist in `SimEvent` and include
participant ids:

```ts
| E<'human.fought', { a: number; b: number; humanId: number; otherId: number; damage: number }>
| E<'human.argued', { a: number; b: number; humanId: number; otherId: number; damage: number }>
```

Both event types are now included in `PAGE_EVENT_TYPES`, so the page/scene
WebSocket receives them. `recordHistoryFromEvents()` also records them as
`HistoricalEventView` rows with `humanIds`, `witnessIds`, `place`, `cause`,
`consequences` and `relationshipEffects`.

### Settlement names, locations and known boundaries

Every settlement is available through `GET /api/worlds/:id/peoples` in each
`PeopleView.settlements`. The existing `SettlementView` shape is extended
additively:

```ts
interface SettlementView {
  id: number;
  peopleId: number;
  name: string;
  x: number;
  y: number;
  foundedTick?: number;
  peopleName?: string;
  territoryRadius?: number;  // present only after territoryDaily has established the claim
  claimedTick?: number | null;
  boundary?: {               // present only when territoryRadius is known
    kind: 'claimed_radius';
    centerX: number;
    centerY: number;
    radius: number;
    claimedTick: number | null;
  };
}
```

A boundary is a known claimed radius, not a surveyed polygon. Do not render a
boundary when `boundary` is absent.

Related events: `territory.dispute`, `territory.resolved`.

### Building construction stages and materials

Already supported since R5.2 and confirmed here (no duplicate contract):
`StructureView` has:

- `stage?: 'site' | 'building' | 'built' | 'damaged'`
- `required?: StructureMaterialView[]`
- `delivered?: StructureMaterialView[]`
- `missing?: StructureMaterialView[]`
- `workDone?: number`, `workTotal?: number`
- `storage?: StructureMaterialView[]`
- `floating?: boolean`, `capacity?: number` for ships

Additive fields now also returned from `structureView()` / dynamic snapshots:

```ts
builderId?: number | null;
builtTick?: number | null;
litUntilTick?: number | null;
```

### Active occupations

- `HumanView.occupation?: string` — inferred by `occupationFor()` from roles,
  practiced skills and knowledge. Values come from `OCCUPATIONS` (e.g.
  `leader`, `king`, `priest`, `prophet`, `messenger`, `elder`, `healer`,
  `carver`, `ferryman`, `farmer`, `hunter`, `fisher`, `builder`, `crafter`,
  `storyteller`, `forager`, `scribe`, `star-reader`, `generalist`).
- `PeopleView.specializations?: Array<{ occupation: string; count: number }>`
  — living adults only, deterministic descending order.
- Event: `labour.changed { peopleId, occupations }`.
- Existing role data remains in `HumanView.roles` (max 2 displayed roles).

### Family relationships including deceased people

Already supported since R5.5; no new duplicate contract:

- `HumanDetail.family?: FamilyMemberView[]` — living and dead parents, children,
  siblings, partners, grandparents and grandchildren with `alive`,
  `deathTick`, `deathCause`, `generation`.
- `HumanDetail.familyTraditions?: FamilyTraditionView[]`.
- `RelationshipView.alive?: boolean`, `deathTick?: number | null`,
  `deathCause?: DeathCause | null`.
- Related events: `family.*`, `relationship.*`.

### Historical event locations, witnesses and participants

New contract file `packages/contracts/src/history.ts`:

```ts
type HistoricalEventSource = 'sim' | 'era' | 'creator';

interface HistoricalEventPlace {
  x: number;
  y: number;
  settlementId: number | null;
  label: string | null;
}

interface HistoricalEventView {
  id: number;
  type: string;
  tick: number;
  year: number;
  season: string;
  dayOfSeason: number;
  peopleIds: number[];
  humanIds: number[];
  witnessIds: number[];
  place: HistoricalEventPlace | null;
  cause: string | null;
  consequences: string[];
  beliefEffects: string[];
  relationshipEffects: string[];
  summary: string;
  source: HistoricalEventSource;
  // added by the sim view for easier display, including deceased names:
  humanNames?: Record<string, string>;
  peopleNames?: Record<string, string>;
}
```

**Endpoint:** `GET /api/worlds/:id/history`

Query parameters:

| Query | Meaning |
| --- | --- |
| `from` | inclusive minimum tick |
| `to` | inclusive maximum tick |
| `peopleId` | only events whose `peopleIds` includes this id |
| `humanId` | only events where the human is a participant or witness |
| `limit` | 1..1000, default 100 |

Response is newest-recorded first (`id` descending), sliced to `limit`.
`witnessIds` and `humanIds` are real ids; `humanNames` includes dead people
who are no longer returned by `/humans`, so historical UI can name them.

Example:

```json
{
  "id": 42,
  "type": "human.fought",
  "tick": 2885,
  "year": 1,
  "season": "spring",
  "dayOfSeason": 12,
  "peopleIds": [1],
  "humanIds": [2, 5],
  "witnessIds": [5, 8],
  "place": { "x": 31, "y": 24, "settlementId": 1, "label": "Ashford" },
  "cause": "quarrel",
  "consequences": ["Injury and anger followed."],
  "beliefEffects": [],
  "relationshipEffects": ["Trust fell; a rivalry formed."],
  "summary": "Ash and Cedar fought.",
  "source": "sim",
  "humanNames": { "2": "Ash", "5": "Cedar", "8": "Rowan" },
  "peopleNames": { "1": "the First People" }
}
```

Evidence-backed history is populated by `Sim.step()` from real events,
direct Creator actions (messages, commandments, miracles, answered prayers,
promises), era events and era start/finish records. Chronicle prompts now merge
public events with structured evidence from the same window.

### Important monuments and their history

`GET /api/worlds/:id/pins` returns `PinView[]`. Existing fields are unchanged;
additive evidence fields:

```ts
interface PinView {
  id: number;
  kind: 'idol' | 'tomb' | 'temple' | 'stele' | 'ship' | 'tablet';
  label: string;
  x: number;
  y: number;
  year: number;
  artifactId?: number;
  structureId?: number;
  peopleId?: number | null;
  makerId?: number | null;
  deityId?: number | null;
  storyId?: number | null;
  text?: string | null;
  condition?: number | null;
  builtTick?: number | null;
  historyEventIds?: number[];
}
```

Artifact steles and built structure steles now also produce pins (previously
only idols, tablets, temples, tombs and ships did).

### Active farming stages

For a built `field`, `StructureView.crop` is present:

```ts
interface CropStageView {
  stage: 'bare' | 'planted' | 'growing' | 'ripe';
  plantedDay: number | null;
  readyDay: number | null; // plantedDay + 40
  tended: number;          // 0..5
  growth: number;          // 0..100, ripe at 100
}
```

`SceneStructure.crop` (the existing simplified 0–100 scene field) is unchanged;
`CropStageView` gives the detailed stage. Event support: `planted`/`tended`
actions feed `StructureView` and `SceneStructure`; harvest yields follow real
state.

### Herding and animal ownership

`AnimalView` (returned in dynamic snapshots and the scene stream animals list)
adds:

```ts
size?: number;
ownerId?: number | null;
peopleId?: number | null;
penId?: number | null;
domesticated?: boolean;
```

When a herder completes `HERD` at a pen, the nearest goat herd is linked to the
pen (`domesticated: true`, `penId`, `ownerId: pen.ownerId ?? herder.id`,
`peopleId`). For a built `pen`, `StructureView.herd` is present:

```ts
interface PenHerdView {
  herdId: number | null;
  headCount: number;
  herdedDay: number | null;
  yieldDay: number | null;
  cycles: number;
}
```

### Cultural identifiers

`PeopleView` now exposes:

```ts
specializations?: Array<{ occupation: string; count: number }>;
identity?: {
  values: string[];
  customs: string[];
  lawCount: number;
  languageWords: number;
  writtenRecords: number;
  institutions: number;
  summary: string;
  updatedTick: number;
};
language?: {
  words: number;
  lexicon: Record<string, string>; // concept -> word
  soundRules: number[];
};
```

Existing identity fields (`id`, `name`, `gloss`, `hue`, `foundedTick`,
`parentId`, `population`, `faith`, `awareness`, `intelligibility`,
`represented`, `kingdom`) remain unchanged. Event: `culture.identity`.

### Trade and travelling groups

`TradeLinkView` and `TerritoryDisputeView` are available on each `PeopleView`
(only links/disputes touching that people):

```ts
interface TradeLinkView {
  id: number;
  aSettlementId: number;
  bSettlementId: number;
  aPeopleId: number;
  bPeopleId: number;
  aSettlementName?: string | null;
  bSettlementName?: string | null;
  firstTick: number;
  lastTick: number;
  exchanges: number;
}

interface TerritoryDisputeView {
  id: number;
  aPeopleId: number;
  bPeopleId: number;
  aSettlementId: number;
  bSettlementId: number;
  x: number;
  y: number;
  overlap: number;
  startedTick: number;
  resolvedTick: number | null;
  resolution: 'treaty' | 'abandoned' | 'timeout' | null;
  winnerPeopleId: number | null;
}
```

Travelling groups are exposed through `DynamicSnapshot.pressure.exoduses`
(`GET /api/worlds/:id/...` dynamic snapshot / `pressure` overlays). Each
`ExodusRouteView` keeps old fields and now also has:

```ts
leaderName?: string | null;
sourcePeopleId?: number | null;
goatHerdIds?: number[];
startedTick?: number | null;
arrivedTick?: number | null;
```

### Existing support audited (do not duplicate)

| Need | Existing contract / endpoint | Notes |
| --- | --- | --- |
| Group conversations | `ThreadView.kind === 'humans'`, multiple `participants`; now also `conversation: 'private' \| 'group' \| 'murmur'` | Group threads have >1 participant; private threads have exactly 1; each set of participants has its own thread row. `POST /api/worlds/:id/threads` accepts `{ humanIds: number[] }`. |
| Multiple participants in Creator threads | `POST /api/worlds/:id/threads` + `POST /api/worlds/:id/threads/:tid/messages` | One `REPLY` request per participant, each payload carries `otherNames`/prior contact; messenger/address-mode and reach checks apply to every participant before creating or posting. Murmur threads use `{ murmur: true }` and never mix with human threads. |
| Historical faith comparisons | `GET /api/worlds/:id/stats/series?metric=faith&scope=world\|people:<id>\|human:<id>&from=&to=` | Existing `stats` rows per day from `persistStats()`; `metric` may be `faith`, `awareness` or `population`. |
| Per-people statistics | `GET /api/worlds/:id/peoples`; stats series with `scope=people:<peopleId>` | `PeopleView.population`, `faith`, `awareness`, `specializations`, `identity`, `language` and `intelligibility` are additive/current. |
| Language understanding | `PeopleView.intelligibility` (pairwise 0..1), `PeopleView.language`, `HumanDetail.lexicon`, internal mind `PersonContext.sharedWords`, `words.coined` event | Codex should display `language.lexicon`/interpersonal intelligibility; mind prompts already use shared words. |
| Named landmarks | `StaticMap.landmarks: LandmarkView[]` from `GET /api/worlds/:id/map` | Each has stable `id`, `kind`, `displayName`, `x`, `y`; no duplicate landmark contract was added. |

### Other existing views useful to the visual layer

- `GET /api/worlds/:id/pins`, `/stories`, `/chronicle`, `/ledger`, `/murmur`,
  `/prayers`, `/threads`, `/stats/series`.
- `DynamicSnapshot` from the WebSocket `hello` and scene stream includes
  `humans`, `animals`, `structures` (with all `StructureView` additions),
  `weather`, `age`, `murmur`, `pressure`.
- `SceneRows` in `@qh/contracts` remains the efficient per-frame visual source;
  `SceneStructure.crop`, `ScenePerson` and `SceneHerd` are unchanged.

## 2. Event additions relevant to Round 5

All are members of `SimEvent` in `packages/contracts/src/events.ts`; no existing
event payload was narrowed or changed.

| Event | Payload fields | Use |
| --- | --- | --- |
| `human.fought` | `a, b, humanId, otherId, damage` | ordinary fights with participant ids |
| `human.argued` | `a, b, humanId, otherId, damage` | quarrels |
| `human.courted` | `fromId, toId, affinity, familiarity` | courtship |
| `human.climbed/crossed/migrated/inspected/dug/explored` | action-specific ids/coords | action outcomes |
| `structure.planned/delivered/abandoned` | `structureId, kind, x, y` + materials/builder | construction stage changes |
| `trade.exchange` | households, items, qty, peoples, x, y, cross flags | visible trade |
| `territory.dispute` / `territory.resolved` | dispute id, peoples, settlements, overlap, reason, winner | boundaries |
| `labour.changed` | `peopleId, occupations[]` | occupation changes |
| `culture.identity` | `peopleId, summary, values, customs, counts` | cultural identity |
| `promise.made/kept/broken` | `promiseId, humanId, text` | Creator promises |
| `prayer.answered` | `prayerId, humanId, text` | answered prayers |
| `covenant.conflict` | `ruleA, ruleB, action` | contradictory commandments |
| `deity.converted` | `humanId, deityId` | affiliation |
| `relationship.friends/rivals/reconciled/jealousy` | `a, b` / `humanId, partnerId, otherId` + metrics | relationship changes |
| `family.remembrance/tradition/adopted/taught/beliefs_inherited` | family ids/labels | family history |

`PAGE_EVENT_TYPES` in `@qh/contracts/src/scene.ts` now includes `human.fought`,
`human.argued`, and the R5 social/faith/culture events listed there so the
page receives them as `{ t: 'event', event }` messages. `SimEvent` consumers
must continue to ignore unknown event types gracefully.

## 3. Example UI mapping suggestions

- **Deity/religion panel:** `GET /deities` or `PeopleView.deities`; show
  `name`, `gloss`, `domain`, `origin`, `followers`, `store`, `priests`,
  `prophets`; use `HumanDetail.religiousAffiliationName` for a person's badge.
- **History timeline/chronicle evidence:** `GET /history?peopleId=…&limit=…`;
  show `summary`, `year/season/dayOfSeason`, `place.label`, participant chips
  from `humanNames`/`humanIds`, `witnessIds.length`, `cause`, `consequences`,
  `beliefEffects`, `relationshipEffects`, and a source badge from `source`.
- **Monument popover:** `GET /pins`; resolve `artifactId`/`structureId`, show
  `text`, `makerId`, `builtTick`/`year`, `condition`, and link
  `historyEventIds` to the history endpoint.
- **Farm/pen panel:** `StructureView.crop` for planting/growing/ripe stages and
  `StructureView.herd` for pen head count/cycles; `AnimalView` ownership fields
  let the map mark domesticated goats and their pen/herder.
- **Society panel:** `PeopleView.identity`, `.specializations`, `.language`,
  `.tradeLinks`, `.territorialDisputes`, `.settlements[].boundary`; highlight
  known claimed radii only.
- **Travelling groups:** `DynamicSnapshot.pressure.exoduses` with
  `leaderName`, `memberIds`, `goatHerdIds`, `fromX/Y`, `toX/Y`, `startedTick`,
  `arrivedTick`.
- **Group conversation:** use `ThreadView.conversation` rather than guessing
  from participants; keep group rows visually and behaviourally separate from
  private rows. The server already enforces reach/messenger/vow rules per
  participant; do not bypass them client-side.

## 4. Server fault diagnostics (R5.11)

Worlds are isolated: a failure pauses only that world with `speed: 0` and a
`WorldSummary.fault?: WorldFaultView | null` field. Other worlds and the server
keep running.

```ts
interface WorldFaultView {
  code: string;       // e.g. 'pump_error', 'snapshot_fallback', 'snapshot_invalid'
  message: string;
  tick: number;
  at: string;         // ISO timestamp
  count: number;
  stack?: string;     // bounded local diagnostic trace
}
```

- `GET /api/worlds/:id/diagnostics` → `SnapshotDiagnosticsView`: fault, latest
  snapshot tick/schema/bytes/created time, `snapshotValid`, `snapshotIssues`,
  snapshot count and event count.
- `POST /api/worlds/:id/recover` restores the newest valid snapshot, removes
  unusable newer snapshot rows, replays undelivered Creator messages once and
  clears the fault. Returns `409 { error: 'recovery_failed' }` when no valid
  snapshot exists.
- A faulted world stays paused; `POST /api/worlds/:id/control` with a non-zero
  speed does not restart it until recovery. `world_faulted` is also returned as
  a `409` for era fast-forward attempts on a faulted world.

## 5. Verification and boundaries

- Sim contract tests: `packages/sim/src/round5/dataContracts.test.ts`.
- Server endpoint/thread contract tests:
  `packages/server/src/round5/dataContracts.test.ts`.
- Typechecks: `@qh/contracts`, `@qh/sim`, `@qh/mind`, `@qh/server`.
- No `packages/client/` changes were made. Codex should implement visuals,
  interactions and any new layout/components in the client.
