import { fnv1a64Hex } from './core/canonical.js';
import { decodeUtf8 } from './core/canonical.js';
import type { Sim } from './sim.js';
import { forceWeatherRegime } from './weather/hooks.js';
import type { Regime } from '@qh/contracts';
import { setChanceMultiplierValue } from './testingSupport.js';
import { forceTensionValue } from './testingSupport.js';

/** Hash of the full state, for determinism tests. */
export function stateHash(sim: Sim): string {
  return fnv1a64Hex(decodeUtf8(sim.snapshot()));
}

export function forceWeatherRegimeFor(sim: Sim, regime: Regime, days: number): void {
  forceWeatherRegime(sim, regime, days);
}

/** Test hook: bias probability rolls of a stream (P2+). */
export function setChanceMultiplier(sim: Sim, key: string, x: number): void {
  setChanceMultiplierValue(sim, key, x);
}

/** Test hook: force a people's tension (P5). */
export function forceTension(sim: Sim, peopleId: number, value: number, days: number): void {
  forceTensionValue(sim, peopleId, value, days);
}

export { forceWeatherRegime };
