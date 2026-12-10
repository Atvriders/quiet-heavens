import type { SimEvent } from '@qh/contracts';
import type { WorldState } from './state.js';

/** Assigns a strictly increasing seq to every event of a world. */
export function emit(state: WorldState, type: string, payload: Record<string, unknown> = {}): SimEvent {
  const ev = { seq: state.eventSeq + 1, tick: state.tick, type, ...payload } as SimEvent;
  state.eventSeq += 1;
  state.eventBuffer?.push(ev);
  return ev;
}
