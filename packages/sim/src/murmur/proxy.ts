import type { WorldState } from '../core/state.js';
import { ageOf, type Human } from '../humans/model.js';

/**
 * P6.3 proxy prophecy (C-MURMUR): a weather whisper to an eligible adult arms
 * an idea hint for their next PLAN or REACT ("announce what you sensed").
 * The mind decides whether to PROPHESY.
 */
export const PROXY_PRIDE_MIN = 0.6;
export const PROXY_INFLUENCE_MIN = 0.5;
export const PROXY_ROLES = ['priest', 'chief', 'prophet'] as const;
export const PROXY_ADULT_AGE = 16;
export const PROXY_IDEA_HINT = 'You sensed a change in the sky. Stand before the people and prophesy it.';

/** Eligible: an adult with pride > 0.6 and a priest/chief/prophet role, or influence ≥ 0.5. */
export function isProxyEligible(state: WorldState, h: Human): boolean {
  if (!h.alive) return false;
  if (ageOf(h, state.tick) < PROXY_ADULT_AGE) return false;
  const proudRole = PROXY_ROLES.some((r) => h.roles.includes(r)) && h.traits.pride > PROXY_PRIDE_MIN;
  const ambitious = h.influence >= PROXY_INFLUENCE_MIN;
  return proudRole || ambitious;
}

/** Called when a whisper is placed: a perceived weather whisper arms the hint on an eligible target. */
export function maybeAttachProxyIdea(
  state: WorldState,
  target: Human,
  whisper: { tactic: string; perceived: boolean },
): boolean {
  if (whisper.tactic !== 'weather' || !whisper.perceived) return false;
  if (!isProxyEligible(state, target)) return false;
  target.proxyIdea = PROXY_IDEA_HINT;
  return true;
}

/** Consumes the hint when the target's next PLAN or REACT request is built. */
export function takeProxyIdea(h: Human): string | null {
  const hint = h.proxyIdea ?? null;
  h.proxyIdea = undefined;
  return hint;
}
