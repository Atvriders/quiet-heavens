import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { startAction, tickAction } from '../humans/actions.js';
import { structureDecayDaily } from './basic.js';
import { spoilDaily } from '../humans/items.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p51decay', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

describe('P5.1 structure decay', () => {
  it('a lean-to loses 1% a day and collapses after a hundred days', () => {
    const sim = makeSim();
    sim.state.structures.push({
      id: 1,
      kind: 'lean_to',
      x: sim.state.map!.meadow[0],
      y: sim.state.map!.meadow[1],
      condition: 100,
      progress: 100,
      builtTick: 0,
      data: {},
    } as never);
    structureDecayDaily(sim.state);
    expect(sim.state.structures[0]!.condition).toBeCloseTo(99, 6);
    for (let day = 0; day < 98; day++) structureDecayDaily(sim.state);
    expect(sim.state.structures).toHaveLength(1); // 2% left after 99 days
    structureDecayDaily(sim.state);
    structureDecayDaily(sim.state);
    expect(sim.state.structures).toHaveLength(0); // collapsed at 0%
  });

  it('a hut decays at 0.3% a day, not 1%', () => {
    const sim = makeSim();
    sim.state.structures.push({
      id: 2,
      kind: 'hut',
      x: sim.state.map!.meadow[0],
      y: sim.state.map!.meadow[1],
      condition: 100,
      progress: 100,
      builtTick: 0,
      data: {},
    } as never);
    structureDecayDaily(sim.state);
    expect(sim.state.structures[0]!.condition).toBeCloseTo(99.7, 6);
  });
});

describe('P5.1 repair', () => {
  it('REPAIR restores 10% per tick', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const id = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 25 }).humanId;
    const h = sim.state.humans.find((x) => x.id === id)!;
    sim.state.structures.push({
      id: 3,
      kind: 'lean_to',
      x: mx,
      y: my,
      condition: 40,
      progress: 100,
      builtTick: 0,
      data: {},
    } as never);
    const s = sim.state.structures[0]!;
    expect(startAction(sim.state, h, 'REPAIR', null)).toBe(true);
    sim.state.tick += 1;
    tickAction(sim.state, h, () => false);
    expect(s.condition).toBe(50);
    sim.state.tick += 1;
    tickAction(sim.state, h, () => false);
    expect(s.condition).toBe(60);
  });
});

describe('P5.1 granary spoilage', () => {
  it('keeps meat for six days at a granary instead of three', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const id = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
    const h = sim.state.humans.find((x) => x.id === id)!;
    h.inventory.push({ item: 'meat', qty: 1, acquiredTick: 0 });
    sim.state.tick = 4 * 144; // four days old: spoiled without a granary
    expect(spoilDaily(sim.state, h, false)).toContain('meat');
    h.inventory.push({ item: 'meat', qty: 1, acquiredTick: 0 });
    expect(spoilDaily(sim.state, h, true)).not.toContain('meat'); // granary keeps it
    sim.state.tick = 7 * 144;
    expect(spoilDaily(sim.state, h, true)).toContain('meat'); // but not forever
  });
});
