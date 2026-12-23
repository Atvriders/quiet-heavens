import type { HistoricalEventView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/** ext: r5 C-HISTORY — history with readable names, including dead participants. */
export function historyView(state: WorldState): HistoricalEventView[] {
  const peopleNames: Record<string, string> = {};
  for (const p of state.people) peopleNames[String(p.id)] = p.name;
  const humanNameById = new Map<number, string>();
  for (const h of state.humans) humanNameById.set(h.id, h.name);
  return (state.history ?? []).map((e) => {
    const humanNames: Record<string, string> = {};
    for (const id of e.humanIds) humanNames[String(id)] = humanNameById.get(id) ?? 'someone';
    for (const id of e.witnessIds) humanNames[String(id)] = humanNameById.get(id) ?? 'someone';
    const eventPeopleNames: Record<string, string> = {};
    for (const id of e.peopleIds) eventPeopleNames[String(id)] = peopleNames[String(id)] ?? 'a people';
    return {
      ...e,
      humanIds: [...e.humanIds],
      peopleIds: [...e.peopleIds],
      witnessIds: [...e.witnessIds],
      place: e.place ? { ...e.place } : null,
      consequences: [...e.consequences],
      beliefEffects: [...e.beliefEffects],
      relationshipEffects: [...e.relationshipEffects],
      humanNames,
      peopleNames: eventPeopleNames,
    };
  });
}
