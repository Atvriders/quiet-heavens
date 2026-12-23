import type { PressureView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';

/** ext: r2 P10.7: map overlays for the round-2 pressure mechanics. */
export function pressureView(state: WorldState): PressureView {
  const markedDoors = [];
  for (const p of state.persecutions) {
    for (const m of p.marks) {
      if (m.burned) continue;
      const s = state.structures.find((x) => x.id === m.structureId);
      if (!s) continue;
      markedDoors.push({
        persecutionId: p.id,
        structureId: s.id,
        targetId: m.targetId,
        x: s.x,
        y: s.y,
        markedTick: m.markedTick,
        burnTick: m.burnTick,
      });
    }
  }
  return {
    markedDoors,
    burnedStructures: (state.burnedStructures ?? []).map((b) => ({ ...b })),
    exoduses: state.exoduses.map((ex) => {
      const leader = state.humans.find((h) => h.id === ex.leaderId);
      return {
        id: ex.id,
        leaderId: ex.leaderId,
        memberIds: [...ex.memberIds],
        fromX: ex.fromX ?? leader?.homeX ?? ex.toX,
        fromY: ex.fromY ?? leader?.homeY ?? ex.toY,
        toX: ex.toX,
        toY: ex.toY,
        arrived: ex.arrivedTick !== null,
        leaderName: leader?.name ?? null,
        sourcePeopleId: ex.sourcePeopleId,
        goatHerdIds: [...ex.goatHerdIds],
        startedTick: ex.startedTick,
        arrivedTick: ex.arrivedTick,
      };
    }),
  };
}
