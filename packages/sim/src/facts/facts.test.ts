import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { generateFacts, createWeatherFact, stoneFlawFacts } from './generate.js';
import { timeFactsDaily } from './reveal.js';
import { completeAction, startAction } from '../humans/actions.js';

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
