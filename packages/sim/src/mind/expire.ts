import type { MindRequest } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/**
 * The last tick of the calendar day that contains `tick`. Tick 0 is 06:00, so
 * a day runs from 06:00 to 00:00 and ends 36 ticks before the next 144 multiple.
 */
export function dayEndTick(tick: number): number {
  const dayIndex = Math.floor((36 + tick) / 144);
  return 144 * (dayIndex + 1) - 36;
}

export function dayStartTick(tick: number): number {
  const dayIndex = Math.floor((36 + tick) / 144);
  return dayIndex === 0 ? 0 : 144 * dayIndex - 36;
}

/** C-LOD expiry table. Expired results are dropped and the template applies. */
export function expiredAt(req: MindRequest, state: WorldState): boolean {
  const t = state.tick;
  switch (req.kind) {
    case 'PLAN':
      return t > dayEndTick(req.createdTick);
    case 'REACT':
      return t > req.createdTick + 2 * 144;
    case 'CONVERSE_SCENE':
    case 'CONVERSE_TURN': {
      if (t > req.createdTick + 36) return true;
      const people = req.subjects.map((id) => state.humans.find((h) => h.id === id));
      if (people.some((p) => p === undefined || !p.alive)) return true;
      if (people.length === 2) {
        const [a, b] = people as [NonNullable<(typeof people)[0]>, NonNullable<(typeof people)[0]>];
        if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) > 4) return true;
      }
      return false;
    }
    case 'REFLECT':
      return t > req.createdTick + 3 * 144;
    case 'DECIDE': {
      const deadline = req.payload.deadlineTick;
      return typeof deadline === 'number' ? t > deadline : false;
    }
    case 'RETELL':
      return t > req.createdTick + 144;
    case 'MURMUR_PLAN':
      return t > req.createdTick + 3 * 144;
    default:
      return false;
  }
}
