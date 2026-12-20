import type { SimEvent } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';

/** ext: r3 C-INTERVENTIONS — what the Creator changed in the world. */
export type InterventionKind = 'miracle' | 'sign' | 'herald' | 'herald_idea';

/**
 * C-INTERVENTIONS: every miracle, moved sign, the Herald's creation and each
 * Herald idea adds 1 to the counter and leaves one Ledger entry. Messages are
 * not interventions.
 */
export function recordIntervention(
  state: WorldState,
  kind: InterventionKind,
  refId: number,
): SimEvent {
  state.interventions ??= 0; // snapshots written before round 3
  state.interventions += 1;
  return emit(state, 'intervention.counted', { kind, refId });
}
