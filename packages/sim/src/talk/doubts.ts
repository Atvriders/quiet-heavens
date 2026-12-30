import { NEEDS, type ActionKind, type Doubt, type NamedId } from '@qh/contracts';
import { humanById } from '../core/humansIndex.js';
import type { WorldState } from '../core/state.js';
import { foodUnits } from '../humans/items.js';
import { ageOf, stageFor, type Human } from '../humans/model.js';
import { kinOf } from '../humans/life.js';
import { needsRoof, nearbyGame } from '../humans/actions.js';
import { regardBetween, tieNeighbors } from '../social/relationships.js';
import { lacksOf, nextStep } from './means.js';

/** C-ADVICE (round 7): what somebody could really be unsure about today. It only looks. */
const named = (h: Human): NamedId => ({ id: h.id, name: h.name });
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const KIN_NOT_LIKED: ReadonlySet<string> = new Set(['parent', 'child', 'sibling', 'partner']);

export function doubtsOf(state: WorldState, h: Human): Doubt[] {
  if (!h.alive || ageOf(h, state.tick) < 16) return [];
  const lacks = new Set(lacksOf(state, h).map((l) => l.act));
  const out: Doubt[] = [];
  const add = (what: Doubt['what'], who: NamedId | null = null, thing: string | null = null): void => {
    if (out.length < 3) out.push({ what, who, thing });
  };
  const can = (act: ActionKind): boolean => !lacks.has(act);

  // 1. makeup: an open quarrel.
  if (can('TALK')) {
    let best: Human | null = null;
    for (const tie of tieNeighbors(state, h.id)) {
      if (!tie.quarrel) continue;
      const o = humanById(state, tie.a === h.id ? tie.b : tie.a);
      if (o && o.alive && (best === null || o.id < best.id)) best = o;
    }
    if (best) add('makeup', named(best));
  }

  // 2. court: somebody they like at 25 or more, both free, as COURT asks for.
  if (can('COURT') && stageFor(ageOf(h, state.tick)) === 'adult' && h.partnerId === null) {
    let best: Human | null = null;
    let bestAffinity = 24;
    let bestDistance = Infinity;
    for (const o of state.humans) {
      if (!o.alive || o.id === h.id || o.partnerId !== null || stageFor(ageOf(o, state.tick)) !== 'adult') continue;
      if (o.sex === h.sex || KIN_NOT_LIKED.has(kinOf(state, h, o)) || o.action?.kind === 'SLEEP') continue;
      const affinity = regardBetween(state, h.id, o.id)?.affinity ?? 0;
      if (affinity < 25) continue;
      const d = far(o, h);
      if (affinity > bestAffinity || (affinity === bestAffinity && (d < bestDistance || (d === bestDistance && (best === null || o.id < best.id))))) {
        best = o;
        bestAffinity = affinity;
        bestDistance = d;
      }
    }
    if (best) add('court', named(best));
  }

  // 3. gift: somebody within 8 tiles hungry and with nothing to eat, while they carry 4 units.
  if (can('TALK') && foodUnits(h) >= 4) {
    let best: Human | null = null;
    let bestSatiety = 60;
    let bestDistance = Infinity;
    for (const o of state.humans) {
      if (!o.alive || o.id === h.id) continue;
      const d = far(o, h);
      if (d > 8 || o.needs.satiety >= 60 || foodUnits(o) !== 0) continue;
      if (o.needs.satiety < bestSatiety || (o.needs.satiety === bestSatiety && (d < bestDistance || (d === bestDistance && (best === null || o.id < best.id))))) {
        best = o;
        bestSatiety = o.needs.satiety;
        bestDistance = d;
      }
    }
    if (best) add('gift', named(best));
  }

  // 4. teach: a child, brother or sister from 6 years on who does not know something they know.
  if (can('TEACH')) {
    let best: Human | null = null;
    let bestThing: string | null = null;
    for (const o of state.humans) {
      if (!o.alive || o.id === h.id || ageOf(o, state.tick) < 6) continue;
      const kin = kinOf(state, h, o);
      if (kin !== 'child' && kin !== 'sibling') continue;
      const thing = h.knowledge.find((d) => !o.knowledge.includes(d));
      if (thing !== undefined && (best === null || o.id < best.id)) {
        best = o;
        bestThing = thing;
      }
    }
    if (best) add('teach', named(best), bestThing);
  }

  // 5. build: no roof of their own.
  if (can('BUILD') && needsRoof(state, h)) add('build');

  // 6. hunt: food for less than 3 days and a herd they can reach.
  if (can('HUNT') && foodUnits(h) < 3) {
    const step = nextStep(state, h, 'HUNT', null, true);
    if (typeof step !== 'string' && nearbyGame(state, h, 40) !== undefined) add('hunt');
  }

  // 7. rest: energy below 35.
  if (can('REST') && h.needs.energy < 35) add('rest');

  // 8. explore: curiosity from 0.6 on and no need below 50.
  if (can('EXPLORE') && h.traits.curiosity >= 0.6 && NEEDS.every((n) => h.needs[n] >= 50)) add('explore');
  return out;
}
