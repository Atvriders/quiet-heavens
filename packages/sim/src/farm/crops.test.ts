import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { addItem, countItem } from '../humans/items.js';
import { CROP_DAYS, cropYield, cropsDaily, harvestField, plantField } from './crops.js';

function makeSim(seed = 1): Sim {
  return Sim.create({ worldId: 'w_p51crops', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } as WorldConfig });
}

function field(sim: Sim) {
  const [mx, my] = sim.state.map!.meadow;
  const id = ++sim.state.counters.structure!;
  const s = { id, kind: 'field', x: mx, y: my, condition: 100, progress: 0, data: { ripe: 0 } } as never;
  sim.state.structures.push(s);
  return s as { id: number; data: Record<string, number | string | null> };
}

describe('P5.1 crops', () => {
  it('ripens 40 days after planting and yields 20 grain normally', () => {
    const sim = makeSim();
    const f = field(sim);
    sim.state.tick = 5 * TICKS_PER_DAY; // spring day 5
    expect(plantField(sim.state, f)).toBe(true);
    cropsDaily(sim.state, 'spring');
    expect(f.data.ripe).toBe(0);
    sim.state.tick = 44 * TICKS_PER_DAY; // calendar day 44: 39 days on, not yet
    cropsDaily(sim.state, 'summer');
    expect(f.data.ripe).toBe(0);
    sim.state.tick = 45 * TICKS_PER_DAY; // calendar day 45: 40 days on
    cropsDaily(sim.state, 'summer');
    expect(f.data.ripe).toBe(1);
    expect(CROP_DAYS).toBe(40);
    const h = sim.state.humans;
    const id = sim.createHuman({ name: 'Ash', sex: 'F', x: sim.state.map!.meadow[0], y: sim.state.map!.meadow[1], surprise: true }).humanId;
    const human = sim.state.humans.find((x) => x.id === id)!;
    void h;
    const qty = harvestField(sim.state, human, f);
    expect(qty).toBe(20);
    expect(countItem(human, 'grain')).toBe(20);
    expect(f.data.ripe).toBe(0);
  });

  it('gives 6 grain in a drought and 30 in a wet season', () => {
    expect(cropYield('drought')).toBe(6);
    expect(cropYield('wet')).toBe(30);
    expect(cropYield('normal')).toBe(20);
  });

  it('kills whatever is growing when winter comes', () => {
    const sim = makeSim();
    const f = field(sim);
    sim.state.tick = 100 * TICKS_PER_DAY;
    plantField(sim.state, f);
    cropsDaily(sim.state, 'winter');
    expect(f.data.plantedDay).toBeUndefined();
    expect(f.data.ripe).toBe(0);
  });

  it('takes one grain to plant and refuses a second planting', () => {
    const sim = makeSim();
    const f = field(sim);
    const id = sim.createHuman({ name: 'Cedar', sex: 'M', x: sim.state.map!.meadow[0], y: sim.state.map!.meadow[1], surprise: true }).humanId;
    const human = sim.state.humans.find((x) => x.id === id)!;
    addItem(sim.state, human, 'grain', 2);
    expect(plantField(sim.state, f)).toBe(true);
    expect(plantField(sim.state, f)).toBe(false);
  });
});
