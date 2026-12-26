import { calendarAt, tickAt } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { createMindRequest } from '../mind/triggers.js';
import { humanById } from '../core/humansIndex.js';
import { historyEventsBetween, humanName } from '../history/records.js';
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
  const peopleNames = new Map(state.people.map((p) => [p.id, p.name]));
  const peopleOf = (id: number | undefined): { people?: string } => {
    const people = id === undefined ? undefined : peopleNames.get(id);
    return people ? { people } : {};
  };
  const publicEvents: ChronicleEventView[] = state.publicLog
    .filter((e) => e.tick > tickFrom && e.tick <= tickTo)
    .map((e) => ({
      type: e.kind ?? 'event', year: calendarAt(e.tick).year, tick: e.tick, text: e.text.replace(/\.+$/, ''),
      ...peopleOf(e.people[0] === undefined ? undefined : humanById(state, e.people[0])?.peopleId),
    }));
  // r5 C-HISTORY: structured records keep who, where, witnesses, cause and consequences
  // for the same season. They are views of public events, never private thoughts.
  const historical: ChronicleEventView[] = historyEventsBetween(state, tickFrom, tickTo)
    .filter((e) => e.type !== 'whisper' && e.type !== 'thought')
    .slice(-80)
    .map((e) => ({
      type: 'event',
      year: e.year,
      text: e.summary.replace(/\.+$/, ''),
      eventId: e.id,
      kind: e.type,
      tick: e.tick,
      ...peopleOf(e.peopleIds[0]),
      who: e.humanIds.map((id) => humanName(state, id)),
      ...(e.place?.label ? { where: e.place.label } : {}),
      ...(e.witnessIds.length > 0 ? { witnesses: e.witnessIds.length } : {}),
      ...(e.cause ? { cause: e.cause } : {}),
      ...(e.consequences.length > 0 ? { consequences: e.consequences } : {}),
      ...(e.beliefEffects.length > 0 ? { beliefEffects: e.beliefEffects } : {}),
      ...(e.relationshipEffects.length > 0 ? { relationshipEffects: e.relationshipEffects } : {}),
    }));
  const seen = new Set(publicEvents.map((e) => `${e.year}:${e.text}`));
  const events: ChronicleEventView[] = [...publicEvents];
  for (const h of historical) {
    const key = `${h.year}:${h.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    events.push(h);
  }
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
