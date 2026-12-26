import { TICKS_PER_DAY } from '@qh/contracts';
import type { SettlementState, TerritoryDisputeState, WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { ageOf, type Human } from '../humans/model.js';

export const SETTLEMENT_BASE_RADIUS = 4;
export const SETTLEMENT_MAX_RADIUS = 10;
export const TERRITORY_TREATY_DAYS = 60;
export const TERRITORY_RESOLUTION_DAYS = 60;

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));
/** Land belongs to those who live there, wherever they happen to be at midnight. */
const lives = (h: Human, x: number, y: number): number => Math.max(Math.abs(h.homeX - x), Math.abs(h.homeY - y));

function adultsNear(state: WorldState, peopleId: number, x: number, y: number, radius: number): Human[] {
  return state.humans.filter(
    (h) => h.alive && h.peopleId === peopleId && ageOf(h, state.tick) >= 16 && lives(h, x, y) <= radius,
  );
}

/** Land claimed around a settlement grows with its living population and local institutions. */
export function territoryRadiusFor(state: WorldState, settlement: SettlementState): number {
  const pop = state.humans.filter(
    (h) => h.alive && h.peopleId === settlement.peopleId && lives(h, settlement.x, settlement.y) <= 12,
  ).length;
  const institution = state.structures.some(
    (s) => s.builtTick !== null && (s.kind === 'temple' || s.kind === 'shrine') && far(s, settlement.x, settlement.y) <= 12,
  ) ? 1 : 0;
  return Math.min(SETTLEMENT_MAX_RADIUS, SETTLEMENT_BASE_RADIUS + Math.floor(Math.sqrt(Math.max(0, pop)) / 2) + institution);
}

// Settlement pairs are visited in ID order. A treaty covers that border, not
// every settlement of both peoples. The recorded overlap survives a restore.
function sameBorder(d: TerritoryDisputeState, a: SettlementState, b: SettlementState): boolean {
  return d.aPeopleId === a.peopleId && d.bPeopleId === b.peopleId &&
    d.aSettlementId === a.id && d.bSettlementId === b.id &&
    d.x === Math.floor((a.x + b.x) / 2) && d.y === Math.floor((a.y + b.y) / 2);
}

function resolve(state: WorldState, dispute: TerritoryDisputeState, reason: 'treaty' | 'abandoned' | 'timeout', winnerPeopleId: number | null): void {
  dispute.resolvedTick = state.tick;
  dispute.resolution = reason;
  dispute.winnerPeopleId = winnerPeopleId;
  emit(state, 'territory.resolved', { disputeId: dispute.id, winnerPeopleId, reason });
}

/**
 * Daily: settlements claims land; overlapping claims of different peoples become a
 * dispute. Outcomes are conditional: an abandoned side yields, otherwise after a
 * long standoff the border becomes a treaty. Nobody is moved by force.
 */
export function territoryDaily(state: WorldState): number {
  for (const s of state.settlements) {
    // A claim grows with those who live here. It doesn't shrink when some of them move away.
    const radius = territoryRadiusFor(state, s);
    if (radius > (s.territoryRadius ?? 0)) {
      s.territoryRadius = radius;
      s.claimedTick = state.tick;
    }
  }
  const settlements = [...state.settlements].sort((a, b) => a.id - b.id);
  let created = 0;
  for (let i = 0; i < settlements.length; i++) {
    const a = settlements[i]!;
    for (let j = i + 1; j < settlements.length; j++) {
      const b = settlements[j]!;
      if (a.peopleId === b.peopleId) continue;
      const ra = a.territoryRadius ?? SETTLEMENT_BASE_RADIUS;
      const rb = b.territoryRadius ?? SETTLEMENT_BASE_RADIUS;
      const dist = far(a, b.x, b.y);
      const overlap = ra + rb - dist;
      if (overlap <= 0) continue;
      const borders = state.territorialDisputes ?? [];
      const existing = borders.find((d) => d.resolvedTick === null && sameBorder(d, a, b));
      if (existing) {
        existing.overlap = Math.max(existing.overlap, overlap);
        continue;
      }
      if (borders.some((d) => d.resolution === 'treaty' && d.overlap >= overlap && sameBorder(d, a, b))) continue;
      if (!adultsNear(state, a.peopleId, a.x, a.y, ra + 4).length ||
          !adultsNear(state, b.peopleId, b.x, b.y, rb + 4).length) continue;
      const dispute: TerritoryDisputeState = {
        id: (state.territorialDisputes ?? []).length + 1,
        aPeopleId: a.peopleId, bPeopleId: b.peopleId, aSettlementId: a.id, bSettlementId: b.id,
        x: Math.floor((a.x + b.x) / 2), y: Math.floor((a.y + b.y) / 2),
        overlap, startedTick: state.tick, resolvedTick: null, resolution: null, winnerPeopleId: null,
      };
      (state.territorialDisputes ??= []).push(dispute);
      emit(state, 'territory.dispute', {
        disputeId: dispute.id, aPeopleId: a.peopleId, bPeopleId: b.peopleId,
        aSettlementId: a.id, bSettlementId: b.id, x: dispute.x, y: dispute.y, overlap,
      });
      created += 1;
    }
  }
  // Resolve existing disputes when the situation has plainly changed.
  for (const d of state.territorialDisputes ?? []) {
    if (d.resolvedTick !== null) continue;
    const aSettlement = state.settlements.find((s) => s.id === d.aSettlementId);
    const bSettlement = state.settlements.find((s) => s.id === d.bSettlementId);
    const aExists = state.people.some((p) => p.id === d.aPeopleId) && aSettlement !== undefined;
    const bExists = state.people.some((p) => p.id === d.bPeopleId) && bSettlement !== undefined;
    if (!aExists && !bExists) { resolve(state, d, 'abandoned', null); continue; }
    if (!aExists) { resolve(state, d, 'abandoned', d.bPeopleId); continue; }
    if (!bExists) { resolve(state, d, 'abandoned', d.aPeopleId); continue; }
    const aAdults = adultsNear(state, d.aPeopleId, aSettlement!.x, aSettlement!.y, (aSettlement!.territoryRadius ?? 4) + 4);
    const bAdults = adultsNear(state, d.bPeopleId, bSettlement!.x, bSettlement!.y, (bSettlement!.territoryRadius ?? 4) + 4);
    if (aAdults.length === 0 && bAdults.length > 0) { resolve(state, d, 'abandoned', d.bPeopleId); continue; }
    if (bAdults.length === 0 && aAdults.length > 0) { resolve(state, d, 'abandoned', d.aPeopleId); continue; }
    if (state.tick - d.startedTick >= TERRITORY_TREATY_DAYS * TICKS_PER_DAY) {
      resolve(state, d, 'treaty', null);
    }
  }
  return created;
}

/** Active disputes only, for trade, views and chronicles. */
export function activeTerritorialDisputes(state: WorldState): TerritoryDisputeState[] {
  return (state.territorialDisputes ?? []).filter((d) => d.resolvedTick === null);
}
