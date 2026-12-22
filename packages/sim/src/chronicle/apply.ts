import { clipText, type ChronicleEntry } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';

export interface ChronicleOutputLike {
  title?: unknown;
  text?: unknown;
}

/**
 * C-CHRONICLE: a validated CHRONICLE result becomes one chronicle entry and a
 * `chronicle.written` event (the server persists the row). Text is clamped to
 * the P-SCHEMAS limits (title 80, body 1200).
 */
export function applyChronicle(
  state: WorldState,
  payload: Record<string, unknown>,
  out: ChronicleOutputLike,
  source: 'llm' | 'template',
): ChronicleEntry | null {
  const fromYear = typeof payload.fromYear === 'number' ? payload.fromYear : 1;
  const toYear = typeof payload.toYear === 'number' ? payload.toYear : fromYear;
  const rawTitle = typeof out.title === 'string' ? out.title.trim() : '';
  const title = clipText(rawTitle || `Years ${fromYear}–${toYear}`, 80);
  const text = clipText(typeof out.text === 'string' ? out.text : '', 1200);
  if (!text) return null;
  const scope = payload.scope === 'people' ? 'people' : 'world';
  const peopleId = typeof payload.peopleId === 'number' ? payload.peopleId : null;
  const tickFrom = typeof payload.tickFrom === 'number' ? payload.tickFrom : state.tick;
  const tickTo = typeof payload.tickTo === 'number' ? payload.tickTo : state.tick;
  const entry: ChronicleEntry = {
    id: ++state.counters.chronicle!,
    tickFrom,
    tickTo,
    scope,
    peopleId,
    fromYear,
    toYear,
    title,
    text,
    source,
  };
  state.chronicle.push(entry);
  emit(state, 'chronicle.written', {
    id: entry.id,
    tickFrom,
    tickTo,
    scope,
    peopleId,
    fromYear,
    toYear,
    title,
    text,
    source,
  });
  return entry;
}
