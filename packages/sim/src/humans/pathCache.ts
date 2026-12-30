import type { PathFinder } from './path.js';

/** Path finder cache per world; kept apart so structure code does not import the whole path graph. */
export const finders = new WeakMap<object, PathFinder>();
/** Door walkers ignore the flood's depth; they still cannot cross old water. */
export const walkFinders = new WeakMap<object, PathFinder>();
/** Goes up whenever finders are forgotten, so quick last-state caches let go too. */
export let pathCacheRevision = 0;

export function forgetPaths(state: object): void {
  finders.delete(state);
  walkFinders.delete(state);
  pathCacheRevision++;
}
