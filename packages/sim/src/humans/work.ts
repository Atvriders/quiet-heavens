import type { ActionKind } from '@qh/contracts';
import type { Human } from './model.js';
import type { WorldState } from '../core/state.js';

export const exclusiveWork: ReadonlySet<ActionKind> = new Set(['PLANT', 'TEND', 'HARVEST', 'REPAIR', 'HERD']);

// Transient only. Rebuild before the first tick to reconcile older saves without
// changing a single byte when a world is merely opened and saved again.
const assignments = new WeakMap<WorldState, Map<number, Human>>();

export function initializeWork(state: WorldState): void {
  const jobs = new Map<number, Human>();
  assignments.set(state, jobs);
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

// Keep references so changes to condition, crops and fire are visible immediately.
type Structure = WorldState['structures'][number];
const grouped = new WeakMap<
  WorldState,
  { tick: number; length: number; all: Structure[]; kinds: Map<string, Structure[]> }
>();
export function workSites(state: WorldState, kind: string): readonly Structure[] {
  let cache = grouped.get(state);
  if (
    !cache ||
    cache.tick !== state.tick ||
    cache.length !== state.structures.length ||
    cache.all !== state.structures
  ) {
    cache = { tick: state.tick, length: state.structures.length, all: state.structures, kinds: new Map() };
    for (const s of state.structures) {
      if (s.builtTick === null) {
        const pending = cache.kinds.get('pending');
        if (pending) pending.push(s);
        else cache.kinds.set('pending', [s]);
      }
      const list = cache.kinds.get(s.kind);
      if (list) list.push(s);
      else cache.kinds.set(s.kind, [s]);
    }
    grouped.set(state, cache);
  }
  return cache.kinds.get(kind) ?? [];
}
const worn = new WeakMap<WorldState, { tick: number; list: Structure[] }>();
/** What needed repair when somebody first looked in this tick; most of the time that is nothing at all. */
export function wornSites(state: WorldState): readonly Structure[] {
  let now = worn.get(state);
  if (now?.tick !== state.tick) worn.set(state, (now = { tick: state.tick, list: state.structures.filter((s) => s.builtTick !== null && s.condition < 50) }));
  return now.list;
}
/** The nearest structure that fits, within reach of home and not already somebody else's job. */
export function nearestWork(
  state: WorldState,
  h: Human,
  fits: (s: WorldState['structures'][number]) => boolean,
  job: ActionKind | null,
): WorldState['structures'][number] | undefined {
  let best: WorldState['structures'][number] | undefined;
  let distance = Infinity;
  const options =
    job === 'REPAIR'
      ? state.structures
      : workSites(state, job === 'HERD' ? 'pen' : job === null ? 'fire_pit' : 'field');
  for (const s of options) {
    if (!fits(s) || Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) > WORK_REACH) continue;
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d < distance && (!job || !occupied(state, h, s.id))) {
      best = s;
      distance = d;
    }
  }
  return best;
}
