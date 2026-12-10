import type { Sim } from './sim.js';

/** Chance multipliers used by later test hooks; empty in P1. */
export function setChanceMultiplierValue(sim: Sim, _key: string, _x: number): void {
  void sim;
  throw new Error('not_implemented');
}

export function forceTensionValue(sim: Sim, _peopleId: number, _value: number, _days: number): void {
  void sim;
  throw new Error('not_implemented');
}
