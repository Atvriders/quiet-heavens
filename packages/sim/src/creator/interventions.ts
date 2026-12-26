import { ACT_LABELS, INTERVENTION_ACTS, TICKS_PER_DAY, type InterventionAct, type InterventionTally, type SimEvent } from '@qh/contracts';
import type { ActState, WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { worldFaith } from '../metrics/faith.js';

/** ext: r3 C-INTERVENTIONS — what the Creator changed in the world. */
export type InterventionKind = 'miracle' | 'sign' | 'herald' | 'herald_idea';

/** ext: r6 C-COUNTER §2: how many acts are kept with what came of them. */
export const ACTS_KEPT = 500;
const FAITH_LATER = 10 * TICKS_PER_DAY;
const FAITH_WINDOW = 2 * TICKS_PER_DAY;

export const kindOfAct = (act: InterventionAct): InterventionKind => (act === 'sign' || act === 'herald' || act === 'herald_idea' ? act : 'miracle');

export interface ActDetail {
  targetId?: number | null;
  place?: { x: number; y: number } | null;
  witnesses?: number | null;
  prayersAnswered?: number;
  promisesKept?: number;
  /** the world's faith before the act (one place after the point); worked out here when it is left out */
  faithBefore?: number;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * C-INTERVENTIONS / C-COUNTER: every wonder, moved sign, the Herald's creation and each
 * Herald idea adds 1 to the counter, to the count of its kind, and leaves one Ledger entry.
 * Messages are not interventions.
 */
export function recordIntervention(state: WorldState, act: InterventionAct, refId: number, detail: ActDetail = {}): SimEvent {
  state.interventions = (state.interventions ?? 0) + 1;
  const row = ((state.interventionTally ??= {})[act] ??= { count: 0, firstTick: state.tick, lastTick: state.tick });
  row.count += 1;
  row.lastTick = state.tick;
  const { targetId = null, place = null, witnesses = null, prayersAnswered = 0, promisesKept = 0 } = detail;
  const acts = (state.acts ??= []);
  acts.push({ tick: state.tick, act, targetId, x: place?.x ?? null, y: place?.y ?? null, witnesses, prayersAnswered, promisesKept, faithBefore: detail.faithBefore ?? round1(worldFaith(state)), faithAfter10d: null });
  if (acts.length > ACTS_KEPT) acts.splice(0, acts.length - ACTS_KEPT);
  return emit(state, 'intervention.counted', { kind: kindOfAct(act), refId, act });
}

/** C-COUNTER §2: ten days later the world's faith is written next to the act; a time skip leaves it unknown. */
export function actsDaily(state: WorldState): void {
  if (!state.acts?.some((a) => a.faithAfter10d === null)) return;
  const faith = round1(worldFaith(state));
  for (const a of state.acts) {
    if (a.faithAfter10d !== null) continue;
    const age = state.tick - a.tick;
    if (age >= FAITH_LATER && age < FAITH_LATER + FAITH_WINDOW) a.faithAfter10d = faith;
  }
}

export function interventionTally(state: WorldState): InterventionTally {
  const acts = INTERVENTION_ACTS.map((act) => ({ act, count: 0, firstTick: null, lastTick: null, ...state.interventionTally?.[act] }));
  const total = state.interventions ?? 0;
  const last = Math.max(...acts.map((a) => a.lastTick ?? -1));
  return { total, acts, uncounted: total - acts.reduce((n, a) => n + a.count, 0), lastTick: last < 0 ? null : last };
}

/** The sentence of one act, as the Ledger and the list show it: "Rain, for Ash.", "A spring, at 34, 51." */
export function actSummary(state: WorldState, a: Pick<ActState, 'act' | 'targetId' | 'x' | 'y'>): string {
  const name = a.targetId === null ? undefined : state.humans.find((h) => h.id === a.targetId)?.name;
  return `${ACT_LABELS[a.act]}${name ? `, for ${name}` : a.x !== null ? `, at ${a.x}, ${a.y}` : ''}.`;
}
