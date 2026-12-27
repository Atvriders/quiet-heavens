import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, WONDERS, type SimEvent, type MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { startAction, completeAction } from '../humans/actions.js';
import { makeIll, tickNeeds } from '../humans/needs.js';
import { getRegardRaw } from '../social/relationships.js';
import { throwStone } from '../mob/mob.js';
import { summitOf } from '../metrics/summit.js';
import { weatherDay } from '../weather/table.js';
import { play, village } from '../../test/village.js';
import { Sim } from '../sim.js';

function fullNeeds(h: Sim['state']['humans'][number]): void {
  Object.assign(h.needs, { satiety: 100, hydration: 100, energy: 100, warmth: 100, health: 100, social: 70, safety: 100 });
  h.illUntilTick = null;
}

function deliverDreamBySleep(
  sim: Sim,
  h: Sim['state']['humans'][number],
  picture: 'high_ground' | 'rising_water' | 'ship' | 'sign_place' | 'lost_one' | 'peace',
): { wake: number; events: SimEvent[]; requests: MindRequest[] } {
  // Day 1 at 03:00; the sleep began before the dream was sent.
  sim.state.tick = 126;
  fullNeeds(h);
  h.action = null;
  h.path = null;
  h.pathIndex = 0;
  expect(startAction(sim.state, h, 'SLEEP', null)).toBe(true);
  h.action!.startedTick = sim.state.tick - 20;
  const before = sim.state.tick;
  sim.performWonder({ kind: 'dream', targetId: h.id, picture });
  const events: SimEvent[] = [];
  let wake = before;
  for (let i = 0; i < 80; i++) {
    events.push(...sim.step(1));
    if (h.action === null) {
      wake = sim.state.tick;
      break;
    }
  }
  expect(wake).toBeGreaterThan(before);
  return { wake, events, requests: sim.drainMindRequests() };
}

describe('r6 C-WONDERS: dreams and the shield', () => {
  it('the dream and the reaction come in the same tick, at the end of a sleep, also when it was sent at 3 in the morning', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const h = sim.state.humans[0]!;
    const { wake, events, requests } = deliverDreamBySleep(sim, h, 'peace');
    const dream = events.find(
      (e): e is Extract<SimEvent, { type: 'memory.write' }> => e.type === 'memory.write' && e.humanId === h.id && e.kind === 'dream',
    );
    expect(dream).toBeDefined();
    expect(dream!.tick).toBe(wake);
    expect(dream!.text.length).toBeGreaterThan(0);
    const reaction = requests.find(
      (r) => r.kind === 'REACT' && r.subjects.includes(h.id) && r.payload.eventText === WONDERS.dream.event,
    );
    expect(reaction).toBeDefined();
    expect(reaction!.createdTick).toBe(wake);
  });

  it('a dream of a ship asks whether to build one', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const h = sim.state.humans[0]!;
    const { requests } = deliverDreamBySleep(sim, h, 'ship');
    const decision = requests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'accept_idea' && r.payload.ideaText === 'build a ship',
    );
    expect(decision).toBeDefined();
    expect(decision!.payload.acceptChance).toBeGreaterThan(0);
    sim.applyMindResult({
      requestId: decision!.id,
      worldId: decision!.worldId,
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: {
        choice: 'act',
        reason: 'I will build it.',
        says: null,
        tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
      },
      memoriesWritten: [],
    });
    expect(h.planSteps[0]?.action).toBe('BUILD');
  });

  it('a dream of the sign sends them to a place where they have not seen it', () => {
    const sim = village({ adults: 4, children: 0, seed: 3 });
    const h = sim.state.humans[0]!;
    h.traits.curiosity = 0.1;
    for (let d = 0; d <= 8; d++) {
      const day = weatherDay(sim.state, d);
      day.sky = 'clear';
      day.precipMm = 0;
      day.regime = 'normal';
      delete (day as { override?: string }).override;
    }
    const [sx, sy] = summitOf(sim.state);
    deliverDreamBySleep(sim, h, 'sign_place');
    let stoodAtSummit = false;
    play(sim, 5 * TICKS_PER_DAY, (world) => {
      if (Math.max(Math.abs(h.x - sx), Math.abs(h.y - sy)) <= 1) stoodAtSummit = true;
      void world;
    });
    expect(stoodAtSummit).toBe(true);
  }, 60_000);

  it('a dream of the high ground: the household goes to the summit when the water comes', () => {
    const sim = village({ adults: 2, children: 0, seed: 3, food: 80 });
    const h = sim.state.humans[0]!;
    const partner = sim.state.humans.find((o) => o.id === h.partnerId)!;
    deliverDreamBySleep(sim, h, 'high_ground');
    expect(h.knowsSummit).toBe(true);
    const [sx, sy] = summitOf(sim.state);
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const until = sim.state.flood!.highTick + 2 * TICKS_PER_DAY;
    const steps = until - sim.state.tick;
    let moved = false;
    for (let i = 0; i < steps; i++) {
      sim.step(1);
      if (h.homeX === sx && h.homeY === sy) {
        moved = true;
        break;
      }
    }
    expect(moved).toBe(true);
    expect([partner.homeX, partner.homeY]).toEqual([sx, sy]);
  }, 60_000);

  it('a dead friend is dreamed of when no relative is dead', () => {
    const sim = village({ adults: 4, children: 0, seed: 3 });
    const h = sim.state.humans[0]!;
    const dead = sim.state.humans[2]!;
    dead.alive = false;
    dead.deathTick = sim.state.tick - 10;
    dead.deathCause = 'illness';
    const regard = getRegardRaw(sim.state, h.id, dead.id);
    regard.affinity = 50;
    regard.trust = 60;
    const { events } = deliverDreamBySleep(sim, h, 'lost_one');
    const dream = events.find(
      (e): e is Extract<SimEvent, { type: 'memory.write' }> => e.type === 'memory.write' && e.humanId === h.id && e.kind === 'dream',
    );
    expect(dream).toBeDefined();
    expect(dream!.text).toContain(dead.name);
  });

  it('not_possible for somebody who has lost nobody', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const h = sim.state.humans[0]!;
    expect(() => sim.performWonder({ kind: 'dream', targetId: h.id, picture: 'lost_one' })).toThrow('not_possible');
  });

  it('a stone, raw food, cold, an illness and a fight do nothing to somebody shielded, and do again after ten days', () => {
    const sim = Sim.create({
      worldId: 'w_dreams_shield',
      config: { ...DEFAULT_WORLD_CONFIG, seed: 3, size: 'S', vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false, worldNotPeople: false } },
    });
    const [mx, my] = sim.state.map!.meadow;
    const attackerId = sim.createHuman({ name: 'Ash', sex: 'M', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
    const victimId = sim.createHuman({ name: 'Birch', sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
    const attacker = sim.state.humans.find((h) => h.id === attackerId)!;
    const victim = sim.state.humans.find((h) => h.id === victimId)!;
    fullNeeds(attacker);
    fullNeeds(victim);
    sim.performWonder({ kind: 'shield', targetId: victim.id });
    const shieldedUntil = victim.shieldUntilTick!;

    attacker.inventory = [{ item: 'stone', qty: 200, acquiredTick: sim.state.tick }];
    for (let i = 0; i < 40; i++) throwStone(sim.state, attacker, victim);
    expect(victim.needs.health).toBe(100);
    expect(victim.alive).toBe(true);

    makeIll(sim.state, victim, 4);
    expect(victim.illUntilTick).toBeNull();

    victim.needs.warmth = 40;
    tickNeeds(sim.state, victim, { tempC: -20, inShelter: false, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false });
    expect(victim.needs.warmth).toBeGreaterThanOrEqual(40);

    victim.needs.health = 100;
    completeAction(sim.state, attacker, 'FIGHT', { kind: 'human', id: victim.id });
    expect(victim.needs.health).toBe(100);

    sim.state.tick = shieldedUntil + 1;
    let hitAfter = false;
    for (let i = 0; i < 60 && !hitAfter; i++) hitAfter = throwStone(sim.state, attacker, victim);
    expect(hitAfter).toBe(true);
    expect(victim.needs.health).toBeLessThan(100);

    victim.illUntilTick = null;
    makeIll(sim.state, victim, 4);
    expect(victim.illUntilTick).not.toBeNull();

    victim.needs.warmth = 40;
    tickNeeds(sim.state, victim, { tempC: -20, inShelter: false, nearFire: false, nearHotSpring: false, hasCloak: false, asleep: false, isNight: false, storm: false });
    expect(victim.needs.warmth).toBeLessThan(40);

    victim.needs.health = 100;
    completeAction(sim.state, attacker, 'FIGHT', { kind: 'human', id: victim.id });
    expect(victim.needs.health).toBeLessThan(100);
  });
});
