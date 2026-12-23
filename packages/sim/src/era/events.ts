import type { Discovery } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { eraEventText } from '../chronicle/text.js';
import { recordHistoricalEvent } from '../history/records.js';

/**
 * C-ERA event list (feeds the chronicle). Every entry belongs to one era year
 * (the calendar year the season fell in) and carries enough data for a
 * sentence without lookups.
 */
export type EraEvent =
  | { type: 'drought'; year: number; dayIndex: number; days: number }
  | { type: 'famine'; year: number; peopleId: number; season: number }
  | { type: 'epidemic'; year: number; peopleId: number }
  | { type: 'split'; year: number; peopleId: number; parentId: number; count: number }
  | { type: 'merge'; year: number; peopleId: number; intoId: number; count: number }
  | { type: 'extinct'; year: number; peopleId: number }
  | { type: 'idol'; year: number; peopleId: number }
  | { type: 'cult'; year: number; peopleId: number }
  | { type: 'temple'; year: number; peopleId: number }
  | { type: 'prophet'; year: number; peopleId: number }
  | { type: 'settlement'; year: number; peopleId: number; x: number; y: number }
  | { type: 'technology'; year: number; peopleId: number; discovery: Discovery }
  | { type: 'awareness'; year: number; peopleId: number; level: 1 | 2 | 3; count: number }
  | { type: 'notable_death'; year: number; peopleId: number; name: string; messenger: boolean };

/** Appends one era event to the world's era log (survives in snapshots). */
export function recordEraEvent(state: WorldState, ev: EraEvent): EraEvent {
  state.eraEvents.push(ev);
  const peopleName = (id: number) => state.people.find((p) => p.id === id)?.name ?? 'a people';
  const peopleIds = 'peopleId' in ev ? [ev.peopleId, ...('parentId' in ev ? [ev.parentId] : []), ...('intoId' in ev ? [ev.intoId] : [])] : [];
  const place = ev.type === 'settlement' ? { x: ev.x, y: ev.y, settlementId: null, label: null } : null;
  const summary = `${eraEventText(ev, peopleName)} (${ev.year})`;
  recordHistoricalEvent(state, {
    type: ev.type === 'drought' ? 'era.drought' : `era.${ev.type}`,
    year: ev.year,
    peopleIds,
    place,
    cause: ev.type === 'drought' ? 'weather' : ev.type === 'famine' ? 'failed food' : ev.type === 'epidemic' ? 'sickness' : ev.type === 'notable_death' ? 'death' : 'era change',
    consequences: [eraEventText(ev, peopleName)],
    beliefEffects: ev.type === 'prophet' || ev.type === 'cult' || ev.type === 'temple' || ev.type === 'idol' ? ['Religious life changed.'] : [],
    relationshipEffects: ev.type === 'split' || ev.type === 'merge' ? ['Peoples were separated or joined.'] : [],
    summary,
    source: 'era',
  });
  return ev;
}
