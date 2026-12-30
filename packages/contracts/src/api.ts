import type { ActionKind } from './actions.js';
import type { HumanDetail, HumanView } from './human.js';
import type { Calendar, Season, SpeedIndex } from './time.js';
import type { WorldSize, WeatherNow, StaticMap, AgeState } from './world.js';
import type { ProviderId, PresetId, Settings } from './settings.js';
import type { PauseNews } from './news.js';
import type { Tier } from './mind.js';
import type { FloodView, RefugeView, SiltView } from './wonders.js';

/** ext: r5 C-RELIABILITY — a paused world's diagnostic record when its simulation or storage failed. */
export interface WorldFaultView {
  code: string;
  message: string;
  tick: number;
  at: string;
  count: number;
  /** bounded stack trace for local diagnosis; never required by the UI */
  stack?: string;
}

/** ext: r5 C-RELIABILITY — snapshot/event diagnostics for one world. */
export interface SnapshotDiagnosticsView {
  worldId: string;
  tick: number;
  speed: SpeedIndex;
  eraRunning: boolean;
  fault: WorldFaultView | null;
  snapshotTick: number | null;
  snapshotSchema: number | null;
  snapshotBytes: number | null;
  snapshotCreatedAt: string | null;
  snapshotValid: boolean;
  snapshotIssues: string[];
  snapshots: number;
  events: number;
}

export interface WorldSummary {
  id: string; name: string; seed: number; size: WorldSize; createdAt: string;
  tick: number; year: number; season: Season; dayOfSeason: number; speed: SpeedIndex; running: boolean;
  population: number; eraRunning: boolean; murmurAwake: boolean;
  /** ext: r2 C-HAVEN — worlds default to 'world'; a haven is marked 'haven' */
  kind?: 'world' | 'haven';
  parentWorldId?: string;
  /** C-MIRACLES: the client shows the vow that forbids wonders */
  vows: {
    noWonders: boolean;
    addressMode: 'anyone' | 'messenger';
    /** ext: r3 C-INTERVENTIONS */
    worldNotPeople: boolean;
  };
  /** ext: r3 C-INTERVENTIONS — the world view counter (also in StatsView) */
  interventions: number;
  /** ext: r4 C-AUTOPAUSE — why the world paused itself; null when it is running or the player paused it */
  pausedBy: PauseNews | null;
  /** ext: r5 C-RELIABILITY — present when this world faulted and was isolated/paused */
  fault?: WorldFaultView | null;
}
export interface ThreadView {
  id: number; kind: 'humans' | 'murmur'; participants: Array<{ id: number; name: string; alive: boolean }>;
  lastMessageTick: number | null; pending: number; // messages awaiting replies
  /** ext: r5 C-CONVERSATION — group threads are separate rows from private ones; Murmur has its own kind */
  conversation?: 'private' | 'group' | 'murmur';
  /** ext: r7 C-TALK-PAGE — the newest message that is not the player's, so that the page can say who has spoken since */
  lastReply?: { id: number; tick: number; humanId: number | null; text: string } | null;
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
/** ext: r3 C-HERALD — the Herald, its waiting idea and the last delivery. */
export interface HeraldView {
  created: boolean;
  createdTick: number | null;
  pending: { targetId: number; text: string; deliverTick: number } | null;
  last: { targetId: number; text: string; deliverTick: number; perceived: boolean } | null;
}
/** ext: r3 C-SIGNS — an object with a history that the Creator may move. */
export interface SignObjectView {
  kind: 'artifact' | 'node';
  id: number;
  x: number;
  y: number;
  label: string;
  facts: string[];
}
/** ext: r3 C-KINGDOM — a hunt for a fugitive messenger, as shown on the messenger panel. */
export interface HuntView {
  id: number;
  kingdomPeopleId: number;
  kingId: number;
  kingName: string | null;
  targetId: number;
  targetName: string | null;
  startedTick: number;
  endedTick: number | null;
  active: boolean;
  reason: 'found' | 'timeout' | 'king_dead' | null;
  searcherCount: number;
}
/** P7.3: one history entry (live season or era chunk). */
export interface ChronicleEntry {
  id: number; tickFrom: number; tickTo: number; scope: 'world' | 'people'; peopleId: number | null;
  fromYear: number; toYear: number; title: string; text: string; source: 'llm' | 'template';
}
export interface AnimalView { id: number; kind: 'deer' | 'goat' | 'wolf'; x: number; y: number; herdId: number;
  state: 'graze' | 'walk' | 'flee' | 'drink' | 'sleep' | 'hunt';
  /** ext: r5 C-HERDING — head count and ownership when a herd has been domesticated at a pen */
  size?: number; ownerId?: number | null; peopleId?: number | null; penId?: number | null; domesticated?: boolean }
/** ext: r5 C-CONSTRUCTION — one material line for a construction site. */
export interface StructureMaterialView { item: string; qty: number }
/** ext: r5 C-FARMING — the growing stage of a field, derived from real field data. */
export interface CropStageView {
  stage: 'bare' | 'planted' | 'growing' | 'ripe';
  plantedDay: number | null;
  readyDay: number | null;
  tended: number;
  /** 0..100; ripe at 100 */
  growth: number;
}
/** ext: r5 C-HERDING — the domesticated herd and daily yield state of a pen. */
export interface PenHerdView {
  herdId: number | null;
  headCount: number;
  herdedDay: number | null;
  yieldDay: number | null;
  cycles: number;
}
export interface StructureView { id: number; kind: string; x: number; y: number; condition: number; progress: number;
  name: string | null; ownerId: number | null;
  /** ext: r5 C-CONSTRUCTION — who worked the site, when it was finished and when a fire was last lit */
  builderId?: number | null; builtTick?: number | null; litUntilTick?: number | null;
  /** ext: r3 C-STRUCTURES — a ship floats once water reaches its tile */
  floating?: boolean; capacity?: number;
  /** ext: r5 C-CONSTRUCTION — site/building/built/damaged and material accounting */
  stage?: 'site' | 'building' | 'built' | 'damaged';
  required?: StructureMaterialView[];
  delivered?: StructureMaterialView[];
  missing?: StructureMaterialView[];
  workDone?: number;
  workTotal?: number;
  /** ext: r5 C-FOOD — goods kept in a granary, pile, temple or shrine */
  storage?: StructureMaterialView[];
  /** ext: r5 C-FARMING — present for fields */
  crop?: CropStageView;
  /** ext: r5 C-HERDING — present for pens */
  herd?: PenHerdView;
  /** ext: r6 C-REFUGE — a ship built for the great water, from its first plank on */
  great?: boolean;
  /** ext: r6 C-REFUGE — present for finished great ships and high houses */
  refuge?: RefugeView;
  /** ext: r7 C-WORKS — it is built because the voice asked for it: whoever agreed to that (`builderId` is whoever worked on it last) */
  forVoice?: number }
/** ext: r2 P10.7 — the world-pressure overlays (marked doors, burned structures, exodus routes). */
export interface MarkedDoorView { persecutionId: number; structureId: number; targetId: number; x: number; y: number;
  markedTick: number; burnTick: number }
export interface BurnedStructureView { structureId: number; kind: string; x: number; y: number;
  targetId: number | null; tick: number;
  /** ext: r6 C-FLOOD §10 — missing means fire, as in older worlds */
  by?: 'water' | 'quake' }
export interface ExodusRouteView { id: number; leaderId: number; memberIds: number[]; fromX: number; fromY: number;
  toX: number; toY: number; arrived: boolean;
  /** ext: r5 C-SOCIETY — a travelling group's people, leader, animals and dates when known */
  leaderName?: string | null; sourcePeopleId?: number | null; goatHerdIds?: number[];
  startedTick?: number | null; arrivedTick?: number | null }
export interface PressureView { markedDoors: MarkedDoorView[]; burnedStructures: BurnedStructureView[];
  exoduses: ExodusRouteView[] }
/** ext: r6 C-WONDERS — a light that stands over a tile at night (kind `guiding_light`). */
export interface LightView { x: number; y: number; untilTick: number }
export interface DynamicSnapshot { humans: HumanView[]; animals: AnimalView[]; structures: StructureView[];
  weather: WeatherNow; age: AgeState; murmur: MurmurView; pressure: PressureView;
  /** ext: r6 C-FLOOD — null or missing when there is no great water */
  flood?: FloodView | null;
  /** ext: r6 C-FLOOD — where the water stood, for 60 days after it; else null or missing */
  silt?: SiltView | null;
  /** ext: r6 C-WONDERS */
  lights?: LightView[] }
export interface ProviderKeyView { hasKey: boolean; keyLast4: string | null }
export type SettingsView = Settings & { keys: Record<Exclude<ProviderId, 'eco'>, ProviderKeyView> };
export type SettingsInput = {
  ai?: Partial<Omit<Settings['ai'], 'budget' | 'prices'>> & { budget?: Partial<Settings['ai']['budget']>;
    prices?: Settings['ai']['prices']; key?: { provider: Exclude<ProviderId, 'eco'>; apiKey: string } };
  network?: Partial<Settings['network']>;
  ui?: Partial<Omit<Settings['ui'], 'autoPause'>> & { autoPause?: Partial<Settings['ui']['autoPause']> };
};

export interface StatsView { tick: number; calendar: Calendar; faith: number; awareness: number; population: number;
  followers: number | null; murmurPressure: number | null; peoples: number;
  /** ext: r3 C-INTERVENTIONS — shown in the stats bar as "Interventions N" */
  interventions: number }
export interface MurmurView { awake: boolean; name: string; whispersToday: number; pressure: number;
  recent: Array<{ tick: number; targetId: number; targetName?: string; text: string; perceived: boolean;
    dissolved?: boolean; faithBefore?: number; faithAfter10d?: number | null }> }

export interface AiStatus {
  preset: PresetId;
  routes: Record<Tier, { provider: ProviderId; model: string; status: 'ok' | 'no_key' | 'bad_key' | 'error' }>;
  mode: 'normal' | 'degraded' | 'stopped' | 'exhausted' | 'eco' | 'unavailable';
  queueDepth: number;
  inFlight: number;
  spentTodayUsd: number;
  capUsd: number;
  rpm: number;
  cacheHitRate: number;
  lastError: string | null;
}

export interface WorldStatusEntry { id: string; name: string; running: boolean; speed: SpeedIndex; tick: number; ticksPerSec: number }

// Re-exported so the whole view surface is importable from '@qh/contracts'.
export type { ActionKind, HumanDetail, HumanView, StaticMap, AgeState, WeatherNow };
