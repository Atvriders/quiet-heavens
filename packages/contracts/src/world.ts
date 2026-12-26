import type { ActionKind } from './actions.js';
import type { DeathCause, Lod, Role } from './human.js';
import type { Discovery } from './culture.js';
import type { Season } from './time.js';
import type { SigilSpec } from './sigil.js';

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
export interface Vows {
  noWonders: boolean;
  addressMode: AddressMode;
  /** ext: r3 C-INTERVENTIONS — the world, not people vow (default off). */
  worldNotPeople: boolean;
}
export type KinshipRule = 'founders_exception' | 'strict';
export type CreationWindow = 'until_first_birth' | 'year_1' | 'always';

// ext: r2 C-HAVEN — a link from a parent world's dead people to their haven world.
export interface HavenLink {
  havenWorldId: string;
  parentWorldId: string;
  humanIds: number[];
  grantedTick: number;
}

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
  // ext: r2 C-HAVEN
  kind?: 'world' | 'haven';
  parentWorldId?: string;
  /** ext: r2 C-HAVEN — the link stored on a haven world's config for duplicates/inspector. */
  havenLink?: HavenLink;
}
export const DEFAULT_WORLD_CONFIG: Omit<WorldConfig, 'seed'> = {
  name: 'Untitled world', size: 'M', vows: { noWonders: true, addressMode: 'anyone', worldNotPeople: false },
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
  /** ext: r6 C-SUMMIT — the highest tile people can stand on and walk to from the meadow */
  summit?: [number, number];
  stars: StarView[];
  /** float tile coords of the riverbed sigil stones */
  riverbedSigil: Array<[number, number]>;
}

// C-SIGIL is defined in ./sigil.ts; re-exported here for the world contract reader.
export type { SigilSpec };

// ---- C-WEATHER ----
export type Sky = 'clear' | 'cloudy' | 'overcast' | 'fog' | 'rain' | 'storm' | 'snow';
export type Wind = 'N' | 'E' | 'S' | 'W';
export type Regime = 'normal' | 'wet' | 'dry' | 'drought';
export interface WeatherDay {
  dayIndex: number; regime: Regime; sky: Sky; precipMm: number; tMinC: number; tMaxC: number;
  wind: Wind; windStrength: 0 | 1 | 2 | 3;
  /** days until the next rain front starts (0 = today), null if none within 7 days */
  frontInDays: number | null;
  riverLevel: number; // 0..1, end of day
  override?: 'miracle_rain' | 'miracle_calm' | 'miracle_storm' | 'miracle_dry';
}
export interface WeatherNow { day: WeatherDay; tempC: number; isNight: boolean; lightning: boolean;
  /** ext: r6 C-WONDERS — the sun is hidden in the middle of the day: the stars and the sign can be seen */
  dark?: boolean;
  /** ext: r6 C-WONDERS — a rainbow stands over the island */
  rainbow?: boolean }

// ---- C-MEMORY ----
export const MEMORY_KINDS = ['observation', 'conversation', 'thought', 'reflection', 'revelation', 'intrusive', 'story', 'dream', 'plan', 'summary'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];
export interface MemoryItem {
  id: number; humanId: number; tick: number; kind: MemoryKind; text: string; // ≤ 280 chars
  importance: number; // 1..10
  people: number[]; tags: string[]; core: boolean;
}

// ---- C-REVELATION ----
export interface HiddenFact { id: number; object: { kind: 'node' | 'structure' | 'artifact' | 'tile'; id?: number; x?: number; y?: number };
  kind: 'flaw' | 'buried' | 'interior' | 'future_weather' | 'water'; text: string; revealBy: 'BREAK' | 'DIG' | 'INSPECT' | 'TIME';
  revealed: boolean; revealedTick: number | null }

// ---- C-MESSENGER (ages) ----
export interface AgeState { index: number; messengerId: number | null; startTick: number; endTick: number | null }

// Re-export names used by the events union so a single import surface exists.
export type { ActionKind, DeathCause, Lod, Role, Discovery, Season };
