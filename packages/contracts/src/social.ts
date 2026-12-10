import type { Bond } from './human.js';

/** directed: how `from` regards `to` (A's distrust of B never changes B's trust of A) */
export interface Regard { from: number; to: number; affinity: number; trust: number; respect: number }
/** symmetric facts about a pair (a < b) */
export interface Tie { a: number; b: number; familiarity: number; bond: Bond }
// defaults: affinity 0, trust 20, respect 20, familiarity 0, bond 'none'
export const REGARD_DEFAULTS = { affinity: 0, trust: 20, respect: 20 } as const;
export const TIE_DEFAULTS = { familiarity: 0, bond: 'none' as Bond };

export function tieKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}
export function regardKey(from: number, to: number): string {
  return `${from}>${to}`;
}
