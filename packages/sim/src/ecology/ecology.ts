import { Rng, type WeatherDay } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { regrowNodes, burnDaily } from './nodes.js';
import { herdsDaily, herdsHourly } from './animals.js';

const ecologyRng = (state: WorldState) => new Rng([...state.rng.ecology!] as [number, number, number, number]);
const saveEcology = (state: WorldState, rng: Rng) => {
  state.rng.ecology = rng.s;
};

/** Daily ecology: regrowth, fire bookkeeping, herd bookkeeping. */
export function ecologyDaily(state: WorldState, day: WeatherDay): string[] {
  const events: string[] = [];
  regrowNodes(state, day);
  burnDaily(state, day, events);
  const rng = ecologyRng(state);
  herdsDaily(state, day, rng, events);
  saveEcology(state, rng);
  return events;
}

/** Hourly ecology: animal AI only, so positions change on hour boundaries. */
export function ecologyHourly(state: WorldState): string[] {
  const rng = ecologyRng(state);
  herdsHourly(state, rng);
  saveEcology(state, rng);
  return [];
}
