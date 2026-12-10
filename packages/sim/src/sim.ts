import {
  RNG_STREAMS,
  calendarAt,
  crossesMidnight,
  type Calendar,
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
  'thread', 'message', 'fact',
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
    };
    for (const stream of RNG_STREAMS) state.rng[stream] = generated.rngStates[stream]!;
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
        out.push(...this.daily(cal.dayIndex));
      }
      if (this.state.tick % 6 === 0) {
        ecologyHourly(this.state);
      }
    }
    return out;
  }

  private daily(dayIndex: number): SimEvent[] {
    const out: SimEvent[] = [];
    ensureWeatherThrough(this.state, dayIndex);
    const day = weatherDay(this.state, dayIndex);
    out.push(emit(this.state, 'day.started', { dayIndex }));
    out.push(emit(this.state, 'weather.day', { day }));
    ecologyDaily(this.state, day);
    return out;
  }

  createHuman(_input: HumanCreateInput): { humanId: number; events: SimEvent[] } {
    throw new SimError('not_implemented');
  }

  deliverCreatorMessage(_m: {
    threadId: number;
    messageId: number;
    toIds: number[];
    text: string;
    kind: 'speech' | 'commandment';
    factId: number | null;
  }): SimEvent[] {
    throw new SimError('not_implemented');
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

  setFocus(_followedId: number | null, _selectedId: number | null, _openThreadHumanIds: number[]): void {
    /* wired in P3 */
  }

  drainMindRequests(): MindRequest[] {
    return [];
  }

  applyMindResult(_r: MindResult): SimEvent[] {
    return [];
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
    humans: (): HumanView[] => [],
    human: (_id: number): HumanDetail => {
      throw new SimError('not_implemented');
    },
    peoples: (): PeopleView[] => [],
    stats: (): StatsView => {
      const cal: Calendar = calendarAt(this.state.tick);
      return {
        tick: this.state.tick,
        calendar: cal,
        faith: 0,
        awareness: 0,
        population: 0,
        followers: null,
        murmurPressure: null,
        peoples: 0,
      };
    },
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
      humans: [],
      animals: animalsFor(this.state),
      structures: [],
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
