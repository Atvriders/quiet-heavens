import { BIOMES, TICKS_PER_DAY } from '@qh/contracts';
import type { MobState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { emit } from '../core/events.js';
import { createMindRequest } from '../mind/triggers.js';
import { getRegardRaw } from '../social/relationships.js';

/** ext: r3 C-CANON 4 constants. */
export const RESCUE_RADIUS = 10;
export const RESCUE_MIN_AFFINITY = 30;
export const RESCUE_CHANCE = 0.15;
export const RESCUE_MAX = 3;
export const RESCUE_PULL_DISTANCE = 12;
export const RESCUE_WITNESS_DAYS = 90;

function within(ax: number, ay: number, bx: number, by: number, range: number): boolean {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by)) <= range;
}

function isServant(h: Human): boolean {
  return h.status === 'servant' || h.status === 'temple_servant';
}

/** C-CANON 4: witnessed the target's verified truth (a copy check or a sign). */
export function witnessedTargetTruth(state: WorldState, h: Human, target: Human): boolean {
  if ((state.copyCheckLog ?? []).some((c) => c.checkerId === target.id && c.witnessIds.includes(h.id))) {
    return true;
  }
  // A sign: both saw a recognised moved sign within the recent window.
  const cutoff = state.tick - RESCUE_WITNESS_DAYS * TICKS_PER_DAY;
  const recent = (state.signSeenLog ?? []).filter((s) => s.tick >= cutoff);
  return recent.some((s) => s.humanId === h.id) && recent.some((s) => s.humanId === target.id);
}

function isMessengerOrFollower(state: WorldState, target: Human): boolean {
  return (
    target.id === state.messengerId ||
    target.roles.includes('messenger') ||
    target.belief.messenger.status === 'follower'
  );
}

export function eligibleRescuers(state: WorldState, mob: MobState): Human[] {
  const target = state.humans.find((h) => h.id === mob.targetId && h.alive);
  if (!target) return [];
  return state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== target.id &&
        h.id !== mob.inciterId &&
        !mob.memberIds.includes(h.id) &&
        within(h.x, h.y, target.x, target.y, RESCUE_RADIUS) &&
        (getRegardRaw(state, h.id, target.id).affinity >= RESCUE_MIN_AFFINITY ||
          witnessedTargetTruth(state, h, target) ||
          isServant(h)),
    )
    .sort((a, b) => a.id - b.id);
}

/**
 * C-CANON 4: when a mob forms against a messenger or follower, up to three
 * eligible people within 10 tiles get DECIDE rescue_messenger (Eco p 0.15).
 */
export function requestRescueDecisions(state: WorldState, mob: MobState): void {
  const target = state.humans.find((h) => h.id === mob.targetId && h.alive);
  if (!target || !isMessengerOrFollower(state, target)) return;
  const rescuers = eligibleRescuers(state, mob).slice(0, RESCUE_MAX);
  for (const rescuer of rescuers) {
    if (
      state.mindRequests.some(
        (r) =>
          r.kind === 'DECIDE' &&
          r.payload.decision === 'rescue_messenger' &&
          r.subjects.includes(rescuer.id) &&
          r.payload.mobId === mob.id,
      )
    ) {
      continue;
    }
    createMindRequest(
      state,
      'DECIDE',
      [rescuer],
      {
        decision: 'rescue_messenger',
        mobId: mob.id,
        targetId: target.id,
        targetName: target.name,
        rescueChance: RESCUE_CHANCE,
        questionText: `A crowd has ${target.name} surrounded, stones in hand. You could pull them out.`,
        options: [
          { id: 'rescue', label: 'rescue' },
          { id: 'stay_back', label: 'stay back' },
        ],
        deadlineTick: state.tick + 24,
      },
      { priority: 2 },
    );
  }
}

function mapSize(state: WorldState): number {
  return state.map?.size ?? 64;
}

function isLand(state: WorldState, x: number, y: number): boolean {
  const map = state.map;
  if (!map) return true;
  if (x < 0 || y < 0 || x >= map.size || y >= map.size) return false;
  const name = BIOMES[map.biome[y * map.size + x]!] ?? 'ocean';
  return !['ocean', 'shallows', 'lake', 'river'].includes(name);
}

/** Pull the target away from the mob (deterministic, at least 5 tiles). */
export function pullTargetAway(state: WorldState, mob: MobState, target: Human): void {
  const threats = [mob.inciterId, ...mob.memberIds]
    .map((id) => state.humans.find((h) => h.id === id && h.alive))
    .filter((h): h is Human => h !== undefined);
  let vx = 1;
  let vy = 0;
  if (threats.length > 0) {
    const ax = threats.reduce((s, h) => s + h.x, 0) / threats.length;
    const ay = threats.reduce((s, h) => s + h.y, 0) / threats.length;
    const dx = target.x - ax;
    const dy = target.y - ay;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      vx = dx / len;
      vy = dy / len;
    }
  }
  const size = mapSize(state);
  const ox = target.x;
  const oy = target.y;
  const baseAngle = Math.atan2(vy, vx);
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, Math.PI]) {
    const angle = baseAngle + turn;
    for (let dist = RESCUE_PULL_DISTANCE; dist >= 5; dist--) {
      const nx = Math.max(0, Math.min(size - 1, Math.round(ox + Math.cos(angle) * dist)));
      const ny = Math.max(0, Math.min(size - 1, Math.round(oy + Math.sin(angle) * dist)));
      if (Math.max(Math.abs(nx - ox), Math.abs(ny - oy)) < 5) continue;
      if (isLand(state, nx, ny)) {
        target.x = nx | 0;
        target.y = ny | 0;
        target.action = null;
        target.path = null;
        target.pathIndex = 0;
        return;
      }
    }
  }
  // No land ring found: move as far as the clamped map allows.
  target.x = Math.max(0, Math.min(size - 1, Math.round(ox + vx * RESCUE_PULL_DISTANCE))) | 0;
  target.y = Math.max(0, Math.min(size - 1, Math.round(oy + vy * RESCUE_PULL_DISTANCE))) | 0;
  target.action = null;
  target.path = null;
  target.pathIndex = 0;
}

/** DECIDE rescue_messenger result. */
export function resolveRescue(
  state: WorldState,
  rescuer: Human,
  mobId: number,
  choice: string,
): void {
  if (!/rescue/i.test(choice) || /stay|refuse|no/i.test(choice)) return;
  const mob = state.mobs.find((m) => m.id === mobId);
  if (!mob || !mob.active) return;
  const target = state.humans.find((h) => h.id === mob.targetId && h.alive);
  if (!target) return;
  const ids = (mob.rescuerIds ??= []);
  if (ids.includes(rescuer.id) || ids.length >= RESCUE_MAX) return;
  ids.push(rescuer.id);
  pullTargetAway(state, mob, target);
  emit(state, 'rescued', { targetId: target.id, rescuerIds: [...ids] });
  mob.active = false;
  emit(state, 'mob.dispersed', { mobId: mob.id, reason: 'target_gone' });
}
