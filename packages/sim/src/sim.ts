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
import { buildHuman } from './humans/utility.js';
import { createHumanInputCheck, humanDetail, humanView, peoplesView, statsView } from './humans/views.js';
import { humansDaily, humansHourly, humanTick } from './humans/tick.js';
import { structureView } from './build/basic.js';
import { SEASONS } from '@qh/contracts';
import { mindTick } from './mind/triggers.js';
import { applyMindOutput } from './mind/apply.js';
import { expiredAt } from './mind/expire.js';
import { createMindRequest } from './mind/triggers.js';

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
  'thread', 'message', 'fact', 'coin',
];

function freshRngState(): Record<string, RngState> {
  const out: Record<string, RngState> = {};
  for (const stream of RNG_STREAMS) out[stream] = [0, 0, 0, 0];
  return out;
}

export class Sim {
  constructor(public state: WorldState) {}

  static create(init: SimInit): Sim {
    const generated: GeneratedWorld = generateWorld(init.config);
    const state: WorldState = {
      worldId: init.worldId,
      config: init.config,
      tick: 0,
      eventSeq: 0,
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
      worldSeed: init.config.seed >>> 0,
      murmurAwakeTick: null,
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
      households: [],
      regards: [],
      ties: [],
      stories: [],
      rules: [],
      facts: [],
      nextPrayerId: 0,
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
    ensureWeatherThrough(state, 0);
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

  /** Advance the world; never awaits; returns the events in seq order. */
  step(ticks: number): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) {
      const prev = this.state.tick;
      this.state.tick = prev + 1;
      const cal = calendarAt(this.state.tick);
      if (crossesMidnight(prev, this.state.tick)) {
        this.daily(cal.dayIndex);
      }
      if (this.state.tick % 6 === 0) {
        ecologyHourly(this.state);
      }
      // humans in ascending id (C-RULES 2)
      const humans = this.state.humans;
      for (let i = 0; i < humans.length; i++) {
        const h = humans[i]!;
        if (!h.alive) continue;
        humanTick(this.state, h);
      }
      if (this.state.tick % 6 === 0) humansHourly(this.state);
      mindTick(this.state);
      if (this.state.eventBuffer.length > 0) out.push(...this.state.eventBuffer.splice(0));
    }
    return out;
  }

  /**
   * Everything emitted here lands in `state.eventBuffer`, which step() drains
   * at the end of the tick; callers never need to collect the result.
   */
  private daily(dayIndex: number): void {
    ensureWeatherThrough(this.state, dayIndex);
    const day = weatherDay(this.state, dayIndex);
    emit(this.state, 'day.started', { dayIndex });
    emit(this.state, 'weather.day', { day });
    ecologyDaily(this.state, day);
    const season = SEASONS[Math.floor((dayIndex % 120) / 30)] as 'spring' | 'summer' | 'autumn' | 'winter';
    humansDaily(this.state, season);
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
  deliverCreatorMessage(m: {
    threadId: number;
    messageId: number;
    toIds: number[];
    text: string;
    kind: 'speech' | 'commandment';
    factId: number | null;
  }): SimEvent[] {
    emit(this.state, 'creator.message', {
      threadId: m.threadId,
      messageId: m.messageId,
      toIds: [...m.toIds],
      text: m.text,
      kind: m.kind,
      factId: m.factId,
    });
    const recipients = m.toIds
      .map((id) => this.state.humans.find((h) => h.id === id && h.alive))
      .filter((h): h is NonNullable<typeof h> => h !== undefined);
    for (const h of recipients) {
      h.belief.heardVoice = true;
      h.belief.firstHeardTick ??= this.state.tick;
      const otherNames = recipients.filter((o) => o.id !== h.id).map((o) => o.name);
      createMindRequest(
        this.state,
        'REPLY',
        [h],
        {
          creatorMessage: m.text,
          threadId: m.threadId,
          messageId: m.messageId,
          otherNames,
          priorContacts: [],
          verification: null,
        },
        { priority: 0 },
      );
    }
    return this.state.eventBuffer.splice(0);
  }

  applyCovenant(_rules: CovenantRule[]): SimEvent[] {
    throw new SimError('not_implemented');
  }

  performMiracle(_kind: 'rain' | 'calm' | 'heal' | 'bless_harvest', _targetId: number | null): SimEvent[] {
    throw new SimError('not_implemented');
  }

  setAddressMode(_mode: AddressMode): SimEvent[] {
    throw new SimError('not_implemented');
  }

  chooseMessenger(_humanId: number): SimEvent[] {
    throw new SimError('not_allowed');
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
      expired.push(req);
      emit(this.state, 'mind.expired', { requestId: req.id, kind: req.kind });
      return false;
    });
    return expired;
  }

  runEra(_years: number, _onProgress?: (fraction: number) => void): { events: SimEvent[]; mindRequests: MindRequest[] } {
    throw new SimError('not_implemented');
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
    peoples: (): PeopleView[] => peoplesView(this.state),
    stats: (): StatsView => statsView(this.state),
    weatherNow: (): WeatherNow => computeWeatherNow(this.state),
    forecast: (days: number): WeatherDay[] => computeForecast(this.state, days),
    stories: (): StoryView[] => [],
    covenant: (): CovenantRule[] => [],
    age: (): AgeState => ({ index: 0, messengerId: null, startTick: 0, endTick: null }),
    murmur: (): MurmurView => ({
      awake: this.state.murmurAwakeTick !== null,
      name: this.state.config.murmur.name,
      whispersToday: 0,
      pressure: 0,
      recent: [],
    }),
    hiddenFacts: (_o: HiddenFact['object']): HiddenFact[] => [],
    dynamicSnapshot: (): DynamicSnapshot => ({
      humans: this.views.humans(),
      animals: animalsFor(this.state),
      structures: this.state.structures.map(structureView),
      weather: computeWeatherNow(this.state),
      age: { index: 0, messengerId: null, startTick: 0, endTick: null },
      murmur: {
        awake: this.state.murmurAwakeTick !== null,
        name: this.state.config.murmur.name,
        whispersToday: 0,
        pressure: 0,
        recent: [],
      },
    }),
  };
}

export function tileTemperature(sim: Sim, x: number, y: number): number {
  return tileTempC(sim.state, x, y, sim.state.tick);
}

export function biomeName(index: number): string {
  return BIOMES[index] ?? 'ocean';
}

export type { LandmarkKind };
