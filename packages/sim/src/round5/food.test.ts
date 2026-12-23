import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { addItemForce, bestFood, countItem } from '../humans/items.js';
import { completeAction, nearestPassable, startAction, tickAction } from '../humans/actions.js';
import { createStructure, structureView } from '../build/basic.js';
import { addToStorage, depositSurplusDaily, foodEconomyDaily, removeFromStorage, shareFoodDaily, spoilStoredDaily, storedQty, takeSeed } from '../farm/economy.js';
import { harvestField } from '../farm/crops.js';
import { decide } from '../humans/utility.js';

function makeSim(seed = 61): Sim {
  return Sim.create({ worldId: `w_r5food_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'food' } as never });
}

function spawn(sim: Sim, name: string, index = 0): Human {
  const [mx, my] = sim.state.map!.meadow;
  for (let r = 0; r < 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        try {
          const id = sim.createHuman({ name, sex: index % 2 ? 'M' : 'F', x: mx + dx, y: my + dy, ageYears: 25 }).humanId;
          return sim.state.humans.find((h) => h.id === id)!;
        } catch {
          // next tile
        }
      }
    }
  }
  throw new Error('no room');
}

function built(sim: Sim, kind: Parameters<typeof createStructure>[1], x: number, y: number, builder: Human) {
  const s = createStructure(sim.state, kind, x, y, builder.id);
  s.progress = 100;
  s.builtTick = sim.state.tick;
  s.condition = 100;
  return s;
}

function give(h: Human, item: string, qty: number): void {
  const slot = h.inventory.find((i) => i.item === item);
  if (slot) slot.qty += qty;
  else h.inventory.push({ item, qty, acquiredTick: 0 } as Human['inventory'][number]);
}

function work(sim: Sim, h: Human, ticks: number): void {
  for (let i = 0; i < ticks && h.action; i++) {
    sim.state.tick += 1;
    tickAction(sim.state, h, () => false);
  }
}

describe('R5.3 farming, food and economy', () => {
  it('plants from a granary seed reserve when the basket is empty', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash');
    h.knowledge = ['FARMING'];
    const field = built(sim, 'field', h.x + 1, h.y, h);
    field.data.ripe = 0;
    const granary = built(sim, 'granary', h.x, h.y + 1, h);
    addToStorage(sim.state, granary, 'grain', 5);
    h.x = field.x;
    h.y = field.y;
    expect(startAction(sim.state, h, 'PLANT', { kind: 'structure', id: field.id })).toBe(true);
    work(sim, h, 26);
    expect(typeof field.data.plantedDay).toBe('number');
    expect(storedQty(granary, 'grain')).toBe(4);
    expect(countItem(h, 'grain')).toBe(0);
  });

  it('deposits surplus in a granary and shares food with vulnerable household members', () => {
    const sim = makeSim(62);
    const parent = spawn(sim, 'Briar', 0);
    const child = spawn(sim, 'Cedar', 1);
    parent.householdId = 1;
    child.householdId = 1;
    child.birthTick = sim.state.tick - 2 * TICKS_PER_YEAR;
    child.needs.satiety = 25;
    parent.x = child.x;
    parent.y = child.y;
    give(parent, 'berries', 10);
    give(parent, 'grain', 20);
    const granary = built(sim, 'granary', parent.x + 1, parent.y, parent);
    expect(shareFoodDaily(sim.state)).toBeGreaterThan(0);
    expect(bestFood(child)).not.toBeNull();
    const stored = depositSurplusDaily(sim.state);
    expect(stored).toBeGreaterThan(0);
    expect((granary.storage ?? []).reduce((n, s) => n + s.qty, 0)).toBeGreaterThan(0);
    expect(structureView(granary).storage?.length ?? 0).toBeGreaterThan(0);
  });

  it('eats from a named communal store when carrying no food', () => {
    const sim = makeSim(63);
    const h = spawn(sim, 'Dune');
    const granary = built(sim, 'granary', h.x + 1, h.y, h);
    addToStorage(sim.state, granary, 'cooked_meat', 2);
    h.needs.satiety = 20;
    expect(bestFood(h)).toBeNull();
    expect(startAction(sim.state, h, 'EAT', { kind: 'structure', id: granary.id })).toBe(true);
    work(sim, h, 4);
    expect(h.needs.satiety).toBeGreaterThanOrEqual(55);
    expect(storedQty(granary, 'cooked_meat')).toBe(1);
  });

  it('prefers a store when hungry and lets farmers withdraw seeds', () => {
    const sim = makeSim(64);
    const h = spawn(sim, 'Elm');
    h.traits = { ...h.traits, curiosity: 0, sociability: 0, diligence: 0, courage: 0, pride: 0 };
    const granary = built(sim, 'granary', h.x + 1, h.y, h);
    addToStorage(sim.state, granary, 'cooked_meat', 2);
    addToStorage(sim.state, granary, 'grain', 2);
    h.needs.satiety = 15;
    expect(decide(sim.state, h)).toBe(true);
    expect(h.action?.kind).toBe('EAT');
    h.action = null;
    h.knowledge = ['FARMING'];
    h.x = granary.x;
    h.y = granary.y;
    expect(takeSeed(sim.state, h)).toBe(true);
    expect(storedQty(granary, 'grain')).toBe(1);
  });

  it('keeps stored meat roughly twice as long as carried meat and spoils stored stacks', () => {
    const sim = makeSim(65);
    const h = spawn(sim, 'Fern');
    const granary = built(sim, 'granary', h.x + 1, h.y, h);
    addToStorage(sim.state, granary, 'meat', 2);
    sim.state.tick = 6 * 144;
    expect(spoilStoredDaily(sim.state)).toBe(0); // six days in a granary is still good
    sim.state.tick = 7 * 144;
    expect(spoilStoredDaily(sim.state)).toBe(2);
    expect(storedQty(granary, 'meat')).toBe(0);
    addToStorage(sim.state, granary, 'grain', 3);
    expect(removeFromStorage(granary, 'grain', 1)).toBe(true);
    expect(storedQty(granary, 'grain')).toBe(2);
  });

  it('cooks raw catches at a lit fire and improves field yield by tending', () => {
    const sim = makeSim(66);
    const h = spawn(sim, 'Glen');
    h.knowledge = ['COOKING'];
    give(h, 'fish', 1);
    const pit = built(sim, 'fire_pit', h.x + 1, h.y, h);
    pit.litUntilTick = sim.state.tick + 100;
    expect(startAction(sim.state, h, 'COOK', { kind: 'structure', id: pit.id })).toBe(true);
    work(sim, h, 14);
    expect(countItem(h, 'cooked_fish')).toBe(1);
    expect(countItem(h, 'fish')).toBe(0);

    const field = built(sim, 'field', h.x + 2, h.y, h);
    field.data.plantedDay = 1;
    field.data.ripe = 1;
    field.data.tended = 5;
    const qty = harvestField(sim.state, h, field);
    expect(qty).toBe(25); // 20 normal × 1.25 tending
  });

  it('gets fish from fishing and milk/eggs from a herded pen once a day', () => {
    const sim = makeSim(67);
    const fisher = spawn(sim, 'Heath', 0);
    fisher.knowledge = ['FISHING'];
    const fish = sim.state.nodes.find((n) => n.kind === 'fish')!;
    const bank = nearestPassable(sim.state, [fish.x, fish.y], 1);
    expect(bank).not.toBeNull();
    fisher.x = bank![0];
    fisher.y = bank![1];
    sim.state.rng.humans![0] = 3; // A successful cast at any skill level.
    expect(startAction(sim.state, fisher, 'FISH', { kind: 'node', id: fish.id })).toBe(true);
    work(sim, fisher, 22);
    expect(countItem(fisher, 'fish')).toBeGreaterThan(0);

    const herder = spawn(sim, 'Ivy', 1);
    herder.knowledge = ['DOMESTICATION'];
    const pen = built(sim, 'pen', herder.x, herder.y, herder);
    sim.state.herds.push({ id: 900, kind: 'goat', x: pen.x + 2, y: pen.y, size: 3, state: 'graze', lastKillTick: null, lastDrinkTick: null });
    expect(startAction(sim.state, herder, 'HERD', { kind: 'structure', id: pen.id })).toBe(true);
    work(sim, herder, 26);
    expect(countItem(herder, 'milk') + countItem(herder, 'eggs')).toBeGreaterThan(0);
    const before = countItem(herder, 'milk') + countItem(herder, 'eggs');
    completeAction(sim.state, herder, 'HERD', { kind: 'structure', id: pen.id });
    expect(countItem(herder, 'milk') + countItem(herder, 'eggs')).toBe(before);
  });

  it('runs the daily food economy without losing stored reserves', () => {
    const sim = makeSim(68);
    const h = spawn(sim, 'Juniper');
    h.needs.satiety = 80;
    give(h, 'berries', 12);
    const granary = built(sim, 'granary', h.x, h.y, h);
    foodEconomyDaily(sim.state);
    const total = (granary.storage ?? []).reduce((n, s) => n + s.qty, 0);
    expect(total).toBeGreaterThan(0);
    expect(storedQty(granary, 'berries')).toBeLessThanOrEqual(12);
    expect(addItemForce).toBeDefined();
  });
});
