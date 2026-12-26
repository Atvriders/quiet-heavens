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

const counts = new WeakMap<WorldState, { tick: number; arr: WorldState['humans']; len: number; living: number }>();
/** How many are alive. The dead stay in state.humans for their graves, their stories and their families. */
export function livingCount(state: WorldState): number {
  let hit = counts.get(state);
  if (!hit || hit.tick !== state.tick || hit.arr !== state.humans || hit.len !== state.humans.length) {
    hit = { tick: state.tick, arr: state.humans, len: state.humans.length, living: state.humans.reduce((n, h) => n + (h.alive ? 1 : 0), 0) };
    counts.set(state, hit);
  }
  return hit.living;
}

/** Death changes neither the tick nor the length of the array. */
export function invalidateLivingCount(state: WorldState): void {
  counts.delete(state);
}
