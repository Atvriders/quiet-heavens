import { waterStands } from '../flood/level.js';
import { TICKS_PER_DAY, clipText, type Discovery } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { forecastTextFor, peopleDigestFor, publicEventsText, whisperHistoryFor } from './digest.js';
import { forecastHintFor, latestAchievementFor, whisperSituationFor, type WhisperSituation } from './target.js';
import { ageOf, type Human } from '../humans/model.js';
import { isMakeItCostTarget } from '../religion/persecution.js';
import { groupKnowledge } from '../tech/discoveries.js';
import { kinDeathWithin10Days } from './perceive.js';
import { tensionFor } from '../groups/tension.js';
import { findCommandmentConflicts } from '../covenant/conflicts.js';

interface MurmurPlanIndex {
  leadersByPeople: Map<number, Human[]>;
  regards: Map<string, { affinity: number; trust: number }>;
  worstRivals: Map<number, string>;
  failedProphecies: Map<number, string>;
  openPrayerCounts: Map<number, number>;
  latestOpenPrayers: Map<number, string>;
  tensionByPeople: Map<number, number>;
}

/** One O(humans + regards + prayers) index for all per-person Murmur pressure facts. */
function buildPlanIndex(state: WorldState): MurmurPlanIndex {
  const humansById = new Map<number, Human>();
  const leadersByPeople = new Map<number, Human[]>();
  const roles = new Set(['chief', 'king', 'priest', 'messenger', 'prophet']);
  for (const h of state.humans) {
    humansById.set(h.id, h);
    if (!h.alive || !h.roles.some((r) => roles.has(r))) continue;
    const list = leadersByPeople.get(h.peopleId);
    if (list) list.push(h);
    else leadersByPeople.set(h.peopleId, [h]);
  }
  const regards = new Map<string, { affinity: number; trust: number }>();
  const worstRivals = new Map<number, string>();
  const worstAffinity = new Map<number, number>();
  for (const r of state.regards) {
    const key = `${r.from}>${r.to}`;
    if (!regards.has(key)) regards.set(key, { affinity: r.affinity, trust: r.trust });
    if (r.affinity > -20) continue;
    const other = humansById.get(r.to);
    if (!other?.alive) continue;
    const previous = worstAffinity.get(r.from);
    if (previous === undefined || r.affinity < previous) {
      worstAffinity.set(r.from, r.affinity);
      worstRivals.set(r.from, other.name);
    }
  }
  const failedProphecies = new Map<number, { tick: number; text: string }>();
  for (const p of state.prophecies) {
    if (!p.resolved || p.fulfilled !== false) continue;
    const before = failedProphecies.get(p.claimantId);
    if (!before || p.claimTick >= before.tick) failedProphecies.set(p.claimantId, { tick: p.claimTick, text: clipText(p.text, 80) });
  }
  const openPrayerCounts = new Map<number, number>();
  const latestOpenPrayers = new Map<number, string>();
  for (const p of state.prayers) {
    if (p.status !== 'open') continue;
    openPrayerCounts.set(p.humanId, (openPrayerCounts.get(p.humanId) ?? 0) + 1);
    const text = p.text.trim();
    if (text) latestOpenPrayers.set(p.humanId, clipText(text, 90));
  }
  const tensionByPeople = new Map<number, number>();
  for (const p of state.people) tensionByPeople.set(p.id, tensionFor(state, p.id));
  return {
    leadersByPeople,
    regards,
    worstRivals,
    failedProphecies: new Map([...failedProphecies].map(([id, v]) => [id, v.text])),
    openPrayerCounts,
    latestOpenPrayers,
    tensionByPeople,
  };
}

function grievanceFor(state: WorldState, h: Human, index: MurmurPlanIndex): string | null {
  const since = state.tick - 30 * TICKS_PER_DAY;
  const quarrel = h.recentActions.some((a) => a.tick >= since && (a.kind === 'ARGUE' || a.kind === 'FIGHT'));
  if (quarrel) return 'a recent quarrel has left a wound';
  const rival = index.worstRivals.get(h.id);
  return rival ? `${rival} and ${h.name} are at odds` : null;
}

function distrustedLeaderFor(h: Human, index: MurmurPlanIndex): string | null {
  for (const leader of index.leadersByPeople.get(h.peopleId) ?? []) {
    if (leader.id === h.id) continue;
    const regard = index.regards.get(`${h.id}>${leader.id}`);
    if (regard && (regard.trust < 35 || regard.affinity <= -10)) return leader.name;
  }
  return null;
}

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
    /** ext: r5 C-MURMUR — real public pressures the Murmur can exploit */
    grief?: boolean; scarcity?: boolean; grievance?: string | null; failedPrediction?: string | null;
    distrustedLeader?: string | null; doubt?: string | null; unansweredPrayers?: number; groupTension?: number;
    /** ext: r6 C-REFUGE §7 */
    water?: 'before';
  }>;
  groupConflicts?: string[];
  tacticHints?: string[];
  conflictingCommandments?: boolean;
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
  const index = buildPlanIndex(state);
  const people = state.humans
    .filter((h) => h.alive)
    .map((h) => ({
      name: h.name,
      faith: Math.round(h.belief.faith * 10) / 10,
      knowsCreator: h.belief.heardVoice,
      ageYears: Math.round(ageOf(h, state.tick)),
      situation: whisperSituationFor(state, h),
      latestAchievement: latestAchievementFor(state, h),
      unansweredPrayer: index.latestOpenPrayers.get(h.id) ?? null,
      makeItCost: isMakeItCostTarget(state, h),
      grief: kinDeathWithin10Days(state, h),
      scarcity: h.needs.satiety < 35 || h.needs.hydration < 35 || h.needs.warmth < 35,
      grievance: grievanceFor(state, h, index),
      failedPrediction: index.failedProphecies.get(h.id) ?? null,
      distrustedLeader: distrustedLeaderFor(h, index),
      doubt: h.belief.doubts.at(-1) ?? null,
      unansweredPrayers: index.openPrayerCounts.get(h.id) ?? 0,
      groupTension: Math.round((index.tensionByPeople.get(h.peopleId) ?? 0) * 100) / 100,
      ...(state.flood?.warned?.[h.id] && !waterStands(state) ? { water: 'before' as const } : {}),
    }));
  const groupConflicts = state.people
    .map((p) => ({ p, t: index.tensionByPeople.get(p.id) ?? 0 }))
    .filter((x) => x.t >= 0.45)
    .map((x) => `${x.p.name} is divided (tension ${Math.round(x.t * 100)}%)`);
  const conflicts = findCommandmentConflicts(state);
  const hints: string[] = [];
  for (const p of people) {
    if ((p.unansweredPrayers ?? 0) > 0) hints.push(`${p.name} has an unanswered prayer: silence can deepen the doubt.`);
    if (p.failedPrediction) hints.push(`${p.name} has a failed prophecy: "${p.failedPrediction}" was wrong; turn it into doubt.`);
    if (p.grievance) hints.push(`${p.name}: ${p.grievance}; grievance can be sharpened.`);
    if (p.doubt) hints.push(`${p.name} already doubts: "${p.doubt}"`);
    if (p.grief) hints.push(`${p.name} is grieving: fear and loneliness find a ready ear.`);
    if (p.scarcity) hints.push(`${p.name} is short of food or warmth: tangible promises will be listened to.`);
    if (p.distrustedLeader) hints.push(`${p.name} distrusts ${p.distrustedLeader}: pride against leaders can divide the people.`);
    if ((p.groupTension ?? 0) >= 0.45) hints.push(`${p.name} lives in a divided people (tension ${Math.round((p.groupTension ?? 0) * 100)}%): set neighbour against neighbour.`);
  }
  if (conflicts.length > 0) hints.push(`The commandments conflict (${conflicts.length}): people notice the contradiction.`);
  return {
    murmurName: state.config.murmur.name,
    forecastText: forecastTextFor(state),
    peopleDigest: peopleDigestFor(state),
    people,
    groupConflicts,
    tacticHints: [...new Set(hints)].slice(0, 40),
    conflictingCommandments: conflicts.length > 0,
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
