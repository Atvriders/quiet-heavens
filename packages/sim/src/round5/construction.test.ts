import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { countItem } from '../humans/items.js';
import { completeAction, nearestPassable, startAction, tickAction } from '../humans/actions.js';
import {
  STRUCTURE_DEFS,
  STRUCTURES,
  createStructure,
  siteMissing,
  siteRequired,
  structureDecayDaily,
  structureView,
  type StructureKind,
} from '../build/basic.js';
import {
  abandonStaleSites,
  activeSiteFor,
  depositToSite,
  desiredConstruction,
  ensureDesiredSite,
  openSiteLocation,
  planSite,
} from '../build/sites.js';
import { craftBonusFor, craftTicksFor, structureAuraDaily, teachingBonus } from '../build/effects.js';
import { harvestField } from '../farm/crops.js';
import { biomeNameOf } from '../humans/path.js';

const NAMES = ['Ash', 'Briar', 'Cedar', 'Dune', 'Elm', 'Fern'];

function makeSim(seed = 41): Sim {
  return Sim.create({ worldId: `w_r5build_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'build' } as never });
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

function give(h: Human, item: string, qty: number): void {
  const found = h.inventory.find((i) => i.item === item);
  if (found) found.qty += qty;
  else h.inventory.push({ item, qty, acquiredTick: 0 } as Human['inventory'][number]);
}

function workAt(sim: Sim, h: Human, ticks: number): void {
  for (let i = 0; i < ticks && h.action; i++) {
    sim.state.tick += 1;
    tickAction(sim.state, h, () => false);
  }
}

describe('R5.2 construction economy', () => {
  it('plans a hut site, hauls partial materials, resumes, and finishes', () => {
    const sim = makeSim();
    const h = spawn(sim, NAMES[0]!);
    h.knowledge = ['SHELTER', 'HUT'];
    const site = planSite(sim.state, h, 'hut');
    expect(site).not.toBeNull();
    expect(siteRequired(site!)).toEqual(STRUCTURE_DEFS.hut.needs);
    expect(siteMissing(site!)).toEqual(STRUCTURE_DEFS.hut.needs);
    h.x = site!.x;
    h.y = site!.y;
    give(h, 'wood', 6);
    expect(startAction(sim.state, h, 'BUILD', { kind: 'structure', id: site!.id })).toBe(true);
    workAt(sim, h, 1);
    expect(site!.progress).toBe(0);
    expect(site!.delivered).toEqual([{ item: 'wood', qty: 6 }]);
    expect(countItem(h, 'wood')).toBe(0);
    expect(siteMissing(site!)).toEqual([{ item: 'wood', qty: 9 }, { item: 'reeds', qty: 10 }, { item: 'clay', qty: 6 }]);

    // Second trip completes the stores, then work begins.
    give(h, 'wood', 9);
    give(h, 'reeds', 10);
    give(h, 'clay', 6);
    expect(startAction(sim.state, h, 'BUILD', { kind: 'structure', id: site!.id })).toBe(true);
    workAt(sim, h, 1);
    expect(siteMissing(site!)).toEqual([]);
    expect(site!.progress).toBeCloseTo(100 / 30, 6);
    expect(countItem(h, 'wood')).toBe(0);
    expect(countItem(h, 'reeds')).toBe(0);
    expect(countItem(h, 'clay')).toBe(0);
    // Resume: the next BUILD stint carries on from the stored builder-ticks.
    h.action = null;
    expect(startAction(sim.state, h, 'BUILD', { kind: 'structure', id: site!.id })).toBe(true);
    workAt(sim, h, 29);
    expect(site!.builtTick).not.toBeNull();
    expect(site!.progress).toBe(100);
    expect(site!.delivered).toEqual(STRUCTURE_DEFS.hut.needs);
  });

  it('lets two builders cooperate on one site and only consumes materials once', () => {
    const sim = makeSim(42);
    const [mx, my] = sim.state.map!.meadow;
    const a = spawn(sim, NAMES[0]!, 0);
    const b = spawn(sim, NAMES[1]!, 1);
    a.x = mx;
    a.y = my;
    b.x = mx;
    b.y = my;
    const site = planSite(sim.state, a, 'hut', { x: mx, y: my });
    expect(site).not.toBeNull();
    give(a, 'wood', 15);
    give(b, 'reeds', 10);
    give(b, 'clay', 6);
    expect(startAction(sim.state, a, 'BUILD', { kind: 'structure', id: site!.id })).toBe(true);
    workAt(sim, a, 1);
    expect(siteMissing(site!)).toEqual([{ item: 'reeds', qty: 10 }, { item: 'clay', qty: 6 }]);
    expect(site!.progress).toBe(0);
    expect(startAction(sim.state, b, 'BUILD', { kind: 'structure', id: site!.id })).toBe(true);
    workAt(sim, b, 1);
    expect(siteMissing(site!)).toEqual([]);
    expect(site!.progress).toBeCloseTo(100 / 30, 6);
    // Both builders now work: 2 builder-ticks per tick.
    for (let i = 0; i < 20 && site!.builtTick === null; i++) {
      for (const h of [a, b]) {
        if (!h.action) startAction(sim.state, h, 'BUILD', { kind: 'structure', id: site!.id });
        sim.state.tick += 1;
        tickAction(sim.state, h, () => false);
      }
    }
    expect(site!.builtTick).not.toBeNull();
    expect(site!.progress).toBe(100);
    expect(countItem(a, 'wood') + countItem(b, 'wood')).toBe(0);
    expect(countItem(a, 'reeds') + countItem(b, 'reeds')).toBe(0);
    expect(countItem(a, 'clay') + countItem(b, 'clay')).toBe(0);
  });

  it('makes all 23 structure kinds constructible with site accounting', () => {
    expect(STRUCTURES).toHaveLength(23);
    const done = new Set<string>();
    for (const kind of STRUCTURES) {
      const sim = makeSim(100 + STRUCTURES.indexOf(kind));
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['FIRE', 'SHELTER', 'HUT', 'POTTERY', 'MASONRY', 'CARVING', 'RAFT', 'TOMBS', 'FARMING', 'WRITING', 'WEAVING', 'DOMESTICATION'];
      if (kind === 'fire_pit') {
        give(h, 'wood', 2);
        give(h, 'stone', 3);
        expect(startAction(sim.state, h, 'MAKE_FIRE', null)).toBe(true);
        workAt(sim, h, 20);
        expect(sim.state.structures.some((s) => s.kind === 'fire_pit' && s.builtTick !== null)).toBe(true);
        done.add(kind);
        continue;
      }
      if (kind === 'grave') {
        const body = spawn(sim, NAMES[1]!, 1);
        body.alive = false;
        body.deathTick = sim.state.tick;
        body.deathCause = 'illness';
        body.x = h.x;
        body.y = h.y;
        completeAction(sim.state, h, 'BURY', null);
        expect(sim.state.structures.some((s) => s.kind === 'grave' && s.builtTick !== null)).toBe(true);
        done.add(kind);
        continue;
      }
      const loc = openSiteLocation(sim.state, h.homeX, h.homeY, 6, { avoidMountain: kind === 'field' });
      expect(loc, kind).not.toBeNull();
      const site = planSite(sim.state, h, kind, { x: loc![0], y: loc![1] });
      expect(site, kind).not.toBeNull();
      // Deliver all materials directly (the hauling path is tested separately).
      site!.delivered = siteRequired(site!).map((m) => ({ item: m.item, qty: m.qty }));
      h.x = site!.x;
      h.y = site!.y;
      for (let i = 0; i < STRUCTURE_DEFS[kind].work + 10 && site!.builtTick === null; i++) {
        if (!h.action) expect(startAction(sim.state, h, 'BUILD', { kind: 'structure', id: site!.id }), kind).toBe(true);
        sim.state.tick += 1;
        tickAction(sim.state, h, () => false);
      }
      expect(site!.builtTick, kind).not.toBeNull();
      expect(site!.progress, kind).toBe(100);
      const view = structureView(site!);
      expect(view.stage, kind).toBe('built');
      expect(view.missing, kind).toEqual([]);
      expect(view.required, kind).toEqual(STRUCTURE_DEFS[kind].needs);
      done.add(kind);
    }
    expect(done.size).toBe(23);
  });

  it('plans structures from settlement needs and places them sensibly', () => {
    // FARMING -> field
    {
      const sim = makeSim(201);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['FARMING'];
      expect(desiredConstruction(sim.state, h)).toBe('field');
      const site = ensureDesiredSite(sim.state, h);
      expect(site?.kind).toBe('field');
      expect(site?.required).toEqual([]);
    }
    // STONE_TOOLS -> workbench
    {
      const sim = makeSim(202);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['STONE_TOOLS'];
      expect(desiredConstruction(sim.state, h)).toBe('workbench');
    }
    // A granary needs both food production and pottery.
    {
      const sim = makeSim(203);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['POTTERY'];
      expect(desiredConstruction(sim.state, h)).not.toBe('granary');
      expect(planSite(sim.state,h,'granary')).toBeNull();
      h.knowledge.push('FARMING');
      const field=createStructure(sim.state,'field',h.x+1,h.y,h.id);
      field.progress=100;
      field.builtTick=sim.state.tick;
      expect(desiredConstruction(sim.state,h)).toBe('granary');
      expect(planSite(sim.state,h,'granary')).not.toBeNull();
    }
    // DOMESTICATION + goats -> pen
    {
      const sim = makeSim(204);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['DOMESTICATION'];
      sim.state.herds.push({ id: 700, kind: 'goat', x: h.homeX + 8, y: h.homeY + 3, size: 3, state: 'graze', lastKillTick: null, lastDrinkTick: null });
      expect(desiredConstruction(sim.state, h)).toBe('pen');
    }
    // HUT after a built lean_to
    {
      const sim = makeSim(205);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['SHELTER', 'HUT'];
      const lean = createStructure(sim.state, 'lean_to', h.homeX + 1, h.homeY, h.id);
      lean.progress = 100;
      lean.builtTick = sim.state.tick;
      expect(desiredConstruction(sim.state, h)).toBe('hut');
    }
    // CARVING with a deity -> shrine
    {
      const sim = makeSim(206);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['CARVING'];
      sim.state.deities.push({ id: 1, name: 'Stone', gloss: 'old stone', domain: 'earth', peopleId: h.peopleId, bornTick: 0, origin: { kind: 'idol', artifactId: 1 }, store: [] } as never);
      expect(desiredConstruction(sim.state, h)).toBe('shrine');
    }
    // WRITING with a story -> tablet
    {
      const sim = makeSim(207);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['WRITING'];
      sim.state.stories.push({ id: 1, originKind: 'event', originalText: 'Words', originTick: 0, importance: 8, versions: [] } as never);
      expect(desiredConstruction(sim.state, h)).toBe('tablet');
    }
    // RAFT -> raft site on water near home
    {
      const sim = makeSim(209);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['RAFT'];
      expect(desiredConstruction(sim.state, h)).toBe('raft');
      const site = ensureDesiredSite(sim.state, h);
      expect(site?.kind).toBe('raft');
      const map = sim.state.map!;
      const biome = biomeNameOf(map.biome[site!.y * map.size + site!.x]!);
      expect(['river', 'lake', 'shallows', 'ford', 'marsh']).toContain(biome);
    }
    // Revealed water -> well at the revealed tile
    {
      const sim = makeSim(208);
      const h = spawn(sim, NAMES[0]!);
      const wx = h.homeX + 2;
      const wy = h.homeY + 2;
      sim.state.facts.push({ id: 1, kind: 'water', object: { kind: 'tile', x: wx, y: wy }, revealed: true, knownBy: [] } as never);
      expect(desiredConstruction(sim.state, h)).toBe('well');
      const site = ensureDesiredSite(sim.state, h);
      expect(site?.kind).toBe('well');
      expect(site?.x).toBe(wx);
      expect(site?.y).toBe(wy);
    }
  });

  it('resumes/repairs finished buildings, replaces collapsed ones, and abandons stale sites', () => {
    const sim = makeSim(301);
    const h = spawn(sim, NAMES[0]!);
    h.knowledge = ['STONE_TOOLS'];
    const site = ensureDesiredSite(sim.state, h)!;
    site.data.plannedTick = sim.state.tick - 200 * TICKS_PER_DAY;
    expect(abandonStaleSites(sim.state)).toBe(1);
    expect(sim.state.structures.some((s) => s.id === site.id)).toBe(false);

    // Collapse a built workbench and let the settlement plan its replacement.
    const wb = planSite(sim.state, h, 'workbench')!;
    wb.delivered = siteRequired(wb).map((m) => ({ item: m.item, qty: m.qty }));
    wb.progress = 100;
    wb.builtTick = sim.state.tick;
    wb.condition = 0;
    structureDecayDaily(sim.state);
    expect(sim.state.structures.some((s) => s.id === wb.id)).toBe(false);
    expect(desiredConstruction(sim.state, h)).toBe('workbench');

    // Repair restores 10% per tick.
    const hut = createStructure(sim.state, 'hut', h.x, h.y, h.id);
    hut.progress = 100;
    hut.builtTick = sim.state.tick;
    hut.condition = 40;
    expect(startAction(sim.state, h, 'REPAIR', { kind: 'structure', id: hut.id })).toBe(true);
    sim.state.tick += 1;
    tickAction(sim.state, h, () => false);
    expect(hut.condition).toBe(50);
  });

  it('gives workbenches, looms, kilns, canals, docks, stockades and monuments real effects', () => {
    const sim = makeSim(401);
    const h = spawn(sim, NAMES[0]!);
    const add = (kind: StructureKind, dx = 0, dy = 0) => {
      const s = createStructure(sim.state, kind, h.x + dx, h.y + dy, h.id);
      s.progress = 100;
      s.builtTick = sim.state.tick;
      s.condition = 100;
      return s;
    };
    expect(craftTicksFor(sim.state, h, 'pot', 12)).toBe(12);
    add('workbench', 1, 0);
    expect(craftTicksFor(sim.state, h, 'pot', 12)).toBe(8);
    add('kiln', 2, 0);
    expect(craftTicksFor(sim.state, h, 'pot', 12)).toBe(4);
    expect(craftBonusFor(sim.state, h, 'pot')).toBe(1);
    add('loom', 0, 1);
    expect(craftTicksFor(sim.state, h, 'cloak', 12)).toBe(4);
    expect(craftTicksFor(sim.state, h, 'cloak', 12)).toBeLessThan(12);

    // Canal increases harvest yield.
    const field = createStructure(sim.state, 'field', h.x + 10, h.y + 10, h.id);
    field.progress = 100;
    field.builtTick = sim.state.tick;
    field.data.plantedDay = 1;
    field.data.ripe = 1;
    h.x = field.x;
    h.y = field.y;
    const before = harvestField(sim.state, h, field);
    expect(before).toBeGreaterThan(0);
    field.data.plantedDay = 1;
    field.data.ripe = 1;
    add('canal', 1, 0);
    const after = harvestField(sim.state, h, field);
    expect(after).toBe(Math.round(before * 1.3));

    // Dock increases fish catch.
    const fish = sim.state.nodes.find((n) => n.kind === 'fish')!;
    const bank = nearestPassable(sim.state, [fish.x, fish.y], 1);
    expect(bank).not.toBeNull();
    const h2 = spawn(sim, NAMES[1]!, 1);
    h2.knowledge = ['FISHING'];
    h2.x = bank![0];
    h2.y = bank![1];
    const dock = createStructure(sim.state, 'dock', h2.x, h2.y, h2.id);
    dock.progress = 100;
    dock.builtTick = sim.state.tick;
    dock.condition = 100;
    sim.state.rng.humans![0] = 3; // A successful cast at any skill level.
    expect(startAction(sim.state, h2, 'FISH', { kind: 'node', id: fish.id })).toBe(true);
    workAt(sim, h2, 24);
    expect(countItem(h2, 'fish')).toBe(4);

    // Stockade aura and monument teaching bonus.
    h.needs.safety = 40;
    add('stockade', -4, 0);
    add('shrine', -5, 0);
    h.belief.faith = 10;
    structureAuraDaily(sim.state);
    expect(h.needs.safety).toBeGreaterThan(40);
    expect(h.belief.faith).toBeGreaterThan(10);
    const h3 = spawn(sim, NAMES[2]!, 2);
    h3.x = h.x - 4;
    h3.y = h.y;
    add('stele', -6, 0);
    expect(teachingBonus(sim.state, h3)).toBeGreaterThan(0);
  });

  it('uses activeSiteFor and depositToSite helpers consistently', () => {
    const sim = makeSim(501);
    const h = spawn(sim, NAMES[0]!);
    const site = planSite(sim.state, h, 'workbench')!;
    h.x = site.x;
    h.y = site.y;
    expect(activeSiteFor(sim.state, h)?.id).toBe(site.id);
    give(h, 'wood', 3);
    give(h, 'stone', 3);
    expect(depositToSite(sim.state, site, h)).toBe(6);
    expect(countItem(h, 'wood')).toBe(0);
    expect(countItem(h, 'stone')).toBe(0);
    expect(siteMissing(site)).toEqual([{ item: 'wood', qty: 3 }]);
    expect(site.required).toEqual(STRUCTURE_DEFS.workbench.needs);
  });
});
