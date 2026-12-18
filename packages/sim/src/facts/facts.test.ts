import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { generateFacts, createWeatherFact, stoneFlawFacts } from './generate.js';
import { timeFactsDaily } from './reveal.js';
import { completeAction, startAction, tickAction, waterAccessTiles } from '../humans/actions.js';
import { WATER_FACT_TEXT, isWaterSource } from './water.js';
import { biomeNameOf } from '../humans/path.js';
import { STRUCTURE_DEFS } from '../build/basic.js';

function config(seed = 1): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name: `p46-${seed}` };
}

function makeSim(seed = 1): Sim {
  return Sim.create({ worldId: 'w_p46hiddenfacts', config: config(seed) });
}

function spawn(sim: Sim, name: string, dx = 0): Sim['state']['humans'][number] {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx + dx, y: my, surprise: true }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

describe('P4.6 hidden facts', () => {
  it('generates the same facts for the same seed, with a majority of flawed stones', () => {
    const a = makeSim(1);
    const b = makeSim(1);
    expect(JSON.stringify(a.state.facts)).toBe(JSON.stringify(b.state.facts));
    const stones = a.state.nodes.filter((n) => n.kind === 'stone');
    const flawed = stoneFlawFacts(a.state).length;
    const ratio = flawed / stones.length;
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(0.7);
    // And a different seed tells a different story.
    const c = makeSim(2);
    expect(JSON.stringify(c.state.facts)).not.toBe(JSON.stringify(a.state.facts));
  });

  it('verifies a flaw the voice named, for the one who broke the stone (S10)', () => {
    const sim = makeSim(6);
    const a = spawn(sim, 'Ash');
    const fact = stoneFlawFacts(sim.state)[0]!;
    const nodeId = fact.object.id!;
    const node = sim.state.nodes.find((n) => n.id === nodeId)!;
    a.x = node.x;
    a.y = node.y;

    // The voice tells A about the stone.
    sim.deliverCreatorMessage({
      threadId: 1,
      messageId: 1,
      toIds: [a.id],
      text: `Break the grey stone; ${fact.text}.`,
      kind: 'speech',
      factId: fact.id,
    });
    expect(a.belief.pendingFacts.some((p) => p.factId === fact.id)).toBe(true);
    sim.state.eventBuffer.splice(0);

    a.action = null;
    expect(startAction(sim.state, a, 'BREAK', { kind: 'node', id: nodeId })).toBe(true);
    completeAction(sim.state, a, 'BREAK', { kind: 'node', id: nodeId });
    const events = sim.state.eventBuffer.splice(0);

    expect(events.some((e) => e.type === 'fact.revealed')).toBe(true);
    expect(events.some((e) => e.type === 'revelation.verified' && e.humanId === a.id)).toBe(true);
    const memory = events.find((e) => e.type === 'memory.write' && e.kind === 'revelation');
    expect(memory).toBeDefined();
    expect((memory as { importance: number }).importance).toBe(10);
    expect(a.belief.trustInVoice).toBeCloseTo(0.35, 9); // 0.05 for the words, 0.3 for the proof
    expect(sim.state.newMindRequests.some((r) => r.kind === 'REACT')).toBe(true);
    const day = Math.floor((36 + sim.state.tick) / 144);
    expect(sim.state.mindTagsDaily[`${day}:${a.id}`]?.thinks ?? 0).toBeGreaterThanOrEqual(3);
    expect(a.belief.pendingFacts.some((p) => p.factId === fact.id)).toBe(false);
  });

  it('does not verify for a listener who was far away', () => {
    const sim = makeSim(7);
    const a = spawn(sim, 'Ash');
    const b = spawn(sim, 'Cedar', 1);
    const fact = stoneFlawFacts(sim.state)[0]!;
    const node = sim.state.nodes.find((n) => n.id === fact.object.id!)!;
    sim.deliverCreatorMessage({
      threadId: 1,
      messageId: 1,
      toIds: [a.id],
      text: `Someone will break the grey stone; ${fact.text}.`,
      kind: 'speech',
      factId: fact.id,
    });
    sim.state.eventBuffer.splice(0);
    // A is twenty tiles away while B does the deed.
    a.x = Math.max(0, node.x - 20);
    a.y = node.y;
    b.x = node.x;
    b.y = node.y;
    b.action = null;
    startAction(sim.state, b, 'BREAK', { kind: 'node', id: node.id });
    completeAction(sim.state, b, 'BREAK', { kind: 'node', id: node.id });
    const events = sim.state.eventBuffer.splice(0);
    expect(events.some((e) => e.type === 'fact.revealed')).toBe(true);
    expect(events.some((e) => e.type === 'revelation.verified')).toBe(false);
    expect(a.belief.pendingFacts.some((p) => p.factId === fact.id)).toBe(true);
  });

  it('verifies a word about the weather on the day it comes true', () => {
    const sim = makeSim(8);
    const a = spawn(sim, 'Fern');
    const factId = createWeatherFact(sim.state, 'in 3 days the wind will turn west; rain will follow', 3);
    sim.deliverCreatorMessage({
      threadId: 1,
      messageId: 1,
      toIds: [a.id],
      text: 'in 3 days the wind will turn west; rain will follow',
      kind: 'speech',
      factId,
    });
    sim.state.eventBuffer.splice(0);
    timeFactsDaily(sim.state, 2);
    expect(a.belief.pendingFacts.some((p) => p.factId === factId)).toBe(true);
    timeFactsDaily(sim.state, 3);
    const events = sim.state.eventBuffer.splice(0);
    expect(events.some((e) => e.type === 'revelation.verified')).toBe(true);
    expect(a.belief.trustInVoice).toBeCloseTo(0.35, 9);
  });

  it('is generated once: re-running the generator changes nothing', () => {
    const sim = makeSim(9);
    const before = JSON.stringify(sim.state.facts);
    generateFacts(sim.state);
    expect(JSON.stringify(sim.state.facts)).toBe(before);
  });
});

describe('P10.4 hidden water and wells', () => {
  it('every island with desert has >= 1 water fact, north of a stone node, revealed by DIG', () => {
    let withDesert = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const sim = makeSim(seed);
      const map = sim.state.map!;
      const names = map.biome.map((b) => biomeNameOf(b));
      if (!names.includes('desert')) continue;
      withDesert++;
      const waters = sim.state.facts.filter((f) => f.kind === 'water');
      expect(waters.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      for (const f of waters) {
        expect(f.text).toBe(WATER_FACT_TEXT);
        expect(f.revealBy).toBe('DIG');
        expect(f.object.kind).toBe('tile');
        const x = f.object.x!;
        const y = f.object.y!;
        const rock = sim.state.nodes.find((n) => n.kind === 'stone' && n.x === x && n.y === y + 1);
        expect(rock, `water at ${x},${y} is north of a stone node`).toBeDefined();
        const north = biomeNameOf(map.biome[y * map.size + x]!);
        expect(north).not.toBe('ocean');
      }
    }
    expect(withDesert).toBeGreaterThan(0);
  });

  it('a revealed water tile is a permanent water source and can hold a well', () => {
    let sim: Sim | null = null;
    let fact: Sim['state']['facts'][number] | null = null;
    for (let seed = 1; seed <= 12 && !fact; seed++) {
      const candidate = makeSim(seed);
      const f = candidate.state.facts.find((x) => x.kind === 'water');
      if (f) {
        sim = candidate;
        fact = f;
      }
    }
    expect(sim).not.toBeNull();
    expect(fact).not.toBeNull();
    const fx = fact!.object.x!;
    const fy = fact!.object.y!;
    const a = sim!.createHuman({ name: 'Ash', sex: 'F', x: fx, y: fy, surprise: true });
    const h = sim!.state.humans.find((x) => x.id === a.humanId)!;
    sim!.deliverCreatorMessage({
      threadId: 1,
      messageId: 1,
      toIds: [h.id],
      text: WATER_FACT_TEXT,
      kind: 'speech',
      factId: fact!.id,
    });
    expect(isWaterSource(sim!.state, fx, fy)).toBe(false);
    sim!.state.eventBuffer.splice(0);
    startAction(sim!.state, h, 'DIG', { kind: 'tile', x: fx, y: fy });
    completeAction(sim!.state, h, 'DIG', { kind: 'tile', x: fx, y: fy });
    h.action = null;
    const events = sim!.state.eventBuffer.splice(0);
    expect(events.some((e) => e.type === 'fact.revealed')).toBe(true);
    expect(events.some((e) => e.type === 'revelation.verified' && e.humanId === h.id)).toBe(true);
    expect(isWaterSource(sim!.state, fx, fy)).toBe(true);
    expect(
      waterAccessTiles(sim!.state).some(([x, y]) => Math.max(Math.abs(x - fx), Math.abs(y - fy)) <= 1),
    ).toBe(true);
    // The well needs no technology and takes 12 builder ticks.
    expect(STRUCTURE_DEFS.well.work).toBe(12);
    expect(STRUCTURE_DEFS.well.discovery).toBeNull();
    expect(STRUCTURE_DEFS.well.decayPerDay).toBe(0.1);
    expect(startAction(sim!.state, h, 'BUILD', { kind: 'tile', x: fx, y: fy })).toBe(true);
    for (let i = 0; i < 40 && h.action; i++) {
      sim!.state.tick += 1;
      tickAction(sim!.state, h, () => false);
    }
    const well = sim!.state.structures.find((s) => s.kind === 'well' && s.x === fx && s.y === fy);
    expect(well).toBeDefined();
    expect(well!.builtTick).not.toBeNull();
    expect(well!.condition).toBe(100);
    expect(isWaterSource(sim!.state, fx, fy)).toBe(true);
  });
});
