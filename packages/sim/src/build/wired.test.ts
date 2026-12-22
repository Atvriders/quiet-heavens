import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { addItem, countItem } from '../humans/items.js';
import { startAction, tickAction } from '../humans/actions.js';
import { decide } from '../humans/utility.js';
import { cropYield } from '../farm/crops.js';
import type { Human } from '../humans/model.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p51wired', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function adult(sim: Sim, name: string, dx: number): Human {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx + dx, y: my, surprise: true, ageYears: 25 }).humanId;
  return sim.state.humans.find((x) => x.id === id)!;
}

const idle = () => false;

describe('P5.1 wired through the sim', () => {
  it('the utility AI starts a lean-to and the structure is built in 6 builder-ticks', () => {
    const sim = makeSim();
    const h = adult(sim, 'Ash', 0);
    h.knowledge.push('SHELTER');
    h.inventory.push({ item: 'wood', qty: 6, acquiredTick: 0 });
    h.inventory.push({ item: 'reeds', qty: 10, acquiredTick: 0 });
    h.inventory.push({ item: 'berries', qty: 4, acquiredTick: 0 });
    h.needs.hydration = 80;
    h.needs.satiety = 80;
    h.needs.energy = 80;
    h.needs.warmth = 60;
    const noon = 2 * 144 + 36; // 12:00
    sim.state.tick = noon;
    expect(decide(sim.state, h)).toBe(true);
    expect(h.action?.kind).toBe('BUILD');
    for (let i = 0; i < 6; i++) {
      sim.state.tick += 1;
      tickAction(sim.state, h, idle);
    }
    const s = sim.state.structures.find((x) => x.kind === 'lean_to');
    expect(s?.builtTick).toBe(noon + 6);
    expect(s?.progress).toBe(100);
  });

  it('PLANT through the action table, the sim overnight tick ripens the field, HARVEST brings the grain', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    sim.state.structures.push({
      id: ++sim.state.counters.structure!,
      kind: 'field',
      x: mx,
      y: my,
      condition: 100,
      progress: 100,
      builtTick: 0,
      data: { ripe: 0 },
    } as never);
    const h = adult(sim, 'Cedar', 0);
    h.knowledge.push('FARMING');
    addItem(sim.state, h, 'grain', 1);
    sim.state.tick = 5 * 144; // spring day 5
    expect(startAction(sim.state, h, 'PLANT', null)).toBe(true);
    for (let i = 0; i < 24; i++) {
      sim.state.tick += 1;
      tickAction(sim.state, h, idle);
    }
    const f = sim.state.structures.find((x) => x.kind === 'field')!;
    expect(f.data.plantedDay).toBe(5);
    expect(countItem(h, 'grain')).toBe(0);
    expect(f.data.ripe).toBe(0);
    // cross midnight into day 45 through the real sim step: the daily roll ripens it
    sim.state.tick = 45 * 144 - 37;
    h.action = null;
    sim.step(1);
    expect(f.data.ripe).toBe(1);
    // HARVEST through the action table
    h.x = mx;
    h.y = my;
    h.action = null;
    expect(startAction(sim.state, h, 'HARVEST', null)).toBe(true);
    for (let i = 0; i < 18; i++) {
      sim.state.tick += 1;
      tickAction(sim.state, h, idle);
    }
    const regime = (sim.state.weatherTable[45 + 60]?.regime ?? 'normal') as 'normal' | 'wet' | 'dry' | 'drought';
    expect(countItem(h, 'grain')).toBe(cropYield(regime));
    expect(f.data.ripe).toBe(0);
  });
});
