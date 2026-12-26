// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). The village in test/village.ts that the other tests play in.
import { TICKS_PER_DAY, TICKS_PER_YEAR } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { clock, play, reopened, until, village } from '../../test/village.js';
import { stateHash } from '../testing.js';

describe('r6: a village for tests', () => {
  it('stands at once: couples with a hut and children, food, knowledge, one settlement', () => {
    const { state } = village({ adults: 31, children: 8, knows: ['HUT'], food: 10, trust: 0.2, faith: 80 });
    const grown = state.humans.filter((h) => state.tick - h.birthTick >= 16 * TICKS_PER_YEAR);
    expect([state.humans.length, grown.length, new Set(state.humans.map((h) => h.name)).size]).toEqual([39, 31, 39]);
    expect(grown.filter((h) => h.partnerId !== null)).toHaveLength(30);
    expect(state.structures.filter((s) => s.kind === 'hut' && s.builtTick !== null)).toHaveLength(16);
    expect(state.structures.flatMap((s) => (s.kind === 'pile' ? s.storage! : [])).reduce((n, s) => n + s.qty, 0)).toBe(390);
    expect(grown.every((h) => h.knowledge.includes('HUT') && h.belief.trustInVoice === 0.2 && h.belief.faith === 80 && h.belief.heardVoice)).toBe(true);
    for (const h of state.humans) {
      const home = state.households.find((x) => x.id === h.householdId)!;
      expect(home.memberIds).toContain(h.id);
      expect(state.structures.find((s) => s.id === home.homeStructureId)).toMatchObject({ kind: 'hut', x: h.homeX, y: h.homeY });
    }
    const child = state.humans.at(-1)!;
    expect(child.parents.map((id) => state.humans.find((h) => h.id === id)!.children.includes(child.id))).toEqual([true, true]);
    expect(state.settlements).toHaveLength(1);
    const middle = state.settlements[0]!;
    expect(state.humans.every((h) => Math.max(Math.abs(h.homeX - middle.x), Math.abs(h.homeY - middle.y)) <= 8)).toBe(true);
  });

  it('lives: ten days with Eco minds, everybody is alive and has been asked about their plans', () => {
    const sim = village({ adults: 30, children: 8 });
    const { requests } = play(sim, 10 * TICKS_PER_DAY);
    expect(sim.state.humans.filter((h) => !h.alive)).toEqual([]);
    expect(requests.filter((r) => r.request.kind === 'PLAN').length).toBeGreaterThan(30);
    until(sim, 12 * 60);
    expect(clock(sim)).toBe(12 * 60);
  }, 60_000);

  it('goes on in the same way when it was saved, closed and opened again', () => {
    const sim = village({ adults: 12, children: 3 });
    play(sim, 2 * TICKS_PER_DAY);
    const again = reopened(sim);
    for (const one of [sim, again]) play(one, 3 * TICKS_PER_DAY);
    expect(stateHash(again)).toBe(stateHash(sim));
  }, 60_000);
});
