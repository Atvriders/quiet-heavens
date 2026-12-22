import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { Sim } from '../index.js';
import { ageOf } from '../humans/model.js';

/**
 * C-ERA-R4 (round 4), locked. Written by the reviewer; copy it unchanged.
 *
 * In v1.0.0 to v1.2.0 a time skip was a death sentence: of 841 people in eight
 * worlds, 109 lived to see the next year. Everyone was put down in one place
 * with empty hands, most villages had never learned to build a roof, and the
 * survival bugs in survival.test.ts did the rest.
 */

const names = [['Ash', 'F'], ['Birch', 'M'], ['Cedar', 'F'], ['Dune', 'M']] as const;

function afterEra(seed: number, years: number): Sim {
  const sim = Sim.create({ worldId: 'w_r4era', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'M' } });
  const [x, y] = sim.state.map!.meadow;
  names.forEach(([name, sex], i) => sim.createHuman({ name, sex, x: x + (i % 2), y, surprise: true }));
  sim.runEra(years);
  sim.drainMindRequests();
  return sim;
}

const alive = (sim: Sim) => sim.state.humans.filter((h) => h.alive);
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

describe('C-ERA-R4 1: a people that came through winters knows how', () => {
  it('knows shelter after a year and nearly always fire after ten, and history says when they learned it', () => {
    let fire = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = afterEra(seed, 10);
      for (const h of alive(sim)) expect(h.knowledge).toContain('SHELTER');
      if (alive(sim).every((h) => h.knowledge.includes('FIRE'))) fire += 1;
    }
    expect(fire).toBeGreaterThanOrEqual(5);
    const sim = afterEra(1, 1);
    expect(sim.state.eraEvents.filter((e) => e.type === 'technology' && e.discovery === 'SHELTER')).toHaveLength(1);
  });
});

describe('C-ERA-R4 2 and 3: homes and food for everyone', () => {
  it('a people of 190 lives in at least four settlements, each of them about 50 people', () => {
    const sim = afterEra(5, 60);
    const people = alive(sim);
    expect(people.length).toBeGreaterThan(150);
    const sites = sim.state.settlements.filter((s) => people.some((h) => h.peopleId === s.peopleId));
    expect(sites.length).toBeGreaterThanOrEqual(Math.ceil(people.length / 50));
    expect(new Set(sites.map((s) => s.name)).size).toBe(sites.length);
    expect(sites.map((s) => s.name)).not.toContain('a new settlement');
    const homes = sites.map(() => 0);
    for (const h of people) {
      const near = sites.map((s, i) => [distance({ x: h.homeX, y: h.homeY }, s), i] as const).sort((a, b) => a[0] - b[0])[0]!;
      homes[near[1]]! += 1;
    }
    for (const n of homes) {
      expect(n).toBeGreaterThanOrEqual(25);
      expect(n).toBeLessThanOrEqual(75);
    }
  });

  it('everyone of three or more has eight roots in hand', () => {
    const sim = afterEra(1, 60);
    for (const h of alive(sim)) {
      const roots = h.inventory.filter((i) => i.item === 'roots').reduce((n, i) => n + i.qty, 0);
      expect(roots).toBe(ageOf(h, sim.state.tick) >= 3 ? 8 : 0);
    }
  });
});

describe('C-ERA-R4 4: the village lives on', () => {
  it('in four worlds at least 95 of 100 people are alive a season after a 60-year era, and nobody dies of thirst', () => {
    let start = 0;
    let living = 0;
    const thirst: string[] = [];
    for (const seed of [1, 4, 13, 11]) {
      const sim = afterEra(seed, 60);
      const was = new Set(alive(sim).map((h) => h.id));
      start += was.size;
      for (let day = 0; day < 90; day++) {
        for (const e of sim.step(TICKS_PER_DAY) as unknown as Array<{ type: string; cause?: string; humanId?: number }>) {
          if (e.type === 'human.died' && e.cause === 'dehydration') thirst.push(`${seed}:${e.humanId}`);
        }
        sim.drainMindRequests();
      }
      living += alive(sim).filter((h) => was.has(h.id)).length;
    }
    expect(start).toBeGreaterThan(200);
    expect(thirst).toEqual([]);
    expect(living / start).toBeGreaterThanOrEqual(0.95);
  }, 120_000);
});
