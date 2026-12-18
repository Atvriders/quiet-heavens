import { calendarAt, DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { createDeity } from './deities.js';
import { addDevotion } from './devotion.js';
import { recordDevotionAct } from './priests.js';
import { offeringWindow, startPersecution } from './persecution.js';
import { addItemForce } from '../humans/items.js';
import { biomeNameOf } from '../humans/path.js';
import { offerAt } from './offerings.js';
import { createStructure, type StructureState } from '../build/basic.js';
import { getRegardRaw } from '../social/relationships.js';
import { followChance } from '../ages/follow.js';
import { kill } from '../humans/life.js';
import {
  PERSECUTION_FALL_RATIO,
  attemptKinDefense,
  burnMarkedStructure,
  checkPersecutionEnd,
  counterFor,
  eligibleMarkingAgents,
  markNextDoor,
  persecutionChance,
  persecutionConditionsMet,
  persecutionDaily,
  persecutionHourly,
  stakeOf,
} from './persecution.js';
import { queueMurmurPlan, placeWhispers } from '../murmur/state.js';
import { wakeMurmur } from '../murmur/wake.js';

function makeSim(seed = 2): Sim {
  return Sim.create({ worldId: 'w_p102', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function spawnAt(sim: Sim, name: string, x: number, y: number, ageYears = 30): Human {
  const map = sim.state.map!;
  let tx = x;
  let ty = y;
  const ok = (px: number, py: number) =>
    px >= 0 && py >= 0 && px < map.size && py < map.size &&
    !['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[py * map.size + px]!));
  if (!ok(tx, ty)) {
    let bestD = Infinity;
    let bx = 0;
    let by = 0;
    for (let py = 0; py < map.size; py++) {
      for (let px = 0; px < map.size; px++) {
        if (!ok(px, py)) continue;
        const d = Math.max(Math.abs(px - x), Math.abs(py - y));
        if (d < bestD) {
          bestD = d;
          bx = px;
          by = py;
        }
      }
    }
    tx = bx;
    ty = by;
  }
  const id = sim.createHuman({ name, sex: 'F', x: tx, y: ty, surprise: true, ageYears }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function events(sim: Sim): Array<Record<string, unknown>> {
  return sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
}

function build(sim: Sim, h: Human, kind: StructureState['kind']): StructureState {
  const s = createStructure(sim.state, kind, h.x, h.y, h.id);
  s.progress = 100;
  s.builtTick = sim.state.tick;
  s.condition = 100;
  s.ownerId = h.id;
  return s;
}

function makePriest(sim: Sim, x: number, y: number): { priest: Human; deityId: number } {
  const priest = spawnAt(sim, 'Hazel', x, y);
  priest.roles = ['priest'];
  priest.traits.pride = 0.7;
  const deity = createDeity(sim.state, {
    name: 'Kara',
    gloss: 'the river mother',
    domain: 'river',
    peopleId: priest.peopleId,
    origin: { kind: 'idol', artifactId: 1 },
  });
  addDevotion(sim.state, priest, deity.id, 0.7);
  for (let i = 0; i < 10; i++) recordDevotionAct(sim.state, priest, deity.id, 'worship');
  return { priest, deityId: deity.id };
}

function makeFollower(sim: Sim, messengerId: number, name: string, x: number, y: number): Human {
  const h = spawnAt(sim, name, x, y);
  h.belief.messenger = { messengerId, status: 'follower' };
  h.lod = 'ACTIVE';
  return h;
}

interface Setup {
  sim: Sim;
  now: number;
  priest: Human;
  deityId: number;
  messenger: Human;
  counter: Human;
  followers: Human[];
}

function setup(seed = 2, followerCount = 3): Setup {
  const sim = makeSim(seed);
  const now = 80 * TICKS_PER_DAY;
  sim.state.tick = now;
  const [mx, my] = sim.state.map!.meadow;
  const { priest, deityId } = makePriest(sim, mx, my);
  const counter = spawnAt(sim, 'Cora', mx + 2, my);
  counter.knowledge.push('COUNTING');
  getRegardRaw(sim.state, counter.id, priest.id).affinity = 80;
  const messenger = spawnAt(sim, 'Ash', mx - 5, my);
  sim.state.messengerId = messenger.id;
  const followers: Human[] = [];
  for (let i = 0; i < followerCount; i++) {
    followers.push(makeFollower(sim, messenger.id, `Fol ${String.fromCharCode(65 + i)}`, mx + 1 + i, my));
  }
  const offerer = spawnAt(sim, 'Off', mx + 8, my);
  addItemForce(sim.state, offerer, 'berries', 80);
  // 10 offerings in days 31–60, 4 in the last 30 days: 4 <= 0.6 * 10.
  sim.state.tick = now - 45 * TICKS_PER_DAY;
  for (let i = 0; i < 10; i++) offerAt(sim.state, offerer, { deityId });
  sim.state.tick = now - 15 * TICKS_PER_DAY;
  for (let i = 0; i < 4; i++) offerAt(sim.state, offerer, { deityId });
  sim.state.tick = now;
  return { sim, now, priest, deityId, messenger, counter, followers };
}

function addOffering(sim: Sim, h: Human, deityId: number, n: number, atTick?: number): void {
  const prev = sim.state.tick;
  if (atTick !== undefined) sim.state.tick = atTick;
  addItemForce(sim.state, h, 'berries', n);
  for (let i = 0; i < n; i++) offerAt(sim.state, h, { deityId });
  sim.state.tick = prev;
}

function separateHousehold(sim: Sim, h: Human): void {
  const hh = sim.state.households.find((x) => x.id === h.householdId);
  if (hh) hh.memberIds = hh.memberIds.filter((id) => id !== h.id);
  const id = sim.state.households.length + 1;
  sim.state.households.push({ id, peopleId: h.peopleId, memberIds: [h.id], homeStructureId: null, createdTick: sim.state.tick });
  h.householdId = id;
}

function addAgents(sim: Sim, priest: Human, deityId: number, count: number, baseX: number, y: number): Human[] {
  const agents: Human[] = [];
  for (let i = 0; i < count; i++) {
    const a = spawnAt(sim, `Agent ${String.fromCharCode(65 + i)}`, baseX + i + 1, y);
    addDevotion(sim.state, a, deityId, 0.6);
    getRegardRaw(sim.state, a.id, priest.id).affinity = 30;
    agents.push(a);
  }
  return agents;
}

function dayState(sim: Sim, hour: number): { day: number; tick: number } {
  const day = calendarAt(sim.state.tick).dayIndex;
  return { day, tick: tickAt(day, hour * 60) };
}

function seedWithRng(preds: Array<(v: number) => boolean>, stream: string): [number, number, number, number] {
  for (let seed = 1; seed < 20000; seed++) {
    const rng = Rng.fromSeed(seed, stream);
    let ok = true;
    for (const p of preds) if (!p(rng.next())) ok = false;
    if (ok) return Rng.fromSeed(seed, stream).s;
  }
  throw new Error('no rng seed found');
}

describe('P10.2 C-PERSECUTION', () => {
  it('triggers only when offerings fell to <= 0.6x and >= 3 followers are near', () => {
    const s = setup();
    expect(offeringWindow(s.sim.state, s.deityId).fell).toBe(true);
    expect(offeringWindow(s.sim.state, s.deityId).recent).toBe(4);
    expect(persecutionConditionsMet(s.sim.state, s.priest)).toBe(true);
    // Exactly 0.6x still counts (6 of 10).
    const exact = setup(3);
    addOffering(exact.sim, exact.counter, exact.deityId, 2, exact.now - 10 * TICKS_PER_DAY);
    expect(offeringWindow(exact.sim.state, exact.deityId).recent).toBe(6);
    expect(offeringWindow(exact.sim.state, exact.deityId).prior).toBe(10);
    expect(PERSECUTION_FALL_RATIO).toBe(0.6);
    expect(offeringWindow(exact.sim.state, exact.deityId).fell).toBe(true);
    // 7 of 10 is above 0.6x -> no trigger.
    addOffering(exact.sim, exact.counter, exact.deityId, 1, exact.now - 10 * TICKS_PER_DAY);
    expect(offeringWindow(exact.sim.state, exact.deityId).fell).toBe(false);
    expect(persecutionConditionsMet(exact.sim.state, exact.priest)).toBe(false);
    // Moving one follower beyond 30 tiles also blocks the trigger.
    s.followers[0]!.x = s.priest.x + 40;
    s.followers[0]!.y = s.priest.y;
    expect(persecutionConditionsMet(s.sim.state, s.priest)).toBe(false);
  });

  it('no counter, no tally', () => {
    const s = setup();
    s.counter.knowledge = s.counter.knowledge.filter((k) => k !== 'COUNTING');
    expect(counterFor(s.sim.state, s.priest)).toBeNull();
    events(s.sim);
    const p = startPersecution(s.sim.state, s.priest);
    expect(p).toBeNull();
    expect(s.sim.state.persecutions).toHaveLength(0);
    expect(events(s.sim).filter((e) => e.type === 'persecution.list')).toHaveLength(0);
    // The priest themself can keep the tally.
    s.priest.knowledge.push('COUNTING');
    expect(counterFor(s.sim.state, s.priest)?.id).toBe(s.priest.id);
  });

  it('the tally is ordered by stake, then id', () => {
    const s = setup(2, 0);
    const [mx, my] = s.sim.state.map!.meadow;
    const low = makeFollower(s.sim, s.messenger.id, 'Low', mx + 1, my);
    const house = makeFollower(s.sim, s.messenger.id, 'House', mx + 2, my);
    const topA = makeFollower(s.sim, s.messenger.id, 'TopA', mx + 3, my);
    const topB = makeFollower(s.sim, s.messenger.id, 'TopB', mx + 4, my);
    for (const h of [low, house, topA, topB]) separateHousehold(s.sim, h);
    build(s.sim, house, 'hut');
    for (const h of [topA, topB]) {
      build(s.sim, h, 'hut');
      build(s.sim, h, 'raft');
      h.roles = ['ferryman'];
    }
    expect(stakeOf(s.sim.state, low)).toBe(0);
    expect(stakeOf(s.sim.state, house)).toBe(3);
    expect(stakeOf(s.sim.state, topA)).toBe(7);
    expect(stakeOf(s.sim.state, topB)).toBe(7);
    events(s.sim);
    const p = startPersecution(s.sim.state, s.priest)!;
    expect(p.targets).toEqual([topA.id, topB.id, house.id, low.id]);
    const listed = events(s.sim).find((e) => e.type === 'persecution.list')!;
    expect(listed.targetIds).toEqual([topA.id, topB.id, house.id, low.id]);
    expect(listed.counterId).toBe(s.counter.id);
  });

  it('one door per night at 22:00 by up to 4 agents', () => {
    const s = setup();
    const [mx, my] = s.sim.state.map!.meadow;
    const target = s.followers[0]!;
    const hut = build(s.sim, target, 'hut');
    const hh = s.sim.state.households.find((h) => h.id === target.householdId)!;
    hh.homeStructureId = hut.id;
    const agents = addAgents(s.sim, s.priest, s.deityId, 5, mx + 6, my);
    const p = startPersecution(s.sim.state, s.priest)!;
    const chosen = eligibleMarkingAgents(s.sim.state, p, target);
    expect(chosen).toHaveLength(4);
    // Nearest four by distance to the dwelling (agent 1 at +1 is farthest from hut at x+6).
    const byDist = [...agents].map((a) => ({
      id: a.id,
      d: Math.max(Math.abs(a.x - hut.x), Math.abs(a.y - hut.y)),
    })).sort((a, b) => a.d - b.d || a.id - b.id);
    expect(chosen.map((a) => a.id)).toEqual(byDist.slice(0, 4).map((a) => a.id));
    const { tick } = dayState(s.sim, 22);
    s.sim.state.tick = tick;
    events(s.sim);
    persecutionHourly(s.sim.state);
    const marked = events(s.sim).filter((e) => e.type === 'persecution.marked');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toMatchObject({ persecutionId: p.id, targetId: target.id, structureId: hut.id });
    expect(p.marks).toHaveLength(1);
    expect(p.marks[0]!.agents.length).toBeLessThanOrEqual(4);
    // Calling again in the same night does not mark a second door.
    persecutionHourly(s.sim.state);
    expect(events(s.sim).filter((e) => e.type === 'persecution.marked')).toHaveLength(0);
    expect(p.marks).toHaveLength(1);
    // Mark effects: fear, memory importance 8, DECIDE recant_or_stand within one day.
    const recant = s.sim.state.newMindRequests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'recant_or_stand' && r.subjects.includes(target.id),
    );
    expect(recant).toBeDefined();
    expect(Number(recant!.payload.deadlineTick) - s.sim.state.tick).toBeLessThanOrEqual(TICKS_PER_DAY);
  });

  it("two nights after marking, a still-following target's best structure burns; items in it are lost; witnesses within 10 react", () => {
    const s = setup();
    const [mx, my] = s.sim.state.map!.meadow;
    const target = s.followers[0]!;
    const hut = build(s.sim, target, 'hut');
    hut.storage = [{ item: 'grain', qty: 5 }];
    build(s.sim, target, 'raft');
    const hh = s.sim.state.households.find((h) => h.id === target.householdId)!;
    hh.homeStructureId = hut.id;
    const agents = addAgents(s.sim, s.priest, s.deityId, 2, mx + 6, my);
    agents[0]!.knowledge.push('FIRE');
    const witness = spawnAt(s.sim, 'Wren', target.x + 5, target.y);
    witness.belief.messenger = { messengerId: s.messenger.id, status: 'heard' };
    const p = startPersecution(s.sim.state, s.priest)!;
    const markTick = dayState(s.sim, 22).tick;
    s.sim.state.tick = markTick;
    const mark = markNextDoor(s.sim.state, p)!;
    expect(mark).not.toBeNull();
    // One night later nothing burns yet.
    s.sim.state.tick = mark.burnTick - TICKS_PER_DAY;
    persecutionHourly(s.sim.state);
    expect(s.sim.state.structures.some((st) => st.id === hut.id)).toBe(true);
    // Two nights after marking, at 22:00, the dwelling burns.
    s.sim.state.tick = mark.burnTick;
    s.sim.state.newMindRequests.length = 0;
    events(s.sim);
    persecutionHourly(s.sim.state);
    expect(s.sim.state.structures.some((st) => st.id === hut.id)).toBe(false);
    expect(hut.condition).toBe(0);
    expect(hut.storage).toHaveLength(0);
    expect(s.sim.state.structures.some((st) => st.kind === 'raft' && st.ownerId === target.id)).toBe(true);
    const burned = events(s.sim).find((e) => e.type === 'persecution.burned')!;
    expect(burned).toMatchObject({ persecutionId: p.id, targetId: target.id, structureId: hut.id });
    expect(p.done).toContain(target.id);
    const reacts = s.sim.state.newMindRequests.filter(
      (r) => r.kind === 'REACT' && r.subjects.includes(witness.id),
    );
    expect(reacts).toHaveLength(1);
    expect(reacts[0]!.payload.salience).toBe(8);
  });

  it('a kin defender can delay a burning', () => {
    const s = setup();
    const [mx, my] = s.sim.state.map!.meadow;
    const target = s.followers[0]!;
    const hut = build(s.sim, target, 'hut');
    const hh = s.sim.state.households.find((h) => h.id === target.householdId)!;
    hh.homeStructureId = hut.id;
    const defender = spawnAt(s.sim, 'Kin', target.x + 1, target.y);
    target.partnerId = defender.id;
    defender.partnerId = target.id;
    getRegardRaw(s.sim.state, defender.id, target.id).affinity = 80;
    const agents = addAgents(s.sim, s.priest, s.deityId, 2, mx + 6, my);
    agents[0]!.knowledge.push('FIRE');
    const p = startPersecution(s.sim.state, s.priest)!;
    s.sim.state.tick = dayState(s.sim, 22).tick;
    const mark = markNextDoor(s.sim.state, p)!;
    s.sim.state.rng.religion = seedWithRng([(v) => v < 0.3, (v) => v < 0.5], 'kin-defend');
    const before = mark.burnTick;
    s.sim.state.tick = mark.burnTick;
    events(s.sim);
    persecutionHourly(s.sim.state);
    expect(mark.burnTick).toBe(before + TICKS_PER_DAY);
    expect(s.sim.state.structures.some((st) => st.id === hut.id)).toBe(true);
    expect(events(s.sim).filter((e) => e.type === 'persecution.burned')).toHaveLength(0);
    // Direct helper also reports the delay.
    s.sim.state.rng.religion = seedWithRng([(v) => v < 0.3, (v) => v < 0.5], 'kin-defend');
    expect(attemptKinDefense(s.sim.state, p, { ...mark, defenseCheckedTick: undefined })).toBe(true);
  });

  it('a first follower or ferryman may face a mob (C-MOB)', () => {
    const s = setup();
    const [mx, my] = s.sim.state.map!.meadow;
    const target = s.followers[0]!;
    s.sim.state.ageFirstFollowerId = target.id;
    build(s.sim, target, 'hut');
    const agents = addAgents(s.sim, s.priest, s.deityId, 2, mx + 6, my);
    agents[0]!.knowledge.push('FIRE');
    const p = startPersecution(s.sim.state, s.priest)!;
    s.sim.state.tick = dayState(s.sim, 22).tick;
    const mark = markNextDoor(s.sim.state, p)!;
    expect(mark.mobDueTick).toBe(mark.markedTick + TICKS_PER_DAY);
    s.sim.state.rng.religion = seedWithRng([(v) => v < 0.5], 'mob-incite');
    s.sim.state.tick = mark.mobDueTick!;
    events(s.sim);
    persecutionHourly(s.sim.state);
    expect(events(s.sim).filter((e) => e.type === 'mob.incited')).toHaveLength(1);
    expect(mark.mobDone).toBe(true);
  });

  it('fear halves p_follow for witnesses for 60 days, then lifts', () => {
    const s = setup();
    const witness = spawnAt(s.sim, 'Wren', s.priest.x + 4, s.priest.y);
    witness.belief.messenger = { messengerId: s.messenger.id, status: 'heard' };
    const base = followChance(s.sim.state, witness, s.messenger);
    s.sim.state.persecutionWitnesses = [
      { humanId: witness.id, tick: s.now, kind: 'marking' },
    ];
    expect(followChance(s.sim.state, witness, s.messenger)).toBeCloseTo(base * 0.5, 12);
    s.sim.state.tick = s.now + 59 * TICKS_PER_DAY;
    expect(followChance(s.sim.state, witness, s.messenger)).toBeCloseTo(base * 0.5, 12);
    s.sim.state.tick = s.now + 60 * TICKS_PER_DAY + 1;
    expect(followChance(s.sim.state, witness, s.messenger)).toBeCloseTo(base, 12);
  });

  it('every end reason fires', () => {
    for (const reason of ['list_done', 'persecutor_dead', 'targets_gone', 'timeout'] as const) {
      const s = setup();
      const p = startPersecution(s.sim.state, s.priest)!;
      if (reason === 'list_done') p.done = [...p.targets];
      if (reason === 'persecutor_dead') kill(s.sim.state, s.priest, 'illness');
      if (reason === 'targets_gone') {
        for (const id of p.targets) {
          const t = s.sim.state.humans.find((h) => h.id === id)!;
          kill(s.sim.state, t, 'illness');
        }
      }
      if (reason === 'timeout') p.startedTick = s.sim.state.tick - 120 * TICKS_PER_DAY;
      events(s.sim);
      checkPersecutionEnd(s.sim.state, p);
      expect(p.endedTick).not.toBeNull();
      expect(p.endReason).toBe(reason);
      const ended = events(s.sim).find((e) => e.type === 'persecution.ended')!;
      expect(ended.reason).toBe(reason);
    }
  });

  it('a perceived make_it_cost whisper doubles the daily chance', () => {
    const s = setup();
    expect(persecutionChance(s.sim.state, s.priest)).toBe(0.05);
    // A perceived make_it_cost whisper within 7 days.
    wakeMurmur(s.sim.state);
    s.sim.state.rng.murmur = seedWithRng([(v) => v < 0.1], 'whisper-perceive');
    queueMurmurPlan(s.sim.state, {
      whispers: [
        { target: s.priest.name, text: 'Count them.', tactic: 'make_it_cost', rationale: 'test' },
      ],
    });
    const placed = placeWhispers(s.sim.state)[0]!;
    expect(placed.tactic).toBe('make_it_cost');
    expect(placed.perceived).toBe(true);
    expect(persecutionChance(s.sim.state, s.priest)).toBe(0.1);
    // 7 days later it no longer doubles the chance.
    s.sim.state.tick = s.now + 8 * TICKS_PER_DAY;
    expect(persecutionChance(s.sim.state, s.priest)).toBe(0.05);
    // Without pride >= 0.4 or anger, the chance is 0.
    s.priest.traits.pride = 0.2;
    expect(persecutionChance(s.sim.state, s.priest)).toBe(0);
  });

  it('burning uses the best structure and requires an agent who knows FIRE', () => {
    const s = setup();
    const [mx, my] = s.sim.state.map!.meadow;
    const target = s.followers[0]!;
    const hut = build(s.sim, target, 'hut');
    const pen = build(s.sim, target, 'pen');
    const hh = s.sim.state.households.find((h) => h.id === target.householdId)!;
    hh.homeStructureId = hut.id;
    const agents = addAgents(s.sim, s.priest, s.deityId, 1, mx + 6, my);
    const p = startPersecution(s.sim.state, s.priest)!;
    s.sim.state.tick = dayState(s.sim, 22).tick;
    const mark = markNextDoor(s.sim.state, p)!;
    s.sim.state.tick = mark.burnTick;
    // No FIRE: no burning.
    expect(burnMarkedStructure(s.sim.state, p, mark)).toBe(false);
    expect(s.sim.state.structures.some((st) => st.id === hut.id)).toBe(true);
    // With FIRE the hut (higher stake than the pen) burns.
    agents[0]!.knowledge.push('FIRE');
    expect(burnMarkedStructure(s.sim.state, p, mark)).toBe(true);
    expect(s.sim.state.structures.some((st) => st.id === hut.id)).toBe(false);
    expect(s.sim.state.structures.some((st) => st.id === pen.id)).toBe(true);
  });

  it('daily trigger creates a DECIDE for a FOCAL priest and a scripted persecute starts the tally', () => {
    const s = setup();
    s.priest.lod = 'FOCAL';
    s.sim.state.newMindRequests.length = 0;
    persecutionDaily(s.sim.state, calendarAt(s.sim.state.tick).dayIndex);
    const req = s.sim.state.newMindRequests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'persecute',
    );
    expect(req).toBeDefined();
    expect(req!.subjects).toEqual([s.priest.id]);
    s.sim.applyMindResult({
      requestId: req!.id,
      worldId: req!.worldId,
      kind: 'DECIDE',
      ok: true,
      source: 'llm',
      output: {
        choice: 'persecute',
        reason: 'They will learn what leaving costs.',
        says: null,
        tags: { mentionsCreator: false, stanceToCreator: -0.2, thinksOfCreator: true, signature: 'none', emotions: ['anger'] },
      },
      memoriesWritten: [],
    });
    expect(s.sim.state.persecutions).toHaveLength(1);
    expect(s.sim.state.persecutions[0]!.targets.length).toBeGreaterThan(0);
  });
});
