import { TICKS_PER_DAY, speaksOfFlood, type WarnedBy } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import { ageOf, type Human } from '../humans/model.js';
import { regardBetween } from '../social/relationships.js';
import { waterMoment } from './moments.js';

export const HEARD_OF_WATER_DAYS = 120;

/** C-REFUGE §1: what the voice's words are worth to this person. */
export function voiceSure(h: Human): number {
  return Math.max(0, Math.min(1, 0.3 + 0.5 * h.belief.trustInVoice + 0.2 * h.belief.faith / 100));
}

/** C-REFUGE §1: what hearing it from another person is worth. */
export function personSure(fromSure: number, trust: number): number {
  return Math.max(0, Math.min(1, fromSure * (0.4 + 0.6 * trust / 100)));
}

/** C-REFUGE §1: knowing it better replaces knowing it less; flood.warned first time only. */
export function warn(
  state: WorldState,
  h: Human,
  by: WarnedBy,
  fromId: number | null,
  sure: number,
): boolean {
  if (!state.flood || !h.alive || ageOf(h, state.tick) < 6) return false;
  const value = Math.max(0, Math.min(1, sure));
  const warned = (state.flood.warned ??= {});
  const old = warned[h.id];
  if (old && value <= old.sure) return false;
  warned[h.id] = {
    tick: state.tick,
    by,
    fromId,
    sure: value,
    choice: old?.choice ?? null,
    ...(old?.decidedSure !== undefined ? { decidedSure: old.decidedSure } : {}),
  };
  if (!old) emit(state, 'flood.warned', { humanId: h.id, by, fromId });
  return !old || value - old.sure >= 0.2 - 1e-9;
}

/** C-REFUGE §1: an accepted idea about the water, the ship or the high ground warns. */
export function ideaWarns(text: string): boolean {
  return speaksOfFlood(text) || /\b(?:ship|boat|high ground|high house|great water|high water|flood)\b/i.test(text);
}

/** C-REFUGE §1: one person tells another; the first time the listener hears the warning sentence. */
export function tellOfWater(state: WorldState, from: Human, to: Human): boolean {
  if (!state.flood || !from.alive || !to.alive || from.id === to.id) return false;
  const source = state.flood.warned?.[from.id];
  if (!source || ageOf(to, state.tick) < 6) return false;
  const trust = regardBetween(state, to.id, from.id)?.trust ?? 50;
  const sure = personSure(source.sure, trust);
  const knew = state.flood.warned?.[to.id] !== undefined;
  const changed = warn(state, to, 'person', from.id, sure);
  if (changed && !knew) waterMoment(state, 'warning', to, from);
  return changed;
}

/** C-REFUGE §1: once an hour, covered land within 10 tiles is seen and believed. */
export function sightHourly(state: WorldState, isCovered: (x: number, y: number) => boolean): void {
  if (!state.flood || state.flood.level < 0 || !state.map) return;
  const { size } = state.map;
  for (const h of state.humans) {
    if (!h.alive || ageOf(h, state.tick) < 6) continue;
    const known = state.flood.warned?.[h.id];
    if (known && known.sure >= 1) continue;
    const x = Math.round(h.x);
    const y = Math.round(h.y);
    let seen = false;
    for (let dy = -10; dy <= 10 && !seen; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= size) continue;
      for (let dx = -10; dx <= 10; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= size) continue;
        if (isCovered(nx, ny)) {
          seen = true;
          break;
        }
      }
    }
    if (seen) warn(state, h, 'sight', null, 1);
  }
}

/** Older voice notes are deleted daily; up to 120 days old still counts at the calling. */
export function pruneHeardOfWater(state: WorldState): void {
  if (!state.heardOfWater) return;
  const limit = HEARD_OF_WATER_DAYS * TICKS_PER_DAY;
  for (const [id, tick] of Object.entries(state.heardOfWater)) {
    if (state.tick - tick > limit) delete state.heardOfWater[Number(id)];
  }
}
