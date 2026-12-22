import { describe, expect, it } from 'vitest';
import { BIOMES, DEFAULT_WORLD_CONFIG, FORD_FLOOD_LEVEL, TICKS_PER_YEAR, type WorldConfig } from '@qh/contracts';
import { Sim } from '../index.js';
import { PathFinder, pathFinderFor } from '../humans/path.js';
import { startAction, tickAction } from '../humans/actions.js';
import { HABITS } from '../humans/habits.js';
import { inShelter, tickNeeds } from '../humans/needs.js';
import { careTargetFor, decide } from '../humans/utility.js';
import { createStructure, type StructureState } from '../build/basic.js';
import type { Human } from '../humans/model.js';

/**
 * C-SURVIVAL (round 4), locked. Written by the reviewer; copy it unchanged.
 *
 * Bugs 1 to 3 killed 37 of 48 founders in 60 days in v1.0.0 to v1.2.0. The rest
 * emptied whole villages: after a 60-year era 13 of 100 people lived to see the
 * next year (see after-era.test.ts).
 *   1. a cached route walked backwards began on the walker's own tile and
 *      stopped one tile short, so the walker stood still until they died;
 *   2. people started BUILD with 4 wood and 2 reeds while a lean-to costs 6 and
 *      4, and spent their days on building work that built nothing;
 *   3. a shelter was only ever started when no shelter existed anywhere in the
 *      world, so a second household slept in the open all winter;
 *   6. a cold person walked to a fire however far away it burned, past nearer
 *      roofs, and stopped two tiles from a roof, where it keeps nobody warm;
 *   7. everyone tended the oldest fire pit in the world and never their own;
 *   8. everyone walked to the hungriest baby in the world and never fed theirs;
 *   9. every hut, shrine and tomb that stood when a world was loaded became a
 *      wall, so people could not go home; and fords were open only in floods;
 *  10. a weakened person rested by the fire until they starved, because health
 *      only comes back above 50 food and 50 water.
 */

const cfg = (over: Partial<WorldConfig>): WorldConfig => ({ ...DEFAULT_WORLD_CONFIG, seed: 1, ...over }) as WorldConfig;

function founders(seed: number, size: 'S' | 'M'): Sim {
  const sim = Sim.create({ worldId: 'w_r4survival', config: cfg({ seed, size }) });
  const [x, y] = sim.state.map!.meadow;
  sim.createHuman({ name: 'Ash', sex: 'F', x, y, surprise: true });
  sim.createHuman({ name: 'Briar', sex: 'M', x, y, surprise: true });
  return sim;
}

function give(h: Human, item: string, qty: number): void {
  h.inventory = h.inventory.filter((s) => s.item !== item);
  if (qty > 0) h.inventory.push({ item, qty, acquiredTick: 0 } as Human['inventory'][number]);
}

describe('C-SURVIVAL 1: a route walked backwards', () => {
  const size = 24;
  const grass = new Uint8Array(size * size).fill(3);
  const finder = () => new PathFinder(size, grass, () => 0.3, new Set(), new Set());

  it('ends on its goal and never begins on the tile the walker stands on', () => {
    const f = finder();
    const a: [number, number] = [2, 3];
    const b: [number, number] = [14, 9];
    const there = f.find(a, b)!;
    const back = f.find(b, a)!;
    expect(there.tiles.at(-1)).toEqual(b);
    expect(back.tiles.at(-1)).toEqual(a);
    expect(back.tiles[0]).not.toEqual(b);
    expect(back.tiles.length).toBe(there.tiles.length);
    let [x, y] = b;
    for (const [nx, ny] of back.tiles) {
      expect(Math.max(Math.abs(nx - x), Math.abs(ny - y))).toBe(1);
      [x, y] = [nx, ny];
    }
  });

  it('works for neighbours too', () => {
    const f = finder();
    expect(f.find([5, 5], [6, 5])!.tiles).toEqual([[6, 5]]);
    expect(f.find([6, 5], [5, 5])!.tiles).toEqual([[5, 5]]);
  });
});

describe('C-SURVIVAL 2: nobody stands still for days', () => {
  it('drops a walk that has not moved the walker for six ticks', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    h.action = null;
    const [x, y] = [h.x, h.y];
    const far = sim.state.nodes.find((n) => n.qty > 0 && Math.max(Math.abs(n.x - x), Math.abs(n.y - y)) > 6 && startAction(sim.state, h, 'FORAGE', { kind: 'node', id: n.id }));
    expect(far).toBeDefined();
    for (let i = 0; i < 6 && h.action; i++) tickAction(sim.state, h, () => true);
    expect(h.action).toBeNull();
  });
});

describe('C-SURVIVAL 3: building work builds something', () => {
  it('does not start BUILD with too little to pay for any shelter', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    h.action = null;
    h.knowledge = ['SHELTER'];
    give(h, 'wood', 4);
    give(h, 'reeds', 2);
    expect(startAction(sim.state, h, 'BUILD', null)).toBe(false);
    give(h, 'wood', 5);
    give(h, 'reeds', 12);
    expect(startAction(sim.state, h, 'BUILD', null)).toBe(false);
  });

  it('does not start BUILD without knowing how, whatever they carry', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    h.action = null;
    h.knowledge = [];
    give(h, 'wood', 12);
    give(h, 'reeds', 8);
    expect(startAction(sim.state, h, 'BUILD', null)).toBe(false);
  });

  it('builds a lean-to from six wood, and pays for it', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    h.action = null;
    h.knowledge = ['SHELTER'];
    give(h, 'wood', 6);
    give(h, 'reeds', 0);
    expect(startAction(sim.state, h, 'BUILD', null)).toBe(true);
    for (let i = 0; i < 12 && h.action; i++) tickAction(sim.state, h, () => true);
    const built = sim.state.structures.filter((s) => s.kind === 'lean_to' && s.builtTick !== null);
    expect(built).toHaveLength(1);
    expect(h.inventory.some((s) => s.item === 'wood')).toBe(false);
  });
});

describe('C-SURVIVAL 4: every household has a roof near home', () => {
  it('builds a second shelter when the only one stands more than 12 tiles from home', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    const far = sim.state.humans[1]!;
    const size = sim.state.map!.size;
    const fx = Math.min(size - 2, h.homeX + 16);
    const roof = createStructure(sim.state, 'lean_to', fx, h.homeY, far.id);
    roof.progress = 100;
    roof.builtTick = 0;
    h.knowledge = ['SHELTER'];
    for (let d = 0; d < 6; d++) {
      h.needs.warmth = Math.min(h.needs.warmth, 60);
      sim.step(144);
    }
    const near = sim.state.structures.some(
      (s) => s.kind === 'lean_to' && s.id !== roof.id && s.builtTick !== null && Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 12,
    );
    expect(near).toBe(true);
  });
});

describe('C-SURVIVAL 5: the needs themselves are unchanged', () => {
  it('keeps the C-NEEDS rates', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    const ctx = { tempC: 2, inShelter: false, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false };
    Object.assign(h.needs, { satiety: 80, hydration: 80, energy: 80, warmth: 80 });
    for (let i = 0; i < 6; i++) tickNeeds(sim.state, h, ctx);
    expect(h.needs.satiety).toBeCloseTo(78.5, 1);
    expect(h.needs.hydration).toBeCloseTo(77.8, 1);
    expect(h.needs.energy).toBeCloseTo(76, 1);
    expect(h.needs.warmth).toBeCloseTo(74, 1);
    Object.assign(h.needs, { hydration: 0, warmth: 80, satiety: 80, health: 50 });
    for (let i = 0; i < 6; i++) tickNeeds(sim.state, h, ctx);
    expect(h.needs.health).toBeCloseTo(48.75, 1);
    Object.assign(h.needs, { hydration: 80, warmth: 5, satiety: 80, health: 50 });
    for (let i = 0; i < 6; i++) tickNeeds(sim.state, h, ctx);
    expect(h.needs.health).toBeCloseTo(49.37, 1);
  });
});

/** A finished structure at (x, y). */
function stand(sim: Sim, kind: StructureState['kind'], x: number, y: number): StructureState {
  const s = createStructure(sim.state, kind, x, y, null);
  s.progress = 100;
  s.builtTick = 0;
  return s;
}

/** The nth land tile east of (x, y) that a person can walk to. */
function landAt(sim: Sim, x: number, y: number, far: number): [number, number] {
  const finder = pathFinderFor(sim.state);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
    const at: [number, number] = [x + dx * far, y + dy * far];
    if (at[0] < 1 || at[1] < 1 || at[0] >= sim.state.map!.size - 1 || at[1] >= sim.state.map!.size - 1) continue;
    if (finder.find([x, y], at)) return at;
  }
  throw new Error(`no land ${far} tiles from ${x},${y}`);
}

const well = { satiety: 80, hydration: 90, energy: 90, warmth: 90, health: 100, social: 90, safety: 100 };

describe('C-SURVIVAL 6: a warm place', () => {
  it('steps in under the roof, and does not stop beside it', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    const [x, y] = landAt(sim, h.x, h.y, 5);
    const roof = stand(sim, 'hut', x, y);
    h.action = null;
    give(h, 'berries', 6);
    Object.assign(h.needs, well, { warmth: 35 });
    expect(startAction(sim.state, h, 'WARM', { kind: 'structure', id: roof.id })).toBe(true);
    let at: [number, number] = [h.x, h.y];
    const warming = () => sim.state.humans[0]!.action?.kind === 'WARM';
    for (let i = 0; i < 60 && warming(); i++) {
      at = [h.x, h.y];
      sim.step(1);
    }
    expect(inShelter(sim.state, ...at)).toBe(true);
    expect(h.needs.warmth).toBeGreaterThan(45);
  });

  it('goes to the roof close by, not to a fire across the valley', () => {
    const sim = founders(2, 'S');
    sim.step(1);
    const h = sim.state.humans[0]!;
    const roof = stand(sim, 'hut', ...landAt(sim, h.x, h.y, 3));
    const fire = stand(sim, 'fire_pit', ...landAt(sim, h.x, h.y, 16));
    fire.litUntilTick = sim.state.tick + 200;
    h.action = null;
    give(h, 'berries', 6);
    Object.assign(h.needs, well, { warmth: 35 });
    decide(sim.state, h);
    expect(h.action).toMatchObject({ kind: 'WARM', target: { kind: 'structure', id: roof.id } });
  });

  it('goes to the fire when it is about as near as the roof', () => {
    const sim = founders(2, 'S');
    sim.step(1);
    const h = sim.state.humans[0]!;
    stand(sim, 'hut', ...landAt(sim, h.x, h.y, 2));
    const fire = stand(sim, 'fire_pit', ...landAt(sim, h.x, h.y, 5));
    fire.litUntilTick = sim.state.tick + 200;
    h.action = null;
    give(h, 'berries', 6);
    Object.assign(h.needs, well, { warmth: 35 });
    decide(sim.state, h);
    expect(h.action).toMatchObject({ kind: 'WARM', target: { kind: 'structure', id: fire.id } });
  });
});

describe('C-SURVIVAL 7: each household keeps its own fire', () => {
  const habit = () => HABITS.find((q) => q.id === 'keeping_fire')!;

  it('tends the pit at home though an older one elsewhere is burning', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    const theirs = stand(sim, 'fire_pit', ...landAt(sim, h.homeX, h.homeY, 9));
    theirs.litUntilTick = 10_000;
    const mine = stand(sim, 'fire_pit', h.homeX, h.homeY);
    mine.litUntilTick = null;
    h.knowledge = ['FIRE'];
    give(h, 'wood', 3);
    expect(habit().when(sim.state, h)).toBe(true);
    expect(habit().act(sim.state, h)).toMatchObject({ kind: 'TEND_FIRE', target: { kind: 'structure', id: mine.id } });
    mine.litUntilTick = 10_000;
    expect(habit().when(sim.state, h)).toBe(false);
  });

  it('lights one at home when there is none and the evening is cold', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    h.action = null;
    h.knowledge = ['FIRE'];
    give(h, 'wood', 3);
    Object.assign(h.needs, well, { warmth: 60 });
    expect(habit().when(sim.state, h)).toBe(true);
    expect(habit().act(sim.state, h)).toMatchObject({ kind: 'MAKE_FIRE' });
  });
});

describe('C-SURVIVAL 8: parents feed their own small children first', () => {
  function families(): { sim: Sim; parent: Human; own: Human; other: Human } {
    const sim = founders(2, 'S');
    const parent = sim.state.humans[0]!;
    const child = (name: string, household: number | null, far: number): Human => {
      const [x, y] = landAt(sim, parent.x, parent.y, far);
      const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true }).humanId;
      const c = sim.state.humans.find((q) => q.id === id)!;
      c.birthTick = sim.state.tick - TICKS_PER_YEAR;
      c.householdId = household;
      Object.assign(c.needs, well);
      return c;
    };
    parent.householdId = 1;
    const own = child('Reed', 1, 14);
    const other = child('Sorrel', 2, 12);
    return { sim, parent, own, other };
  }

  it('goes to their own hungry child, though a stranger far away is hungrier', () => {
    const { sim, parent, own, other } = families();
    own.needs.satiety = 60;
    other.needs.satiety = 5;
    expect(careTargetFor(sim.state, parent)?.id).toBe(own.id);
  });

  it('leaves a far child to its own family, and helps one close by who is badly off', () => {
    const { sim, parent, other } = families();
    other.needs.satiety = 5;
    expect(careTargetFor(sim.state, parent)).toBeNull();
    [other.x, other.y] = landAt(sim, parent.x, parent.y, 3);
    sim.state.tick += 1;
    expect(careTargetFor(sim.state, parent)?.id).toBe(other.id);
  });
});

describe('C-SURVIVAL 9: people can go home', () => {
  it('a hut, a shrine and a tomb can be walked into after the world is saved and loaded', () => {
    const sim = founders(2, 'S');
    const h = sim.state.humans[0]!;
    const from: [number, number] = [h.x, h.y];
    const spots = [4, 5, 6].map((far) => landAt(sim, h.x, h.y, far));
    (['hut', 'shrine', 'tomb'] as const).forEach((kind, i) => stand(sim, kind, ...spots[i]!));
    const again = Sim.restore(sim.snapshot());
    const finder = pathFinderFor(again.state);
    for (const spot of spots) expect(finder.find(from, spot)?.tiles.at(-1)).toEqual(spot);
  });

  it('a ford can be crossed until the river floods', () => {
    const size = 11;
    const map = new Uint8Array(size * size).fill(BIOMES.indexOf('grass'));
    for (let y = 0; y < size; y++) map[y * size + 5] = BIOMES.indexOf('river');
    map[5 * size + 5] = BIOMES.indexOf('ford');
    let level = 0.3;
    const cross = () => new PathFinder(size, map, () => level, new Set(), new Set()).find([2, 5], [8, 5]);
    expect(cross()?.tiles.at(-1)).toEqual([8, 5]);
    level = FORD_FLOOD_LEVEL;
    expect(cross()).not.toBeNull();
    level = FORD_FLOOD_LEVEL + 0.01;
    expect(cross()).toBeNull();
  });
});

describe('C-SURVIVAL 10: a weakened person eats and drinks before resting', () => {
  it('eats at 55 food and drinks at 55 water, and rests when both are enough', () => {
    for (const [needs, kind] of [[{ satiety: 55 }, 'EAT'], [{ hydration: 55 }, 'DRINK'], [{ satiety: 70, hydration: 70 }, 'WARM']] as const) {
      const sim = founders(2, 'S');
      sim.step(1);
      const h = sim.state.humans[0]!;
      stand(sim, 'hut', ...landAt(sim, h.x, h.y, 2));
      h.action = null;
      give(h, 'berries', 6);
      Object.assign(h.needs, well, { health: 40 }, needs);
      decide(sim.state, h);
      expect(sim.state.humans[0]!.action?.kind).toBe(kind);
    }
  });
});

describe('C-SURVIVAL 11: two founders usually live through their first season unaided', () => {
  it('24 worlds: at least 45 of 48 founders alive on day 60 and on day 120', () => {
    let day60 = 0;
    let day120 = 0;
    const thirst: string[] = [];
    const longest: Array<{ world: string; kind: string; ticks: number }> = [];
    for (const size of ['S', 'M'] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        const sim = founders(seed, size);
        const pair = sim.state.humans.slice(0, 2);
        const running = new Map<number, { key: string; since: number }>();
        for (let t = 0; t < 120 * 144; t += 12) {
          sim.step(12);
          for (const h of pair) {
            const key = h.alive && h.action ? `${h.action.kind}@${h.action.startedTick}` : '';
            const was = running.get(h.id);
            if (!was || was.key !== key) running.set(h.id, { key, since: sim.state.tick });
            else if (key && sim.state.tick - was.since > 144) longest.push({ world: `${size}${seed}`, kind: key, ticks: sim.state.tick - was.since });
          }
          if (sim.state.tick === 60 * 144) day60 += pair.filter((h) => h.alive).length;
        }
        day120 += pair.filter((h) => h.alive).length;
        for (const h of pair) if (h.deathCause === 'dehydration') thirst.push(`${size}${seed}`);
      }
    }
    expect(longest.slice(0, 3)).toEqual([]);
    expect(thirst).toEqual([]);
    expect(day60).toBeGreaterThanOrEqual(45);
    expect(day120).toBeGreaterThanOrEqual(45);
  }, 120_000);
});
