import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { WARMUP_START, ensureWeatherThrough } from '../weather/table.js';
import { canStart } from '../humans/actions.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p51raft', config: { ...DEFAULT_WORLD_CONFIG, seed: 3, size: 'S' } });
}

function setRiverLevel(sim: Sim, level: number): void {
  const day = Math.floor((36 + sim.state.tick) / 144);
  ensureWeatherThrough(sim.state, day + 1);
  sim.state.weatherTable[day - WARMUP_START]!.riverLevel = level;
}

describe('P5.1 raft crossing', () => {
  it('fords are crossable when the river is normal', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const id = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
    const h = sim.state.humans.find((x) => x.id === id)!;
    setRiverLevel(sim, 0.2);
    expect(canStart(sim.state, h, 'CROSS', null)).toBe(true);
  });

  it('a flooded ford needs a built raft on a river tile nearby', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const id = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx, y: my, surprise: true }).humanId;
    const h = sim.state.humans.find((x) => x.id === id)!;
    setRiverLevel(sim, 0.95);
    expect(canStart(sim.state, h, 'CROSS', null)).toBe(false);
    // Put a raft on the nearest river tile; the person then needs to stand by it.
    const map = sim.state.map!;
    const near = map.riverMask.findIndex((v) => v === 1);
    expect(near).toBeGreaterThanOrEqual(0);
    h.x = near % map.size;
    h.y = Math.floor(near / map.size);
    sim.state.structures.push({
      id: 1,
      kind: 'raft',
      x: near % map.size,
      y: Math.floor(near / map.size),
      condition: 100,
      progress: 100,
      builtTick: 0,
      data: {},
    } as never);
    expect(canStart(sim.state, h, 'CROSS', null)).toBe(true);
  });
});
