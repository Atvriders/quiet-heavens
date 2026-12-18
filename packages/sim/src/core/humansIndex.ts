import type { WorldState } from './state.js';
import type { Human } from '../humans/model.js';

interface Indexed {
  arr: WorldState['humans'];
  len: number;
  map: Map<number, Human>;
}
const indexes = new WeakMap<WorldState, Indexed>();

/** O(1) id lookup; the array stays source of truth (ids never change). */
export function humansById(state: WorldState): Map<number, Human> {
  let hit = indexes.get(state);
  if (!hit || hit.arr !== state.humans || hit.len !== state.humans.length) {
    const map = new Map<number, Human>();
    for (const h of state.humans) map.set(h.id, h);
    hit = { arr: state.humans, len: state.humans.length, map };
    indexes.set(state, hit);
  }
  return hit.map;
}

export function humanById(state: WorldState, id: number): Human | undefined {
  return humansById(state).get(id);
}
