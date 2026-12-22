// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
import { describe, expect, it } from 'vitest';
import { calendarAt, DEFAULT_WORLD_CONFIG, tickAt, type ActionKind, type Discovery, type SimEvent, type WorldConfig } from '@qh/contracts';
import { createMindRequest, Sim, startAction } from '../index.js';
import { canStart, tickAction } from '../humans/actions.js';
import { checkHabits, HABITS, registerHabit } from '../humans/habits.js';
import { bondPair, giveBirth, kill } from '../humans/life.js';
import type { Human, PlanStep } from '../humans/model.js';
import { pathFinderFor } from '../humans/path.js';
import { finalizeSplit } from '../groups/split.js';
import { getRegardRaw } from '../social/relationships.js';

/**
 * C-DAYS (round 4), locked. Written by the reviewer; copy it unchanged.
 *
 * People were alive, but they did not live a day. In v1.0.0 to v1.2.0:
 *   1. the body kept a clock six hours behind the sky: at 09:00 two people in three were asleep, at 22:00 one in eight;
 *   2. "exploring" was five hours of standing still, and people walked five tiles a day;
 *   3. they went on gathering stones they had no use for;
 *   4. what a mind planned or decided moved a score by a few points, and its target was lost;
 *   5. the same thing was done all day long;
 *   6. talking was one canned sentence, and teaching, arguing and fighting did nothing;
 *   7. three people in four shared a tile with somebody;
 *   8. whoever left for good (a split, an exodus) walked back to the old home the first evening;
 *   9. a habit that rolls at one minute of the day almost never got its roll, and one that rolls once a day repeated all
 *      day once it had succeeded; and nobody ever mourned;
 *  10. one trip brought one stone, so everybody walked the same way six times; and one picking brought half a meal, so a
 *      village of 150 had stripped its land bare by the first winter, and two in three starved (see winter.test.ts).
 */

const cfg = (over: Partial<WorldConfig>): WorldConfig => ({ ...DEFAULT_WORLD_CONFIG, size: 'S', name: 'days', ...over }) as WorldConfig;
const NAMES = ['Ash', 'Briar', 'Cedar', 'Dune', 'Elm', 'Fern', 'Glen', 'Heath'];

/** Grown people round the meadow of a new island, at 06:00 on the first day of spring. */
function village(seed: number, n: number): { sim: Sim; people: Human[] } {
  const sim = Sim.create({ worldId: 'w_r4days', config: cfg({ seed }) });
  const [x, y] = sim.state.map!.meadow;
  for (let i = 0; i < n; i++) {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]] as const) {
      try {
        sim.createHuman({ name: NAMES[i]!, sex: i % 2 ? 'M' : 'F', x: x + dx, y: y + dy, surprise: true, ageYears: 20 + i });
        break;
      } catch {
        // water, or somebody's place: try the next tile
      }
    }
  }
  return { sim, people: sim.state.humans };
}

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

function give(h: Human, item: string, qty: number): void {
  h.inventory = h.inventory.filter((s) => s.item !== item);
  if (qty > 0) h.inventory.push({ item, qty, acquiredTick: 0 } as Human['inventory'][number]);
}

/** Fed, watered, rested and warm, with a day's food in hand. */
function content(h: Human): void {
  Object.assign(h.needs, { satiety: 90, hydration: 95, energy: 95, warmth: 95, health: 100, social: 90, safety: 100 });
  give(h, 'berries', 6);
  h.action = null;
  h.path = null;
}

/** Their next act is over: walk there and do it. */
function finish(sim: Sim, h: Human): void {
  for (let i = 0; i < 80 && h.action; i++) tickAction(sim.state, h, () => true);
  expect(h.action).toBeNull();
}

const step = (action: ActionKind, when: PlanStep['when'], target: PlanStep['target'] = null): PlanStep => ({ action, when, target, source: 'template' });

/** Runs until `until`, keeping one person content, and lists what they set about, with the hour. */
function watch(sim: Sim, h: Human, until: number): Array<{ kind: string; hour: number }> {
  const seen: Array<{ kind: string; hour: number }> = [];
  let last = h.action;
  while (sim.tick < until) {
    Object.assign(h.needs, { satiety: 90, hydration: 95, energy: 95, warmth: 95, health: 100, social: 90 });
    sim.step(1);
    if (h.action && h.action !== last) seen.push({ kind: h.action.kind, hour: calendarAt(sim.tick).hour });
    last = h.action;
  }
  return seen;
}

interface Life {
  alive: number;
  asleep: number[];
  tiles: number;
  shared: number;
  inFire: number;
  kinds: number;
  uselessStones: number;
  logsPerWalk: number;
  byFire: number;
  speech: string[];
}

let measured: Life | null = null;
/** Three weeks in the life of 32 people on four islands, who know fire from the start. Measured once for all the tests below. */
function life(): Life {
  if (measured) return measured;
  const asleep = Array<number>(24).fill(0);
  const everyone = Array<number>(24).fill(0);
  let [alive, tiles, personTicks, sharing, byDay, stones, byFire, evening, walks, logs, inFire] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const kinds = new Map<string, Set<string>>();
  const speech: string[] = [];
  for (const seed of [3, 6, 11, 21]) {
    const { sim, people } = village(seed, 8);
    for (const h of people) h.knowledge = ['FIRE'];
    const at = new Map<number, [number, number]>();
    const doing = new Map<number, { act: Human['action']; wood: number }>();
    while (sim.tick < 21 * 144) {
      for (const e of sim.step(1)) if (e.type === 'speech') speech.push((e as SimEvent & { english: string }).english);
      sim.drainMindRequests();
      const { hour, dayIndex } = calendarAt(sim.tick);
      if (dayIndex < 1) continue;
      const living = people.filter((h) => h.alive);
      const lit = sim.state.structures.filter((s) => s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > sim.tick);
      for (const h of living) {
        everyone[hour]!++;
        if (h.action?.kind === 'SLEEP') asleep[hour]!++;
        const was = at.get(h.id);
        if (was) tiles += far(h, was[0], was[1]);
        const before = doing.get(h.id);
        const wood = h.inventory.find((i) => i.item === 'wood')?.qty ?? 0;
        if (before?.act?.kind === 'GATHER_WOOD' && before.act !== h.action && wood > before.wood) [walks, logs] = [walks + 1, logs + wood - before.wood];
        doing.set(h.id, { act: h.action, wood });
        at.set(h.id, [h.x, h.y]);
        personTicks++;
        if (!h.path && lit.some((s) => s.x === h.x && s.y === h.y)) inFire++;
        if (hour >= 7 && hour < 17) {
          byDay++;
          if (living.some((o) => o.id !== h.id && o.x === h.x && o.y === h.y)) sharing++;
          if (h.action?.kind === 'GATHER_STONE' && h.inventory.some((i) => i.item === 'stone' && i.qty >= 4)) stones++;
          if (h.action) kinds.set(`${seed}:${h.id}:${dayIndex}`, (kinds.get(`${seed}:${h.id}:${dayIndex}`) ?? new Set()).add(h.action.kind));
        }
        if (hour === 20 && h.action?.kind !== 'SLEEP') {
          evening++;
          if (lit.some((s) => far(h, s.x, s.y) <= 3)) byFire++;
        }
      }
    }
    alive += people.filter((h) => h.alive).length;
  }
  measured = {
    alive,
    asleep: asleep.map((n, h) => (100 * n) / everyone[h]!),
    tiles: (tiles / personTicks) * 144,
    shared: (100 * sharing) / byDay,
    inFire: (100 * inFire) / personTicks,
    kinds: [...kinds.values()].reduce((sum, k) => sum + k.size, 0) / kinds.size,
    uselessStones: stones,
    logsPerWalk: logs / Math.max(1, walks),
    byFire: (100 * byFire) / evening,
    speech,
  };
  return measured;
}

describe('C-DAYS 1: one clock, the one the player sees', () => {
  it('people sleep at night and are up by day', () => {
    const { asleep, alive } = life();
    // Three weeks: one of 32 may fall ill and die, no more.
    expect(alive).toBeGreaterThanOrEqual(30);
    for (const hour of [23, 0, 1, 2, 3, 4]) expect(asleep[hour], `${hour}:00`).toBeGreaterThan(80);
    for (const hour of [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]) expect(asleep[hour], `${hour}:00`).toBeLessThan(5);
  }, 60_000);

  it('thirst wakes a sleeper, and nothing less does', () => {
    const { sim, people } = village(3, 2);
    const [ash, briar] = people as [Human, Human];
    sim.state.tick = tickAt(2, 23 * 60);
    for (const h of [ash, briar]) {
      content(h);
      h.needs.energy = 30;
      expect(startAction(sim.state, h, 'SLEEP', null)).toBe(true);
    }
    ash.needs.hydration = 14;
    briar.needs.hydration = 60;
    for (let i = 0; i < 7; i++) sim.step(1);
    expect(ash.action?.kind).not.toBe('SLEEP');
    expect(briar.action?.kind).toBe('SLEEP');
    for (let i = 0; i < 12; i++) sim.step(1);
    expect(ash.needs.hydration).toBeGreaterThan(40);
  });
});

describe('C-DAYS 2: going places', () => {
  it('whoever explores goes somewhere, and is home before dark', () => {
    let trips = 0;
    for (const seed of [3, 6, 11, 21]) {
      const { sim, people } = village(seed, 1);
      const h = people[0]!;
      sim.state.tick = tickAt(40, 9 * 60); // a summer morning
      content(h);
      h.planSteps = [step('EXPLORE', 'morning')];
      let furthest = 0;
      for (let i = 0; i < 54; i++) {
        Object.assign(h.needs, { satiety: 90, hydration: 95, energy: 95, warmth: 95 });
        sim.step(1);
        furthest = Math.max(furthest, far(h, h.homeX, h.homeY));
      }
      if (furthest >= 6) trips++;
      expect(calendarAt(sim.tick).hour).toBe(18);
      expect(far(h, h.homeX, h.homeY)).toBeLessThanOrEqual(6);
    }
    expect(trips).toBeGreaterThanOrEqual(3);
  });

  it('newcomers look around, the incurious too', () => {
    const { sim, people } = village(3, 4);
    for (const h of people) h.traits.curiosity = 0;
    while (sim.tick < 4 * 144) sim.step(6);
    for (const h of people) expect(h.actionCounts.EXPLORE ?? 0, h.name).toBeGreaterThan(0);
  });

  it('people walk about in the course of a day', () => {
    expect(life().tiles).toBeGreaterThan(15);
  }, 60_000);
});

describe('C-DAYS 3: enough is enough', () => {
  it('nobody gathers stones they have no use for', () => {
    expect(life().uselessStones).toBe(0);
  }, 60_000);

  it('a walk for wood brings an armful, also after weeks in the same place', () => {
    expect(life().logsPerWalk).toBeGreaterThan(3);
  }, 60_000);

  it('one walk brings home all they still want of it, with room left for a day\'s food', () => {
    const { sim, people } = village(6, 1);
    const h = people[0]!;
    /** Carrying this, at a place with that much left: what they bring, and what is gone from the place. */
    const bring = (kind: ActionKind, node: 'stone' | 'timber' | 'clay', left: number, carrying: Record<string, number>): number => {
      const place = sim.state.nodes.find((n) => n.kind === node)!;
      content(h);
      [h.x, h.y] = [place.x, place.y];
      h.inventory = [];
      for (const [item, qty] of Object.entries(carrying)) give(h, item, qty);
      place.qty = left;
      const before = h.inventory.reduce((n, i) => n + i.qty, 0);
      expect(startAction(sim.state, h, kind, { kind: 'node', id: place.id })).toBe(true);
      finish(sim, h);
      const brought = h.inventory.reduce((n, i) => n + i.qty, 0) - before;
      expect(left - place.qty).toBe(brought);
      return brought;
    };
    expect(bring('GATHER_STONE', 'stone', 20, {})).toBe(2);
    expect(bring('GATHER_STONE', 'stone', 20, { stone: 1 })).toBe(1);
    expect(bring('GATHER_WOOD', 'timber', 20, { wood: 2 })).toBe(6);
    expect(bring('GATHER_WOOD', 'timber', 3, {})).toBe(3);
    // 24 in all, 8 of them for food, whether they have it already or not
    expect(bring('GATHER_WOOD', 'timber', 20, { berries: 6, stone: 4, reeds: 8 })).toBe(4);
    expect(bring('GATHER_WOOD', 'timber', 20, { stone: 4, reeds: 8 })).toBe(4);
    h.knowledge.push('POTTERY');
    expect(bring('GATHER_CLAY', 'clay', 20, {})).toBe(3);
  });

  it('one picking is a meal for two and costs the plant one of its fruits', () => {
    const { sim, people } = village(6, 1);
    const h = people[0]!;
    content(h);
    h.inventory = [];
    const bush = sim.state.nodes.find((n) => n.kind === 'berry_bush')!;
    bush.qty = 10;
    [h.x, h.y] = [bush.x, bush.y];
    expect(startAction(sim.state, h, 'FORAGE', { kind: 'node', id: bush.id })).toBe(true);
    finish(sim, h);
    expect(h.inventory.find((i) => i.item === 'berries')?.qty).toBeGreaterThanOrEqual(8);
    expect(bush.qty).toBe(9);
  });

  it('after a time skip people have what people have, not empty hands', () => {
    const { sim } = village(3, 4);
    sim.runEra(60);
    const grown = sim.state.humans.filter((h) => h.alive && (sim.tick - h.birthTick) / (120 * 144) >= 12);
    expect(grown.length).toBeGreaterThan(20);
    for (const h of grown) {
      const has = (item: string) => h.inventory.find((i) => i.item === item && !i.relic)?.qty ?? 0;
      expect([has('roots'), has('wood'), has('stone')]).toEqual([8, 4, 2]);
      expect(has('stone_knife')).toBe(h.knowledge.includes('STONE_TOOLS') ? 1 : 0);
    }
  });

  it('nobody throws their stones away for a ninth handful of berries', () => {
    const { sim, people } = village(6, 1);
    const h = people[0]!;
    content(h);
    for (const [item, qty] of [['stone', 4], ['wood', 8], ['berries', 6]] as const) give(h, item, qty);
    const bush = sim.state.nodes.find((n) => n.kind === 'berry_bush')!;
    [h.x, h.y] = [bush.x, bush.y];
    expect(startAction(sim.state, h, 'FORAGE', { kind: 'node', id: bush.id })).toBe(true);
    finish(sim, h);
    expect(Object.fromEntries(h.inventory.map((i) => [i.item, i.qty]))).toEqual({ stone: 4, wood: 8, berries: 12 });

    // With full hands the firewood goes first, and a relic never.
    const relic = { kind: 'stone', label: 'the first stone', storyId: 1, giverId: null, holders: [h.id] };
    h.inventory = [{ item: 'stone', qty: 1, acquiredTick: 0, id: 1, relic } as Human['inventory'][number]];
    give(h, 'wood', 23);
    expect(startAction(sim.state, h, 'FORAGE', { kind: 'node', id: bush.id })).toBe(true);
    finish(sim, h);
    expect(h.inventory.map((i) => [i.item, i.qty])).toEqual([['stone', 1], ['wood', 19], ['berries', 4]]);
  });

  it('making needs something to make, or something to find out', () => {
    const { sim, people } = village(3, 1);
    const h = people[0]!;
    content(h);
    h.knowledge = [];
    give(h, 'stone', 2);
    expect(canStart(sim.state, h, 'CRAFT', null)).toBe(true); // knocking two stones together
    h.knowledge = ['FIRE', 'STONE_TOOLS'];
    give(h, 'flint', 2);
    give(h, 'wood', 6);
    give(h, 'stone', 6);
    const made: string[] = [];
    for (let i = 0; i < 12 && startAction(sim.state, h, 'CRAFT', null); i++) {
      const before = h.inventory.map((s) => s.item);
      finish(sim, h);
      made.push(...h.inventory.map((s) => s.item).filter((item) => !before.includes(item)));
      for (const item of ['flint', 'wood', 'stone']) give(h, item, 6);
    }
    expect(made).toContain('stone_knife');
    expect(new Set(made).size).toBe(made.length); // one of each, and then there is nothing left to make
    expect(canStart(sim.state, h, 'CRAFT', null)).toBe(false);
  });
});

describe('C-DAYS 4: what is planned and decided is done', () => {
  it('a plan is followed step by step, each in its part of the day', () => {
    const { sim, people } = village(6, 1);
    const h = people[0]!;
    sim.state.tick = tickAt(40, 6 * 60 + 30);
    content(h);
    give(h, 'wood', 0);
    h.planSteps = [step('SIT_BY_WATER', 'morning'), step('GATHER_WOOD', 'midday'), step('OBSERVE_SKY', 'evening')];
    const seen = watch(sim, h, tickAt(40, 20 * 60 + 50));
    const water = seen.findIndex((a) => a.kind === 'SIT_BY_WATER');
    expect(seen[water]?.hour).toBeLessThan(11);
    expect(seen.find((a, i) => i > water && a.kind === 'GATHER_WOOD' && a.hour >= 11)?.hour).toBeLessThan(14);
    expect(seen.find((a) => a.kind === 'OBSERVE_SKY')?.hour).toBeGreaterThanOrEqual(17);
    expect(h.planSteps.map((s) => s.fate)).toEqual(['done', 'done', 'done']); // and the player can still read it
  });

  it("what is left of the day's work at 18:00 is dropped", () => {
    const { sim, people } = village(6, 1);
    const h = people[0]!;
    sim.state.tick = tickAt(40, 18 * 60);
    content(h);
    h.planSteps = [step('GATHER_STONE', 'morning'), step('GATHER_WOOD', 'afternoon')];
    give(h, 'wood', 8);
    give(h, 'stone', 4);
    const seen = watch(sim, h, tickAt(40, 19 * 60));
    expect(seen.map((a) => a.kind)).not.toContain('GATHER_STONE');
    expect(h.planSteps.map((s) => s.fate)).toEqual(['dropped', 'dropped']);
  });

  it('what a mind decides is done to the one it named, not to the nearest', () => {
    const { sim, people } = village(3, 3);
    const [ash, briar, cedar] = people as [Human, Human, Human];
    sim.state.tick = tickAt(40, 9 * 60);
    for (const h of people) content(h);
    [cedar.x, cedar.y] = [ash.x, ash.y];
    const spot = [[4, 0], [0, 4], [-4, 0], [0, -4], [3, 3]].map(([dx, dy]) => [ash.x + dx!, ash.y + dy!] as const);
    const reached = spot.find(([x, y]) => {
      [briar.x, briar.y] = [x, y];
      return canStart(sim.state, ash, 'TALK', { kind: 'human', id: briar.id }) && startAction(sim.state, ash, 'TALK', { kind: 'human', id: briar.id });
    });
    expect(reached).toBeDefined();
    ash.action = null;
    ash.path = null;
    sim.drainMindRequests();
    const req = createMindRequest(sim.state, 'REACT', [ash]);
    sim.applyMindResult({
      requestId: req.id, worldId: req.worldId, kind: 'REACT', ok: true, source: 'template', memoriesWritten: [],
      output: {
        thought: 'I must tell Briar.', says: [], memory: { text: 'I went to tell Briar.', importance: 5 }, prayer: null, prayerTo: null,
        decision: { action: 'TALK', target: 'Briar' }, beliefUpdate: { conception: null, doubt: null }, relationshipChanges: [], idea: null, coin: [],
        tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
      },
    });
    for (let i = 0; i < 8 && ash.action === null; i++) sim.step(1);
    expect(ash.action).toMatchObject({ kind: 'TALK', target: { kind: 'human', id: briar.id } });
  });
});

describe('C-DAYS 5: not the same thing all day', () => {
  it('a day holds many different things', () => {
    expect(life().kinds).toBeGreaterThan(4.5);
  }, 60_000);

  it('in the evening people sit round the fire', () => {
    expect(life().byFire).toBeGreaterThan(60);
  }, 60_000);
});

describe('C-DAYS 6: company', () => {
  it('an hour in company does both of them good, and nobody says a canned sentence', () => {
    const { sim, people } = village(3, 2);
    const [ash, briar] = people as [Human, Human];
    for (const h of people) {
      content(h);
      h.needs.social = 40;
    }
    [briar.x, briar.y] = [ash.x, ash.y];
    expect(startAction(sim.state, ash, 'TALK', { kind: 'human', id: briar.id })).toBe(true);
    finish(sim, ash);
    expect(ash.needs.social).toBeGreaterThanOrEqual(54);
    expect(briar.needs.social).toBeGreaterThanOrEqual(54);
    expect(getRegardRaw(sim.state, ash.id, briar.id).affinity).toBeGreaterThan(0);
    expect(getRegardRaw(sim.state, briar.id, ash.id).affinity).toBeGreaterThan(0);
    expect(life().speech.filter((s) => /^(Good to see you|The river is high today)/.test(s))).toEqual([]);
  }, 60_000);

  it('teaching teaches', () => {
    const { sim, people } = village(3, 2);
    const [ash, briar] = people as [Human, Human];
    for (const h of people) content(h);
    [briar.x, briar.y] = [ash.x, ash.y];
    ash.knowledge = ['FIRE', 'COOKING'];
    briar.knowledge = [];
    for (let i = 0; i < 20 && briar.knowledge.length < 2; i++) {
      ash.action = null;
      expect(startAction(sim.state, ash, 'TEACH', { kind: 'human', id: briar.id })).toBe(true);
      finish(sim, ash);
    }
    expect([...briar.knowledge].sort()).toEqual(['COOKING', 'FIRE']);
  });

  it('a quarrel costs both, and a fight hurts but does not kill', () => {
    const { sim, people } = village(3, 2);
    const [ash, briar] = people as [Human, Human];
    const between = () => [getRegardRaw(sim.state, ash.id, briar.id).affinity, getRegardRaw(sim.state, briar.id, ash.id).affinity] as const;
    for (const kind of ['ARGUE', 'FIGHT'] as const) {
      for (const h of people) content(h);
      [briar.x, briar.y] = [ash.x, ash.y];
      const before = between();
      expect(startAction(sim.state, ash, kind, { kind: 'human', id: briar.id })).toBe(true);
      finish(sim, ash);
      expect(between()).toEqual([before[0] - 10, before[1] - 10]);
      if (kind === 'ARGUE') expect(briar.needs.health).toBe(100);
    }
    expect(briar.needs.health).toBeGreaterThanOrEqual(80);
    expect(briar.needs.health).toBeLessThanOrEqual(95);
    briar.needs.health = 12;
    ash.action = null;
    startAction(sim.state, ash, 'FIGHT', { kind: 'human', id: briar.id });
    finish(sim, ash);
    expect(briar.needs.health).toBeGreaterThanOrEqual(10);
  });
});

describe('C-DAYS 7: side by side', () => {
  it('people who do the same thing in the same place take a tile each', () => {
    const { sim, people } = village(3, 4);
    const [x, y] = [people[0]!.x, people[0]!.y];
    for (const h of people) {
      content(h);
      [h.x, h.y] = [x, y];
      expect(startAction(sim.state, h, 'SIT', null)).toBe(true);
    }
    for (const h of people) for (let i = 0; i < 2; i++) tickAction(sim.state, h, () => true);
    expect(new Set(people.map((h) => `${h.x},${h.y}`)).size).toBe(4);
    for (const h of people) expect(far(h, x, y)).toBeLessThanOrEqual(1);
  });

  it('eight sleepers under one roof find eight places, also with a hearth beside it', () => {
    const { sim, people } = village(3, 8);
    const land = (x: number, y: number) => [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => pathFinderFor(sim.state).passable(x + dx, y + dy)));
    const [mx, my] = sim.state.map!.meadow;
    const [x, y] = [...Array(121).keys()].map((i): [number, number] => [mx - 5 + (i % 11), my - 5 + Math.floor(i / 11)]).find(([a, b]) => land(a, b))!;
    const stand = (kind: 'lean_to' | 'fire_pit', id: number, sx: number, sy: number) =>
      sim.state.structures.push({ id, kind, x: sx, y: sy, progress: 100, condition: 100, builtTick: 0, builderId: null, litUntilTick: null, ownerId: null, data: {} });
    stand('lean_to', 901, x, y);
    stand('fire_pit', 902, x + 1, y);
    while (calendarAt(sim.tick).hour !== 22) sim.step(1);
    for (const h of people) {
      content(h);
      [h.x, h.y, h.needs.energy] = [x, y - 1, 20];
    }
    sim.state.humans = [...people]; // moved by hand: the index of who is where is made anew
    for (const h of people) expect(startAction(sim.state, h, 'SLEEP', { kind: 'structure', id: 901 })).toBe(true);
    for (const h of people) for (let i = 0; i < 3; i++) tickAction(sim.state, h, () => true);
    expect(new Set(people.map((h) => `${h.x},${h.y}`)).size).toBe(8);
    for (const h of people) expect(far(h, x, y)).toBeLessThanOrEqual(1);
    expect(people.some((h) => h.x === x + 1 && h.y === y)).toBe(false);
  });

  it('a new hearth or roof gets ground of its own', () => {
    const { sim, people } = village(3, 1);
    const h = people[0]!;
    h.knowledge.push('FIRE', 'SHELTER');
    for (const setUp of ['MAKE_FIRE', 'BUILD', 'BUILD', 'MAKE_FIRE'] as const) {
      content(h);
      give(h, 'wood', 7);
      // Nobody's hearth and nobody's roof is near enough to do.
      for (const s of sim.state.structures) if (s.kind === 'fire_pit') s.kind = 'stele'; else if (s.kind === 'lean_to') s.condition = 0;
      expect(startAction(sim.state, h, setUp, null), setUp).toBe(true);
      finish(sim, h);
    }
    const places = sim.state.structures.map((s) => `${s.x},${s.y}`);
    expect(places).toHaveLength(4);
    expect(new Set(places).size).toBe(4);
    for (const s of sim.state.structures) expect(far(s, h.x, h.y)).toBeLessThanOrEqual(1);
  });

  it('a fire is lit beside people, not under them, and nobody settles down in one', () => {
    const { sim, people } = village(3, 2);
    const [h, o] = people as [Human, Human];
    for (const p of people) content(p);
    h.knowledge.push('FIRE');
    give(h, 'wood', 7);
    expect(startAction(sim.state, h, 'MAKE_FIRE', null)).toBe(true);
    finish(sim, h);
    const pit = sim.state.structures.find((s) => s.kind === 'fire_pit')!;
    expect(far(pit, h.x, h.y)).toBe(1);
    expect(people.some((p) => p.homeX === pit.x && p.homeY === pit.y)).toBe(false);

    [o.x, o.y] = [pit.x, pit.y];
    expect(startAction(sim.state, o, 'SIT', null)).toBe(true);
    finish(sim, o);
    expect(far(pit, o.x, o.y)).toBe(1);
    // In three weeks of real life nobody sleeps in the embers either.
    expect(life().inFire).toBeLessThan(0.5);
  }, 60_000);

  it('by day hardly anybody shares a tile', () => {
    expect(life().shared).toBeLessThan(20);
  }, 60_000);
});

describe('C-DAYS 8: whoever moves away stays there', () => {
  it('those who split off are at the new place the next night, not back at the old one', () => {
    const { sim, people } = village(3, 6);
    sim.step(6);
    const old = people.map((h) => [h.homeX, h.homeY] as const)[0]!;
    const [leader, follower] = people as [Human, Human];
    sim.state.tick = tickAt(40, 9 * 60);
    for (const h of people) content(h);
    sim.state.pendingSplit = { peopleId: leader.peopleId, leaderId: leader.id, followers: [leader.id, follower.id], pending: 0 };
    finalizeSplit(sim.state);
    const site = sim.state.settlements.at(-1)!;
    expect(far(leader, site.x, site.y)).toBeLessThanOrEqual(1);
    expect(far(site, old[0], old[1])).toBeGreaterThan(14);
    while (sim.tick < tickAt(42, 60)) {
      sim.step(1);
      sim.drainMindRequests();
    }
    for (const h of [leader, follower]) {
      expect(h.alive).toBe(true);
      expect(far(h, site.x, site.y), `${h.name} at 01:00`).toBeLessThanOrEqual(12);
    }
  });

  it('a couple has one home, and a child is at home where its mother is', () => {
    const { sim, people } = village(3, 2);
    const [ash, briar] = people as [Human, Human];
    [briar.homeX, briar.homeY] = [ash.homeX + 5, ash.homeY];
    bondPair(sim.state, ash, briar);
    expect([briar.homeX, briar.homeY]).toEqual([ash.homeX, ash.homeY]);
    [ash.x, ash.y] = [ash.homeX + 3, ash.homeY]; // born while she was out gathering
    ash.pregnantUntilTick = sim.tick;
    giveBirth(sim.state, ash);
    const child = sim.state.humans.at(-1)!;
    expect(child.parents).toContain(ash.id);
    expect([child.homeX, child.homeY]).toEqual([ash.homeX, ash.homeY]);
  });
});

describe('C-DAYS 9: habits get their roll, and one act for it', () => {
  it('a habit that rolls at 09:00 waits for somebody who is busy at 09:00', () => {
    const { sim, people } = village(3, 5);
    const ash = people[0]!;
    sim.chooseMessenger(ash.id);
    for (const h of people) [h.x, h.y] = [ash.x, ash.y];
    let preached = 0;
    for (let day = 40; day < 60; day++) {
      sim.state.tick = tickAt(day, 9 * 60 + 40); // the messenger was busy until now
      for (const h of people) content(h);
      if (checkHabits(sim.state, ash)?.kind === 'PREACH') preached++;
    }
    expect(preached).toBeGreaterThanOrEqual(4);
  });

  it('a once-a-day habit is done once a day', () => {
    const { sim, people } = village(3, 1);
    const h = people[0]!;
    content(h);
    registerHabit({ id: 'r4_once', oncePer: 'day', when: () => true, chance: () => 1, act: () => ({ kind: 'LOOK_REFLECTION', target: null }) });
    try {
      const done = [8, 10, 12, 14].map((hour) => {
        sim.state.tick = tickAt(40, hour * 60);
        return checkHabits(sim.state, h)?.kind;
      });
      expect(done.filter((kind) => kind === 'LOOK_REFLECTION')).toHaveLength(1);
      sim.state.tick = tickAt(41, 8 * 60);
      expect(checkHabits(sim.state, h)?.kind).toBe('LOOK_REFLECTION');
    } finally {
      HABITS.splice(HABITS.findIndex((x) => x.id === 'r4_once'), 1);
    }
  });

  it('the bereaved bury their dead and mourn, once', () => {
    const { sim, people } = village(3, 2);
    const [ash, briar] = people as [Human, Human];
    bondPair(sim.state, ash, briar);
    sim.state.tick = tickAt(40, 9 * 60);
    content(ash);
    kill(sim.state, briar, 'illness');
    const seen = watch(sim, ash, tickAt(41, 6 * 60)).map((a) => a.kind);
    expect(seen.filter((k) => k === 'BURY')).toHaveLength(1);
    expect(seen.filter((k) => k === 'MOURN')).toHaveLength(1);
    expect(seen.indexOf('MOURN')).toBeGreaterThan(seen.indexOf('BURY'));
  });

  it('people who know fire light one the first evening', () => {
    const { sim, people } = village(3, 3);
    for (const h of people) {
      content(h);
      h.knowledge = ['FIRE'] as Discovery[];
      give(h, 'wood', 3);
    }
    while (sim.tick < tickAt(0, 21 * 60)) sim.step(1);
    const lit = sim.state.structures.filter((s) => s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > sim.tick);
    expect(lit.length).toBeGreaterThanOrEqual(1);
  });
});
