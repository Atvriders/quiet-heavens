import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from './sim.js';
import { stateHash } from './testing.js';

function config(seed: number, size: 'S' | 'M' = 'M'): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `test-${seed}` };
}

function makeSim(seed = 1): Sim {
  return Sim.create({ worldId: 'w_abcdefghijkl', config: config(seed) });
}

describe('sim core', () => {
  it('snapshot round-trip is byte-identical', () => {
    const sim = makeSim();
    sim.step(37);
    const a = sim.snapshot();
    const b = Sim.restore(a).snapshot();
    expect(Buffer.from(b).equals(Buffer.from(a))).toBe(true);
  });

  it('split run equals straight run', () => {
    const a = makeSim();
    a.step(1000);
    const b = makeSim();
    b.step(500);
    const restored = Sim.restore(b.snapshot());
    restored.step(500);
    expect(stateHash(restored)).toBe(stateHash(a));
  });

  it('event seq strictly increases across many step() calls, with no gaps', () => {
    const sim = makeSim();
    const all: number[] = [];
    for (let i = 0; i < 50; i++) {
      for (const ev of sim.step(7)) all.push(ev.seq);
    }
    expect(all.length).toBeGreaterThan(0);
    for (let i = 1; i < all.length; i++) expect(all[i]).toBe(all[i - 1]! + 1);
    expect(all[0]).toBe(1);
  });

  it('step(0) returns []', () => {
    const sim = makeSim();
    expect(sim.step(0)).toEqual([]);
  });

  it('emits day.started and weather.day at each midnight', () => {
    const sim = makeSim();
    const events = sim.step(288); // two game days
    const days = events.filter((e) => e.type === 'day.started');
    expect(days.length).toBe(2);
    expect(events.filter((e) => e.type === 'weather.day').length).toBe(2);
  });

  it('a restored world keeps the tick', () => {
    const sim = makeSim();
    sim.step(123);
    expect(Sim.restore(sim.snapshot()).tick).toBe(123);
  });
});
