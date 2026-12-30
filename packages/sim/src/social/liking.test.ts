// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-LIKING: whom somebody likes, and whom they cannot stand.
import { TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, reopened, village } from '../../test/village.js';
import { relationshipDramaDaily } from '../family/family.js';
import { stateHash } from '../testing.js';
import { COLD, drift, sympathy, TALKED_CLOSER, warmed } from './liking.js';
import { getRegardRaw, socialHourly, tieBetween, tieNeighbors } from './relationships.js';

const share = (list: number[], fits: (x: number) => boolean): number => list.filter(fits).length / list.length;

describe('C-LIKING: whom somebody takes to', () => {
  it('is different from one to the next, seldom very different both ways, and always the same', () => {
    for (const seed of [3, 7, 11]) {
      const { state } = village({ adults: 40, seed });
      const all: number[] = [];
      const apart: number[] = [];
      for (const a of state.humans) for (const b of state.humans) {
        if (a === b || a.partnerId === b.id) continue;
        const s = sympathy(state, a, b);
        expect(s).toBeGreaterThanOrEqual(COLD);
        expect(s).toBeLessThanOrEqual(100);
        expect(sympathy(state, a, b)).toBe(s);
        all.push(s);
        apart.push(Math.abs(s - sympathy(state, b, a)));
      }
      expect(share(all, (s) => s >= 45)).toBeGreaterThan(0.04);
      expect(share(all, (s) => s >= 45)).toBeLessThan(0.2);
      expect(share(all, (s) => s >= 30)).toBeLessThan(0.4);
      expect(share(all, (s) => s <= -5)).toBeGreaterThan(0.12);
      expect(share(all, (s) => s <= -5)).toBeLessThan(0.4);
      expect(apart.reduce((x, y) => x + y, 0) / apart.length).toBeLessThan(20);
    }
  });

  it('draws partners, families and small groups closer', () => {
    const mean = (list: number[]): number => list.reduce((x, y) => x + y, 0) / list.length;
    const { state } = village({ adults: 40, children: 10 });
    const grown = state.humans.filter((h) => h.parents[0] === null);
    const kids = state.humans.filter((h) => h.parents[0] !== null);
    const others = mean(grown.flatMap((a) => grown.filter((b) => b !== a && b.id !== a.partnerId).map((b) => sympathy(state, a, b))));
    expect(mean(grown.map((a) => sympathy(state, a, state.humans.find((b) => b.id === a.partnerId)!)))).toBeGreaterThan(others + 45);
    expect(mean(kids.map((k) => sympathy(state, k, state.humans.find((b) => b.id === k.parents[0])!)))).toBeGreaterThan(others + 30);
    const few = village({ adults: 6 });
    expect(mean(few.state.humans.flatMap((a) => few.state.humans.filter((b) => b !== a && b.id !== a.partnerId).map((b) => sympathy(few.state, a, b))))).toBeGreaterThan(others + 8);
  });

  it('is where an hour together takes them, from below and from above, and never further', () => {
    expect(drift(10, 30)).toBe(10.5);
    expect(drift(29.9, 30)).toBe(30);
    expect(drift(30, 30)).toBe(30);
    expect(drift(80, 30)).toBeCloseTo(79.85, 5);
    expect(drift(30.1, 30)).toBe(30);
    // What a quarrel has done takes days to wear off, not hours.
    expect(drift(-50, 30)).toBeCloseTo(-49.95, 5);
  });

  it('is what a good word can take them beyond, but not without end', () => {
    const { state } = village({ adults: 12 });
    const [a, b] = [state.humans[0]!, state.humans[2]!];
    const drawnTo = sympathy(state, a, b);
    expect(warmed(state, a, b, drawnTo, 2)).toBeCloseTo(Math.min(100, drawnTo + 2), 5);
    expect(warmed(state, a, b, drawnTo + TALKED_CLOSER / 2, 2)).toBeCloseTo(Math.min(100, drawnTo + TALKED_CLOSER / 2 + 1), 5);
    if (drawnTo + TALKED_CLOSER < 90) expect(warmed(state, a, b, drawnTo + TALKED_CLOSER + 5, 2)).toBe(drawnTo + TALKED_CLOSER + 5);
  });
});

describe('C-LIKING: a village that lives with it', () => {
  it('has friends and people one avoids, and nobody is the friend of everybody', () => {
    const sim = village({ adults: 30, food: 60 });
    play(sim, 20 * TICKS_PER_DAY);
    const { state } = sim;
    const alive = state.humans.filter((h) => h.alive);
    const middle = (list: number[]): number => list.sort((x, y) => x - y)[Math.floor(list.length / 2)]!;
    const friends = alive.map((h) => tieNeighbors(state, h.id).filter((t) => t.bond === 'friend').length);
    expect(Math.max(...friends)).toBeLessThan(alive.length / 2);
    expect(friends.reduce((x, y) => x + y, 0)).toBeGreaterThan(8);
    const liked = (fits: (x: number) => boolean): number[] => alive.map((h) => alive.filter((o) => o !== h && fits(getRegardRaw(state, h.id, o.id).affinity)).length);
    expect(middle(liked((x) => x >= 30))).toBeGreaterThan(1);
    expect(middle(liked((x) => x >= 30))).toBeLessThan(alive.length / 2);
    expect(middle(liked((x) => x <= -5))).toBeGreaterThan(0);
  }, 60_000);

  it('remembers what was done to somebody, whatever friendly word comes after it', () => {
    const sim = village({ adults: 12, food: 60 });
    const { state } = sim;
    const pairs = state.humans.flatMap((a) => state.humans.filter((b) => b !== a && b.id !== a.partnerId).map((b) => [a.id, b.id] as const));
    for (const [a, b] of pairs) getRegardRaw(state, a, b).affinity = -40;
    const { requests } = play(sim, 2 * TICKS_PER_DAY);
    // Up to 2.1.1 one friendly sentence in a scene lifted this to 0 and above.
    const talked = pairs.filter(([a, b]) => requests.some(({ request }) => request.kind === 'CONVERSE_SCENE' && [a, b].every((id) => request.subjects.includes(id))));
    expect(talked.length).toBeGreaterThan(3);
    for (const [a, b] of talked) expect(getRegardRaw(state, a, b).affinity).toBeLessThan(-10);
  }, 60_000);

  it('ends a friendship that has gone cold, and keeps one that has not', () => {
    const { state } = village({ adults: 12 });
    const [a, b, c] = [state.humans[0]!, state.humans[2]!, state.humans[4]!];
    for (const h of [b, c]) Object.assign(h, { x: a.x + 1, y: a.y });
    socialHourly(state);
    for (const [other, affinity] of [[b, 24], [c, 30]] as const) {
      Object.assign(tieBetween(state, a.id, other.id)!, { bond: 'friend', familiarity: 60 });
      for (const [p, q] of [[a, other], [other, a]] as const) Object.assign(getRegardRaw(state, p.id, q.id), { affinity, trust: 60 });
    }
    relationshipDramaDaily(state);
    expect(tieBetween(state, a.id, b.id)!.bond).toBe('none');
    expect(tieBetween(state, a.id, c.id)!.bond).toBe('friend');
  });

  it('knows a tie from both ends as soon as two people have been near each other', () => {
    const { state } = village({ adults: 8 });
    const [a, b] = [state.humans[0]!, state.humans[3]!];
    void tieNeighbors(state, a.id);
    Object.assign(b, { x: a.x + 1, y: a.y });
    socialHourly(state);
    for (const h of [a, b]) expect(tieNeighbors(state, h.id).some((t) => (t.a === a.id && t.b === b.id) || (t.a === b.id && t.b === a.id))).toBe(true);
  });

  it('goes on in the same way when it was saved and opened again', () => {
    const sim = village({ adults: 16, children: 4, food: 60, seed: 5 });
    play(sim, TICKS_PER_DAY);
    const [a, b] = [sim.state.humans[0]!, sim.state.humans[2]!];
    for (const [p, q] of [[a, b], [b, a]] as const) Object.assign(getRegardRaw(sim.state, p.id, q.id), { affinity: -30 });
    const again = reopened(sim);
    play(sim, 6 * TICKS_PER_DAY);
    play(again, 6 * TICKS_PER_DAY);
    expect(stateHash(again)).toBe(stateHash(sim));
  }, 60_000);
});
