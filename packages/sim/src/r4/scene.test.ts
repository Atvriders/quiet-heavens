// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-VIEW-R4: what a picture of the world needs beyond the lists the page already gets. Reading it never changes the world.
import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim, startAction } from '../index.js';
import { stateHash } from '../testing.js';

function world(): Sim {
  const sim = Sim.create({ worldId: 'w_r4scene', config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S' } });
  const [x, y] = sim.state.map!.meadow;
  for (const [i, name] of ['Ash', 'Birch', 'Cedar'].entries()) sim.createHuman({ name, sex: i % 2 ? 'M' : 'F', x, y, surprise: true, ageYears: 25 });
  return sim;
}

describe('C-VIEW-R4: the scene', () => {
  it('says how each person is, whose child they are, what they carry, where they are going and what they do it to', () => {
    const sim = world();
    const [ash, birch, cedar] = sim.state.humans as [(typeof sim.state.humans)[number], (typeof sim.state.humans)[number], (typeof sim.state.humans)[number]];
    const { x, y } = ash;
    const doing = (kind: string, target: unknown) => ({ kind, target, startedTick: 0, durationTicks: 6 });
    Object.assign(ash, { mood: 43.7, partnerId: birch.id, householdId: 4, action: doing('GATHER_WOOD', { kind: 'node', id: 12 }), path: [[x + 1, y], [x + 2, y]], inventory: [{ item: 'stone', qty: 1 }, { item: 'wood', qty: 3 }, { item: 'berries', qty: 3 }], pregnantUntilTick: sim.tick + 900 });
    Object.assign(birch, { mood: 96, status: 'servant', illUntilTick: sim.tick + 10, inventory: [], path: null, action: doing('INSPECT', { kind: 'landmark', id: 'old_road' }) });
    Object.assign(cedar, { parents: [ash.id, birch.id], carerId: ash.id, action: null, path: [[x + 5, y]] });
    const { people } = sim.views.scene();
    expect(people[0]).toEqual({ id: ash.id, mood: 40, parents: [null, null], partnerId: birch.id, householdId: 4, carerId: null, target: [x + 2, y], aim: { kind: 'node', id: 12 }, holding: 'wood', ill: false, pregnant: true, servant: false });
    expect(people[1]).toMatchObject({ id: birch.id, mood: 100, target: null, aim: { kind: 'landmark', id: 'old_road' }, holding: null, ill: true, pregnant: false, servant: true });
    expect(people[2]).toMatchObject({ id: cedar.id, parents: [ash.id, birch.id], carerId: ash.id, target: null, aim: null });
    ash.action = doing('WANDER', { kind: 'tile', x, y }) as typeof ash.action;
    expect(sim.views.scene().people[0]!.aim).toBeNull();
    cedar.alive = false;
    expect(sim.views.scene().people.map((p) => p.id)).toEqual([ash.id, birch.id]);
  });

  it('somebody has a target while they walk, and none once they are there', () => {
    const sim = world();
    const ash = sim.state.humans[0]!;
    const away = (n: { x: number; y: number }) => Math.max(Math.abs(n.x - ash.x), Math.abs(n.y - ash.y));
    const tree = sim.state.nodes.filter((n) => n.kind === 'timber' && n.qty > 0 && away(n) >= 5).sort((a, b) => away(a) - away(b))[0]!;
    expect(startAction(sim.state, ash, 'GATHER_WOOD', { kind: 'node', id: tree.id })).toBe(true);
    let seen = '';
    for (let i = 0; i < 80 && ash.action?.kind === 'GATHER_WOOD'; i++) {
      sim.step(1);
      if (ash.action?.kind === 'GATHER_WOOD') seen += sim.views.scene().people[0]!.target ? 'walks ' : 'works ';
    }
    expect(seen).toMatch(/^(walks ){4,}(works ){10,12}$/);
  });

  it('shows every plant and stone with how much is left, every herd with its size, and land on fire', () => {
    const sim = world();
    const { state } = sim;
    const [a, b, c] = state.nodes as [(typeof state.nodes)[number], (typeof state.nodes)[number], (typeof state.nodes)[number]];
    a.qty = 0;
    b.qty = b.max * 0.3;
    c.qty = c.max;
    state.fires = [{ x: 3, y: 5, startTick: 0, endTick: 40 }];
    const scene = sim.views.scene();
    expect(scene.nodes).toHaveLength(state.nodes.length);
    expect(scene.nodes[0]).toEqual({ id: a.id, kind: a.kind, x: a.x, y: a.y, fill: 0 });
    expect(scene.nodes.slice(1, 3).map((n) => n.fill)).toEqual([1, 2]);
    expect(scene.herds).toEqual(state.herds.map((h) => ({ id: h.id, size: h.size })));
    expect(scene.wildfires).toEqual([{ x: 3, y: 5 }]);
  });

  it('says whose each building is, if a fire burns in it, and where the holy things stand', () => {
    const sim = world();
    const { state } = sim;
    const [ash] = state.humans as [(typeof state.humans)[number]];
    const base = { x: ash.x, y: ash.y, progress: 100, condition: 90, builtTick: 0, builderId: null, ownerId: null, litUntilTick: null, data: {} };
    state.structures.push(
      { ...base, id: 901, kind: 'fire_pit', builderId: ash.id, litUntilTick: sim.tick + 5 },
      { ...base, id: 902, kind: 'hut', ownerId: ash.id, litUntilTick: sim.tick, builtTick: null },
      { ...base, id: 903, kind: 'well', x: ash.x + 2 },
      { ...base, id: 904, kind: 'grave', x: ash.x + 30 },
    );
    state.settlements = [{ id: 1, peopleId: ash.peopleId, name: 'Home', x: ash.x, y: ash.y } as (typeof state.settlements)[number]];
    state.artifacts.push({ id: 7, kind: 'idol', makerId: ash.id, x: ash.x, y: ash.y, createdTick: 0, deityId: 2 }, { id: 8, kind: 'tablet', makerId: ash.id, x: ash.x, y: ash.y, createdTick: 0, deityId: null, condition: 61.4 });
    const { structures, artifacts, peoples } = sim.views.scene();
    expect(structures).toEqual([
      { id: 901, peopleId: ash.peopleId, lit: true, builtTick: 0, crop: null },
      { id: 902, peopleId: ash.peopleId, lit: false, builtTick: null, crop: null },
      { id: 903, peopleId: ash.peopleId, lit: false, builtTick: 0, crop: null },
      { id: 904, peopleId: null, lit: false, builtTick: 0, crop: null },
    ]);
    expect(artifacts).toEqual([{ id: 7, kind: 'idol', x: ash.x, y: ash.y, deityId: 2, condition: 100 }, { id: 8, kind: 'tablet', x: ash.x, y: ash.y, deityId: null, condition: 61 }]);
    expect(peoples).toEqual(state.people.map((p) => ({ id: p.id, name: p.name, hue: p.hue })));
  });

  it('says how far the crop on a field has grown', () => {
    const sim = world();
    const { state } = sim;
    const day = 50;
    state.tick = day * 144;
    const field = (id: number, data: Record<string, number>) => ({ id, kind: 'field' as const, x: 9, y: 9, progress: 100, condition: 100, builtTick: 0, builderId: null, ownerId: null, litUntilTick: null, data });
    state.structures.push(field(1, {}), field(2, { plantedDay: day, ripe: 0 }), field(3, { plantedDay: day - 20, ripe: 0 }), field(4, { plantedDay: day - 39, ripe: 0 }), field(5, { plantedDay: day - 41, ripe: 1 }));
    expect(sim.views.scene().structures.map((s) => s.crop)).toEqual([null, 0, 50, 90, 100]);
  });

  it('looking changes nothing', () => {
    const sim = world();
    sim.step(300);
    const before = stateHash(sim);
    sim.views.scene();
    expect(stateHash(sim)).toBe(before);
  });
});
