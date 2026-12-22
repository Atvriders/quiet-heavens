import { TICKS_PER_DAY, type Discovery } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { forecastTextFor, peopleDigestFor, publicEventsText, whisperHistoryFor } from './digest.js';
import { forecastHintFor, latestAchievementFor, latestUnansweredPrayerFor, whisperSituationFor, type WhisperSituation } from './target.js';
import { ageOf } from '../humans/model.js';
import { isMakeItCostTarget } from '../religion/persecution.js';
import { groupKnowledge } from '../tech/discoveries.js';

/** C-MURMUR: MURMUR_PLAN every 3 game days while awake. */
export const MURMUR_PLAN_EVERY_DAYS = 3;

export interface MurmurPlanRequestPayload {
  murmurName: string;
  forecastText: string;
  peopleDigest: string;
  people: Array<{
    name: string; faith: number; knowsCreator: boolean; ageYears: number;
    situation: WhisperSituation; latestAchievement: string | null; unansweredPrayer: string | null;
    /** ext: r2 C-MURMUR make_it_cost */
    makeItCost: boolean;
  }>;
  forecastHint: string | null;
  publicEvents: string;
  whisperHistory: string;
  murmurNotes: string;
  whispersAvailable: number;
  /** ext: r4 C-MURMUR-R4 §3: its last 30 whispers, placed or waiting, oldest first */
  recentWhispers: string[];
  /** ext: r4 C-ECO-R4 §7: what anybody alive knows how to do, so that a whisper never names an unheard-of thing */
  known: Discovery[];
}

/** The digest payload a MURMUR_PLAN request carries (P6.2, public knowledge only). */
export function murmurPlanPayload(state: WorldState): MurmurPlanRequestPayload {
  const budget = Math.max(1, Math.min(5, Math.round(state.config.murmur.whispersPerDay) || 3));
  return {
    murmurName: state.config.murmur.name,
    forecastText: forecastTextFor(state),
    peopleDigest: peopleDigestFor(state),
    people: state.humans
      .filter((h) => h.alive)
      .map((h) => ({
        name: h.name,
        faith: Math.round(h.belief.faith * 10) / 10,
        knowsCreator: h.belief.heardVoice,
        ageYears: Math.round(ageOf(h, state.tick)),
        situation: whisperSituationFor(state, h),
        latestAchievement: latestAchievementFor(state, h),
        unansweredPrayer: latestUnansweredPrayerFor(state, h),
        makeItCost: isMakeItCostTarget(state, h),
      })),
    forecastHint: forecastHintFor(state),
    publicEvents: publicEventsText(state),
    whisperHistory: whisperHistoryFor(state),
    murmurNotes: state.murmur.notes,
    whispersAvailable: budget * MURMUR_PLAN_EVERY_DAYS,
    recentWhispers: [...state.murmur.whispers, ...state.murmur.queue].slice(-30).map((w) => w.text),
    known: groupKnowledge(state),
  };
}

/** True when the Murmur is awake, has no plan in hand, and its 3-day cadence is due. */
export function murmurPlanDue(state: WorldState): boolean {
  if (!state.config.murmur.enabled || state.murmurAwakeTick === null) return false;
  if (state.mindRequests.some((r) => r.kind === 'MURMUR_PLAN')) return false;
  if (state.murmur.lastPlanTick === null) return true;
  return state.tick - state.murmur.lastPlanTick >= MURMUR_PLAN_EVERY_DAYS * TICKS_PER_DAY;
}
