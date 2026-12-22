import { TICKS_PER_YEAR, type MindRequest } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { EraModelState } from '../era/model.js';
import { createMindRequest } from '../mind/triggers.js';
import { CHRONICLE_PRIORITY } from './season.js';
import { chronicleEventsText, eraEventText, type ChronicleEventView } from './text.js';

/** The chronicle of an era: one request per people per 100 years, plus a world summary. */
export const ERA_CHRONICLE_CHUNK_YEARS = 100;

export interface EraChronicleRequests {
  requests: MindRequest[];
}

/**
 * Builds the era's CHRONICLE jobs after the model has run: every people
 * present at the start of the era gets one entry per 100-year chunk, and the
 * world gets one summary over the whole span. The requests are returned to the
 * caller (C-SIM `runEra().mindRequests`) and removed from the drain queue so
 * the server submits them exactly once.
 */
export function eraChronicleRequests(state: WorldState, model: EraModelState): EraChronicleRequests {
  const nameOf = (id: number): string => model.names[id] ?? `people ${id}`;
  const all: ChronicleEventView[] = state.eraEvents
    .slice(model.eventStart)
    .map((ev) => ({ type: ev.type, year: ev.year, text: eraEventText(ev, nameOf) }));
  const eraEvents = state.eraEvents.slice(model.eventStart);
  const totalYears = model.toYear - model.fromYear + 1;
  const chunks = Math.max(1, Math.ceil(totalYears / ERA_CHRONICLE_CHUNK_YEARS));
  const requests: MindRequest[] = [];
  const create = (payload: Record<string, unknown>): MindRequest => {
    const req = createMindRequest(state, 'CHRONICLE', [], payload, { priority: CHRONICLE_PRIORITY });
    requests.push(req);
    return req;
  };

  // One entry per start-of-era people per 100-year chunk.
  for (const p of model.startPeoples) {
    for (let c = 0; c < chunks; c++) {
      const y0 = model.fromYear + c * ERA_CHRONICLE_CHUNK_YEARS;
      const y1 = Math.min(model.toYear, y0 + ERA_CHRONICLE_CHUNK_YEARS - 1);
      const chunkEvents: ChronicleEventView[] = [];
      eraEvents.forEach((ev, i) => {
        if (ev.year < y0 || ev.year > y1) return;
        const evPeople = 'peopleId' in ev ? ev.peopleId : null;
        const mine = evPeople === p.peopleId || (ev.type === 'split' && ev.parentId === p.peopleId);
        if (mine) chunkEvents.push(all[i]!);
      });
      const tickFrom = model.startTick + (y0 - model.fromYear) * TICKS_PER_YEAR;
      const tickTo = model.startTick + (y1 - model.fromYear + 1) * TICKS_PER_YEAR - 1;
      create({
        scope: 'people',
        peopleId: p.peopleId,
        tickFrom,
        tickTo,
        fromYear: y0,
        toYear: y1,
        scopeText: `The history of ${p.name}`,
        eventsText: chronicleEventsText(chunkEvents),
        events: chunkEvents,
      });
    }
  }
  // The world summary covers the whole era.
  create({
    scope: 'world',
    peopleId: null,
    tickFrom: model.startTick,
    tickTo: model.startTick + totalYears * TICKS_PER_YEAR - 1,
    fromYear: model.fromYear,
    toYear: model.toYear,
    scopeText: 'The chronicle of the world',
    eventsText: chronicleEventsText(all),
    events: all,
  });

  // The C-SIM runEra result returns these; keep them out of the drain queue.
  const ids = new Set(requests.map((r) => r.id));
  state.newMindRequests = state.newMindRequests.filter((r) => !ids.has(r.id));
  return { requests };
}
