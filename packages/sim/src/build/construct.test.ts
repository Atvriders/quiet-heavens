import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { beginShelter, startAction, tickAction } from '../humans/actions.js';
import { countItem } from '../humans/items.js';
import type { Human } from '../humans/model.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p51build', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function adult(sim: Sim, name: string, dx: number): Human {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx + dx, y: my, surprise: true, ageYears: 25 }).humanId;
  return sim.state.humans.find((x) => x.id === id)!;
}

function giveHutMaterials(h: Human): void {
  h.inventory.push({ item: 'wood', qty: 15, acquiredTick: 0 });
  h.inventory.push({ item: 'reeds', qty: 10, acquiredTick: 0 });
  h.inventory.push({ item: 'clay', qty: 6, acquiredTick: 0 });
}

const idle = () => false; // nobody needs to walk in these fixtures

function work(sim: Sim, humans: Human[], ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    sim.state.tick += 1;
    for (const h of humans) tickAction(sim.state, h, idle);
  }
}

describe('P5.1 hut builder-ticks (C-STRUCTURES)', () => {
  it('needs HUT knowledge and its materials', () => {
    const sim = makeSim();
    const keeper = adult(sim, 'Ash', 0);
    keeper.knowledge.push('SHELTER');
    giveHutMaterials(keeper);
    expect(beginShelter(sim.state, keeper)!.kind).toBe('lean_to'); // no HUT: a lean-to, not a hut
    const builder = adult(sim, 'Cedar', 1);
    builder.knowledge.push('SHELTER', 'HUT');
    expect(beginShelter(sim.state, builder)).toBeNull(); // HUT but no materials
  });

  it('one builder finishes a hut in 30 builder-ticks', () => {
    const sim = makeSim();
    const h = adult(sim, 'Ash', 0);
    h.knowledge.push('SHELTER', 'HUT');
    giveHutMaterials(h);
    expect(startAction(sim.state, h, 'BUILD', null)).toBe(true);
    work(sim, [h], 29);
    const s = sim.state.structures[0]!;
    expect(s.kind).toBe('hut');
    expect(s.builtTick).toBeNull();
    expect(s.progress).toBeCloseTo((29 * 100) / 30, 6);
    work(sim, [h], 1);
    expect(s.progress).toBe(100);
    expect(s.builtTick).toBe(30);
    expect(countItem(h, 'wood')).toBe(0); // paid once
    expect(countItem(h, 'reeds')).toBe(0);
    expect(countItem(h, 'clay')).toBe(0);
  });

  it('two builders finish a hut in 15 ticks', () => {
    const sim = makeSim();
    const a = adult(sim, 'Ash', 0);
    const b = adult(sim, 'Cedar', 1);
    for (const h of [a, b]) {
      h.knowledge.push('SHELTER', 'HUT');
      giveHutMaterials(h);
      expect(startAction(sim.state, h, 'BUILD', null)).toBe(true);
    }
    work(sim, [a, b], 14);
    expect(sim.state.structures).toHaveLength(1);
    expect(sim.state.structures[0]!.progress).toBeCloseTo((28 * 100) / 30, 6);
    expect(sim.state.structures[0]!.builtTick).toBeNull();
    work(sim, [a, b], 1);
    const s = sim.state.structures[0]!;
    expect(s.progress).toBe(100);
    expect(s.builtTick).toBe(15);
    // the other builder's stint ends on their next tick, without starting a second shelter
    work(sim, [a, b], 1);
    expect(a.action, 'both builders stop when the hut is up').toBeNull();
    expect(b.action).toBeNull();
    expect(sim.state.structures).toHaveLength(1);
    // the materials were paid once, by whichever builder began the work
    expect(countItem(a, 'wood') + countItem(b, 'wood')).toBe(15);
    expect(countItem(a, 'reeds') + countItem(b, 'reeds')).toBe(10);
    expect(countItem(a, 'clay') + countItem(b, 'clay')).toBe(6);
  });
});
