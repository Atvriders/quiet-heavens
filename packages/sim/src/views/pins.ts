import { calendarAt } from '@qh/contracts';
import type { PinView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

function monumentHistoryIds(state: WorldState, x: number, y: number, makerId: number | null): number[] {
  const ids: number[] = [];
  for (const e of state.history ?? []) {
    const atSite = e.place !== null && e.place.x === x && e.place.y === y;
    const byMaker = makerId !== null && e.humanIds.includes(makerId);
    if (atSite || byMaker) ids.push(e.id);
  }
  return ids.slice(-20);
}

/** P5.8 map pins: idols, tombs, temples and steles with their names, years and monument evidence. */
export function pinsFor(state: WorldState): PinView[] {
  const pins: PinView[] = [];
  let idolsSeen = 0;
  for (const a of state.artifacts) {
    if (a.kind !== 'idol') continue;
    const year = calendarAt(a.createdTick).year;
    const deity = a.deityId !== null ? state.deities.find((d) => d.id === a.deityId) : undefined;
    const maker = state.humans.find((h) => h.id === a.makerId);
    const label = idolsSeen === 0 ? `first idol \u00b7 Year ${year}` : `${deity?.name ?? 'idol'} \u00b7 Year ${year}`;
    idolsSeen += 1;
    pins.push({
      id: a.id, kind: 'idol', label, x: a.x, y: a.y, year,
      artifactId: a.id,
      peopleId: a.peopleId ?? maker?.peopleId ?? deity?.peopleId ?? null,
      makerId: a.makerId,
      deityId: a.deityId,
      storyId: a.storyId ?? null,
      text: a.text ?? null,
      condition: a.condition ?? 100,
      builtTick: a.createdTick,
      historyEventIds: monumentHistoryIds(state, a.x, a.y, a.makerId),
    });
  }
  // ext: r3 C-STRUCTURES — tablets and ships are visible on the map; steles are monuments too.
  for (const a of state.artifacts) {
    if (a.kind !== 'tablet' && a.kind !== 'stele') continue;
    const year = calendarAt(a.createdTick).year;
    const maker = state.humans.find((h) => h.id === a.makerId);
    pins.push({
      id: a.id, kind: a.kind, label: `${a.kind} \u00b7 Year ${year}`, x: a.x, y: a.y, year,
      artifactId: a.id,
      peopleId: a.peopleId ?? maker?.peopleId ?? null,
      makerId: a.makerId,
      deityId: a.deityId,
      storyId: a.storyId ?? null,
      text: a.text ?? null,
      condition: a.condition ?? 100,
      builtTick: a.createdTick,
      historyEventIds: monumentHistoryIds(state, a.x, a.y, a.makerId),
    });
  }
  for (const s of state.structures) {
    if (s.builtTick === null) continue;
    const year = calendarAt(s.builtTick).year;
    const builder = state.humans.find((h) => h.id === s.builderId);
    const owner = state.humans.find((h) => h.id === s.ownerId);
    const nearby = state.settlements
      .slice()
      .sort((a, b) => Math.max(Math.abs(a.x - s.x), Math.abs(a.y - s.y)) - Math.max(Math.abs(b.x - s.x), Math.abs(b.y - s.y)) || a.id - b.id)[0];
    const peopleId = owner?.peopleId ?? builder?.peopleId ?? (nearby && Math.max(Math.abs(nearby.x - s.x), Math.abs(nearby.y - s.y)) <= 12 ? nearby.peopleId : null);
    const base = {
      structureId: s.id,
      peopleId,
      makerId: s.builderId,
      condition: s.condition,
      builtTick: s.builtTick,
      historyEventIds: monumentHistoryIds(state, s.x, s.y, s.builderId),
    };
    if (s.kind === 'temple') pins.push({ id: s.id, kind: 'temple', label: `temple \u00b7 Year ${year}`, x: s.x, y: s.y, year, ...base });
    if (s.kind === 'tomb') {
      const body = state.humans.find((h) => h.id === s.data.bodyId);
      pins.push({ id: s.id, kind: 'tomb', label: `tomb of ${body?.name ?? 'the dead'} \u00b7 Year ${year}`, x: s.x, y: s.y, year, ...base });
    }
    if (s.kind === 'ship') {
      pins.push({
        id: s.id,
        kind: 'ship',
        label: `${s.data.great === 1 ? 'great ship' : 'ship'}${s.data.floating === 1 ? ' (afloat)' : ''} \u00b7 Year ${year}`,
        x: s.x,
        y: s.y,
        year,
        ...base,
      });
    }
    if (s.kind === 'stele') {
      pins.push({ id: s.id, kind: 'stele', label: `stele \u00b7 Year ${year}`, x: s.x, y: s.y, year, ...base });
    }
  }
  return pins;
}
