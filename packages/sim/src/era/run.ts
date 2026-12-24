import { TICKS_PER_YEAR, calendarAt, type MindRequest, type SimEvent } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import { wakeMurmur } from '../murmur/wake.js';
import { eraConvert } from './convert.js';
import { eraChronicleRequests } from '../chronicle/era.js';
import { rematerialize } from './rematerialize.js';
import { carryChiefs } from './chiefs.js';
import { checkEraAgeEnd, stepEraYear, totalPopulation } from './model.js';
import { recordHistoricalEvent } from '../history/records.js';

export interface EraRunResult {
  events: SimEvent[];
  mindRequests: MindRequest[];
}

/**
 * C-ERA / C-SIM: synchronous era of `years` (1..1000). Steps every people by
 * season against the shared weather table, advances the tick by whole years,
 * records the era event list and the model aggregates (consumed by
 * rematerialization), and returns the sim events raised (era.started,
 * era.finished, murmur.awake when the silence let it wake).
 */
export function runEraYears(
  state: WorldState,
  years: number,
  onProgress?: (fraction: number) => void,
): EraRunResult {
  const fromYear = calendarAt(state.tick).year;
  const toYear = fromYear + years - 1;
  const mark = state.eventBuffer.length;
  state.eraFraction = 0;
  const model = eraConvert(state, years);
  emit(state, 'era.started', { fromYear, toYear });
  recordHistoricalEvent(state, {
    type: 'era.started', year: fromYear, cause: 'time passed', consequences: [`A span of ${years} years began.`],
    summary: `The era of Years ${fromYear}–${toYear} began.`, source: 'era',
  });
  for (let y = 0; y < years; y++) {
    stepEraYear(model, state, y);
    state.tick += TICKS_PER_YEAR;
    checkEraAgeEnd(state);
    const fraction = (y + 1) / years;
    state.eraFraction = fraction;
    onProgress?.(fraction);
  }
  // Settlements founded during the era must survive the 30-day abandonment
  // window until rematerialization puts dwellings on their sites.
  for (const s of state.settlements) s.lastDwellingTick = Math.max(s.lastDwellingTick, state.tick);
  if (model.murmurAwake && state.murmurAwakeTick === null) wakeMurmur(state);
  model.toYear = toYear;
  state.eraModel = model;
  state.eraFraction = null;
  const chronicle = eraChronicleRequests(state, model);
  const remat = rematerialize(state, model);
  carryChiefs(state, years);
  model.livingPopulation = state.humans.filter((h) => h.alive).length;
  const population = totalPopulation(model);
  emit(state, 'era.finished', { fromYear, toYear, population });
  recordHistoricalEvent(state, {
    type: 'era.finished', year: toYear, consequences: [`${population} people lived at its end.`],
    summary: `The era of Years ${fromYear}–${toYear} ended with ${population} people.`, source: 'era',
  });
  const events = state.eventBuffer.splice(mark);
  return { events, mindRequests: [...chronicle.requests, ...remat.biographyRequests] };
}
