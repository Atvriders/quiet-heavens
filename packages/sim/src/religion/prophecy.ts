import { calendarAt, TICKS_PER_DAY } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { ProphecyState, WorldState } from '../core/state.js';
import { clamp100 } from '../humans/model.js';
import type { Human } from '../humans/model.js';
import { getRegardRaw , invalidateRespect } from '../social/relationships.js';
import { ensureWeatherThrough, weatherDay } from '../weather/table.js';
import { addDevotion } from './devotion.js';

/** "rain within 3 days": the window a prophecy is judged over. */
export const PROPHECY_DAYS = 3;
export const PROPHECY_WITNESS_TILES = 10;

const DEFAULT_TEXT: Record<ProphecyState['kind'], string> = {
  rain_within: 'rain within 3 days',
  drought_returns: 'the drought will return',
  other: 'it will come to pass',
};

function dayOf(tick: number): number {
  return Math.floor((36 + tick) / 144);
}

function addDayAttention(state: WorldState, h: Human, n: number): void {
  const day = dayOf(state.tick);
  const row = (state.mindTagsDaily[`${day}:${h.id}`] ??= {
    count: 0,
    stanceSum: 0,
    mentions: 0,
    thinks: 0,
    emotions: {},
    signatures: {},
  });
  row.thinks += n;
}

/** PROPHESY completion (C-RELIGION): claim the future before witnesses. */
export function claimProphecy(
  state: WorldState,
  claimant: Human,
  opts: { kind: ProphecyState['kind']; text?: string; deityId?: number | 'creator' | null },
): ProphecyState {
  const text = opts.text ?? DEFAULT_TEXT[opts.kind];
  const dueTick = state.tick + PROPHECY_DAYS * TICKS_PER_DAY;
  const witnessIds = state.humans
    .filter(
      (o) =>
        o.alive &&
        o.id !== claimant.id &&
        Math.max(Math.abs(o.x - claimant.x), Math.abs(o.y - claimant.y)) <= PROPHECY_WITNESS_TILES,
    )
    .map((o) => o.id);
  const prophecy: ProphecyState = {
    id: ++state.counters.prophecy!,
    claimantId: claimant.id,
    text,
    kind: opts.kind,
    dueTick,
    deityId: opts.deityId ?? null,
    resolved: false,
    fulfilled: null,
    witnessIds,
    claimTick: state.tick,
  };
  state.prophecies.push(prophecy);
  emit(state, 'prophecy.claimed', { prophecyId: prophecy.id, claimantId: claimant.id, text, dueTick });
  return prophecy;
}

/** C-RELIGION: rain_within and drought_returns are checked against the weather table. */
function checkProphecy(state: WorldState, p: ProphecyState): boolean | null {
  if (p.kind === 'other') return null;
  const claimDay = calendarAt(p.claimTick).dayIndex;
  const dueDay = calendarAt(p.dueTick).dayIndex;
  ensureWeatherThrough(state, dueDay);
  for (let d = claimDay; d <= dueDay; d++) {
    const row = weatherDay(state, d);
    if (p.kind === 'rain_within' && row.precipMm > 0) return true;
    if (p.kind === 'drought_returns' && row.regime === 'drought') return true;
  }
  return false;
}

function applyOutcome(state: WorldState, p: ProphecyState): void {
  const claimant = state.humans.find((h) => h.id === p.claimantId);
  for (const id of p.witnessIds) {
    const w = state.humans.find((h) => h.id === id && h.alive);
    if (!w) continue;
    if (p.fulfilled === true) {
      if (typeof p.deityId === 'number') addDevotion(state, w, p.deityId, 0.1);
      else if (p.deityId === 'creator') addDayAttention(state, w, 1);
      if (claimant) {
        const r = getRegardRaw(state, w.id, claimant.id);
        r.respect = clamp100(r.respect + 10);
        invalidateRespect(state);
      }
    } else if (p.fulfilled === false) {
      if (claimant) {
        const r = getRegardRaw(state, w.id, claimant.id);
        r.respect = clamp100(r.respect - 15);
        invalidateRespect(state);
      }
      if (typeof p.deityId === 'number') addDevotion(state, w, p.deityId, -0.05);
    }
  }
}

/** Daily: resolve every prophecy whose due tick has arrived. */
export function prophecyDaily(state: WorldState, _dayIndex: number): void {
  for (const p of state.prophecies) {
    if (p.resolved || state.tick < p.dueTick) continue;
    p.resolved = true;
    p.fulfilled = checkProphecy(state, p);
    emit(state, 'prophecy.resolved', { prophecyId: p.id, fulfilled: p.fulfilled });
    applyOutcome(state, p);
  }
}
