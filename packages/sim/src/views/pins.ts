import { calendarAt } from '@qh/contracts';
import type { PinView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/** P5.8 map pins: idols, tombs, temples and steles with their names and years. */
export function pinsFor(state: WorldState): PinView[] {
  const pins: PinView[] = [];
  let idolsSeen = 0;
  for (const a of state.artifacts) {
    if (a.kind !== 'idol') continue;
    const year = calendarAt(a.createdTick).year;
    const deity = a.deityId !== null ? state.deities.find((d) => d.id === a.deityId) : undefined;
    const label = idolsSeen === 0 ? `first idol \u00b7 Year ${year}` : `${deity?.name ?? 'idol'} \u00b7 Year ${year}`;
    idolsSeen += 1;
    pins.push({ id: a.id, kind: 'idol', label, x: a.x, y: a.y, year });
  }
  // ext: r3 C-STRUCTURES — tablets and ships are visible on the map.
  for (const a of state.artifacts) {
    if (a.kind !== 'tablet') continue;
    const year = calendarAt(a.createdTick).year;
    pins.push({ id: a.id, kind: 'tablet', label: `tablet \u00b7 Year ${year}`, x: a.x, y: a.y, year });
  }
  for (const s of state.structures) {
    if (s.builtTick === null) continue;
    const year = calendarAt(s.builtTick).year;
    if (s.kind === 'temple') pins.push({ id: s.id, kind: 'temple', label: `temple \u00b7 Year ${year}`, x: s.x, y: s.y, year });
    if (s.kind === 'tomb') {
      const body = state.humans.find((h) => h.id === s.data.bodyId);
      pins.push({ id: s.id, kind: 'tomb', label: `tomb of ${body?.name ?? 'the dead'} \u00b7 Year ${year}`, x: s.x, y: s.y, year });
    }
    if (s.kind === 'ship') {
      pins.push({
        id: s.id,
        kind: 'ship',
        label: `ship${s.data.floating === 1 ? ' (afloat)' : ''} \u00b7 Year ${year}`,
        x: s.x,
        y: s.y,
        year,
      });
    }
  }
  return pins;
}
