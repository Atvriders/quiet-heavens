import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { addItem } from '../humans/items.js';
import { calendarAt, type Season } from '@qh/contracts';
import { canalNearField } from '../build/effects.js';
import { FIELD_RIPEN_DAYS } from '../build/basic.js';
import { harvestMultiplier } from '../creator/miracles.js';

/** C-STRUCTURES: a field ripens 40 days after planting. */
export const CROP_DAYS = FIELD_RIPEN_DAYS;
/** base grain from one harvest; ×1.5 wet, ×0.3 drought */
export const CROP_BASE = 20;

export function cropYield(regime: 'normal' | 'wet' | 'dry' | 'drought'): number {
  if (regime === 'wet') return Math.round(CROP_BASE * 1.5);
  if (regime === 'drought') return Math.round(CROP_BASE * 0.3);
  if (regime === 'dry') return Math.round(CROP_BASE * 0.6);
  return CROP_BASE;
}

export function nearestField(state: WorldState, h: Human, id?: number) {
  return state.structures
    .filter((s) => (id === undefined || s.id === id) && s.kind === 'field' && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 2)
    .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)) || a.id - b.id)[0];
}

/** PLANT: the field remembers the day; one grain goes into the soil. */
export function plantField(state: WorldState, field: { data: Record<string, number | string | null> }): boolean {
  if (typeof field.data.plantedDay === 'number') return false;
  field.data.plantedDay = calendarAt(state.tick).dayIndex;
  field.data.ripe = 0;
  return true;
}

/** HARVEST: grain comes in, the field is bare again. */
export function harvestField(state: WorldState, h: Human, field: { x?: number; y?: number; data: Record<string, number | string | null> }): number {
  if (field.data.ripe !== 1) return 0;
  const day = calendarAt(state.tick).dayIndex;
  const regime = state.weatherTable[day - (-60)]?.regime ?? 'normal';
  // C-CONSTRUCTION/C-FOOD: tending adds up to a quarter again; a canal beside
  // the field carries water through a dry year.
  const base = cropYield(regime);
  const tended = typeof field.data.tended === 'number' ? Math.max(0, Math.min(5, field.data.tended)) : 0;
  const withTending = Math.round(base * (1 + 0.05 * tended));
  const canal = canalNearField(state, field) ? Math.round(withTending * 1.3) : withTending;
  const qty = Math.round(canal * harvestMultiplier(state, h, field));
  addItem(state, h, 'grain', qty);
  delete field.data.plantedDay;
  field.data.ripe = 0;
  return qty;
}

/**
 * C-STRUCTURES: fields ripen with time, and winter kills whatever is growing.
 * The season is passed in so the caller owns the calendar read.
 */
export function cropsDaily(state: WorldState, season: Season): void {
  const day = calendarAt(state.tick).dayIndex;
  for (const s of state.structures) {
    if (s.kind !== 'field') continue;
    const planted = s.data.plantedDay;
    if (typeof planted !== 'number') continue;
    if (season === 'winter') {
      delete s.data.plantedDay;
      s.data.ripe = 0;
      continue;
    }
    if (day - planted >= CROP_DAYS) s.data.ripe = 1;
  }
}
