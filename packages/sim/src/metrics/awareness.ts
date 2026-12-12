import type { WorldState } from '../core/state.js';
import { ageOf, type Human } from '../humans/model.js';
import { emit } from '../core/events.js';
import { weatherNow } from '../weather/now.js';
import { calendarAt } from '@qh/contracts';
import { emitMemoryWrite } from '../mind/memoryEvents.js';

/** C-AWARE: where a sigil may be seen. */
export type SightWhere = 'sky' | 'riverbed' | 'summit';

const SIGIL_MEMORY: Record<SightWhere, string> = {
  sky: 'The stars had a shape that was not a shape: a pattern that meant something, high above.',
  riverbed: 'The stones in the dry riverbed were set in a pattern, and the pattern was made.',
  summit: 'From the peak the whole valley lay in a pattern only a maker would draw.',
};

function chance(state: WorldState, h: Human, base: number): boolean {
  const mult = state.discoveryChanceMultiplier ?? 1;
  const p = base * mult;
  const r = state.rng.discovery!;
  let x = r[0]! | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  r[0] = x | 0;
  const roll = ((x >>> 0) % 100000) / 100000;
  void h;
  return roll < p;
}

function hasSighting(h: Human): boolean {
  const s = h.belief.sightings;
  return s.sky !== null || s.riverbed !== null || s.summit !== null;
}

function sighted(state: WorldState, h: Human, where: SightWhere): void {
  h.belief.sightings[where] = state.tick;
  emit(state, 'signature.sighted', { humanId: h.id, where });
  emitMemoryWrite(state, h.id, {
    kind: 'observation',
    text: SIGIL_MEMORY[where],
    importance: 8,
    core: true,
    tags: ['signature'],
  });
  if (h.belief.awareness < 1) {
    h.belief.awareness = 1;
    emit(state, 'awareness.changed', { humanId: h.id, level: 1 });
  }
}

/** C-AWARE sky roll: per OBSERVE_SKY session on a clear night. */
export function trySkySighting(state: WorldState, h: Human): boolean {
  const now = weatherNow(state);
  if (!now.isNight || now.day.sky !== 'clear') return false;
  const astronomy = h.knowledge.includes('ASTRONOMY') ? 3 : 1;
  const curiosity = h.traits.curiosity ?? 0.5;
  if (!chance(state, h, 0.02 * (0.5 + curiosity) * astronomy)) return false;
  sighted(state, h, 'sky');
  return true;
}

function nearWideStretch(state: WorldState, h: Human): boolean {
  const stones = state.map?.riverbedSigil ?? [];
  return stones.some(([x, y]) => Math.max(Math.abs(x - h.x), Math.abs(y - h.y)) <= 3);
}

/** C-AWARE riverbed roll: at most once a day, only when the river is low. */
export function tryRiverbedSighting(state: WorldState, h: Human): boolean {
  const day = Math.floor(state.tick / 144);
  if (h.lastRiverbedRollDay === day) return false;
  if (h.belief.sightings.riverbed !== null) return false;
  const riverLevel = weatherNow(state).day.riverLevel;
  if (riverLevel >= 0.25) return false;
  if (!nearWideStretch(state, h)) return false;
  h.lastRiverbedRollDay = day;
  const curiosity = h.traits.curiosity ?? 0.5;
  if (!chance(state, h, 0.05 * (0.5 + curiosity))) return false;
  sighted(state, h, 'riverbed');
  return true;
}

/** C-AWARE summit roll: on arriving at the peak between 10:00 and 14:00. */
export function trySummitSighting(state: WorldState, h: Human): boolean {
  const peak = state.map?.peak;
  if (!peak) return false;
  if (h.x !== peak[0] || h.y !== peak[1]) return false;
  const cal = calendarAt(state.tick);
  if (cal.hour < 10 || cal.hour > 14) return false;
  if (weatherNow(state).day.sky !== 'clear') return false;
  const curiosity = h.traits.curiosity ?? 0.5;
  if (!chance(state, h, 0.2 * (0.5 + curiosity))) return false;
  sighted(state, h, 'summit');
  return true;
}

/**
 * C-AWARE levels: a tag may only raise someone who has already seen the sigil
 * for themselves. Hearsay never raises awareness in v1.
 */
export function applySignatureTag(state: WorldState, h: Human, tag: 'none' | 'pattern' | 'meaningful' | 'maker'): void {
  if (tag === 'none') return;
  const level = tag === 'pattern' ? 1 : tag === 'meaningful' ? 2 : 3;
  const seen = hasSighting(h) || h.belief.awareness >= 1;
  if (!seen) return;
  if (level > h.belief.awareness) {
    h.belief.awareness = level as 0 | 1 | 2 | 3;
    emit(state, 'awareness.changed', { humanId: h.id, level: h.belief.awareness });
  }
}

/** C-AWARE world awareness: percent of the living aged five and over. */
export function worldAwareness(state: WorldState): number {
  const grown = state.humans.filter((hh) => hh.alive && ageOf(hh, state.tick) >= 5);
  if (grown.length === 0) return 0;
  const mean = grown.reduce((sum, hh) => sum + hh.belief.awareness / 3, 0) / grown.length;
  return Math.round(100 * mean);
}
