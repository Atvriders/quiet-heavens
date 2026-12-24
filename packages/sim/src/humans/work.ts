import type { ActionKind } from '@qh/contracts';
import type { Human } from './model.js';
import type { WorldState } from '../core/state.js';

export const exclusiveWork: ReadonlySet<ActionKind> = new Set(['PLANT', 'TEND', 'HARVEST', 'REPAIR', 'HERD']);

// Transient only. Rebuild before the first tick to reconcile older saves without
// changing a single byte when a world is merely opened and saved again.
const assignments = new WeakMap<WorldState, Map<number, Human>>();

export function beginWorkTick(state: WorldState): void {
  let jobs = assignments.get(state);
  if (!jobs) {
    jobs = new Map();
    assignments.set(state, jobs);
  }
  jobs.clear();
  for (const h of state.humans) {
    const a = h.action;
    if (
      !h.alive ||
      a?.target?.kind !== 'structure' ||
      a.target.id === undefined ||
      !exclusiveWork.has(a.kind)
    )
      continue;
    const id = a.target.id;
    if (!jobs.has(id)) {
      jobs.set(id, h);
      continue;
    }
    const step = typeof a.data?.planIndex === 'number' ? h.planSteps[a.data.planIndex] : null;
    if (step?.fate === 'begun') step.fate = 'dropped';
    h.action = null;
    h.path = null;
  }
}

export function reserveWork(state: WorldState, h: Human): void {
  const a = h.action;
  if (a?.target?.kind === 'structure' && a.target.id !== undefined && exclusiveWork.has(a.kind))
    assignments.get(state)?.set(a.target.id, h);
}

/** Include workers still travelling. Fire pits can be shared for cooking. */
export function occupied(state: WorldState, h: Human, id: number): boolean {
  const busy = (o: Human) =>
    o !== h &&
    o.alive &&
    o.action?.target?.kind === 'structure' &&
    o.action.target.id === id &&
    exclusiveWork.has(o.action.kind);
  const jobs = assignments.get(state);
  if (!jobs) return state.humans.some(busy);
  const owner = jobs.get(id);
  return !!owner && busy(owner);
}

/** How far from home people work a field, a pen or a common fire. */
export const WORK_REACH = 24;

/** The nearest structure that fits, within reach of home and not already somebody else's job. */
export function nearestWork(
  state: WorldState,
  h: Human,
  fits: (s: WorldState['structures'][number]) => boolean,
  job: ActionKind | null,
): WorldState['structures'][number] | undefined {
  let best: WorldState['structures'][number] | undefined;
  let distance = Infinity;
  for (const s of state.structures) {
    if (!fits(s) || Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) > WORK_REACH) continue;
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d < distance && (!job || !occupied(state, h, s.id))) {
      best = s;
      distance = d;
    }
  }
  return best;
}
