import type { ActionKind } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { startAction } from '../humans/actions.js';
import { ageOf, stageAtLeast, stageFor, type Human, type TargetRef } from '../humans/model.js';
import { getRegardRaw, tieBetween } from '../social/relationships.js';
import { summitOf } from './summit.js';

type SignPlace = 'summit' | 'riverbed';

function pointOf(state: WorldState, target: TargetRef | null): [number, number] | null {
  if (!target) return null;
  if (target.kind === 'tile') return [target.x, target.y];
  if (target.kind === 'landmark') {
    const l = state.map?.landmarks.find((o) => o.id === target.id);
    return l ? [l.x, l.y] : null;
  }
  if (target.kind === 'node') {
    const n = state.nodes.find((o) => o.id === target.id);
    return n ? [n.x, n.y] : null;
  }
  return null;
}

function placeOf(state: WorldState, at: [number, number]): SignPlace | null {
  const [sx, sy] = summitOf(state);
  if (Math.max(Math.abs(sx - at[0]), Math.abs(sy - at[1])) <= 1) return 'summit';
  if ((state.map?.riverbedSigil ?? []).some(([x, y]) => Math.max(Math.abs(x - at[0]), Math.abs(y - at[1])) <= 3)) return 'riverbed';
  return null;
}

function sawSignThere(h: Human, place: SignPlace): boolean {
  return place === 'summit' ? h.belief.sightings.summit !== null : h.belief.sightings.riverbed !== null;
}

function trustedBy(h: Human, leader: Human, state: WorldState): { ok: boolean; trust: number } {
  const trust = getRegardRaw(state, h.id, leader.id).trust;
  const tie = tieBetween(state, h.id, leader.id);
  const kin =
    h.partnerId === leader.id ||
    h.parents.includes(leader.id) ||
    h.children.includes(leader.id) ||
    leader.parents.includes(h.id) ||
    leader.children.includes(h.id);
  return { ok: trust >= 60 || kin || tie?.bond === 'friend', trust };
}

/**
 * ext: r6 C-SUMMIT §5: somebody who knows the sign takes up to three trusted
 * adults with them to a place where they have not seen it.
 */
export function takeAlong(state: WorldState, leader: Human, target: TargetRef | null): Human[] {
  if (!leader.alive || leader.belief.awareness < 2) return [];
  const at = pointOf(state, target);
  if (!at) return [];
  const place = placeOf(state, at) ?? 'summit';
  const chosen = state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== leader.id &&
        stageAtLeast(stageFor(ageOf(h, state.tick)), 'adult') &&
        h.action?.kind !== 'SLEEP' &&
        Math.min(h.needs.satiety, h.needs.hydration, h.needs.energy, h.needs.warmth, h.needs.health) >= 40 &&
        Math.max(Math.abs(h.x - leader.x), Math.abs(h.y - leader.y)) <= 12 &&
        !sawSignThere(h, place),
    )
    .map((h) => ({ h, ...trustedBy(h, leader, state) }))
    .filter((c) => c.ok)
    .sort((a, b) => b.trust - a.trust || a.h.id - b.h.id)
    .slice(0, 3);
  if (chosen.length === 0) return [];
  const action: ActionKind =
    leader.action?.kind === 'EXPLORE' || place === 'riverbed' ? 'EXPLORE' : 'CLIMB';
  for (const { h } of chosen) {
    h.shownBy = leader.id;
    const started = h.action === null ? startAction(state, h, action, target) : false;
    if (!started) {
      h.forcedAction = action;
      h.forcedTarget = target;
    }
  }
  return chosen.map((c) => c.h);
}

/** ext: r6 C-SUMMIT §5: five times the chance for somebody shown the sign beside their guide. */
export function shownMultiplier(state: WorldState, h: Human): number {
  if (h.shownBy === undefined) return 1;
  const leader = state.humans.find((o) => o.id === h.shownBy && o.alive);
  if (!leader) return 1;
  return Math.max(Math.abs(leader.x - h.x), Math.abs(leader.y - h.y)) <= 3 ? 5 : 1;
}
