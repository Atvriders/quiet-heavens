import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { structureDecayDaily } from './basic.js';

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
