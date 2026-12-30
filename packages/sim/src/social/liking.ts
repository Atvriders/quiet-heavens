import type { WorldState } from '../core/state.js';
import { livingCount } from '../core/humansIndex.js';
import type { Human } from '../humans/model.js';

/**
 * C-LIKING (round 7): how much one person takes to another when nothing special happens between them: an accident of hearts,
 * their natures, and kinship. It is worked out, stored nowhere and draws no random numbers. Up to 2.1.1 every hour in
 * company made people like each other more, up to the maximum, so that everybody was everybody's best friend.
 */

/** Nobody dislikes another one more than this without a reason; beyond it there has been a quarrel. */
export const COLD = -15;
/** With fewer people than this on the island they are glad of each other. */
const FEW = 24;
export const fewness = (living: number): number => Math.max(0, FEW - living);
/** So far beyond their sympathy a good talk can still bring them. */
export const TALKED_CLOSER = 40;

function chance(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x165667b1, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The part that never changes, -55 to 55: what is between the two of them, and what only `a` sees in `b`. */
export function hearts(state: WorldState, a: number, b: number): number {
  return 70 * (chance(state.worldSeed, Math.min(a, b), Math.max(a, b)) - 0.5) + 40 * (chance(state.worldSeed ^ 0x5bd1e995, a, b) - 0.5);
}

const natures = new WeakMap<WorldState, number>();
/** Goes up whenever somebody's nature has changed: whoever keeps what follows from it then works it out again. */
export const naturesOf = (state: WorldState): number => natures.get(state) ?? 0;
/** To be called by whatever changes the `traits` of somebody who lives already: growing up does it once a day, a reflection of the AI modes now and then. */
export const natureChanged = (state: WorldState): void => void natures.set(state, naturesOf(state) + 1);

/** What is the same for both: how alike they are, whether they belong together, and how few people there are. */
export function between(a: Human, b: Human, few: number): number {
  const p = a.traits;
  const q = b.traits;
  const unlike =
    (Math.abs(p.curiosity - q.curiosity) + Math.abs(p.diligence - q.diligence) + Math.abs(p.sociability - q.sociability) + Math.abs(p.empathy - q.empathy) +
      Math.abs(p.anxiety - q.anxiety) + Math.abs(p.pride - q.pride) + Math.abs(p.courage - q.courage)) / 7;
  const close = a.partnerId === b.id || b.partnerId === a.id ? 65 : areFamily(a, b) ? 45 : a.householdId !== null && a.householdId === b.householdId ? 15 : 0;
  return 16 + 60 * (0.28 - unlike) + close + few;
}

/** Parent and child, or children of the same mother or father. */
function areFamily(a: Human, b: Human): boolean {
  const [m, f] = b.parents;
  for (const p of a.parents) if (p !== null && p !== undefined && (p === b.id || p === m || p === f)) return true;
  return m === a.id || f === a.id;
}

/** ... and what `a` alone comes to feel for `b`: the kind like others more, and the kind and the modest are liked more. */
export function drawnTo(a: Human, b: Human, both: number, byHeart: number): number {
  const sum = both + byHeart + 24 * (a.traits.empathy - 0.5) + 16 * (b.traits.empathy - 0.5) - 12 * (b.traits.pride - 0.5);
  return Math.round((sum < COLD ? COLD : sum > 100 ? 100 : sum) * 10) / 10;
}

/** What `a` comes to feel for `b`, from -15 to 100. It is not the same both ways, but seldom very different. */
export function sympathy(state: WorldState, a: Human, b: Human): number {
  return drawnTo(a, b, between(a, b, fewness(livingCount(state))), hearts(state, a.id, b.id));
}

/** One more hour near each other: slowly to where they are drawn. What a quarrel has done takes long to wear off. */
export function drift(affinity: number, to: number): number {
  if (affinity < to) return Math.min(to, affinity + (affinity < 0 ? 0.05 : 0.5));
  return Math.max(to, affinity - 0.15);
}

/** What a good word between them is worth: the closer they already are for what draws them together, the less. */
export function warmed(state: WorldState, a: Human, b: Human, affinity: number, gain: number): number {
  const room = (sympathy(state, a, b) + TALKED_CLOSER - affinity) / TALKED_CLOSER;
  return Math.min(100, affinity + gain * Math.max(0, Math.min(1, room)));
}
