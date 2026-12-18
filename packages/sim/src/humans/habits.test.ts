import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, calendarAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { HABITS, type HabitDef } from './habits.js';
import { biomeNameOf } from '../humans/path.js';
import { addItem } from './items.js';
import { canStart, completeAction, startAction, tickAction } from './actions.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { stoneFlawFacts } from '../facts/generate.js';
import { getRegard, getTie } from '../social/relationships.js';
import { versionOf } from '../story/stories.js';
import { regenerateWeatherTable } from '../weather/table.js';

function makeSim(seed = 1): Sim {
  return Sim.create({ worldId: 'w_p7habits0000', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function landNearMeadow(sim: Sim, k: number): [number, number] {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  let seen = 0;
  for (let r = 0; r <= 10; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[y * map.size + x]!))) continue;
        if (seen === k) return [x, y];
        seen += 1;
      }
    }
  }
  throw new Error('no land');
}

function spawn(sim: Sim, name: string, k: number, ageYears = 30): Human {
  const [x, y] = landNearMeadow(sim, k);
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears }).humanId;
  const h = sim.state.humans.find((p) => p.id === id)!;
  h.birthTick = sim.state.tick - ageYears * 17280;
  return h;
}

function habit(id: string): HabitDef {
  const def = HABITS.find((h) => h.id === id);
  if (!def) throw new Error(`missing habit ${id}`);
  return def;
}

const MESSAGE = 'Remember me and do not eat from the violet tree beside the river, and tell your children of the rain.';

describe('P7 gate: the remaining C-HABITS', () => {
  it('checking_a_told_fact: rolls one per day at 08:00 and acts on a pending stone flaw or buried tile', () => {
    const sim = makeSim(6);
    const ash = spawn(sim, 'Ash', 0);
    const fact = stoneFlawFacts(sim.state)[0]!;
    const node = sim.state.nodes.find((n) => n.id === fact.object.id!)!;
    ash.x = node.x;
    ash.y = node.y;
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: 1,
      toIds: [ash.id],
      text: `Break the grey stone; ${fact.text}.`,
      kind: 'speech',
      factId: fact.id,
    });
    const def = habit('checking_a_told_fact');
    expect(def.window).toEqual([480, 490]);
    expect(def.oncePer).toBe('day');
    expect(def.when(sim.state, ash)).toBe(true);
    expect(def.chance(sim.state, ash)).toBe(0.3);
    expect(def.act(sim.state, ash)).toEqual({ kind: 'BREAK', target: { kind: 'node', id: node.id } });

    // buried tile facts DIG the tile
    fact.revealed = true;
    sim.state.facts.push({
      id: ++sim.state.counters.fact!,
      object: { kind: 'tile', x: node.x + 1, y: node.y },
      kind: 'buried',
      text: 'old bones lie under the roots',
      revealBy: 'DIG',
      revealed: false,
      revealedTick: null,
    });
    ash.belief.pendingFacts.push({ factId: sim.state.counters.fact!, toldTick: sim.state.tick });
    expect(def.act(sim.state, ash)).toEqual({
      kind: 'DIG',
      target: { kind: 'tile', x: node.x + 1, y: node.y },
    });
  });

  it('preaching: only the messenger, with >= 3 listeners within 6 tiles, one roll at 09:00 at 0.5', () => {
    const sim = makeSim();
    const m = spawn(sim, 'Ash', 0);
    const listeners = [spawn(sim, 'Cedar', 1), spawn(sim, 'Birch', 2), spawn(sim, 'Fern', 3)];
    sim.state.messengerId = null;
    const def = habit('preaching');
    expect(def.window).toEqual([540, 550]);
    expect(def.oncePer).toBe('day');
    expect(def.when(sim.state, m)).toBe(false);
    sim.state.messengerId = m.id;
    for (const l of listeners) {
      l.x = m.x + 1;
      l.y = m.y;
    }
    expect(def.when(sim.state, m)).toBe(true);
    expect(def.chance(sim.state, m)).toBe(0.5);
    expect(def.act(sim.state, m)).toEqual({ kind: 'PREACH', target: null });
    // moving one listener beyond 6 tiles breaks the quorum
    listeners[2]!.x = Math.min(sim.state.map!.size - 1, m.x + 7);
    listeners[2]!.y = m.y;
    expect(def.when(sim.state, m)).toBe(false);
  });

  it('drought_prophecy: a priest once per day at 0.1 during a drought of >= 10 days', () => {
    const sim = makeSim();
    const priest = spawn(sim, 'Cedar', 0);
    sim.state.tick = 12 * TICKS_PER_DAY;
    sim.state.deities.push({
      id: 1,
      name: 'Sun',
      gloss: 'the sun',
      domain: 'sun',
      peopleId: priest.peopleId,
      bornTick: 0,
      origin: { kind: 'idol', artifactId: 1 },
      store: [],
    });
    priest.belief.devotions = [
      { deityId: 1, devotion: 0.9, acts: Array.from({ length: 10 }, () => sim.state.tick) },
    ];
    sim.state.forcedRegime = { regime: 'drought', untilDay: 15 };
    regenerateWeatherTable(sim.state);
    const def = habit('drought_prophecy');
    expect(def.oncePer).toBe('day');
    expect(def.when(sim.state, priest)).toBe(true);
    expect(def.chance(sim.state, priest)).toBe(0.1);
    expect(def.act(sim.state, priest)).toEqual({ kind: 'PROPHESY', target: null });
    // once the drought breaks there is no habit
    sim.state.forcedRegime = { regime: 'normal', untilDay: 100 };
    regenerateWeatherTable(sim.state);
    expect(def.when(sim.state, priest)).toBe(false);
    // a non-priest never prophesies in a drought
    const lay = spawn(sim, 'Fern', 1);
    sim.state.forcedRegime = { regime: 'drought', untilDay: 15 };
    regenerateWeatherTable(sim.state);
    sim.state.tick = 12 * TICKS_PER_DAY;
    expect(def.when(sim.state, lay)).toBe(false);
  });

  it('hunch_prophecy: the day after a perceived weather whisper, once at 0.6, consumes the hunch', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 0);
    const today = calendarAt(sim.state.tick).dayIndex;
    h.proxyIdea = 'You sensed a change in the sky.';
    sim.state.murmur.whispers.push({
      id: 1,
      targetId: h.id,
      targetName: h.name,
      text: 'Rain is coming.',
      tactic: 'weather',
      rationale: '',
      placedTick: sim.state.tick - TICKS_PER_DAY,
      day: today - 1,
      perceived: true,
      perceivedTick: sim.state.tick - TICKS_PER_DAY,
      dissolved: false,
      delivered: false,
      injectedTick: null,
      faithBefore: 0,
      faithAfter10d: null,
    });
    const def = habit('hunch_prophecy');
    expect(def.oncePer).toBe('day');
    expect(def.when(sim.state, h)).toBe(true);
    expect(def.chance(sim.state, h)).toBe(0.6);
    expect(def.act(sim.state, h)).toEqual({ kind: 'PROPHESY', target: null });
    expect(h.proxyIdea).toBeUndefined();
    expect(def.when(sim.state, h)).toBe(false);
    // a whisper placed today does not fire until the next day
    h.proxyIdea = 'You sensed a change in the sky.';
    sim.state.murmur.whispers[0]!.day = today;
    expect(def.when(sim.state, h)).toBe(false);
  });

  it('scribing: knows WRITING, holds a story >= 8, carries stone or clay, 08:00-16:00, 0.05 per day', () => {
    const sim = makeSim();
    const writer = spawn(sim, 'Ash', 0);
    writer.knowledge.push('WRITING');
    addItem(sim.state, writer, 'stone', 4);
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: 1,
      toIds: [writer.id],
      text: MESSAGE,
      kind: 'speech',
      factId: null,
    });
    const def = habit('scribing');
    expect(def.window).toEqual([480, 960]);
    expect(def.oncePer).toBe('day');
    expect(def.when(sim.state, writer)).toBe(true);
    expect(def.chance(sim.state, writer)).toBe(0.05);
    expect(def.act(sim.state, writer)).toEqual({ kind: 'WRITE', target: null });
    writer.knowledge = writer.knowledge.filter((k) => k !== 'WRITING');
    expect(def.when(sim.state, writer)).toBe(false);
  });

  it('reading: knows WRITING and stands within 2 tiles of an unread inscription, 0.5', () => {
    const sim = makeSim();
    const writer = spawn(sim, 'Ash', 0);
    const reader = spawn(sim, 'Cedar', 1);
    writer.knowledge.push('WRITING');
    addItem(sim.state, writer, 'stone', 4);
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: 1,
      toIds: [writer.id],
      text: MESSAGE,
      kind: 'speech',
      factId: null,
    });
    sim.drainMindRequests();
    expect(startAction(sim.state, writer, 'WRITE', null)).toBe(true);
    for (let i = 0; i < 18; i++) {
      sim.state.tick += 1;
      tickAction(sim.state, writer, () => false);
    }
    const stele = sim.state.artifacts.find((a) => a.kind === 'stele')!;
    expect(stele).toBeDefined();
    const story = sim.state.stories[0]!;
    reader.knowledge.push('WRITING');
    reader.x = stele.x + 2;
    reader.y = stele.y;
    const def = habit('reading');
    expect(def.when(sim.state, reader)).toBe(true);
    expect(def.chance(sim.state, reader)).toBe(0.5);
    expect(def.act(sim.state, reader)).toEqual({ kind: 'READ', target: { kind: 'artifact', id: stele.id } });
    expect(canStart(sim.state, reader, 'READ', { kind: 'artifact', id: stele.id })).toBe(true);
    reader.x = stele.x;
    reader.y = stele.y;
    completeAction(sim.state, reader, 'READ', { kind: 'artifact', id: stele.id });
    expect(versionOf(story, reader.id)?.written).toBe(true);
    expect(def.when(sim.state, reader)).toBe(false);
  });

  it('incitement: a priest with a prophecy that failed in the last 3 days incites against a non-devotee messenger within 10 tiles', () => {
    const sim = makeSim();
    const priest = spawn(sim, 'Cedar', 0);
    const messenger = spawn(sim, 'Ash', 1);
    sim.state.tick = 10 * TICKS_PER_DAY;
    sim.state.messengerId = messenger.id;
    sim.state.deities.push({
      id: 1,
      name: 'Sun',
      gloss: 'the sun',
      domain: 'sun',
      peopleId: priest.peopleId,
      bornTick: 0,
      origin: { kind: 'idol', artifactId: 1 },
      store: [],
    });
    priest.belief.devotions = [
      { deityId: 1, devotion: 0.9, acts: Array.from({ length: 10 }, () => sim.state.tick) },
    ];
    sim.state.prophecies.push({
      id: 1,
      claimantId: priest.id,
      text: 'rain within 3 days',
      kind: 'rain_within',
      dueTick: sim.state.tick - TICKS_PER_DAY,
      deityId: 1,
      resolved: true,
      fulfilled: false,
      witnessIds: [],
      claimTick: sim.state.tick - 4 * TICKS_PER_DAY,
    });
    const def = habit('incitement');
    expect(def.oncePer).toBe('day');
    expect(def.when(sim.state, priest)).toBe(true);
    expect(def.chance(sim.state, priest)).toBe(0.2);
    expect(def.act(sim.state, priest)).toEqual({ kind: 'INCITE', target: { kind: 'human', id: messenger.id } });
    // a devotee preacher is not a target
    messenger.belief.devotions.push({ deityId: 1, devotion: 0.8 });
    expect(def.when(sim.state, priest)).toBe(false);
    messenger.belief.devotions = [];
    // a stale failure (> 3 days) does nothing
    sim.state.prophecies[0]!.dueTick = sim.state.tick - 4 * TICKS_PER_DAY;
    expect(def.when(sim.state, priest)).toBe(false);
    sim.state.prophecies[0]!.dueTick = sim.state.tick - TICKS_PER_DAY;
    // no messenger -> no preacher
    sim.state.messengerId = null;
    expect(def.when(sim.state, priest)).toBe(false);
  });

  it('defence: a kin or friend target of an active mob within 6 tiles defends with 0.5*courage + 0.3*[kin]', () => {
    const sim = makeSim();
    const defender = spawn(sim, 'Birch', 0);
    const target = spawn(sim, 'Ash', 2);
    sim.state.mobs.push({
      id: 1,
      inciterId: target.id + 100,
      targetId: target.id,
      memberIds: [target.id + 101],
      formedTick: sim.state.tick,
      active: true,
      defending: false,
      pendingReDecisions: 0,
    });
    defender.traits.courage = 0.8;
    target.parents = [defender.id, null];
    expect(Math.max(Math.abs(target.x - defender.x), Math.abs(target.y - defender.y))).toBeLessThanOrEqual(6);
    const def = habit('defence');
    expect(def.when(sim.state, defender)).toBe(true);
    expect(def.chance(sim.state, defender)).toBeCloseTo(0.7, 12);
    expect(def.act(sim.state, defender)).toEqual({ kind: 'DEFEND', target: { kind: 'human', id: target.id } });
    // a stranger gets no defence
    target.parents = [null, null];
    expect(def.when(sim.state, defender)).toBe(false);
    // a friend (affinity >= 50 both ways, familiarity >= 40) with enough influence does
    getRegard(sim.state, defender.id, target.id).affinity = 60;
    getRegard(sim.state, target.id, defender.id).affinity = 60;
    getTie(sim.state, defender.id, target.id).familiarity = 50;
    defender.influence = 0.7;
    expect(def.when(sim.state, defender)).toBe(true);
    expect(def.chance(sim.state, defender)).toBeCloseTo(0.4, 12);
    // out of range: no defence
    target.x = Math.min(sim.state.map!.size - 1, defender.x + 8);
    target.y = defender.y;
    expect(def.when(sim.state, defender)).toBe(false);
  });
});
