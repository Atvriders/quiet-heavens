import { calendarAt, DEFAULT_WORLD_CONFIG, Rng, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { completeAction, nearestOf, startAction, waterAccessTiles } from '../humans/actions.js';
import { tickNeeds } from '../humans/needs.js';
import { isWaterSource } from '../facts/water.js';
import { peopleKnowledge, exodusDaily, exodusTravelTick } from './exodus.js';

function makeSim(seed: number): Sim {
  return Sim.create({ worldId: 'w_p104s19', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function spawn(sim: Sim, name: string, x: number, y: number): Human {
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function waterSim(): { sim: Sim; fact: Sim['state']['facts'][number] } {
  for (let seed = 1; seed <= 30; seed++) {
    const sim = makeSim(seed);
    const fact = sim.state.facts.find((f) => f.kind === 'water' && !f.revealed);
    if (fact) return { sim, fact };
  }
  throw new Error('no water fact');
}

describe('S19 Dry crossing', () => {
  it('leads the persecuted out by night, digs the water, builds a well and settles a new people', () => {
    const { sim, fact } = waterSim();
    const fx = fact.object.x!;
    const fy = fact.object.y!;
    const size = sim.state.map!.size;
    // Put the old settlement on the farthest land from the water (>= 25 tiles away).
    let homeX = 1;
    let homeY = 1;
    let bestD = -1;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const b = biomeNameOf(sim.state.map!.biome[y * size + x]!);
        if (['ocean', 'shallows', 'lake', 'river'].includes(b)) continue;
        const d = Math.hypot(x - fx, y - fy);
        if (d > bestD) {
          bestD = d;
          homeX = x;
          homeY = y;
        }
      }
    }
    const leader = spawn(sim, 'Ash', homeX, homeY);
    sim.chooseMessenger(leader.id);
    const follower = spawn(sim, 'Cedar', homeX, homeY);
    follower.belief.messenger = { messengerId: leader.id, status: 'follower' };
    follower.lod = 'BACKGROUND';
    const stayer = spawn(sim, 'Birch', homeX, homeY);
    stayer.knowledge.push('FIRE');
    stayer.belief.messenger = { messengerId: leader.id, status: 'recanted' };
    const oldPeople = leader.peopleId;
    sim.state.settlements.push({
      id: ++sim.state.counters.settlement!, peopleId: oldPeople, name: 'home',
      x: homeX, y: homeY, foundedTick: 0, lastDwellingTick: sim.state.tick,
    });
    // A follower's dwelling burned recently; the messenger is told of water.
    sim.state.exodusHarm!.push({ kind: 'burned', humanId: follower.id, tick: sim.state.tick });
    leader.belief.pendingFacts.push({ factId: fact.id, toldTick: sim.state.tick });
    leader.lod = 'FOCAL';
    sim.state.tick = tickAt(45, 22 * 60); // summer night
    sim.state.exodusHarm![0]!.tick = sim.state.tick;
    sim.state.newMindRequests.length = 0;
    exodusDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    const decide = sim.state.newMindRequests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'lead_exodus',
    )!;
    expect(decide).toBeDefined();
    expect(decide.subjects).toEqual([leader.id]);
    // Make the one Eco follower join (p 0.4) on the religion stream.
    let seed = 1;
    while (Rng.fromSeed(seed, 's19-join').next() >= 0.4) seed++;
    sim.state.rng.religion = Rng.fromSeed(seed, 's19-join').s;
    const applied = sim.applyMindResult({
      requestId: decide.id,
      worldId: decide.worldId,
      kind: 'DECIDE',
      ok: true,
      source: 'llm',
      output: {
        choice: 'lead',
        reason: 'We will go to the water.',
        says: null,
        tags: { mentionsCreator: true, stanceToCreator: 0.4, thinksOfCreator: true, signature: 'none', emotions: ['fear'] },
      },
      memoriesWritten: [],
    }) as unknown as Array<Record<string, unknown>>;
    expect(applied.some((e) => e.type === 'exodus.departed')).toBe(true);
    const ex = sim.state.exoduses[0]!;
    expect(ex.toX).toBe(fx);
    expect(ex.toY).toBe(fy);
    // Travel by night: set the group adjacent to the water tile.
    const neighbor: [number, number] = [fx - 1 >= 0 ? fx - 1 : fx + 1, fy];
    leader.x = neighbor[0];
    leader.y = neighbor[1];
    follower.x = neighbor[0];
    follower.y = neighbor[1];
    sim.state.eventBuffer.splice(0);
    for (let i = 0; i < 6 && ex.arrivedTick === null; i++) exodusTravelTick(sim.state);
    const events = sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
    expect(ex.arrivedTick).not.toBeNull();
    expect(events.some((e) => e.type === 'exodus.arrived')).toBe(true);
    expect(events.some((e) => e.type === 'fact.revealed')).toBe(true);
    expect(events.some((e) => e.type === 'revelation.verified' && e.humanId === leader.id)).toBe(true);
    const well = sim.state.structures.find((s) => s.kind === 'well' && s.x === fx && s.y === fy);
    expect(well?.builtTick).not.toBeNull();
    expect(isWaterSource(sim.state, fx, fy)).toBe(true);
    const settlements = sim.state.settlements.filter((s) => s.id !== 1);
    expect(settlements).toHaveLength(1);
    const newSettlement = settlements[0]!;
    expect(newSettlement.x).toBe(fx);
    expect(newSettlement.y).toBe(fy);
    expect(Math.hypot(newSettlement.x - homeX, newSettlement.y - homeY)).toBeGreaterThanOrEqual(25);
    expect(ex.peopleId).not.toBe(oldPeople);
    expect(ex.peopleId).toBe(newSettlement.peopleId);
    // A skill only the stayer knew is missing from the new people.
    expect(peopleKnowledge(sim.state, ex.peopleId!).has('FIRE')).toBe(false);
    expect(peopleKnowledge(sim.state, oldPeople).has('FIRE')).toBe(true);
    // 30 days at the well: group drinks from the permanent source, nobody dies of thirst.
    const members = ex.memberIds
      .map((id) => sim.state.humans.find((h) => h.id === id)!)
      .filter(Boolean);
    const target = nearestOf(waterAccessTiles(sim.state), fx, fy, 1);
    expect(target).not.toBeNull();
    for (const h of members) {
      h.needs.satiety = 100;
      h.needs.warmth = 100;
      h.needs.energy = 100;
      h.needs.social = 100;
      h.needs.safety = 100;
      h.needs.health = 100;
    }
    for (let day = 0; day < 30; day++) {
      for (const h of members) {
        h.needs.satiety = 100;
        h.needs.warmth = 100;
        h.needs.health = 100;
        for (let t = 0; t < 144; t++) {
          tickNeeds(sim.state, h, {
            tempC: 28, inShelter: false, nearFire: false, nearHotSpring: false,
            hasCloak: false, asleep: false, isNight: false, storm: false,
          });
          if (h.needs.hydration < 30) {
            startAction(sim.state, h, 'DRINK', { kind: 'tile', x: target![0], y: target![1] });
            completeAction(sim.state, h, 'DRINK', { kind: 'tile', x: target![0], y: target![1] });
            h.action = null;
          }
        }
        expect(h.needs.hydration).toBeGreaterThan(0);
        expect(h.alive).toBe(true);
      }
    }
    // The old world's biome check stays valid after the trip.
    expect(biomeNameOf(sim.state.map!.biome[fy * size + fx]!)).toBeTruthy();
  });
});
