import { calendarAt, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { createDeity } from './deities.js';
import { addDevotion } from './devotion.js';
import { recordDevotionAct } from './priests.js';
import { addItemForce } from '../humans/items.js';
import { offerAt } from './offerings.js';
import { createStructure, type StructureState } from '../build/basic.js';
import { getRegardRaw } from '../social/relationships.js';
import { followChance } from '../ages/follow.js';
import {
  markNextDoor,
  persecutionDaily,
  persecutionHourly,
  resolveRecantOrStand,
  startPersecution,
  stakeOf,
} from './persecution.js';
import { followersCount } from '../ages/follow.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p10s18', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function spawn(sim: Sim, name: string, x: number, y: number): Human {
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function build(sim: Sim, h: Human, kind: StructureState['kind']): StructureState {
  const s = createStructure(sim.state, kind, h.x, h.y, h.id);
  s.progress = 100;
  s.builtTick = sim.state.tick;
  s.condition = 100;
  s.ownerId = h.id;
  return s;
}

function events(sim: Sim): Array<Record<string, unknown>> {
  return sim.state.eventBuffer.splice(0) as unknown as Array<Record<string, unknown>>;
}

describe('S18 The tally', () => {
  it('lists six followers by stake, marks a door at night, and burns a dwelling with witnesses afraid', () => {
    const sim = makeSim();
    const now = 80 * TICKS_PER_DAY;
    sim.state.tick = now;
    const [mx, my] = sim.state.map!.meadow;
    const priest = spawn(sim, 'Hazel', mx, my);
    priest.roles = ['priest'];
    priest.traits.pride = 0.7;
    priest.lod = 'FOCAL';
    const deity = createDeity(sim.state, {
      name: 'Kara',
      gloss: 'the river mother',
      domain: 'river',
      peopleId: priest.peopleId,
      origin: { kind: 'idol', artifactId: 1 },
    });
    addDevotion(sim.state, priest, deity.id, 0.7);
    for (let i = 0; i < 10; i++) recordDevotionAct(sim.state, priest, deity.id, 'worship');
    const counter = spawn(sim, 'Cora', mx + 1, my);
    counter.knowledge.push('COUNTING');
    getRegardRaw(sim.state, counter.id, priest.id).affinity = 80;
    const messenger = spawn(sim, 'Ash', mx - 2, my);
    sim.chooseMessenger(messenger.id);
    const names = ['Bryn', 'Cael', 'Dara', 'Enid', 'Fira', 'Gale'];
    const followers = names.map((n, i) =>
      spawn(sim, n, mx + 2 + (i % 3), my + Math.floor(i / 3) - 1),
    );
    for (const f of followers) {
      f.belief.messenger = { messengerId: messenger.id, status: 'follower' };
      f.lod = 'ACTIVE';
    }
    // Give two followers distinct stakes: one hut, one hut + raft + ferryman.
    const house = followers[0]!;
    const top = followers[1]!;
    build(sim, house, 'hut');
    build(sim, top, 'hut');
    build(sim, top, 'raft');
    top.roles = ['ferryman'];
    // Offerings: 10 in days 31–60, 4 in the last 30.
    const offerer = spawn(sim, 'Offerer', mx, my + 1);
    addItemForce(sim.state, offerer, 'berries', 40);
    sim.state.tick = now - 45 * TICKS_PER_DAY;
    for (let i = 0; i < 10; i++) offerAt(sim.state, offerer, { deityId: deity.id });
    sim.state.tick = now - 15 * TICKS_PER_DAY;
    for (let i = 0; i < 4; i++) offerAt(sim.state, offerer, { deityId: deity.id });
    sim.state.tick = now;
    // Marking agents, one knows FIRE.
    const agents = ['Ivy', 'Jora', 'Kell', 'Linn'].map((n, i) => spawn(sim, n, top.x + 1 + i, top.y));
    for (const a of agents) {
      addDevotion(sim.state, a, deity.id, 0.6);
      getRegardRaw(sim.state, a.id, priest.id).affinity = 30;
      a.knowledge.push('FIRE');
    }
    const witness = spawn(sim, 'Wren', top.x + 4, top.y);
    witness.belief.messenger = { messengerId: messenger.id, status: 'heard' };
    const baseFollow = followChance(sim.state, witness, messenger);

    events(sim);
    persecutionDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    const decide = sim.state.newMindRequests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'persecute',
    )!;
    expect(decide).toBeDefined();
    const applied = sim.applyMindResult({
      requestId: decide.id,
      worldId: decide.worldId,
      kind: 'DECIDE',
      ok: true,
      source: 'llm',
      output: {
        choice: 'persecute',
        reason: 'The offerings fell while they followed another.',
        says: null,
        tags: { mentionsCreator: false, stanceToCreator: -0.2, thinksOfCreator: true, signature: 'none', emotions: ['anger'] },
      },
      memoriesWritten: [],
    }) as unknown as Array<Record<string, unknown>>;
    const listed = applied.find((e) => e.type === 'persecution.list')!;
    expect(listed).toBeDefined();
    const targetIds = listed.targetIds as number[];
    expect(targetIds).toHaveLength(6);
    expect(targetIds[0]).toBe(top.id);
    expect(targetIds[1]).toBe(house.id);
    expect(stakeOf(sim.state, top)).toBeGreaterThan(stakeOf(sim.state, house));
    expect(stakeOf(sim.state, house)).toBeGreaterThan(stakeOf(sim.state, followers[2]!));
    const p = sim.state.persecutions[0]!;
    expect(p.targets).toEqual(targetIds);

    // One door marked at night.
    sim.state.tick = tickAt(calendarAt(sim.state.tick).dayIndex, 22 * 60);
    events(sim);
    persecutionHourly(sim.state);
    const marked = events(sim).find((e) => e.type === 'persecution.marked')!;
    expect(marked).toBeDefined();
    expect(marked.targetId).toBe(top.id);

    // Fear halves witnesses' p_follow for 60 days.
    expect(followChance(sim.state, witness, messenger)).toBeCloseTo(baseFollow * 0.5, 12);
    sim.state.tick += 60 * TICKS_PER_DAY + 1;
    expect(followChance(sim.state, witness, messenger)).toBeCloseTo(baseFollow, 12);
    // Put the clock back to the marked night for the burning assertion.
    sim.state.tick = p.marks[0]!.burnTick;
    events(sim);
    persecutionHourly(sim.state);
    const burned = events(sim).find((e) => e.type === 'persecution.burned')!;
    expect(burned).toBeDefined();
    expect(burned.targetId).toBe(top.id);
    expect(sim.state.structures.some((s) => s.ownerId === top.id && s.kind === 'hut')).toBe(false);
    expect(sim.state.structures.some((s) => s.ownerId === top.id && s.kind === 'raft')).toBe(true);
  });

  it('one recants and keeps their home, one stands and burns; the followers count falls', () => {
    const sim = makeSim();
    const now = 80 * TICKS_PER_DAY;
    sim.state.tick = now;
    const [mx, my] = sim.state.map!.meadow;
    const priest = spawn(sim, 'Hazel', mx, my);
    priest.roles = ['priest'];
    priest.traits.pride = 0.7;
    const deity = createDeity(sim.state, {
      name: 'Kara', gloss: 'the river mother', domain: 'river', peopleId: priest.peopleId,
      origin: { kind: 'idol', artifactId: 1 },
    });
    addDevotion(sim.state, priest, deity.id, 0.7);
    for (let i = 0; i < 10; i++) recordDevotionAct(sim.state, priest, deity.id, 'worship');
    const counter = spawn(sim, 'Cora', mx + 1, my);
    counter.knowledge.push('COUNTING');
    getRegardRaw(sim.state, counter.id, priest.id).affinity = 80;
    const messenger = spawn(sim, 'Ash', mx - 2, my);
    sim.chooseMessenger(messenger.id);
    const names = ['Bryn', 'Cael', 'Dara', 'Enid', 'Fira', 'Gale'];
    const followers = names.map((n, i) => spawn(sim, n, mx + 2 + (i % 3), my + Math.floor(i / 3) - 1));
    for (const f of followers) {
      f.belief.messenger = { messengerId: messenger.id, status: 'follower' };
      f.lod = 'ACTIVE';
    }
    const stander = followers[0]!;
    const recanter = followers[1]!;
    const standHut = build(sim, stander, 'hut');
    const recantHut = build(sim, recanter, 'hut');
    const offerer = spawn(sim, 'Offerer', mx, my + 1);
    addItemForce(sim.state, offerer, 'berries', 40);
    sim.state.tick = now - 45 * TICKS_PER_DAY;
    for (let i = 0; i < 10; i++) offerAt(sim.state, offerer, { deityId: deity.id });
    sim.state.tick = now - 15 * TICKS_PER_DAY;
    for (let i = 0; i < 4; i++) offerAt(sim.state, offerer, { deityId: deity.id });
    sim.state.tick = now;
    for (const [i, n] of ['Ivy', 'Jora'].entries()) {
      const a = spawn(sim, n, stander.x + 1 + i, stander.y);
      addDevotion(sim.state, a, deity.id, 0.6);
      getRegardRaw(sim.state, a.id, priest.id).affinity = 30;
      a.knowledge.push('FIRE');
    }
    const p = startPersecution(sim.state, priest)!;
    expect(p.targets.slice(0, 2)).toEqual([stander.id, recanter.id]);
    const day = calendarAt(sim.state.tick).dayIndex;
    sim.state.tick = tickAt(day, 22 * 60);
    const m1 = markNextDoor(sim.state, p)!;
    expect(m1.targetId).toBe(stander.id);
    expect(resolveRecantOrStand(sim.state, stander, p.id, 'stand')).toBe('stand');
    sim.state.tick += TICKS_PER_DAY;
    const m2 = markNextDoor(sim.state, p)!;
    expect(m2.targetId).toBe(recanter.id);
    const followBefore = followersCount(sim.state);
    events(sim);
    expect(resolveRecantOrStand(sim.state, recanter, p.id, 'recant')).toBe('recant');
    expect(events(sim).find((e) => e.type === 'follower.changed')).toMatchObject({
      humanId: recanter.id,
      status: 'recanted',
    });
    expect(followersCount(sim.state)).toBe(followBefore - 1);
    // On the standing target's burning night, only the standing dwelling burns.
    sim.state.tick = m1.burnTick;
    persecutionHourly(sim.state);
    expect(sim.state.structures.some((s) => s.id === standHut.id)).toBe(false);
    expect(sim.state.structures.some((s) => s.id === recantHut.id)).toBe(true);
  });
});
