import { calendarAt, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { siteScore } from './siteSearch.js';
import { WATER_FACT_TEXT, isWaterSource } from '../facts/water.js';
import {
  EXODUS_SITE_DISTANCE,
  arriveExodus,
  exodusDirectionFor,
  exodusLeader,
  exodusThirstMultiplier,
  exodusTravelTick,
  exodusTriggered,
  findExodusDestination,
  peopleKnowledge,
  recentFollowerHarm,
  startExodus,
} from './exodus.js';

function makeSim(seed = 2): Sim {
  return Sim.create({ worldId: 'w_p104', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function spawn(sim: Sim, name: string, x: number, y: number): Human {
  const map = sim.state.map!;
  const ok = (px: number, py: number) =>
    px >= 0 && py >= 0 && px < map.size && py < map.size &&
    !['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[py * map.size + px]!));
  let tx = x;
  let ty = y;
  if (!ok(tx, ty)) {
    let best = Infinity;
    for (let py = 0; py < map.size; py++) {
      for (let px = 0; px < map.size; px++) {
        if (!ok(px, py)) continue;
        const d = Math.max(Math.abs(px - x), Math.abs(py - y));
        if (d < best) {
          best = d;
          tx = px;
          ty = py;
        }
      }
    }
  }
  const id = sim.createHuman({ name, sex: 'F', x: tx, y: ty, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function addWaterFact(sim: Sim, x: number, y: number) {
  const id = ++sim.state.counters.fact!;
  const fact = {
    id,
    object: { kind: 'tile' as const, x, y },
    kind: 'water' as const,
    text: WATER_FACT_TEXT,
    revealBy: 'DIG' as const,
    revealed: false,
    revealedTick: null,
  };
  sim.state.facts.push(fact);
  return fact;
}

function makeLeaderAndFollower(sim: Sim): { leader: Human; follower: Human; other: Human } {
  const [mx, my] = sim.state.map!.meadow;
  const leader = spawn(sim, 'Ash', mx, my);
  sim.chooseMessenger(leader.id);
  const follower = spawn(sim, 'Cedar', mx + 1, my);
  follower.belief.messenger = { messengerId: leader.id, status: 'follower' };
  const other = spawn(sim, 'Birch', mx + 2, my);
  other.belief.messenger = { messengerId: leader.id, status: 'follower' };
  return { leader, follower, other };
}

function firstDesertSim(): { sim: Sim; x: number; y: number } {
  for (let seed = 1; seed <= 30; seed++) {
    const sim = makeSim(seed);
    const map = sim.state.map!;
    for (let y = 1; y < map.size - 2; y++) {
      for (let x = 1; x < map.size - 2; x++) {
        if (biomeNameOf(map.biome[y * map.size + x]!) !== 'desert') continue;
        if (biomeNameOf(map.biome[y * map.size + x + 8]!) === 'ocean') continue;
        return { sim, x, y };
      }
    }
  }
  throw new Error('no desert sim');
}

function firstWaterSim(): { sim: Sim; fact: Sim['state']['facts'][number] } {
  for (let seed = 1; seed <= 30; seed++) {
    const sim = makeSim(seed);
    const fact = sim.state.facts.find((f) => f.kind === 'water' && !f.revealed);
    if (fact) return { sim, fact };
  }
  // Fallback: put a water fact on a land tile.
  const sim = makeSim(2);
  const map = sim.state.map!;
  for (let y = 1; y < map.size; y++) {
    for (let x = 0; x < map.size; x++) {
      const b = biomeNameOf(map.biome[y * map.size + x]!);
      if (['ocean', 'shallows', 'lake', 'river'].includes(b)) continue;
      return { sim, fact: addWaterFact(sim, x, y) };
    }
  }
  throw new Error('no water sim');
}

describe('P10.4 C-EXODUS', () => {
  it('triggers after harm with a told water fact or a named direction', () => {
    const sim = makeSim();
    const { leader, follower } = makeLeaderAndFollower(sim);
    sim.state.tick = 50 * TICKS_PER_DAY;
    expect(recentFollowerHarm(sim.state)).toBe(false);
    expect(exodusTriggered(sim.state, leader)).toBe(false);
    sim.state.exodusHarm!.push({ kind: 'burned', humanId: follower.id, tick: sim.state.tick });
    expect(recentFollowerHarm(sim.state)).toBe(true);
    expect(exodusTriggered(sim.state, leader)).toBe(false);
    const fact = addWaterFact(sim, leader.x + 1, leader.y);
    leader.belief.pendingFacts.push({ factId: fact.id, toldTick: sim.state.tick });
    expect(exodusTriggered(sim.state, leader)).toBe(true);
    leader.belief.pendingFacts = [];
    sim.deliverCreatorMessage({
      threadId: 1, messageId: 1, toIds: [leader.id],
      text: 'Go north until the rock; I will show you water.', kind: 'speech', factId: null,
    });
    expect(exodusDirectionFor(sim.state, leader)?.name).toBe('north');
    expect(exodusTriggered(sim.state, leader)).toBe(true);
    // Direction older than 3 days no longer triggers.
    sim.state.tick += 4 * TICKS_PER_DAY;
    expect(exodusTriggered(sim.state, leader)).toBe(false);
    expect(exodusLeader(sim.state)?.id).toBe(leader.id);
  });

  it('destination is the water fact, else >= 25 tiles from every settlement, biased by the named direction', () => {
    const sim = makeSim();
    const { leader } = makeLeaderAndFollower(sim);
    const [mx, my] = sim.state.map!.meadow;
    sim.state.settlements.push(
      { id: 1, peopleId: leader.peopleId, name: 'home', x: mx, y: my, foundedTick: 0, lastDwellingTick: 0 },
      { id: 2, peopleId: leader.peopleId, name: 'other', x: mx + 30, y: my, foundedTick: 0, lastDwellingTick: 0 },
    );
    const fact = addWaterFact(sim, 4, 5);
    leader.belief.pendingFacts.push({ factId: fact.id, toldTick: 0 });
    const waterDest = findExodusDestination(sim.state, leader);
    expect(waterDest).toMatchObject({ x: 4, y: 5, waterFactId: fact.id });
    leader.belief.pendingFacts = [];
    const east = { name: 'east', dx: 1, dy: 0, tick: sim.state.tick };
    const dest = findExodusDestination(sim.state, leader, { waterFact: null, direction: east })!;
    expect(dest).not.toBeNull();
    for (const s of sim.state.settlements) {
      expect(Math.hypot(dest.x - s.x, dest.y - s.y)).toBeGreaterThanOrEqual(EXODUS_SITE_DISTANCE);
    }
    const base = siteScore(sim.state, leader.peopleId, dest.x, dest.y);
    const dx = dest.x - leader.x;
    const dy = dest.y - leader.y;
    const inEastCone = dx > 0 && Math.abs(dy) <= dx; // within ±45° of east
    expect(dest.score).toBe(base + (inEastCone ? 30 : 0));
  });

  it('followers decide; recanted never go; minors follow their mother; goats come along', () => {
    const sim = makeSim();
    const { leader, follower, other } = makeLeaderAndFollower(sim);
    const recanted = spawn(sim, 'Dara', leader.x + 3, leader.y);
    recanted.belief.messenger = { messengerId: leader.id, status: 'recanted' };
    const mother = spawn(sim, 'Enid', leader.x + 4, leader.y);
    mother.belief.messenger = { messengerId: leader.id, status: 'follower' };
    const child = spawn(sim, 'Fira', leader.x + 4, leader.y + 1);
    child.belief.messenger = { messengerId: leader.id, status: 'follower' };
    child.parents = [mother.id, null];
    child.birthTick = sim.state.tick - 10 * TICKS_PER_YEAR;
    const goat = {
      id: 9001, kind: 'goat' as const, x: leader.x + 1, y: leader.y, size: 6,
      state: 'graze' as const, lastKillTick: null, lastDrinkTick: null,
    };
    sim.state.herds.push(goat);
    const ex = startExodus(sim.state, leader, {
      destination: { x: leader.x + 5, y: leader.y },
      decisions: { [follower.id]: 'go', [other.id]: 'stay', [mother.id]: 'go' },
    })!;
    expect(ex).not.toBeNull();
    expect(ex.memberIds).toContain(leader.id);
    expect(ex.memberIds).toContain(follower.id);
    expect(ex.memberIds).toContain(mother.id);
    expect(ex.memberIds).toContain(child.id); // minor follows mother
    expect(ex.memberIds).not.toContain(recanted.id);
    expect(ex.memberIds).not.toContain(other.id);
    expect(ex.goatHerdIds).toContain(goat.id);
  });

  it('in desert summer they move by night and rest in shade by day', () => {
    const { sim, x, y } = firstDesertSim();
    const leader = spawn(sim, 'Ash', x, y);
    sim.chooseMessenger(leader.id);
    sim.state.nodes.push({ id: 9901, kind: 'stone', x: x + 1, y, qty: 1e9, max: 1e9 });
    const ex = startExodus(sim.state, leader, { destination: { x: x + 12, y } })!;
    expect(ex).not.toBeNull();
    // Summer = day 45 (day 30..59); night 22:00.
    sim.state.tick = tickAt(45, 22 * 60);
    expect(calendarAt(sim.state.tick).season).toBe('summer');
    const beforeX = leader.x;
    exodusTravelTick(sim.state);
    expect(leader.x).toBeGreaterThan(beforeX);
    expect(exodusThirstMultiplier(sim.state, leader)).toBe(1);
    // Day 12:00: rest in shade within 2 tiles, no forward movement.
    sim.state.tick = tickAt(45, 12 * 60);
    leader.x = beforeX;
    leader.y = y;
    leader.action = null;
    exodusTravelTick(sim.state);
    expect(leader.x).toBe(beforeX);
    expect(Math.max(Math.abs(leader.x - (x + 1)), Math.abs(leader.y - y))).toBeLessThanOrEqual(2);
    expect((leader.action as { kind?: string } | null)?.kind).toBe('REST');
    expect(exodusThirstMultiplier(sim.state, leader)).toBe(1.5);
  });

  it('on arrival they dig, build a well, found a settlement and (mixed or messenger-led) a new people', () => {
    const { sim, fact } = firstWaterSim();
    const [mx, my] = sim.state.map!.meadow;
    void mx;
    void my;
    const fx = fact.object.x!;
    const fy = fact.object.y!;
    const leader = spawn(sim, 'Ash', fx, fy);
    sim.chooseMessenger(leader.id);
    const follower = spawn(sim, 'Cedar', fx, fy);
    follower.belief.messenger = { messengerId: leader.id, status: 'follower' };
    leader.belief.pendingFacts.push({ factId: fact.id, toldTick: sim.state.tick });
    const oldPeople = leader.peopleId;
    const ex = startExodus(sim.state, leader, { decisions: { [follower.id]: 'go' } })!;
    expect(ex.toX).toBe(fx);
    expect(ex.toY).toBe(fy);
    leader.x = fx;
    leader.y = fy;
    follower.x = fx;
    follower.y = fy;
    sim.state.eventBuffer.splice(0);
    arriveExodus(sim.state, ex);
    const events = sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
    expect(fact.revealed).toBe(true);
    expect(events.some((e) => e.type === 'fact.revealed')).toBe(true);
    expect(events.some((e) => e.type === 'revelation.verified' && e.humanId === leader.id)).toBe(true);
    const well = sim.state.structures.find((s) => s.kind === 'well' && s.x === fx && s.y === fy)!;
    expect(well).toBeDefined();
    expect(well.builtTick).not.toBeNull();
    expect(isWaterSource(sim.state, fx, fy)).toBe(true);
    expect(events.some((e) => e.type === 'structure.built' && e.kind === 'well')).toBe(true);
    expect(events.some((e) => e.type === 'people.founded')).toBe(true);
    const settlement = sim.state.settlements.find((s) => s.x === fx && s.y === fy)!;
    expect(settlement).toBeDefined();
    expect(ex.settlementId).toBe(settlement.id);
    expect(ex.peopleId).not.toBe(oldPeople);
    expect(leader.peopleId).toBe(ex.peopleId);
    expect(follower.peopleId).toBe(ex.peopleId);
    expect(events.find((e) => e.type === 'exodus.arrived')).toMatchObject({
      leaderId: leader.id,
      settlementId: settlement.id,
      peopleId: ex.peopleId,
    });
  });

  it('a skill only the stayers knew is unknown to the new people', () => {
    const { sim, fact } = firstWaterSim();
    const fx = fact.object.x!;
    const fy = fact.object.y!;
    const leader = spawn(sim, 'Ash', fx, fy);
    sim.chooseMessenger(leader.id);
    const goer = spawn(sim, 'Cedar', fx, fy);
    goer.belief.messenger = { messengerId: leader.id, status: 'follower' };
    const stayer = spawn(sim, 'Birch', fx + 1, fy);
    stayer.knowledge.push('FIRE');
    stayer.belief.messenger = { messengerId: leader.id, status: 'recanted' };
    leader.belief.pendingFacts.push({ factId: fact.id, toldTick: sim.state.tick });
    const oldPeople = leader.peopleId;
    const ex = startExodus(sim.state, leader, { decisions: { [goer.id]: 'go' } })!;
    arriveExodus(sim.state, ex);
    const newPeople = ex.peopleId!;
    expect(newPeople).not.toBe(oldPeople);
    expect(peopleKnowledge(sim.state, newPeople).has('FIRE')).toBe(false);
    expect(peopleKnowledge(sim.state, oldPeople).has('FIRE')).toBe(true);
  });

  it('no reachable site means no exodus and no crash', () => {
    const sim = makeSim();
    const { leader } = makeLeaderAndFollower(sim);
    leader.belief.pendingFacts = [];
    // Settlements on a 12-tile grid put every land tile within 25 tiles of one.
    let id = 100;
    for (let y = 0; y < sim.state.map!.size; y += 12) {
      for (let x = 0; x < sim.state.map!.size; x += 12) {
        sim.state.settlements.push({ id: id++, peopleId: leader.peopleId, name: 'grid', x, y, foundedTick: 0, lastDwellingTick: 0 });
      }
    }
    expect(findExodusDestination(sim.state, leader, { waterFact: null, direction: null })).toBeNull();
    expect(startExodus(sim.state, leader)).toBeNull();
    expect(sim.state.exoduses).toHaveLength(0);
  });
});
