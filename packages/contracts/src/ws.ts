import type { SimEvent } from './events.js';
import type { AiStatus, DynamicSnapshot, MessageView, PressureView, PrayerView, StatsView, WorldSummary } from './api.js';
import type { StaticMap, WeatherNow } from './world.js';
import type { AnimalView, StructureView } from './api.js';
import type { HumanView } from './human.js';
import type { PauseNews } from './news.js';
import type { SceneMsg } from './scene.js';
import type { SpeedIndex } from './time.js';

export type ServerMsg =
  | { t: 'hello'; protocol: 1; world: WorldSummary; map: StaticMap; dyn: DynamicSnapshot; stats: StatsView }
  | { t: 'delta'; tick: number; humans?: HumanView[]; animals?: AnimalView[]; structures?: StructureView[];
      pressure?: PressureView;
      removed?: { humans?: number[]; animals?: number[]; structures?: number[] }; weather?: WeatherNow }
  | { t: 'stats'; stats: StatsView }
  | { t: 'event'; event: SimEvent }
  | { t: 'chat'; threadId: number; message: MessageView }
  | { t: 'typing'; threadId: number; humanId: number | 'murmur'; on: boolean }
  | { t: 'prayer'; prayer: PrayerView }
  | { t: 'ai'; status: AiStatus }
  // ext: r4 C-AUTOPAUSE: sent on every change of speed, whoever made it
  | { t: 'speed'; speed: SpeedIndex; pausedBy: PauseNews | null }
  // ext: r4 C-VIEW-R4
  | SceneMsg
  | { t: 'era'; fraction: number; year: number }
  | { t: 'error'; code: string; message: string };
export type ClientMsg =
  | { t: 'focus'; followedId: number | null; selectedId: number | null }
  | { t: 'ping' };
export const WS_PROTOCOL = 1;
