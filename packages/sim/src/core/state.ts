import type { DeityDomain, InterventionAct, LightView, Persecution, RngState, SimEvent, StarView, WeatherDay, WonderId, WorldConfig } from '@qh/contracts';
import type { MindRequest } from '@qh/contracts';
import type { Human } from '../humans/model.js';
import type { StructureState } from '../build/basic.js';
import type { FloodState, SiltState } from '../flood/level.js';
import type { PrayerState } from '../creator/prayers.js';

export interface FocusState {
  followedId: number | null;
  selectedId: number | null;
  openThreadIds: number[];
}

/** What the server feeds the sim for C-LOD and the pacing multiplier. */
export interface MindRuntime {
  maxFocal: number;
  maxActive: number;
  maxRequestsPerMinute: number;
  createdPerMin: number;
  projectedUsdPerHour: number;
  pacingUsdPerHour: number;
  speedIndex: number;
  /** Eco has no budget to protect: pacing and the speed downgrade do not apply */
  ecoMode: boolean;
}

/** Per (day, human) tag counters the faith model reads in P4. */
export interface MindTagDay {
  count: number;
  stanceSum: number;
  mentions: number;
  thinks: number;
  emotions: Record<string, number>;
  signatures: Record<string, number>;
}

export interface TileMapState {
  size: number;
  seed: number;
  /** biome index per tile, row-major (y*size+x) */
  biome: number[];
  /** 0..1 elevation per tile */
  elevation: number[];
  /** 0..1 moisture per tile */
  moisture: number[];
  /** 1 on river tiles */
  riverMask: number[];
  landmarks: Array<{ id: string; kind: string; displayName: string; x: number; y: number }>;
  fords: Array<[number, number]>;
  meadow: [number, number];
  peak: [number, number];
  wideStretch: { x0: number; y0: number; x1: number; y1: number } | null;
  riverbedSigil: Array<[number, number]>;
  stars: StarView[];
  riverPath: Array<[number, number]>;
  lake: [number, number] | null;
}

export interface ResourceNodeState {
  id: number;
  kind: string;
  x: number;
  y: number;
  qty: number;
  max: number;
  /** regrowth is paused until this day after a fire */
  burnedUntilDay?: number;
}

export type AnimalState = 'graze' | 'walk' | 'flee' | 'drink' | 'sleep' | 'hunt';

export interface HerdState {
  id: number;
  kind: 'deer' | 'goat' | 'wolf';
  x: number;
  y: number;
  size: number;
  state: AnimalState;
  /** last tick at which the pack made a kill (wolves) */
  lastKillTick: number | null;
  /** tick when the herd last drank */
  lastDrinkTick: number | null;
  /** ext: r6 C-WONDERS — walks to this place, three tiles an hour, and stays near it until then */
  drawnTo?: { x: number; y: number; untilTick: number };
  /** ext: r5 C-HERDING — domesticated goats stay tied to a pen, owner and people */
  domesticated?: boolean;
  ownerId?: number | null;
  peopleId?: number | null;
  penId?: number | null;
}

export interface FireState {
  x: number;
  y: number;
  startTick: number;
  endTick: number;
}

export interface WorldState {
  worldId: string;
  config: WorldConfig;
  tick: number;
  eventSeq: number;
  /** ext: r3 C-INTERVENTIONS — miracles, signs, the Herald and its ideas. */
  interventions: number;
  counters: Record<string, number>;
  rng: Record<string, RngState>;
  weatherTable: WeatherDay[];
  /** the last day index present in weatherTable */
  generatedThroughDay: number;
  map: TileMapState | null;
  nodes: ResourceNodeState[];
  herds: HerdState[];
  fires: FireState[];
  pendingMindRequestIds: string[];
  /** test-only forced regime; consumers clear it when the day passes */
  forcedRegime: { regime: 'normal' | 'wet' | 'dry' | 'drought'; untilDay: number } | null;
  /** sequential state of the weather generator, so it survives snapshot/restore */
  weatherCursor: { regime: 'normal' | 'wet' | 'dry' | 'drought'; droughtAge: number; riverLevel: number; lastFrontEnd: number } | null;
  /** 0 while no era runs; the fraction while one does */
  eraFraction: number | null;
  humans: Human[];
  structures: StructureState[];
  people: PeopleState[];
  settlements: SettlementState[];
  /** per people: tension and how long it has stayed high (C-GROUPS) */
  tension: Record<number, TensionState>;
  /** test hook: a forced tension value per people id (C-GROUPS S8) */
  forcedTension: Record<number, number>;
  pendingSplit: PendingSplitState | null;
  mobs: MobState[];
  pendingMob: PendingMobState | null;
  households: HouseholdState[];
  /** ext: r5 C-FAMILY — household traditions of craft, story, faith and custom */
  familyTraditions?: FamilyTraditionState[];
  /** ext: r5 C-CONVERSATION — promises the voice made to people, and how they fared */
  creatorPromises?: import('../creator/promises.js').CreatorPromiseState[];
  regards: RegardState[];
  ties: TieState[];
  stories: StoryState[];
  artifacts: ArtifactState[];
  deities: DeityState[];
  prophecies: ProphecyState[];
  /** every prayer said to an entombed person (C-RELIGION ancestor rule) */
  ancestorPrayers: Array<{ ancestorId: number; humanId: number; tick: number }>;
  /** once-per-day/window habit rolls (habit id -> window key + result) */
  habitRolls: Record<string, { key: string; ok: boolean }>;
  rules: unknown[];
  /** ext: r5 C-RELIGION — conflicts already noticed, so each is announced once */
  commandmentConflictsSeen?: string[];
  facts: HiddenFactState[];
  nextPrayerId: number;
  /** prayers said to the Creator, oldest first (C-DB) */
  prayers: PrayerState[];
  /** every covenant test fired so far (C-FAITH action component) */
  covenantTests: Array<{ humanId: number; day: number; ruleId: number; kept: boolean }>;
  /** per person and day: how many tests fired and how many were kept */
  covenantDaily: Record<string, { tests: number; kept: number }>;
  /** midnight faith rows for the stats table (C-FAITH traceability) */
  faithLedger: Array<{
    day: number;
    humanId: number;
    talk: number | null;
    attention: number;
    action: number;
    T: number;
    A: number;
    X: number;
    faith: number;
    n: { T: number; A: number; X: number };
  }>;
  faithDailyWorld: Record<number, number>;
  /** an active bless_harvest, or null (C-MIRACLES) */
  harvestBlessing: { peopleId: number | null; untilDay: number } | null;
  /** test hook: multiplies every discovery chance (C-TECH tests use 1e6) */
  discoveryChanceMultiplier?: number;
  creationWindowClosed?: boolean;
  /** events emitted during the current tick, drained by Sim.step */
  eventBuffer: SimEvent[];
  worldSeed: number;
  murmurAwakeTick: number | null;
  /** C-MESSENGER: who the Creator may address in messenger mode */
  messengerId: number | null;
  /** ext: r2 C-HAVEN: every age's messenger, including ended ages (dead messenger eligibility) */
  messengerLog?: Array<{ messengerId: number; ageIndex: number; startTick: number; endTick: number | null }>;
  /** coined words per household key (C-LEXICON) */
  householdLexicons: Record<string, Record<string, string>>;
  /** ext: r5 C-SOCIETY: trade links and territorial disputes between settlements/peoples */
  tradeLinks?: TradeLinkState[];
  territorialDisputes?: TerritoryDisputeState[];
  /** ext: r5 C-HISTORY: significant events with who/what/where/when, witnesses, cause and effects */
  history?: import('../history/records.js').HistoricalEventState[];
  focus: FocusState;
  mindRuntime: MindRuntime;
  /** MindRequests created but not yet applied, oldest first */
  mindRequests: MindRequest[];
  /** created since the last drainMindRequests() */
  newMindRequests: MindRequest[];
  mindSeq: number;
  /** last tick at which the person saw an event of salience >= 8 (C-LOD) */
  lastBigSalienceTick: Record<number, number>;
  mindTagsDaily: Record<string, MindTagDay>;
  /** P6: the Murmur (C-MURMUR) */
  murmur: import('../murmur/state.js').MurmurState;
  /** P6.2: the public event record the Murmur's digest reads */
  publicLog: import('../murmur/digest.js').PublicEvent[];
  /** P7.1 C-MESSENGER: the current age (index, start tick, end tick) */
  age: import('../ages/ages.js').AgeMeta;
  /** P7.2 C-ERA: the era event list (feeds the chronicle) */
  eraEvents: import('../era/events.js').EraEvent[];
  /** P7.2 C-ERA: the last era's aggregates (consumed by rematerialization) */
  eraModel: import('../era/model.js').EraModelState | null;
  /** P7.3: every chronicle entry, oldest first */
  chronicle: import('@qh/contracts').ChronicleEntry[];
  /** ext: r2 C-CONTEST: loser-deity offering multipliers for witnesses */
  offeringPenalties?: Array<{ humanId: number; deityId: number; untilTick: number; factor: number }>;
  /** ext: r2 C-PERSECUTION */
  persecutions: PersecutionState[];
  /** ext: r2 C-EXODUS */
  exoduses: ExodusState[];
  /** ext: r3 C-SIGNS: people who recognised a moved sign (feeds witnessed_sign). */
  signSeenLog?: Array<{ humanId: number; tick: number }>;
  /** ext: r3 C-CANON: copy checks that witnessed verified truth (for rescue). */
  copyCheckLog?: Array<{ checkerId: number; tabletId: number; tick: number; witnessIds: number[] }>;
  /** ext: r3 C-CANON: elders' denouncements (p_follow × 0.3 for 60 days). */
  denouncements?: Array<{ elderId: number; messengerId: number; peopleId: number; tick: number }>;
  /** ext: r3 C-KINGDOM: kingdoms and hunts. */
  kingdoms?: KingdomState[];
  hunts?: HuntState[];
  /** ext: r6 C-WONDERS — wonders that have been done and not yet been seen; the ticks of each kind within the last 30 days */
  wonderNotices?: WonderNotice[];
  wonderUses?: Partial<Record<WonderId, number[]>>;
  /** ext: r6 C-WONDERS — lights over a place, a dark noon, a rainbow, a river without water */
  lights?: LightView[];
  darkHours?: { from: number; until: number };
  rainbowHours?: { from: number; until: number };
  dryRiverUntilTick?: number;
  /** ext: r6 C-FLOOD */
  flood?: FloodState;
  silt?: SiltState;
  /** ext: r6 C-ECO-R6 §1 — how many people were asked about each water moment today */
  waterAsked?: { day: number; count: Partial<Record<string, number>> };
  /** ext: r6 C-REFUGE §1 — when somebody heard the voice speak of a great water */
  heardOfWater?: Record<number, number>;
  /** ext: r6 C-COUNTER */
  interventionTally?: Partial<Record<InterventionAct, { count: number; firstTick: number; lastTick: number }>>;
  acts?: ActState[];
  /** ext: r3 C-HERALD: the one Herald, its waiting idea and last delivery. */
  herald?: {
    createdTick: number;
    pendingIdea?: { targetId: number; text: string; deliverTick: number };
    lastIdea?: { targetId: number; text: string; deliverTick: number; perceived: boolean };
  };
  /** ext: r2 P10.7: burned/collapsed structures kept as map markers */
  burnedStructures?: Array<{ structureId: number; kind: string; x: number; y: number; targetId: number | null; tick: number; by?: 'water' | 'quake' }>;
  /** burned dwellings and mob deaths of followers (last 10 days trigger) */
  exodusHarm?: Array<{ kind: 'burned' | 'mob_death'; humanId: number; tick: number }>;
  /** Creator-message direction names seen by the leader, newest last */
  exodusDirectionLog?: Array<{ humanId: number; direction: string; tick: number }>;
  /** successful offerings by deity and tick (for the 30/60-day fall check) */
  offeringLog?: Array<{ deityId: number; humanId: number; tick: number }>;
  /** witnesses of marking/burning (C-PERSECUTION fear rule) */
  persecutionWitnesses?: Array<{ humanId: number; tick: number; kind: 'marking' | 'burning'; targetId?: number }>;
  /** ext: r7 C-DIARY: the news of each people, by people id, newest last */
  tidings?: Record<number, import('../talk/diary.js').DiaryMoment[]>;
  /** ext: r7 C-GOSSIP: what each person told lately, so nobody tells the same kind twice in two days */
  gossipTold?: Array<{ teller: number; kind: import('@qh/contracts').MomentKind; tick: number }>;
  /** ext: r7 C-TELL: who came to the voice unasked today */
  toldVoice?: { day: number; who: number[] };
  /** ext: r7 C-QUARREL: the day of the last quarrel of each people, by people id */
  quarrelDay?: Record<number, number>;
  /** first follower of the current age (C-PERSECUTION violence) */
  ageFirstFollowerId?: number | null;
  /** public preaching/follower records for target knowledge */
  preachingLog?: Array<{ speakerId: number; listenerIds: number[]; tick: number }>;
  followerLog?: Array<{ humanId: number; messengerId: number; status: string; tick: number }>;
}

/** ext: r6 C-WONDERS §3 */
export interface WonderNotice { tick: number; kind: WonderId; targetId: number | null; x: number | null; y: number | null }

/** ext: r6 C-COUNTER §2: one thing the Creator did, and what came of it. */
export interface ActState {
  tick: number;
  act: InterventionAct;
  targetId: number | null;
  x: number | null;
  y: number | null;
  witnesses: number | null;
  prayersAnswered: number;
  promisesKept: number;
  faithBefore: number;
  faithAfter10d: number | null;
}

export type EngineState = WorldState;

/** Type-only re-exports keep state.ts free of runtime imports. */
export type { RngState, WeatherDay, WorldConfig, StarView };

export interface PeopleState {
  id: number;
  name: string;
  gloss: string;
  hue: number;
  foundedTick: number;
  parentId: number | null;
  /** phonology: consonants, vowels, syllable weights, sound-change rule ids */
  consonants: string[];
  vowels: string[];
  soundRules: number[];
  /** the people's lexicon (most common adult form per concept, yearly) */
  lexicon: Record<string, string>;
  /** P7.4: the people was scaled down at rematerialization (total cap 300) */
  represented?: boolean;
  /** ext: r3 C-KINGDOM: this people's king, chiefly house and service. */
  kingId?: number | null;
  divineRight?: boolean;
  chiefSuccessionCount?: number;
  lastChiefId?: number | null;
  servantToKingdomId?: number | null;
  /** ext: r5 C-SOCIETY: cultural identity inferred from customs, language, laws and institutions */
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
  /** ext: r5 C-SOCIETY: living division of labour */
  specializations?: Array<{ occupation: string; count: number }>;
}

export interface SettlementState {
  id: number;
  peopleId: number;
  name: string;
  x: number;
  y: number;
  foundedTick: number;
  lastDwellingTick: number;
  /** ext: r3 C-CANON: day index of the last dawn recitation. */
  lastRecitationDay?: number;
  /** ext: r5 C-SOCIETY: claimed land radius around the settlement */
  territoryRadius?: number;
  claimedTick?: number;
}

export interface TerritoryDisputeState {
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
  resolution?: 'treaty' | 'abandoned' | 'timeout' | null;
  winnerPeopleId?: number | null;
}

export interface TradeLinkState {
  id: number;
  aSettlementId: number;
  bSettlementId: number;
  aPeopleId: number;
  bPeopleId: number;
  firstTick: number;
  lastTick: number;
  exchanges: number;
}

/** ext: r3 C-KINGDOM: one kingdom's house, store and service. */
export interface KingdomState {
  id: number;
  peopleId: number;
  kingId: number;
  foundedTick: number;
  divineRight: boolean;
  claim: string;
  store: Array<{ item: string; qty: number }>;
  servantPeopleIds: number[];
  feuds: number[];
  chiefSuccessions: number;
}

/** ext: r3 C-KINGDOM: a hunt for a fugitive messenger. */
export interface HuntState {
  id: number;
  kingdomPeopleId: number;
  kingId: number;
  targetId: number;
  startedTick: number;
  endedTick: number | null;
  active: boolean;
  reason?: 'found' | 'timeout' | 'king_dead';
  searcherIds: number[];
  lastSighting: { x: number; y: number; tick: number };
  hiddenUntilTick?: number;
}

export interface TensionState {
  tension: number;
  highDays: number;
  budDays: number;
  asked: boolean;
  pendingSplit: boolean;
}

export interface MobState {
  id: number;
  inciterId: number;
  targetId: number;
  memberIds: number[];
  formedTick: number;
  active: boolean;
  defending: boolean;
  pendingReDecisions: number;
  /** ext: r3 C-CANON: accepted rescuers (at most 3). */
  rescuerIds?: number[];
}

export interface PendingMobState {
  inciterId: number;
  targetId: number;
  joined: number[];
  pending: number;
}

export interface PendingSplitState {
  peopleId: number;
  leaderId: number;
  followers: number[];
  pending: number;
}

export interface HouseholdState {
  id: number;
  peopleId: number;
  memberIds: number[];
  homeStructureId: number | null;
  createdTick: number;
}

export interface FamilyTraditionState {
  id: number;
  householdId: number | null;
  peopleId: number;
  kind: 'craft' | 'story' | 'faith' | 'custom';
  label: string;
  discovery?: import('@qh/contracts').Discovery;
  storyId?: number;
  createdBy?: number;
  createdTick: number;
  passedTo: number[];
}

export interface RegardState {
  from: number;
  to: number;
  affinity: number;
  trust: number;
  respect: number;
  lastTalkTick?: number;
}

export interface TieState {
  a: number;
  b: number;
  familiarity: number;
  /** only `setBond` (social/relationships.ts) changes it, so that `rivalsOf` never misses one */
  readonly bond: 'none' | 'friend' | 'partner' | 'rival';
  /** ext: r7 C-LIKING: when one of a couple was last jealous */
  pangTick?: number;
  /** ext: r7 C-QUARREL: the person the jealous one was jealous about */
  pangOver?: number;
  /** ext: r7 C-QUARREL: the quarrel that is open right now */
  quarrel?: { tick: number; cause: import('@qh/contracts').QuarrelCause; by: number };
  /** ext: r7 C-QUARREL: when the last quarrel between these two happened */
  quarrelTick?: number;
}

export interface StoryState {
  id: number;
  originKind: 'creator_message' | 'commandment' | 'event' | 'prophecy';
  originalText: string;
  originTick: number;
  /** C-HABITS gates (evening tales >= 6, scribing >= 8); Creator words are 10 */
  importance: number;
  /** the Creator message this story came from, if any */
  messageId?: number;
  /** ext: r2 C-CONTEST: the named-day claim this story tells of */
  prophecyId?: number;
  /** ext: r3 C-CANON: the messenger active when this message was delivered */
  messengerId?: number;
  versions: Array<{
    holderId: number;
    text: string;
    fidelity: number;
    generation: number;
    learnedTick: number;
    fromId: number | null;
    written: boolean;
  }>;
}

export interface ArtifactState {
  id: number;
  kind: 'idol' | 'figure' | 'tablet' | 'stele';
  makerId: number;
  x: number;
  y: number;
  createdTick: number;
  deityId: number | null;
  /** WRITE text for tablet and stele (P5.7) */
  text?: string;
  /** the story a tablet or stele preserves */
  storyId?: number;
  /** the stone node an idol was carved from (C-REVELATION flaw mapping) */
  sourceNodeId?: number;
  /** P7.2: the people an artifact belongs to (era conversion reads inscriptions) */
  peopleId?: number;
  /** ext: r2 C-RELICS: left behind by an exodus; its chip was already taken */
  chipTaken?: boolean;
  /** ext: r3 C-CANON: the inscription this tablet was copied from (original id) */
  copyOfArtifactId?: number;
  /** ext: r3 C-CANON: explicit copy fidelity (else F(text, original)) */
  fidelity?: number;
  /** ext: r3 C-STRUCTURES: tablet condition, 0..100 (decays 0.02%/day) */
  condition?: number;
}

export interface DeityState {
  id: number;
  name: string;
  gloss: string;
  domain: DeityDomain;
  peopleId: number;
  bornTick: number;
  origin:
    | { kind: 'idol'; artifactId: number }
    | { kind: 'ancestor'; humanId: number }
    | { kind: 'prophecy'; humanId: number };
  /** offerings kept for the deity (C-RELIGION) */
  store: Array<{ item: string; qty: number }>;
}

export interface ProphecyState {
  id: number;
  claimantId: number;
  text: string;
  kind: 'rain_within' | 'drought_returns' | 'other' | 'rain_on';
  dueTick: number;
  deityId: number | 'creator' | null;
  resolved: boolean;
  fulfilled: boolean | null;
  /** those who heard the claim (C-RELIGION / C-CONTEST) */
  witnessIds: number[];
  claimTick: number;
  // ext: r2 C-CONTEST
  exactDay?: boolean;
  contesterId?: number | null;
  factId?: number | null;
  claimX?: number;
  claimY?: number;
  contesterDeityId?: number | null;
  contestAskedIds?: number[];
  followAskedIds?: number[];
}

// ext: r2 C-PERSECUTION
export interface PersecutionState extends Persecution {
  deityId: number | null;
  /** one mark per target, oldest first */
  marks: Array<{
    targetId: number;
    structureId: number;
    markedTick: number;
    burnTick: number;
    agents: number[];
    burned: boolean;
    defenseCheckedTick?: number;
    mobDueTick?: number | null;
    mobDone?: boolean;
  }>;
  lastMarkedDay?: number;
}

// ext: r2 C-EXODUS
export interface ExodusState {
  id: number;
  leaderId: number;
  sourcePeopleId: number;
  memberIds: number[];
  goatHerdIds: number[];
  /** ext: r2 P10.7: where the march began (for the map route) */
  fromX?: number;
  fromY?: number;
  toX: number;
  toY: number;
  waterFactId: number | null;
  direction: string | null;
  startedTick: number;
  arrivedTick: number | null;
  settlementId: number | null;
  peopleId: number | null;
}

export interface HiddenFactState {
  id: number;
  object: { kind: 'node' | 'structure' | 'artifact' | 'tile'; id?: number; x?: number; y?: number };
  kind: 'flaw' | 'buried' | 'interior' | 'future_weather' | 'water';
  text: string;
  revealBy: 'BREAK' | 'DIG' | 'INSPECT' | 'TIME';
  revealed: boolean;
  revealedTick: number | null;
  /** TIME facts come true on this day (C-REVELATION) */
  futureDay?: number;
}
