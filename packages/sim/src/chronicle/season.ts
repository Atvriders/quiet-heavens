import { calendarAt, tickAt } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { createMindRequest } from '../mind/triggers.js';
import { chronicleEventsText, type ChronicleEventView } from './text.js';

/** The live chronicle: one CHRONICLE request per season (30 days). */
export const SEASON_DAYS = 30;
export const CHRONICLE_PRIORITY = 5;

/**
 * Called from the daily tick: at the start of every season (every 30 days)
 * a CHRONICLE request covers the season that just ended, built from the
 * public record only (never private thoughts or whispers).
 */
export function seasonChronicleDaily(state: WorldState, dayIndex: number): void {
  if (dayIndex <= 0 || dayIndex % SEASON_DAYS !== 0) return;
  // the season that just ended runs from the previous 30-day boundary (or tick 0) to the last tick of yesterday
  const tickTo = Math.max(0, state.tick - 1);
  const tickFrom = dayIndex <= SEASON_DAYS ? 0 : tickAt(dayIndex - SEASON_DAYS, 0);
  const calFrom = calendarAt(tickFrom);
  const calTo = calendarAt(tickTo);
  const events: ChronicleEventView[] = state.publicLog
    .filter((e) => e.tick > tickFrom && e.tick <= tickTo)
    .map((e) => ({ type: e.kind ?? 'event', year: calendarAt(e.tick).year, text: e.text.replace(/\.+$/, '') }));
  createMindRequest(
    state,
    'CHRONICLE',
    [],
    {
      scope: 'world',
      peopleId: null,
      tickFrom,
      tickTo,
      fromYear: calFrom.year,
      toYear: calTo.year,
      scopeText: 'The chronicle of the world',
      eventsText: chronicleEventsText(events),
      events,
    },
    { priority: CHRONICLE_PRIORITY },
  );
}
