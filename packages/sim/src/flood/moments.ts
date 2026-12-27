import { WATER_MOMENTS, calendarAt } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';

/**
 * ext: r6 C-ECO-R6 §1 — the one place that speaks the WATER_MOMENTS sentences.
 * The first twelve people a day for each moment are asked to think about it;
 * everybody else remembers it.
 */
export function waterMoment(
  state: WorldState,
  key: keyof typeof WATER_MOMENTS,
  h: Human,
  other?: Human,
): void {
  if (!h.alive) return;
  const def = WATER_MOMENTS[key];
  const eventText = def.event.replace('{name}', other?.name ?? 'Somebody');
  const day = calendarAt(state.tick).dayIndex;
  if (!state.waterAsked || state.waterAsked.day !== day) {
    state.waterAsked = { day, count: {} };
  }
  const asked = state.waterAsked.count[key] ?? 0;
  if (asked < 12) {
    createMindRequest(state, 'REACT', [h], { eventText, salience: 9 }, { priority: 0 });
  } else {
    emitMemoryWrite(state, h.id, {
      kind: 'observation',
      text: eventText,
      importance: 7,
      core: false,
      tags: ['great_water'],
    });
  }
  state.waterAsked.count[key] = asked + 1;
}
