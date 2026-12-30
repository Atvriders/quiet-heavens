import { initializeWork } from './humans/work.js';
import type { Human } from './humans/model.js';
import {
  Rng,
  RNG_STREAMS,
  calendarAt,
  crossesMidnight,
  type HumanCreateInput,
  type HumanDetail,
  type HumanView,
  type MindRequest,
  type MindResult,
  type RngState,
  type SceneRows,
  type SimEvent,
  type StaticMap,
  type StatsView,
  type WeatherDay,
  type WeatherNow,
  type WorldConfig,
  type AgeState,
  type MurmurView,
  type CovenantRule,
  type AddressMode,
  type HiddenFact,
  type DynamicSnapshot,
  type StoryView,
  type PeopleView,
  BIOMES,
  type LandmarkKind,
} from '@qh/contracts';
import { emit } from './core/events.js';
import { encodeSnapshot, decodeSnapshot } from './core/snapshot.js';
import type { WorldState } from './core/state.js';
import { generateWorld, type GeneratedWorld } from './worldgen/generate.js';
import { weatherDay, ensureWeatherThrough, regenerateWeatherTable, WARMUP_START } from './weather/table.js';
import { weatherNow as computeWeatherNow, forecast as computeForecast, tileTempC } from './weather/now.js';
import { ecologyDaily, ecologyHourly } from './ecology/ecology.js';
import { animalsFor } from './ecology/animals.js';
import { buildStaticMap } from './views/staticMap.js';
import { pinsFor } from './views/pins.js';
import { buildHuman } from './humans/utility.js';
import { createHumanInputCheck, deitiesView, humanDetail, humanView, peoplesView, statsView } from './humans/views.js';
import { historyView } from './views/history.js';
import { humansDaily, humansHourly, humanTick } from './humans/tick.js';
import { prayersDaily, closePrayer } from './creator/prayers.js';
import { cropsDaily } from './farm/crops.js';
import { devotionDaily } from './religion/devotion.js';
import { prophecyDaily } from './religion/prophecy.js';
import { rolesDaily } from './roles/roles.js';
import { tensionDaily } from './groups/tension.js';
import { mobTick } from './mob/mob.js';
import { settlementsDaily, mergeDaily } from './groups/peoples.js';
import { covenantDaily } from './covenant/checker.js';
import { commandmentConflictDaily } from './covenant/conflicts.js';
import { territoryDaily } from './society/territory.js';
import { exchangeDaily } from './society/exchange.js';
import { labourDaily } from './society/labour.js';
import { cultureDaily } from './society/culture.js';
import { faithDaily } from './metrics/faith.js';
import { harvestMultiplier, type MiracleKind } from './creator/miracles.js';
import { WonderError, performWonder, wondersTick } from './creator/wonders.js';
import { actSummary, actsDaily, interventionTally, recordIntervention } from './creator/interventions.js';
import {
  heraldTick,
  heraldView,
  nextHeraldDeliveryTick,
  HERALD_IDEA_MAX_WORDS,
} from './creator/herald.js';
import {
  moveSign as moveSignCore,
  SignError,
  listMovableSigns,
  signsDaily,
  type SignTargetKind,
} from './creator/signs.js';
import { generateFacts } from './facts/generate.js';
import { timeFactsDaily } from './facts/reveal.js';
import { artifactDecayDaily, shipsDaily, structureView } from './build/basic.js';
import { pressureView } from './views/pressure.js';
import { floodHourly, floodView } from './flood/flood.js';
import { expireGreatWaterRequest, greatWaterHourly } from './flood/decide.js';
import { doorTick, expireDoorRequest } from './flood/door.js';
import { aboardHourly } from './flood/aboard.js';
import { waterStands } from './flood/level.js';
import { pruneHeardOfWater } from './flood/warned.js';
import { floodEstimate } from './flood/estimate.js';
import { recitationDawn } from './writing/copy.js';
import { checkClosedCanon } from './story/canon.js';
import { kingdomDaily } from './groups/kingdom.js';
import { sceneRows } from './scene.js';
import { SEASONS, TICKS_PER_DAY, WONDERS, type FloodEstimate, type FloodSize, type FloodView, type InterventionRow, type InterventionTally, type WonderRequest } from '@qh/contracts';
import { mindTick } from './mind/triggers.js';
import { applyMindOutput } from './mind/apply.js';
import { emptyMurmurState, whispersPlacedToday } from './murmur/state.js';
import { murmurDaily } from './murmur/wake.js';
import { recordPublicEvents } from './murmur/digest.js';
import { diaryDaily, recordMoments } from './talk/diary.js';
import { agesDaily, ageView, emptyAgeMeta, endAge } from './ages/ages.js';
import { chooseMessenger as chooseMessengerCore } from './ages/messenger.js';
import { persecutionDaily, persecutionHourly } from './religion/persecution.js';
import { exodusDaily, exodusTravelTick } from './groups/exodus.js';
import { murmurPressure } from './murmur/pressure.js';
import { expiredAt } from './mind/expire.js';
import { deliverCreatorMessage, type CreatorMessageInput } from './creator/deliver.js';
import { foretoldHourly } from './creator/foretold.js';
import { dealsHourly } from './talk/deals.js';
import { runEraYears } from './era/run.js';
import { seasonChronicleDaily } from './chronicle/season.js';
import { recordHistoryFromEvents } from './history/records.js';

export class SimError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'SimError';
  }
}

export interface SimInit {
  worldId: string;
  config: WorldConfig;
}

const BASE_COUNTERS = [
  'human', 'animal', 'node', 'structure', 'artifact', 'people', 'settlement', 'deity', 'story', 'rule', 'prayer',
  'thread', 'message', 'fact', 'coin', 'prophecy', 'mob', 'whisper', 'chronicle',
  // ext: r2 C-PERSECUTION
  'persecution',
  // ext: r2 C-EXODUS
  'exodus',
  // ext: r2 C-RELICS
  'relic',
];

function freshRngState(): Record<string, RngState> {
  const out: Record<string, RngState> = {};
  for (const stream of RNG_STREAMS) out[stream] = [0, 0, 0, 0];
  return out;
}

export class Sim {
  constructor(public state: WorldState) {}

  static create(init: SimInit): Sim {
    // ext: r3 C-INTERVENTIONS: configs from before round 3 have no worldNotPeople vow.
    const vows = {
      ...init.config.vows,
      worldNotPeople: init.config.vows.worldNotPeople ?? false,
    };
    // C-HAVEN: a haven config always carries its kinder rules.
    const config: WorldConfig =
      init.config.kind === 'haven'
        ? {
            ...init.config,
            murmur: { ...init.config.murmur, enabled: false },
            memoryDecay: false,
            vows: { ...vows, addressMode: 'anyone' },
          }
        : { ...init.config, vows };
    const generated: GeneratedWorld = generateWorld(config);
    const state: WorldState = {
      worldId: init.worldId,
      config,
      tick: 0,
      eventSeq: 0,
      interventions: 0,
      counters: Object.fromEntries(BASE_COUNTERS.map((k) => [k, 0])),
      rng: freshRngState(),
      weatherTable: [],
      generatedThroughDay: WARMUP_START - 1,
      map: generated.map,
      nodes: generated.nodes,
      herds: generated.herds,
      fires: [],
      pendingMindRequestIds: [],
      forcedRegime: null,
      weatherCursor: null,
      eraFraction: null,
      worldSeed: config.seed >>> 0,
      murmurAwakeTick: null,
      murmur: emptyMurmurState(),
      publicLog: [],
      age: emptyAgeMeta(),
      eraEvents: [],
      eraModel: null,
      chronicle: [],
      messengerId: null,
      humans: [],
      structures: [],
      people: [
        {
          id: 1,
          name: 'the First People',
          gloss: 'the first',
          hue: 24,
          foundedTick: 0,
          parentId: null,
          consonants: [],
          vowels: [],
          soundRules: [],
          lexicon: {},
        },
      ],
      settlements: [],
      tension: {},
      forcedTension: {},
      pendingSplit: null,
      mobs: [],
      pendingMob: null,
      households: [],
      regards: [],
      ties: [],
      stories: [],
      artifacts: [],
      deities: [],
      prophecies: [],
      offeringPenalties: [],
      persecutions: [],
      exoduses: [],
      signSeenLog: [],
      copyCheckLog: [],
      denouncements: [],
      kingdoms: [],
      hunts: [],
      exodusHarm: [],
      exodusDirectionLog: [],
      offeringLog: [],
      persecutionWitnesses: [],
      ageFirstFollowerId: null,
      preachingLog: [],
      followerLog: [],
      ancestorPrayers: [],
      habitRolls: {},
      rules: [],
      facts: [],
      nextPrayerId: 0,
      prayers: [],
      covenantTests: [],
      covenantDaily: {},
      faithLedger: [],
      faithDailyWorld: {},
      harvestBlessing: null,
      eventBuffer: [],
      householdLexicons: {},
      focus: { followedId: null, selectedId: null, openThreadIds: [] },
      mindRuntime: {
        maxFocal: 6,
        maxActive: 18,
        maxRequestsPerMinute: 60,
        createdPerMin: 0,
        projectedUsdPerHour: 0,
        pacingUsdPerHour: 0,
        speedIndex: 0,
        ecoMode: false,
      },
      mindRequests: [],
      newMindRequests: [],
      mindSeq: 0,
      lastBigSalienceTick: {},
      mindTagsDaily: {},
    };
    state.counters.people = 1;
    for (const stream of RNG_STREAMS) state.rng[stream] = generated.rngStates[stream]!;
    // sfc32 has a fixed point at all-zero state: every stream must start from the seed.
    for (const stream of RNG_STREAMS) {
      const cur = state.rng[stream]!;
      if (cur[0] === 0 && cur[1] === 0 && cur[2] === 0 && cur[3] === 0) {
        state.rng[stream] = Rng.fromSeed(state.worldSeed, stream).s;
      }
    }
    if (config.kind === 'haven') {
      // C-HAVEN: creation is closed, and there are never wolves.
      state.creationWindowClosed = true;
      state.herds = state.herds.filter((h) => h.kind !== 'wolf');
    }
    ensureWeatherThrough(state, 0);
    // C-REVELATION: the world is made with things hidden in it.
    generateFacts(state);
    return new Sim(state);
  }

  static restore(snapshot: Uint8Array): Sim {
    return new Sim(decodeSnapshot(snapshot));
  }

  snapshot(): Uint8Array {
    return encodeSnapshot(this.state);
  }

  get tick(): number {
    return this.state.tick;
  }

  private workInitialized = false;

  /** Advance the world; never awaits; returns the events in seq order. */
  step(ticks: number): SimEvent[] {
    if(!this.workInitialized && ticks>0){
      initializeWork(this.state);
      this.workInitialized=true;
    }
    const out: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) {
      const prev = this.state.tick;
      this.state.tick = prev + 1;
      const cal = calendarAt(this.state.tick);
      if (crossesMidnight(prev, this.state.tick)) {
        this.daily(cal.dayIndex);
      }
      // ext: r3 C-CANON: at dawn a settlement with an inscribed stele recites.
      if (this.state.tick % TICKS_PER_DAY === 0) {
        recitationDawn(this.state);
        checkClosedCanon(this.state);
      }
      if (this.state.tick % 6 === 0) {
        floodHourly(this.state);
        doorTick(this.state);
        aboardHourly(this.state); // also without a flood: it can be called off when the first are aboard
        greatWaterHourly(this.state);
        ecologyHourly(this.state);
        persecutionHourly(this.state);
        if (!waterStands(this.state)) exodusTravelTick(this.state);
      }

      // humans in ascending id (C-RULES 2)
      const humans = this.state.humans;
      for (let i = 0; i < humans.length; i++) {
        const h = humans[i]!;
        if (!h.alive) continue;
        humanTick(this.state, h);
      }
      wondersTick(this.state);
      heraldTick(this.state);
      if (this.state.tick % 6 === 0) {
        humansHourly(this.state);
        foretoldHourly(this.state);
        dealsHourly(this.state);
      }
      mobTick(this.state);
      mindTick(this.state);
      if (this.state.eventBuffer.length > 0) {
        const tickEvents = this.state.eventBuffer;
        this.state.eventBuffer = [];
        // P6.2: the public record the Murmur reads (never private thoughts).
        recordPublicEvents(this.state, tickEvents);
        // r7 C-DIARY: what the people in them remember, and the news of each people.
        recordMoments(this.state, tickEvents);
        // r5 C-HISTORY: keep structured evidence of significant events.
        recordHistoryFromEvents(this.state, tickEvents);
        for (let e = 0; e < tickEvents.length; e++) out.push(tickEvents[e]!);
      }
    }
    return out;
  }

  /**
   * Everything emitted here lands in `state.eventBuffer`, which step() drains
   * at the end of the tick; callers never need to collect the result.
   */
  private daily(dayIndex: number): void {
    pruneHeardOfWater(this.state);
    ensureWeatherThrough(this.state, dayIndex);
    const day = weatherDay(this.state, dayIndex);
    emit(this.state, 'day.started', { dayIndex });
    emit(this.state, 'weather.day', { day });
    ecologyDaily(this.state, day);
    const season = SEASONS[Math.floor((dayIndex % 120) / 30)] as 'spring' | 'summer' | 'autumn' | 'winter';
    humansDaily(this.state, season);
    shipsDaily(this.state);
    artifactDecayDaily(this.state);
    signsDaily(this.state);
    checkClosedCanon(this.state);
    cropsDaily(this.state, season);
    prayersDaily(this.state, dayIndex);
    covenantDaily(this.state, dayIndex);
    commandmentConflictDaily(this.state);
    faithDaily(this.state);
    actsDaily(this.state);
    timeFactsDaily(this.state, dayIndex);
    devotionDaily(this.state);
    prophecyDaily(this.state, dayIndex);
    persecutionDaily(this.state, dayIndex);
    if (!waterStands(this.state)) exodusDaily(this.state, dayIndex);
    rolesDaily(this.state, dayIndex);
    kingdomDaily(this.state, dayIndex);
    settlementsDaily(this.state, dayIndex);
    territoryDaily(this.state);
    exchangeDaily(this.state);
    labourDaily(this.state);
    cultureDaily(this.state);
    // ext: r6 C-FLOOD §5: nobody founds, joins or leaves for another village while the way there is under water
    if (!waterStands(this.state)) {
      tensionDaily(this.state, dayIndex);
      mergeDaily(this.state, dayIndex);
    }
    diaryDaily(this.state);
    murmurDaily(this.state, dayIndex);
    agesDaily(this.state, dayIndex);
    seasonChronicleDaily(this.state, dayIndex);
  }

  createHuman(input: HumanCreateInput): { humanId: number; events: SimEvent[] } {
    if (this.state.creationWindowClosed) throw new SimError('creation_window_closed');
    const reason = createHumanInputCheck(input);
    if (reason) throw new SimError(reason);
    if (!this.validTile(input.x, input.y)) throw new SimError('invalid_tile');
    const human = buildHuman(this.state, {
      name: input.name,
      sex: input.sex,
      traits: input.traits,
      surprise: input.surprise,
      ageYears: input.ageYears,
      x: input.x,
      y: input.y,
    });
    if (human.householdId === null) {
      let household = this.state.households.find((hh) => hh.peopleId === human.peopleId && hh.createdTick === 0);
      if (!household) {
        household = {
          id: this.state.households.length + 1,
          peopleId: human.peopleId,
          memberIds: [],
          homeStructureId: null,
          createdTick: 0,
        };
        this.state.households.push(household);
      }
      household.memberIds.push(human.id);
      human.householdId = household.id;
    }
    this.state.humans.push(human);
    emit(this.state, 'human.created', { humanId: human.id });
    const events = this.state.eventBuffer.splice(0);
    return { humanId: human.id, events };
  }

  private validTile(x: number, y: number): boolean {
    const size = this.state.map!.size;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= size || y >= size) return false;
    const biome = this.state.map!.biome[y * size + x]!;
    const name = BIOMES[biome];
    return !['ocean', 'shallows', 'lake', 'river'].includes(name ?? '');
  }

  /** Test-only: the world's creation window closes once a human is born. */
  markCreationWindowClosed(): void {
    this.state.creationWindowClosed = true;
  }

  /**
   * Minimal P3 version: the message reaches every living recipient, marks the
   * voice heard, and creates one REPLY job per recipient (the full Creator
   * surface — threads, facts, commandments — arrives in P4).
   */
  deliverCreatorMessage(m: CreatorMessageInput): SimEvent[] {
    const before = this.state.eventBuffer.length;
    deliverCreatorMessage(this.state, m);
    const events = this.state.eventBuffer.splice(before);
    recordHistoryFromEvents(this.state, events);
    return events;
  }

  /** The server closes a prayer: dismissed by the Creator or answered. */
  resolvePrayer(prayerId: number, status: 'answered' | 'dismissed'): SimEvent[] {
    const before = this.state.eventBuffer.length;
    const prayer = this.state.prayers.find((p) => p.id === prayerId);
    if (prayer) closePrayer(this.state, prayer, status);
    const events = this.state.eventBuffer.splice(before);
    recordHistoryFromEvents(this.state, events);
    return events;
  }

  /** C-COVENANT: a compiled commandment becomes rules this world lives by. */
  applyCovenant(rules: CovenantRule[]): SimEvent[] {
    const ruleIds: number[] = [];
    for (const rule of rules) {
      const id = ++this.state.counters.rule!;
      ruleIds.push(id);
      this.state.rules.push({ ...rule, id });
    }
    emit(this.state, 'covenant.compiled', { messageId: 0, ruleIds });
    return this.state.eventBuffer.splice(0);
  }

  /** C-MIRACLES: refuse when the vow forbids wonders, or people (C-INTERVENTIONS). */
  performMiracle(kind: MiracleKind, targetId: number | null): SimEvent[] {
    return this.performWonder({ kind, targetId });
  }

  /** ext: r6 C-WONDERS §1: the one door for everything the Creator does to the world. */
  performWonder(req: WonderRequest): SimEvent[] {
    const { vows } = this.state.config;
    if (vows.noWonders) throw new SimError('vow_no_wonders');
    if (vows.worldNotPeople && WONDERS[req.kind]?.onPeople) throw new SimError('vow_world_not_people');
    try {
      performWonder(this.state, req);
    } catch (err) {
      if (err instanceof WonderError) throw new SimError(err.code);
      throw err;
    }
    const events = this.state.eventBuffer.splice(0);
    recordHistoryFromEvents(this.state, events);
    return events;
  }

  /** ext: r3 C-SIGNS: move an object with a history to a land/shallows tile. */
  moveSign(objectId: number, x: number, y: number, kind?: SignTargetKind): SimEvent[] {
    try {
      moveSignCore(this.state, objectId, x, y, kind);
    } catch (err) {
      if (err instanceof SignError) throw new SimError(err.code);
      throw err;
    }
    return this.state.eventBuffer.splice(0);
  }

  /** ext: r3 C-HERALD: make the one Herald, only where wonders are allowed. */
  createHerald(): SimEvent[] {
    if (this.state.config.vows.noWonders) throw new SimError('vow_no_wonders');
    if (this.state.herald) throw new SimError('herald_exists');
    this.state.herald = { createdTick: this.state.tick };
    this.state.murmur.heraldNews = true;
    emit(this.state, 'herald.created', {});
    recordIntervention(this.state, 'herald', 0);
    return this.state.eventBuffer.splice(0);
  }

  /** ext: r3 C-HERALD: one idea per night, delivered at 22:00. */
  giveHeraldIdea(targetId: number, text: string): SimEvent[] {
    if (this.state.config.vows.noWonders) throw new SimError('vow_no_wonders');
    if (!this.state.herald) throw new SimError('herald_not_created');
    if (this.state.herald.pendingIdea) throw new SimError('herald_idea_pending');
    const target = this.state.humans.find((h) => h.id === targetId && h.alive);
    if (!target) throw new SimError('herald_bad_target');
    if (typeof text !== 'string') throw new SimError('herald_bad_idea');
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) throw new SimError('herald_bad_idea');
    if (words.length > HERALD_IDEA_MAX_WORDS) throw new SimError('herald_idea_too_long');
    this.state.herald.pendingIdea = {
      targetId,
      text,
      deliverTick: nextHeraldDeliveryTick(this.state.tick),
    };
    return [];
  }

  /** ext: r3 C-INTERVENTIONS: switching a changeable vow is logged. */
  setVow(vow: 'noWonders' | 'worldNotPeople', value: boolean): SimEvent[] {
    const from = this.state.config.vows[vow];
    if (from === value) return [];
    this.state.config.vows[vow] = value;
    emit(this.state, 'vow.changed', { vow, from: String(from), to: String(value) });
    return this.state.eventBuffer.splice(0);
  }

  setAddressMode(mode: AddressMode): SimEvent[] {
    const from = this.state.config.vows.addressMode;
    if (from === mode) return [];
    this.state.config.vows.addressMode = mode;
    // C-MESSENGER: switching back to anyone ends the age (logged as a vow change).
    if (from === 'messenger' && mode === 'anyone') endAge(this.state, 'mode');
    emit(this.state, 'vow.changed', { vow: 'addressMode', from, to: mode });
    return this.state.eventBuffer.splice(0);
  }

  chooseMessenger(humanId: number): SimEvent[] {
    const result = chooseMessengerCore(this.state, humanId);
    if (result !== 'ok') throw new SimError(result);
    return this.state.eventBuffer.splice(0);
  }

  /** Public for tests: the yield a person's fields give right now. */
  harvestMultiplierFor(h: Human): number {
    return harvestMultiplier(this.state, h);
  }

  /** Feeds C-LOD: the followed person, the selection and open Creator threads. */
  setFocus(followedId: number | null, selectedId: number | null, openThreadHumanIds: number[]): void {
    this.state.focus = {
      followedId: followedId ?? null,
      selectedId: selectedId ?? null,
      openThreadIds: [...openThreadHumanIds],
    };
  }

  /** What the server feeds the pacing multiplier and FOCAL caps (C-LOD). */
  setMindRuntime(rt: Partial<WorldState['mindRuntime']>): void {
    this.state.mindRuntime = { ...this.state.mindRuntime, ...rt };
  }

  /** Requests created since the last drain (C-SIM). */
  drainMindRequests(): MindRequest[] {
    return this.state.newMindRequests.splice(0);
  }

  /** Apply a validated result; expired or unknown ones are dropped (C-LOD). */
  applyMindResult(r: MindResult): SimEvent[] {
    return applyMindOutput(this.state, r);
  }

  /** Drop requests past their expiry; the server logs them, the template applies. */
  expireMindRequests(): MindRequest[] {
    const expired: MindRequest[] = [];
    this.state.mindRequests = this.state.mindRequests.filter((req) => {
      if (!expiredAt(req, this.state)) return true;
      expireGreatWaterRequest(this.state, req);
      expireDoorRequest(this.state, req);
      expired.push(req);
      emit(this.state, 'mind.expired', { requestId: req.id, kind: req.kind });
      return false;
    });
    return expired;
  }

  runEra(years: number, onProgress?: (fraction: number) => void): { events: SimEvent[]; mindRequests: MindRequest[] } {
    if (!Number.isInteger(years) || years < 1 || years > 1000) throw new SimError('invalid_input');
    if (this.state.eraFraction !== null) throw new SimError('era_running');
    return runEraYears(this.state, years, onProgress);
  }

  /** Rebuild the weather table from scratch (used by tests and miracles). */
  resetWeather(): void {
    regenerateWeatherTable(this.state);
  }

  readonly views = {
    staticMap: (): StaticMap => buildStaticMap(this.state),
    humans: (): HumanView[] => this.state.humans.filter((h) => h.alive).map((h) => humanView(this.state, h, this.state.tick)),
    human: (id: number): HumanDetail => {
      const h = this.state.humans.find((o) => o.id === id);
      if (!h) throw new SimError('not_found');
      return humanDetail(this.state, h);
    },
    deities: (): import('@qh/contracts').DeityView[] => deitiesView(this.state),
    history: (): import('@qh/contracts').HistoricalEventView[] => historyView(this.state),
    peoples: (): PeopleView[] => peoplesView(this.state),
    stats: (): StatsView => statsView(this.state),
    weatherNow: (): WeatherNow => computeWeatherNow(this.state),
    forecast: (days: number): WeatherDay[] => computeForecast(this.state, days),
    pins: (): import('@qh/contracts').PinView[] => pinsFor(this.state),
    signs: (): import('@qh/contracts').SignObjectView[] => listMovableSigns(this.state),
    herald: (): import('@qh/contracts').HeraldView => heraldView(this.state),
    hunts: (): import('@qh/contracts').HuntView[] =>
      (this.state.hunts ?? []).map((h) => ({
        id: h.id,
        kingdomPeopleId: h.kingdomPeopleId,
        kingId: h.kingId,
        kingName: this.state.humans.find((o) => o.id === h.kingId)?.name ?? null,
        targetId: h.targetId,
        targetName: this.state.humans.find((o) => o.id === h.targetId)?.name ?? null,
        startedTick: h.startedTick,
        endedTick: h.endedTick,
        active: h.active,
        reason: h.reason ?? null,
        searcherCount: h.searcherIds.length,
      })),
    mobs: (): import('@qh/contracts').MobView[] =>
      this.state.mobs.map((m) => ({
        id: m.id,
        inciterId: m.inciterId,
        targetId: m.targetId,
        memberIds: [...m.memberIds],
        formedTick: m.formedTick,
        active: m.active,
      })),
    stories: (): StoryView[] =>
      this.state.stories.map((s) => ({
        id: s.id,
        originKind: s.originKind,
        originalText: s.originalText,
        originTick: s.originTick,
        versions: s.versions.map((v) => ({ ...v })),
      })),
    covenant: (): CovenantRule[] => [],
    age: (): AgeState => ageView(this.state),
    murmur: (): MurmurView => ({
      awake: this.state.murmurAwakeTick !== null,
      name: this.state.config.murmur.name,
      whispersToday: whispersPlacedToday(this.state),
      pressure: Math.round(murmurPressure(this.state) * 10) / 10,
      recent: this.state.murmur.whispers.slice(-12).map((w) => ({
        tick: w.placedTick,
        targetId: w.targetId,
        targetName: w.targetName,
        text: w.text,
        perceived: w.perceived,
        dissolved: w.dissolved,
        faithBefore: Math.round(w.faithBefore * 10) / 10,
        faithAfter10d: w.faithAfter10d === null ? null : Math.round(w.faithAfter10d * 10) / 10,
      })),
    }),
    hiddenFacts: (_o: HiddenFact['object']): HiddenFact[] => [],
    dynamicSnapshot: (): DynamicSnapshot => ({
      humans: this.views.humans(),
      animals: animalsFor(this.state),
      structures: this.state.structures.map((s) => structureView(s, this.state)),
      weather: computeWeatherNow(this.state),
      age: this.views.age(),
      murmur: this.views.murmur(),
      pressure: pressureView(this.state),
      flood: floodView(this.state),
      silt: this.state.silt && this.state.tick < this.state.silt.untilTick ? { ...this.state.silt } : null,
      lights: [...(this.state.lights ?? [])],
    }),
    actSummary: (a: Parameters<typeof actSummary>[1]): string => actSummary(this.state, a),
    // ext: r6 C-FLOOD
    flood: (): FloodView | null => floodView(this.state),
    floodEstimate: (size: FloodSize): FloodEstimate => floodEstimate(this.state, size),
    // ext: r6 C-COUNTER §3: the counter and the newest acts; the server adds the Ledger's numbers and the acts before them
    interventions: (): { tally: InterventionTally; acts: Array<Omit<InterventionRow, 'seq'>> } => ({
      tally: interventionTally(this.state),
      acts: [...(this.state.acts ?? [])].reverse().map((a) => ({
        tick: a.tick,
        act: a.act,
        summary: actSummary(this.state, a),
        target: ((h) => (h ? { id: h.id, name: h.name, alive: h.alive } : null))(this.state.humans.find((h) => h.id === a.targetId)),
        place: a.x === null ? null : { x: a.x, y: a.y! },
        witnesses: a.witnesses,
        prayersAnswered: a.prayersAnswered,
        promisesKept: a.promisesKept,
        faithBefore: a.faithBefore,
        faithAfter10d: a.faithAfter10d,
      })),
    }),
    // ext: r4 C-VIEW-R4
    scene: (): SceneRows => sceneRows(this.state),
  };
}

export function tileTemperature(sim: Sim, x: number, y: number): number {
  return tileTempC(sim.state, x, y, sim.state.tick);
}

export function biomeName(index: number): string {
  return BIOMES[index] ?? 'ocean';
}

export type { LandmarkKind };
