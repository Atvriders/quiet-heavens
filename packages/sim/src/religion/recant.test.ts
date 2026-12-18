import { calendarAt, DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, TICKS_PER_YEAR, tickAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { createDeity } from './deities.js';
import { addDevotion, devotionTo } from './devotion.js';
import { recordDevotionAct } from './priests.js';
import { addItemForce } from '../humans/items.js';
import { offerAt } from './offerings.js';
import { createStructure, type StructureState } from '../build/basic.js';
import { getRegardRaw } from '../social/relationships.js';
import { followChance, followersCount, setFollowerStatus } from '../ages/follow.js';
import { biomeNameOf } from '../humans/path.js';
import {
  markNextDoor,
  persecutionHourly,
  recantChance,
  recantProbability,
  resolveRecantOrStand,
  rollEcoRecant,
  startPersecution,
} from './persecution.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p103', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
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

function build(sim: Sim, h: Human, kind: StructureState['kind']): StructureState {
  const s = createStructure(sim.state, kind, h.x, h.y, h.id);
  s.progress = 100;
  s.builtTick = sim.state.tick;
  s.condition = 100;
  s.ownerId = h.id;
  return s;
}

function separateHousehold(sim: Sim, h: Human): void {
  const old = sim.state.households.find((x) => x.id === h.householdId);
  if (old) old.memberIds = old.memberIds.filter((id) => id !== h.id);
  const id = sim.state.households.length + 1;
  sim.state.households.push({ id, peopleId: h.peopleId, memberIds: [h.id], homeStructureId: null, createdTick: sim.state.tick });
  h.householdId = id;
}

interface Setup {
  sim: Sim;
  now: number;
  priest: Human;
  deityId: number;
  messenger: Human;
  counter: Human;
  target: Human;
  others: Human[];
  hut: StructureState;
  agents: Human[];
  witness: Human;
}

function setup(): Setup {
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
  const messenger = spawn(sim, 'Ash', mx - 3, my);
  sim.state.messengerId = messenger.id;
  const followers = ['Bryn', 'Cael', 'Dara'].map((n, i) => {
    const f = spawn(sim, n, mx + 2 + i, my);
    f.belief.messenger = { messengerId: messenger.id, status: 'follower' };
    f.lod = 'ACTIVE';
    return f;
  });
  const target = followers[0]!;
  target.traits.pride = 0.5;
  target.belief.trustInVoice = 0.2;
  target.belief.faith = 20;
  const hut = build(sim, target, 'hut');
  addItemForce(sim.state, target, 'berries', 2);
  const agents = ['Ivy', 'Jora'].map((n, i) => {
    const a = spawn(sim, n, mx + 4 + i, my);
    addDevotion(sim.state, a, deity.id, 0.6);
    getRegardRaw(sim.state, a.id, priest.id).affinity = 30;
    a.knowledge.push('FIRE');
    return a;
  });
  const witness = spawn(sim, 'Wren', mx + 3, my);
  witness.belief.messenger = { messengerId: messenger.id, status: 'heard' };
  getRegardRaw(sim.state, witness.id, priest.id).respect = 20;
  // Offerings: 10 old, 4 recent.
  const offerer = spawn(sim, 'Offerer', mx, my + 1);
  addItemForce(sim.state, offerer, 'berries', 40);
  sim.state.tick = now - 45 * TICKS_PER_DAY;
  for (let i = 0; i < 10; i++) offerAt(sim.state, offerer, { deityId: deity.id });
  sim.state.tick = now - 15 * TICKS_PER_DAY;
  for (let i = 0; i < 4; i++) offerAt(sim.state, offerer, { deityId: deity.id });
  sim.state.tick = now;
  return { sim, now, priest, deityId: deity.id, messenger, counter, target, others: followers.slice(1), hut, agents, witness };
}

function markFirst(s: Setup) {
  const p = startPersecution(s.sim.state, s.priest)!;
  const day = calendarAt(s.sim.state.tick).dayIndex;
  s.sim.state.tick = tickAt(day, 22 * 60);
  const mark = markNextDoor(s.sim.state, p)!;
  const req = s.sim.state.newMindRequests.find(
    (r) => r.kind === 'DECIDE' && r.payload.decision === 'recant_or_stand' && r.subjects.includes(s.target.id),
  )!;
  return { p, mark, req };
}

function applyChoice(sim: Sim, req: { id: string; worldId: string }, choice: string): Array<Record<string, unknown>> {
  return sim.applyMindResult({
    requestId: req.id,
    worldId: req.worldId,
    kind: 'DECIDE',
    ok: true,
    source: 'llm',
    output: {
      choice,
      reason: 'I choose.',
      says: null,
      tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: ['fear'] },
    },
    memoriesWritten: [],
  }) as unknown as Array<Record<string, unknown>>;
}

function seedFor(pred: (rng: Rng) => boolean): [number, number, number, number] {
  for (let seed = 1; seed < 50000; seed++) {
    if (pred(Rng.fromSeed(seed, 'p103-rng'))) return Rng.fromSeed(seed, 'p103-rng').s;
  }
  throw new Error('no seed');
}

describe('P10.3 recant or stand', () => {
  it('the Eco recant probability follows the formula', () => {
    const cases: Array<[Parameters<typeof recantProbability>[0], number]> = [
      [{ fear: 0, stake: 0, householdNonFollower: false, trustInVoice: 0, faith: 0, holdsRelic: false }, 0.2],
      [{ fear: 1, stake: 0, householdNonFollower: false, trustInVoice: 0, faith: 0, holdsRelic: false }, 0.6],
      [{ fear: 0, stake: 3, householdNonFollower: false, trustInVoice: 0, faith: 0, holdsRelic: false }, 0.5],
      [{ fear: 0, stake: 0, householdNonFollower: true, trustInVoice: 0, faith: 0, holdsRelic: false }, 0.4],
      [{ fear: 0, stake: 0, householdNonFollower: false, trustInVoice: 0.5, faith: 0, holdsRelic: false }, 0.05],
      [{ fear: 0, stake: 0, householdNonFollower: false, trustInVoice: 0, faith: 100, holdsRelic: false }, 0.05],
      [{ fear: 0, stake: 0, householdNonFollower: false, trustInVoice: 0, faith: 0, holdsRelic: true }, 0.05],
      [{ fear: 0.5, stake: 4, householdNonFollower: true, trustInVoice: 0.2, faith: 50, holdsRelic: false }, 0.78],
      [{ fear: 1, stake: 8, householdNonFollower: true, trustInVoice: 0, faith: 0, holdsRelic: false }, 0.95],
      [{ fear: 0, stake: 0, householdNonFollower: false, trustInVoice: 0, faith: 0, holdsRelic: false, stoodPenalty: 0.15 }, 0.05],
    ];
    for (const [input, expected] of cases) {
      expect(recantProbability(input)).toBeCloseTo(expected, 12);
    }
    const s = setup();
    const p = recantChance(s.sim.state, s.target, { fear: 1, stake: 2, householdNonFollower: true, trustInVoice: 0.5, faith: 50, holdsRelic: false, stoodPenalty: 0 });
    expect(p).toBeCloseTo(0.675, 12);
    // Rolling uses the religion stream: recant, flee p 0.15, else stand.
    const rollState = s.sim.state;
    separateHousehold(s.sim, s.target);
    const pRoll = recantChance(rollState, s.target);
    expect(pRoll).toBeGreaterThan(0.2);
    expect(pRoll).toBeLessThan(0.9);
    rollState.rng.religion = seedFor((r) => r.next() < pRoll);
    const before = rollState.rng.religion;
    expect(rollEcoRecant(rollState, s.target)).toBe('recant');
    expect(rollState.rng.religion).not.toEqual(before);
    rollState.rng.religion = seedFor((r) => {
      const a = r.next();
      return a >= pRoll && r.next() < 0.15;
    });
    expect(rollEcoRecant(rollState, s.target)).toBe('flee');
    rollState.rng.religion = seedFor((r) => {
      const a = r.next();
      return a >= pRoll && r.next() >= 0.15;
    });
    expect(rollEcoRecant(rollState, s.target)).toBe('stand');
  });

  it('recanting removes them from the tally, spares their property, raises devotion to the persecutor\'s deity and blocks following for a year', () => {
    const s = setup();
    const { p, mark, req } = markFirst(s);
    expect(req).toBeDefined();
    const storeBefore = s.sim.state.deities.find((d) => d.id === s.deityId)!.store.find((x) => x.item === 'berries')?.qty ?? 0;
    const devBefore = devotionTo(s.target, s.deityId);
    const applied = applyChoice(s.sim, req, 'recant');
    const changed = applied.find((e) => e.type === 'follower.changed')!;
    expect(changed).toMatchObject({ humanId: s.target.id, status: 'recanted' });
    expect(s.target.belief.messenger.status).toBe('recanted');
    expect(p.done).toContain(s.target.id);
    // went to the site and offered if holding food; devotion +0.2
    const storeAfter = s.sim.state.deities.find((d) => d.id === s.deityId)!.store.find((x) => x.item === 'berries')?.qty ?? 0;
    expect(storeAfter).toBe(storeBefore + 1);
    expect(devotionTo(s.target, s.deityId)).toBeCloseTo(devBefore + 0.2, 12);
    // witnesses' respect for the priest +5
    expect(getRegardRaw(s.sim.state, s.witness.id, s.priest.id).respect).toBe(25);
    // memory importance 9
    const memory = applied
      .filter((e) => e.type === 'memory.write' && e.humanId === s.target.id)
      .find((e) => e.importance === 9)!;
    expect(memory).toBeDefined();
    // Property spared when the burning night comes.
    s.sim.state.tick = mark.burnTick;
    persecutionHourly(s.sim.state);
    expect(s.sim.state.structures.some((st) => st.id === s.hut.id)).toBe(true);
    // Blocked from following for a year; then allowed again.
    expect(s.target.recantedUntilTick).toBe(mark.markedTick + TICKS_PER_YEAR);
    expect(followChance(s.sim.state, s.target, s.messenger)).toBe(0);
    setFollowerStatus(s.sim.state, s.target, s.messenger.id, 'follower');
    expect(s.target.belief.messenger.status).toBe('recanted');
    s.sim.state.tick = s.target.recantedUntilTick!;
    expect(followChance(s.sim.state, s.target, s.messenger)).toBeGreaterThan(0);
    setFollowerStatus(s.sim.state, s.target, s.messenger.id, 'follower');
    expect(s.target.belief.messenger.status).toBe('follower');
  });

  it('standing keeps them a follower and lowers their next p_recant', () => {
    const s = setup();
    const other = s.others[0]!;
    getRegardRaw(s.sim.state, other.id, s.target.id).respect = 40;
    separateHousehold(s.sim, s.target);
    for (const o of s.others) separateHousehold(s.sim, o);
    const { p, req } = markFirst(s);
    const before = recantChance(s.sim.state, s.target);
    expect(Number(req.payload.pRecant)).toBeCloseTo(before, 12);
    const applied = applyChoice(s.sim, req, 'stand');
    expect(s.target.belief.messenger.status).toBe('follower');
    expect(p.done).not.toContain(s.target.id);
    expect(followersCount(s.sim.state)).toBe(3);
    expect(getRegardRaw(s.sim.state, other.id, s.target.id).respect).toBe(50);
    const memory = applied
      .filter((e) => e.type === 'memory.write' && e.humanId === s.target.id)
      .find((e) => e.importance === 9)!;
    expect(memory).toBeDefined();
    expect(s.target.recantPenalty).toBeCloseTo(0.15, 12);
    expect(recantChance(s.sim.state, s.target)).toBeCloseTo(Math.max(0.05, before - 0.15), 12);
  });

  it('fleeing moves them to the messenger\'s household', () => {
    const s = setup();
    separateHousehold(s.sim, s.target);
    for (const o of s.others) separateHousehold(s.sim, o);
    const oldHousehold = s.target.householdId!;
    const { req } = markFirst(s);
    applyChoice(s.sim, req, 'flee');
    expect(s.target.belief.messenger.status).toBe('follower');
    expect(s.target.householdId).toBe(s.messenger.householdId);
    const old = s.sim.state.households.find((hh) => hh.id === oldHousehold)!;
    expect(old.memberIds).not.toContain(s.target.id);
    expect(s.target.x).toBe(s.messenger.x);
    expect(s.target.y).toBe(s.messenger.y);
  });

  it('a relic lowers p_recant by 0.2', () => {
    const s = setup();
    const baseOpts = {
      fear: 1, stake: 2, householdNonFollower: true, trustInVoice: 0.5, faith: 50,
      holdsRelic: false, stoodPenalty: 0,
    };
    const without = recantChance(s.sim.state, s.target, baseOpts);
    expect(without).toBeCloseTo(0.675, 12);
    s.target.relicHeld = true;
    const withStub = recantChance(s.sim.state, s.target, { ...baseOpts, holdsRelic: undefined });
    expect(withStub).toBeCloseTo(0.475, 12);
    expect(without - withStub).toBeCloseTo(0.2, 12);
  });

  it('direct resolution maps stand and recant choices without a request', () => {
    const s = setup();
    const p = startPersecution(s.sim.state, s.priest)!;
    expect(resolveRecantOrStand(s.sim.state, s.target, p.id, 'recant')).toBe('recant');
    expect(s.target.belief.messenger.status).toBe('recanted');
    s.sim.state.tick += 1;
    s.target.recantedUntilTick = undefined;
    s.target.belief.messenger = { messengerId: s.messenger.id, status: 'follower' };
    expect(resolveRecantOrStand(s.sim.state, s.target, p.id, 'stand')).toBe('stand');
    expect(s.target.belief.messenger.status).toBe('follower');
  });
});
