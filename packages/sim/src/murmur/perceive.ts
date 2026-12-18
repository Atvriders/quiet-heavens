import { Rng, TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';

/** C-MURMUR: a kin death within the last 10 game days strains a person. */
export function kinDeathWithin10Days(state: WorldState, h: Human): boolean {
  return h.kinDeathTick !== undefined && state.tick - h.kinDeathTick <= 10 * TICKS_PER_DAY;
}

/**
 * C-MURMUR perception:
 * p = clamp(0.25 + 0.5·(1 − faith/100) + 0.2·anxiety − 0.15·diligence
 *           + 0.15·[satiety < 30 or kin death within 10 days], 0.05, 0.95)
 */
export function perceptionChance(state: WorldState, h: Human): number {
  const strain = h.needs.satiety < 30 || kinDeathWithin10Days(state, h) ? 0.15 : 0;
  const p =
    0.25 +
    0.5 * (1 - h.belief.faith / 100) +
    0.2 * h.traits.anxiety -
    0.15 * h.traits.diligence +
    strain;
  return Math.max(0.05, Math.min(0.95, p));
}

/**
 * Exactly one roll per whisper, on the `murmur` RNG stream. The caller emits
 * the `whisper` event with the outcome.
 */
export function rollPerception(state: WorldState, h: Human): boolean {
  const rng = new Rng([...state.rng.murmur!] as [number, number, number, number]);
  const roll = rng.next();
  state.rng.murmur = rng.s;
  return roll < perceptionChance(state, h);
}
