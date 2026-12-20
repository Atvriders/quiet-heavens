import { BIOMES, DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { startAction, tickAction } from '../humans/actions.js';
import { countItem } from '../humans/items.js';
import type { Human } from '../humans/model.js';
import {
  SHIP_CAPACITY,
  STRUCTURE_DEFS,
  artifactDecayDaily,
  createStructure,
  shipsDaily,
  structureDecayDaily,
  structureView,
} from '../index.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p127struct', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function builder(sim: Sim, name: string, dx = 0): Human {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx + dx, y: my, surprise: true, ageYears: 25 }).humanId;
  const h = sim.state.humans.find((x) => x.id === id)!;
  h.knowledge.push('CARVING', 'RAFT');
  h.inventory.push({ item: 'wood', qty: 80, acquiredTick: 0 });
  h.inventory.push({ item: 'reeds', qty: 20, acquiredTick: 0 });
  return h;
}

describe('P12.7 structures', () => {
  it('ship and tablet costs, work and decay', () => {
    const shipDef = STRUCTURE_DEFS.ship;
    expect(shipDef).toBeDefined();
    expect(shipDef.work).toBe(240);
    expect(shipDef.needs).toEqual([
      { item: 'wood', qty: 80 },
      { item: 'reeds', qty: 20 },
    ]);
    expect(shipDef.decayPerDay).toBeCloseTo(0.05, 6);
    expect(shipDef.requires).toEqual(expect.arrayContaining(['CARVING', 'RAFT']));

    const tabletDef = STRUCTURE_DEFS.tablet;
    expect(tabletDef.work).toBe(6);
    expect(tabletDef.needs).toEqual([{ item: 'clay', qty: 2 }]);
    expect(tabletDef.decayPerDay).toBeCloseTo(0.02, 6);

    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const a = builder(sim, 'Ash', 0);
    const b = builder(sim, 'Cedar', 0);
    const ship = createStructure(sim.state, 'ship', mx, my, a.id);
    const idle = () => false;
    for (let t = 0; t < 300 && ship.builtTick === null; t++) {
      for (const h of [a, b]) {
        if (!h.action) expect(startAction(sim.state, h, 'BUILD', null)).toBe(true);
      }
      sim.state.tick += 1;
      for (const h of [a, b]) if (h.action) tickAction(sim.state, h, idle);
    }
    expect(ship.builtTick).not.toBeNull();
    expect(ship.progress).toBe(100);
    // The first builder at progress 0 pays the materials once; the second
    // builder's stores are untouched.
    expect(countItem(a, 'wood')).toBe(0);
    expect(countItem(a, 'reeds')).toBe(0);
    expect(countItem(b, 'wood')).toBe(80);
    expect(countItem(b, 'reeds')).toBe(20);

    const shipBefore = ship.condition;
    structureDecayDaily(sim.state);
    expect(ship.condition).toBeCloseTo(shipBefore - 0.05, 6);

    // The tablet structure definition is the 6-tick clay tablet; its portable
    // artifact decays at 0.02% a day.
    const tabletStructure = createStructure(sim.state, 'tablet', mx + 1, my, a.id);
    tabletStructure.progress = 100;
    tabletStructure.builtTick = sim.state.tick;
    structureDecayDaily(sim.state);
    expect(tabletStructure.condition).toBeCloseTo(99.98, 6);

    expect(SHIP_CAPACITY).toBe(30);
    sim.state.artifacts.push({
      id: ++sim.state.counters.artifact!,
      kind: 'tablet',
      makerId: a.id,
      x: mx,
      y: my,
      createdTick: sim.state.tick,
      deityId: null,
      text: 'The old words.',
      condition: 100,
    });
    const tabletArtifact = sim.state.artifacts.at(-1)!;
    artifactDecayDaily(sim.state);
    expect(tabletArtifact.condition ?? 100).toBeCloseTo(99.98, 6);
  });

  it('a ship floats when water reaches its tile', () => {
    const sim = makeSim();
    const [mx, my] = sim.state.map!.meadow;
    const ship = createStructure(sim.state, 'ship', mx, my, 1);
    ship.progress = 100;
    ship.builtTick = sim.state.tick;
    expect(ship.data.floating ?? 0).toBe(0);

    shipsDaily(sim.state);
    expect(ship.data.floating ?? 0).toBe(0);

    // The flood comes in a later round; force water onto the ship's tile now.
    const size = sim.state.map!.size;
    sim.state.map!.biome[my * size + mx] = BIOMES.indexOf('river');
    shipsDaily(sim.state);
    expect(ship.data.floating).toBe(1);
    expect(ship.data.capacity).toBe(SHIP_CAPACITY);
    expect(structureView(ship).floating).toBe(true);
  });
});
