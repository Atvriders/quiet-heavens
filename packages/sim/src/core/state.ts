import type { RngState, StarView, WeatherDay, WorldConfig } from '@qh/contracts';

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
  worldSeed: number;
  murmurAwakeTick: number | null;
}

export type EngineState = WorldState;

/** Type-only re-exports keep state.ts free of runtime imports. */
export type { RngState, WeatherDay, WorldConfig, StarView };
