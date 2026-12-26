import { calendarAt } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { rollPerception } from './perceive.js';
import { scheduleWhispers } from './schedule.js';
import { maybeAttachProxyIdea } from './proxy.js';

/** C-MURMUR tactics (the MURMUR_PLAN schema's enum). */
export type WhisperTactic = 'credit' | 'silence' | 'tangible' | 'weather' | 'grievance' | 'fear' | 'pride' | 'make_it_cost' | 'other';

const TACTICS: readonly WhisperTactic[] = ['credit', 'silence', 'tangible', 'weather', 'grievance', 'fear', 'pride', 'make_it_cost', 'other'];

export function tacticOf(raw: unknown): WhisperTactic {
  return typeof raw === 'string' && (TACTICS as readonly string[]).includes(raw) ? (raw as WhisperTactic) : 'other';
}

export interface QueuedWhisper {
  target: string;
  text: string;
  tactic: WhisperTactic;
  rationale: string;
}

export interface WhisperState {
  id: number;
  targetId: number;
  targetName: string;
  text: string;
  tactic: WhisperTactic;
  rationale: string;
  placedTick: number;
  day: number;
  perceived: boolean;
  perceivedTick: number | null;
  dissolved: boolean;
  /** injected into the target's next mind request */
  delivered: boolean;
  injectedTick: number | null;
  faithBefore: number;
  faithAfter10d: number | null;
}

export interface MurmurState {
  /** whispers planned but not yet placed (over the daily budget) */
  queue: QueuedWhisper[];
  whispers: WhisperState[];
  notes: string;
  chat: Array<{ role: 'creator' | 'murmur'; text: string }>;
  lastPlanTick: number | null;
  planCount: number;
  mood: 'cold' | 'amused' | 'curious' | 'defiant' | 'weary';
  /** ext: r4 C-MURMUR-R4 §4: the Herald was just made and the Murmur has not spoken of it yet */
  heraldNews?: boolean;
  /** day index of the daily budget counter */
  whispersDay: number;
  whispersToday: number;
}

export function emptyMurmurState(): MurmurState {
  return {
    queue: [],
    whispers: [],
    notes: '',
    chat: [],
    lastPlanTick: null,
    planCount: 0,
    mood: 'cold',
    whispersDay: -1,
    whispersToday: 0,
  };
}

/** C-MURMUR: whispers are at most 30 words. Whole sentences are kept; '' when even the first one is longer (C-ECO-R4 §1). */
export function limitWhisperWords(text: string): string {
  let out = '';
  for (const sentence of text.trim().split(/(?<=[.!?…])\s+/)) {
    const longer = out ? `${out} ${sentence}` : sentence;
    if (longer.split(/\s+/).length > 30) break;
    out = longer;
  }
  return out;
}

export interface MurmurPlanInput {
  assessment?: string;
  whispers?: Array<{ target?: unknown; text?: unknown; tactic?: unknown; rationale?: unknown }>;
  notes?: string;
}

/** Queues a validated MURMUR_PLAN output (P6.1: one queue; P6.2 spreads it). */
export function queueMurmurPlan(state: WorldState, plan: MurmurPlanInput): number {
  const list = Array.isArray(plan.whispers) ? plan.whispers : [];
  const fresh: QueuedWhisper[] = [];
  for (const w of list) {
    if (typeof w?.target !== 'string' || typeof w?.text !== 'string') continue;
    const text = limitWhisperWords(w.text);
    const target = w.target.trim().slice(0, 40);
    if (!text || !target) continue;
    fresh.push({
      target,
      text,
      tactic: tacticOf(w.tactic),
      rationale: typeof w.rationale === 'string' ? w.rationale.slice(0, 200) : '',
    });
  }
  // P6.2: spread the plan over its three days by interleaving.
  state.murmur.queue.push(...scheduleWhispers(fresh, 3));
  if (typeof plan.notes === 'string') state.murmur.notes = plan.notes.slice(0, 300);
  return fresh.length;
}

function dailyBudget(state: WorldState): number {
  const n = Math.round(state.config.murmur.whispersPerDay);
  return Math.max(1, Math.min(5, Number.isFinite(n) ? n : 3));
}

/** Places one whisper: exactly one perception roll, the `whisper` event, and an intrusive memory when perceived. */
export function placeWhisper(state: WorldState, targetId: number, q: QueuedWhisper): WhisperState | null {
  const target = state.humans.find((h) => h.id === targetId && h.alive);
  if (!target) return null;
  const w: WhisperState = {
    id: ++state.counters.whisper!,
    targetId: target.id,
    targetName: target.name,
    text: q.text,
    tactic: q.tactic,
    rationale: q.rationale,
    placedTick: state.tick,
    day: calendarAt(state.tick).dayIndex,
    perceived: false,
    perceivedTick: null,
    dissolved: false,
    delivered: false,
    injectedTick: null,
    faithBefore: target.belief.faith,
    faithAfter10d: null,
  };
  state.murmur.whispers.push(w);
  const perceived = rollPerception(state, target);
  w.perceived = perceived;
  w.dissolved = !perceived;
  w.perceivedTick = perceived ? state.tick : null;
  emit(state, 'whisper', { targetId: target.id, text: w.text, perceived });
  if (perceived) {
    // ext: r6 P14.15: a whisper that is heard weakens what somebody knows of
    // the great water, but never below zero.
    const known = state.flood?.warned?.[target.id];
    if (known) known.sure = Math.max(0, known.sure - 0.2);
    // C-MURMUR: a perceived whisper becomes an intrusive memory of importance 6.
    emitMemoryWrite(state, target.id, { kind: 'intrusive', text: w.text, importance: 6, tags: ['murmur'] });
    // P6.3: a weather whisper to an eligible adult arms the proxy prophecy hint.
    maybeAttachProxyIdea(state, target, w);
  }
  return w;
}

/**
 * Places queued whispers up to the daily budget (resets at midnight), carrying
 * the rest to the next day. Targets are matched by name among the living.
 */
export function placeWhispers(state: WorldState): WhisperState[] {
  if (state.murmurAwakeTick === null) return [];
  const day = calendarAt(state.tick).dayIndex;
  if (state.murmur.whispersDay !== day) {
    state.murmur.whispersDay = day;
    state.murmur.whispersToday = 0;
  }
  const budget = dailyBudget(state);
  const placed: WhisperState[] = [];
  while (state.murmur.whispersToday < budget && state.murmur.queue.length > 0) {
    const q = state.murmur.queue.shift()!;
    const target = state.humans.find((h) => h.alive && h.name.toLowerCase() === q.target.toLowerCase());
    if (!target) continue; // unknown or dead target: dropped
    const w = placeWhisper(state, target.id, q);
    if (!w) continue;
    placed.push(w);
    state.murmur.whispersToday += 1;
  }
  return placed;
}

/** Placed whispers for the current game day. */
export function whispersPlacedToday(state: WorldState): number {
  const day = calendarAt(state.tick).dayIndex;
  return state.murmur.whispersDay === day ? state.murmur.whispersToday : 0;
}
