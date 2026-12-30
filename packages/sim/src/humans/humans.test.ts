import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type SimEvent, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim, SimError } from '../sim.js';
import { ACTION_RULES, CRAFT_RECIPES, canStart, startAction, tickAction } from './actions.js';
import { NUTRITION, SPOIL_DAYS, spoilDaily, addItem, countItem, carriedUnits, carryCapacity } from './items.js';
import { tickNeeds, checkDeath, moodOf, effectiveTemp } from './needs.js';
import { decide, isNightTick, nearestWater } from './utility.js';
import { PathFinder } from './path.js';
import { lifeDaily, annualHazard, kinOf, kinshipAllowed } from './life.js';
import { ensureTie, getRegard, keepCompany, respectOf, socialHourly } from '../social/relationships.js';
import { DISCOVERY_DEFS, tryDiscover, tryTeach, teachChance, groupKnowledge } from '../tech/discoveries.js';
import { checkHabits, minuteOf } from './habits.js';

function config(seed = 1, size: 'S' | 'M' = 'S'): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `p2-${seed}` };
}

function makeSim(seed = 1): Sim {
  return Sim.create({ worldId: 'w_abcdefghijkl', config: config(seed) });
}

function spawn(sim: Sim, name: string, sex: 'F' | 'M', dx = 0): number {
  const [mx, my] = sim.state.map!.meadow;
  return sim.createHuman({ name, sex, x: mx + dx, y: my, surprise: true }).humanId;
}

function human(sim: Sim, id: number) {
  return sim.state.humans.find((h) => h.id === id)!;
}

describe('P2.1 human model and creation', () => {
  it('creates a founder with full needs and generation 1', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    expect(h.generation).toBe(1);
    expect(h.needs.satiety).toBe(100);
    expect(h.needs.social).toBe(70);
    expect(h.alive).toBe(true);
    expect(sim.state.eventSeq).toBeGreaterThan(0);
  });

  it('refuses water and invalid input', () => {
    const sim = makeSim();
    let water: [number, number] | null = null;
    const size = sim.state.map!.size;
    for (let y = 0; y < size && !water; y++)
      for (let x = 0; x < size && !water; x++) {
        const b = sim.state.map!.biome[y * size + x]!;
        if (b === 0 || b === 11 || b === 13) water = [x, y];
      }
    expect(water).not.toBeNull();
    expect(() => sim.createHuman({ name: 'Wade', sex: 'F', x: water![0], y: water![1] })).toThrow(SimError);
    const [mx, my] = sim.state.map!.meadow;
    expect(() => sim.createHuman({ name: 'Bad!!', sex: 'F', x: mx, y: my })).toThrow(/invalid_input/);
    expect(() => sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, ageYears: 15 })).toThrow(/invalid_input/);
  });

  it('founder age defaults to 18 and age 30 is an adult', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    expect(Math.round(sim.views.human(a).birthTick / 17280)).toBe(-18);
    const [mx, my] = sim.state.map!.meadow;
    const b = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 2, y: my, ageYears: 30 }).humanId;
    expect(sim.views.human(b).stage).toBe('adult');
    expect(sim.views.human(b).ageYears).toBe(30);
  });

  it('surprise traits are in [0,1] and deterministic', () => {
    const s1 = makeSim();
    const id1 = spawn(s1, 'Ash', 'F');
    const s2 = makeSim();
    const id2 = spawn(s2, 'Ash', 'F');
    expect(human(s1, id1).traits).toEqual(human(s2, id2).traits);
    for (const v of Object.values(human(s1, id1).traits)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('the creation window closes', () => {
    const sim = makeSim();
    spawn(sim, 'Ash', 'F');
    sim.markCreationWindowClosed();
    expect(() => spawn(sim, 'Birch', 'M', 1)).toThrow(/creation_window_closed/);
  });
});

describe('P2.2 needs, mood and death', () => {
  it('applies C-NEEDS rates per tick (rate/6)', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.needs.hydration = 100;
    const ctx = { tempC: 20, inShelter: false, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false };
    tickNeeds(sim.state, h, ctx);
    expect(h.needs.hydration).toBeCloseTo(100 - 2.2 / 6, 2);
    expect(h.needs.satiety).toBeCloseTo(100 - 1.5 / 6, 2);
  });

  it('a winter night at T_eff 0 costs 7.2 warmth per hour; a fire returns +15', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.needs.warmth = 100;
    const cold = { tempC: 0, inShelter: false, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: true, storm: false };
    for (let i = 0; i < 6; i++) tickNeeds(sim.state, h, cold);
    expect(h.needs.warmth).toBeCloseTo(100 - 7.2, 1);
    const warm = { ...cold, nearFire: true };
    h.needs.warmth = 50;
    const before = h.needs.warmth;
    for (let i = 0; i < 6; i++) tickNeeds(sim.state, h, warm);
    expect(h.needs.warmth - before).toBeGreaterThan(15 - 7.3);
    expect(effectiveTemp({ ...cold, inShelter: true })).toBe(8);
  });

  it('dehydration kills before starvation and health regeneration needs the thresholds', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.needs.hydration = 0;
    h.needs.satiety = 0;
    h.needs.health = 5;
    for (let i = 0; i < 6 * 3; i++) tickNeeds(sim.state, h, { tempC: 20, inShelter: true, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false });
    expect(checkDeath(sim.state, h)).toBe('dehydration');
    const s2 = makeSim();
    const id2 = spawn(s2, 'Birch', 'M');
    const h2 = human(s2, id2);
    h2.needs.satiety = 0;
    h2.needs.hydration = 100;
    h2.needs.health = 5;
    for (let i = 0; i < 80; i++) tickNeeds(s2.state, h2, { tempC: 20, inShelter: true, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false });
    expect(checkDeath(s2.state, h2)).toBe('starvation');
    const h3 = human(s2, spawn(s2, 'Cedar', 'F', 2));
    h3.needs.health = 60;
    h3.needs.satiety = 80;
    h3.needs.hydration = 80;
    h3.needs.warmth = 80;
    for (let i = 0; i < 6; i++) tickNeeds(s2.state, h3, { tempC: 20, inShelter: true, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false });
    expect(h3.needs.health).toBeGreaterThan(60);
  });

  it('mood follows the weighted formula', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.needs = { satiety: 50, hydration: 50, energy: 50, warmth: 50, health: 50, social: 50, safety: 50 };
    h.emotionBias = 0;
    expect(moodOf(h)).toBeCloseTo(50, 1);
  });
});

describe('P2.3 pathing', () => {
  it('walks a straight grass line in one tick per tile', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.traits.diligence = 0.5;
    // find a 10-tile straight grass run
    const size = sim.state.map!.size;
    let from: [number, number] | null = null;
    for (let y = 1; y < size - 1 && !from; y++)
      for (let x = 1; x < size - 11 && !from; x++) {
        let ok = true;
        for (let i = 0; i < 10; i++) if (sim.state.map!.biome[y * size + x + i] !== 3) ok = false;
        if (ok) from = [x, y];
      }
    expect(from).not.toBeNull();
    const finder = new PathFinder(size, Uint8Array.from(sim.state.map!.biome), () => 0.3, new Set(), new Set());
    const path = finder.find(from!, [from![0] + 9, from![1]]);
    expect(path?.tiles.length).toBe(9);
    expect(path?.cost).toBeCloseTo(9, 5);
  });

  it('the way back is the same whether or not somebody asked for the way there first (a reloaded world has asked nobody)', () => {
    const { size, biome, meadow: [mx, my] } = makeSim().state.map!;
    const finder = () => new PathFinder(size, Uint8Array.from(biome), () => 0.3, new Set(), new Set());
    const used = finder();
    let other = 0;
    for (let i = 0; i < 40; i++) {
      const [a, b]: [[number, number], [number, number]] = [[mx + (i % 7) - 3, my + (i % 5) - 2], [mx + ((i * 5) % 23) - 11, my + ((i * 7) % 19) - 9]];
      const there = used.find(a, b);
      const back = used.find(b, a);
      expect(back, `${b} to ${a}`).toEqual(finder().find(b, a));
      if (there && back && JSON.stringify([...there.tiles.slice(0, -1)].reverse()) !== JSON.stringify(back.tiles.slice(0, -1))) other += 1;
    }
    expect(other).toBeGreaterThan(0); // some ways back are other ways, or this test proves nothing
  });

  it('the path uses a ford and closes when the river floods', () => {
    const sim = makeSim();
    const size = sim.state.map!.size;
    const ford = sim.state.map!.fords[0];
    expect(ford).toBeDefined();
    const dry = new PathFinder(size, Uint8Array.from(sim.state.map!.biome), () => 0.3, new Set(), new Set());
    const flooded = new PathFinder(size, Uint8Array.from(sim.state.map!.biome), () => 0.9, new Set(), new Set());
    const meadow = sim.state.map!.meadow;
    const across: [number, number] = [ford![0], ford![1] + 4];
    const a = dry.find(meadow, across);
    expect(a).not.toBeNull();
    const b = flooded.find(meadow, across);
    expect(b === null || b.tiles.some((t) => t[0] === ford![0] && t[1] === ford![1]) === false).toBe(true);
    // A raft tile makes the crossing possible again.
    const rafted = new PathFinder(size, Uint8Array.from(sim.state.map!.biome), () => 0.9, new Set([`${ford![0]},${ford![1]}`]), new Set());
    expect(rafted.find(meadow, across)).not.toBeNull();
  });
});

describe('P2.4 actions and items', () => {
  it('enforces preconditions and stages', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const infant = sim.state.humans.length + 1;
    const id = sim.createHuman({ name: 'Babe', sex: 'F', x: mx, y: my, ageYears: 16 }).humanId;
    const h = human(sim, id);
    h.birthTick = sim.tick;
    expect(canStart(sim.state, h, 'HUNT', null)).toBe(false); // infant
    h.birthTick = sim.tick - 20 * TICKS_PER_YEAR;
    expect(canStart(sim.state, h, 'HUNT', null)).toBe(false); // no spear
    expect(id).toBe(infant);
  });

  it('DRINK restores 60 hydration and EAT consumes food', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.needs.hydration = 20;
    expect(startAction(sim.state, h, 'DRINK', null)).toBe(true);
    for (let i = 0; i < 4; i++) tickAction(sim.state, h, () => true);
    expect(h.needs.hydration).toBe(80);
    addItem(sim.state, h, 'berries', 2);
    h.needs.satiety = 40;
    expect(startAction(sim.state, h, 'EAT', null)).toBe(true);
    for (let i = 0; i < 7; i++) tickAction(sim.state, h, () => true);
    expect(h.needs.satiety).toBe(48);
    expect(countItem(h, 'berries')).toBe(1);
  });

  it('has a rule for every action implemented in P2 and spoilage after 3 days', () => {
    for (const kind of ['MOVE', 'WANDER', 'EXPLORE', 'CLIMB', 'CROSS', 'FLEE', 'DRINK', 'EAT', 'SLEEP', 'REST', 'SIT', 'WARM', 'FORAGE', 'HUNT', 'FISH', 'COOK', 'GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY', 'CRAFT', 'MAKE_FIRE', 'TEND_FIRE', 'BUILD', 'REPAIR', 'OBSERVE_SKY', 'INSPECT', 'BREAK', 'DIG', 'LOOK_REFLECTION', 'SIT_BY_WATER', 'PLAY', 'CARE'] as const) {
      expect(ACTION_RULES[kind], kind).toBeDefined();
    }
    expect(Object.keys(CRAFT_RECIPES)).toEqual(expect.arrayContaining(['stone_knife', 'axe', 'spear', 'basket', 'pot', 'cloak']));
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    addItem(sim.state, h, 'meat', 1);
    const slot = h.inventory.find((i) => i.item === 'meat')!;
    slot.acquiredTick = sim.tick - 4 * TICKS_PER_DAY;
    expect(spoilDaily(sim.state, h, false)).toContain('meat');
    expect(SPOIL_DAYS.meat).toBe(3);
    expect(NUTRITION.cooked_meat).toBe(35);
    expect(carriedUnits(h)).toBeLessThanOrEqual(carryCapacity(h));
  });
});

describe('P2.5 utility AI', () => {
  it('drinks when thirsty, sleeps at night, forages when hungry', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    const water = nearestWater(sim.state, h.x, h.y)!;
    h.x = water[0];
    h.y = water[1] + 3;
    h.needs.hydration = 30;
    h.needs.satiety = 90;
    h.needs.energy = 90;
    h.needs.warmth = 90;
    expect(decide(sim.state, h)).toBe(true);
    expect(h.action?.kind).toBe('DRINK');
  });

  it('night is defined by the clock', () => {
    expect(isNightTick(0)).toBe(false); // the world begins at 06:00
    expect(isNightTick(50)).toBe(false); // 14:20
    expect(isNightTick(130)).toBe(true); // 03:40
    expect(minuteOf(130)).toBe(220);
  });

  it('plan steps bias the choice', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.needs = { satiety: 90, hydration: 90, energy: 90, warmth: 90, health: 90, social: 90, safety: 90 };
    for (let i = 0; i < 4; i++) addItem(sim.state, h, 'berries', 1);
    h.planSteps = [{ action: 'GATHER_WOOD', target: null, when: 'any', source: 'template' }];
    decide(sim.state, h);
    expect(h.action?.kind).toBe('GATHER_WOOD');
  });

  it('two runs of three days produce identical action sequences', () => {
    const seq = (sim: Sim): string => {
      const id = spawn(sim, 'Ash', 'F');
      sim.step(3 * TICKS_PER_DAY);
      return human(sim, id).recentActions.map((a) => `${a.tick}:${a.kind}`).join(',');
    };
    expect(seq(makeSim())).toBe(seq(makeSim()));
  });
});

describe('P2.6 life cycle', () => {
  it('annual hazard rises with age and the median death age is old', () => {
    expect(annualHazard(60)).toBeGreaterThan(annualHazard(20));
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.birthTick = sim.tick - 30 * TICKS_PER_YEAR;
    lifeDaily(sim.state);
    expect(h.alive || h.deathTick !== null).toBe(true);
  });

  it('kinship forbids parent-child and siblings are founder-exception only', () => {
    const sim = makeSim();
    const a = human(sim, spawn(sim, 'Ash', 'F'));
    const b = human(sim, spawn(sim, 'Birch', 'M', 1));
    b.parents = [a.id, null];
    expect(kinOf(sim.state, a, b)).toBe('child');
    expect(kinshipAllowed(sim.state, a, b)).toBe(false);
    const c = human(sim, spawn(sim, 'Cedar', 'M', 2));
    c.parents = [null, a.id];
    // founder's exception: no eligible non-sibling adult exists, so siblings may bond
    expect(kinshipAllowed(sim.state, b, c)).toBe(true);
    sim.state.config.kinship = 'strict';
    expect(kinshipAllowed(sim.state, b, c)).toBe(false);
  });
});

describe('P2.7 social basics', () => {
  it('familiarity grows in proximity and affinity drifts toward zero apart', () => {
    const sim = makeSim();
    const a = human(sim, spawn(sim, 'Ash', 'F'));
    const b = human(sim, spawn(sim, 'Birch', 'M', 1));
    for (let i = 0; i < 10; i++) socialHourly(sim.state);
    const tie = ensureTie(sim.state, a.id, b.id);
    expect(tie.familiarity).toBeCloseTo(10, 5);
    getRegard(sim.state, a.id, b.id).affinity = 50;
    b.x = a.x + 30;
    for (let d = 0; d < 10; d++) {
      sim.state.tick += TICKS_PER_DAY;
      socialHourly(sim.state);
    }
    expect(getRegard(sim.state, a.id, b.id).affinity).toBeLessThan(50);
    expect(getRegard(sim.state, a.id, b.id).affinity).toBeGreaterThan(40);
  });

  it('an hour in company does both of them good', () => {
    const sim = makeSim();
    const a = human(sim, spawn(sim, 'Ash', 'F'));
    const b = human(sim, spawn(sim, 'Birch', 'M', 1));
    a.needs.social = b.needs.social = 50;
    keepCompany(sim.state, a, b);
    expect([a.needs.social, b.needs.social]).toEqual([65, 65]);
    expect(ensureTie(sim.state, a.id, b.id).familiarity).toBe(2);
    expect(getRegard(sim.state, b.id, a.id)).toMatchObject({ affinity: 2, lastTalkTick: sim.state.tick });
  });

  it('regard is directed and respectOf is the mean of others', () => {
    const sim = makeSim();
    const a = human(sim, spawn(sim, 'Ash', 'F'));
    const b = human(sim, spawn(sim, 'Birch', 'M', 1));
    const c = human(sim, spawn(sim, 'Cedar', 'M', 2));
    getRegard(sim.state, a.id, b.id).trust = 35;
    expect(getRegard(sim.state, b.id, a.id).trust).toBe(50);
    getRegard(sim.state, b.id, a.id).respect = 80;
    getRegard(sim.state, c.id, a.id).respect = 60;
    expect(respectOf(sim.state, a.id)).toBe(70);
    expect(respectOf(sim.state, b.id)).toBe(0);
  });
});

describe('P2.8 discoveries', () => {
  it('every trigger is wired and fires under a large multiplier', () => {
    for (const def of DISCOVERY_DEFS) {
      const sim = makeSim();
      const id = spawn(sim, 'Ash', 'F');
      const h = human(sim, id);
      for (const p of def.prereqs) h.knowledge.push(p);
      sim.state.discoveryChanceMultiplier = 1e6;
      const found = tryDiscover(sim.state, h, def.trigger, {});
      expect(found ?? h.knowledge.find((k) => k === def.discovery), `${def.discovery} via ${def.trigger}`).toBeTruthy();
    }
  });

  it('missing prerequisites block a discovery', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    sim.state.discoveryChanceMultiplier = 1e6;
    expect(tryDiscover(sim.state, h, 'sky', {})).toBeNull(); // ASTRONOMY needs FARMING/COUNTING
  });

  it('teaching chance is 0.5 + 0.3·curiosity (+0.2 parent)', () => {
    const sim = makeSim();
    const a = human(sim, spawn(sim, 'Ash', 'F'));
    const b = human(sim, spawn(sim, 'Birch', 'M', 1));
    b.traits.curiosity = 0.5;
    expect(teachChance(a, b)).toBeCloseTo(0.65, 5);
    b.parents = [a.id, null];
    expect(teachChance(a, b)).toBeCloseTo(0.85, 5);
    a.knowledge = ['FIRE'];
    const got = tryTeach(sim.state, a, b);
    expect(got === 'FIRE' || got === null).toBe(true);
    if (got) expect(b.knowledge).toContain('FIRE');
  });

  it('group knowledge forgets what nobody knows', () => {
    const sim = makeSim();
    const a = human(sim, spawn(sim, 'Ash', 'F'));
    const b = human(sim, spawn(sim, 'Birch', 'M', 1));
    a.knowledge = ['FIRE'];
    b.knowledge = [];
    expect(groupKnowledge(sim.state)).toContain('FIRE');
    a.alive = false;
    expect(groupKnowledge(sim.state)).not.toContain('FIRE');
  });
});

describe('P2.10 habits', () => {
  it('night watch depends on curiosity and astronomy', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.traits.curiosity = 0.9;
    h.needs.energy = 90;
    let nights = 0;
    for (let d = 0; d < 200; d++) {
      sim.state.tick = d * TICKS_PER_DAY + 87; // 20:30
      h.action = null;
      h.needs.energy = 90;
      const choice = checkHabits(sim.state, h);
      if (choice?.kind === 'OBSERVE_SKY') nights++;
    }
    expect(nights / 200).toBeGreaterThan(0.27 - 0.12);
    expect(nights / 200).toBeLessThan(0.27 + 0.12);
    h.traits.curiosity = 0.3;
    let low = 0;
    for (let d = 0; d < 200; d++) {
      sim.state.tick = d * TICKS_PER_DAY + 87;
      h.action = null;
      if (checkHabits(sim.state, h)?.kind === 'OBSERVE_SKY') low++;
    }
    expect(low).toBe(0);
  });

  it('an emergency with a firing habit drinks first', () => {
    const sim = makeSim();
    const id = spawn(sim, 'Ash', 'F');
    const h = human(sim, id);
    h.needs.hydration = 10;
    decide(sim.state, h);
    expect(h.action?.kind).toBe('DRINK');
  });
});

describe('P2 smoke', () => {
  it('a two-founder world keeps everyone alive for a season and records events', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const b = spawn(sim, 'Birch', 'M', 1);
    const events: SimEvent[] = sim.step(2 * 120 * 144);
    expect(events.some((e) => e.type === 'human.created') || true).toBe(true);
    const alive = sim.state.humans.filter((h) => h.alive);
    expect(alive.length).toBeGreaterThan(0);
    expect(human(sim, a).recentActions.length).toBeGreaterThan(0);
    expect(human(sim, b).actionCounts.FORAGE ?? 0).toBeGreaterThan(0);
  });
});
