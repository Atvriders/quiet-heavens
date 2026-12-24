import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, type Discovery } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { countItem } from '../humans/items.js';
import { canStart, completeAction, hasDiscovery, nearestPassable, startAction, tickAction } from '../humans/actions.js';
import { createStructure, STRUCTURE_DEFS } from '../build/basic.js';
import { DISCOVERY_DEFS, dailyTriggers } from '../tech/discoveries.js';
import { humansDaily, humansHourly } from '../humans/tick.js';
import { biomeNameOf, pathFinderFor } from '../humans/path.js';
import { respectOf } from '../social/relationships.js';

const cfg = { ...DEFAULT_WORLD_CONFIG, size: 'S', name: 'r5prog', seed: 5 } as const;
const NAMES = ['Ash', 'Briar', 'Cedar', 'Dune', 'Elm', 'Fern', 'Glen', 'Heath', 'Ivy', 'Juniper', 'Kite', 'Lark'];

function makeSim(seed = 5): Sim {
  return Sim.create({ worldId: `w_r5prog_${seed}`, config: { ...cfg, seed } as never });
}

function spawn(sim: Sim, name: string, index = 0): Human {
  const [mx, my] = sim.state.map!.meadow;
  for (let r = 0; r < 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        try {
          const id = sim.createHuman({ name, sex: index % 2 ? 'M' : 'F', x: mx + dx, y: my + dy, surprise: false, ageYears: 24 }).humanId;
          return sim.state.humans.find((h) => h.id === id)!;
        } catch {
          // try the next tile
        }
      }
    }
  }
  throw new Error('no room to spawn ' + name);
}

function give(h: Human, item: string, qty: number): void {
  const found = h.inventory.find((i) => i.item === item);
  if (found) found.qty += qty;
  else h.inventory.push({ item, qty, acquiredTick: 0 } as Human['inventory'][number]);
}

function runTicks(sim: Sim, h: Human, n: number): void {
  for (let i = 0; i < n && h.action; i++) {
    sim.state.tick += 1;
    tickAction(sim.state, h, () => false);
  }
}

describe('R5.1 civilization progression: triggers and effects', () => {
  it('has no circular prerequisites among discoveries', () => {
    const remaining = new Set(DISCOVERY_DEFS.map((d) => d.discovery));
    const known = new Set<Discovery>();
    let pass = 0;
    while (remaining.size > 0 && pass < 100) {
      pass++;
      for (const def of DISCOVERY_DEFS) {
        if (!remaining.has(def.discovery)) continue;
        if (def.prereqs.every((p) => known.has(p) || !remaining.has(p))) {
          remaining.delete(def.discovery);
          known.add(def.discovery);
        }
      }
    }
    expect([...remaining]).toEqual([]);
  });

  it('fires every discovery from a real action or settlement route', () => {
    // flint -> FIRE and STONE_TOOLS (gathering flint)
    {
      const sim = makeSim(1);
      const h = spawn(sim, NAMES[0]!);
      sim.state.discoveryChanceMultiplier = 1e6;
      const node = sim.state.nodes.find((n) => n.kind === 'flint')!;
      h.x = node.x;
      h.y = node.y;
      expect(startAction(sim.state, h, 'GATHER_STONE', { kind: 'node', id: node.id })).toBe(true);
      runTicks(sim, h, 20);
      expect(hasDiscovery(h, 'FIRE')).toBe(true);
      expect(hasDiscovery(h, 'STONE_TOOLS')).toBe(true);
    }
    // night outdoors -> SHELTER
    {
      const sim = makeSim(2);
      const h = spawn(sim, NAMES[1]!);
      sim.state.discoveryChanceMultiplier = 1e6;
      sim.state.tick = 22 * 6; // 22:00
      h.needs.warmth = 20;
      humansHourly(sim.state);
      expect(hasDiscovery(h, 'SHELTER')).toBe(true);
    }
    // drinking -> FISHING
    {
      const sim = makeSim(3);
      const h = spawn(sim, NAMES[2]!);
      sim.state.discoveryChanceMultiplier = 1e6;
      completeAction(sim.state, h, 'DRINK', null);
      expect(hasDiscovery(h, 'FISHING')).toBe(true);
    }
    // eating raw meat -> COOKING (requires FIRE)
    {
      const sim = makeSim(4);
      const h = spawn(sim, NAMES[3]!);
      h.knowledge = ['FIRE'];
      give(h, 'meat', 1);
      sim.state.discoveryChanceMultiplier = 1e6;
      completeAction(sim.state, h, 'EAT', null);
      expect(hasDiscovery(h, 'COOKING')).toBe(true);
    }
    // failed hunt -> SPEAR (requires STONE_TOOLS)
    {
      const sim = makeSim(6);
      const h = spawn(sim, NAMES[4]!);
      h.knowledge = ['STONE_TOOLS'];
      sim.state.herds = [{ id: 999, kind: 'deer', x: h.x, y: h.y, size: 6, state: 'graze', lastKillTick: null, lastDrinkTick: null }];
      sim.state.discoveryChanceMultiplier = 1e6;
      sim.state.rng.humans![0] = 1; // Wild prey escapes.
      expect(startAction(sim.state, h, 'HUNT', null)).toBe(true);
      runTicks(sim, h, 24);
      expect(hasDiscovery(h, 'SPEAR')).toBe(true);
    }
    // reeds -> BASKETRY
    {
      const sim = makeSim(7);
      const h = spawn(sim, NAMES[5]!);
      const node = sim.state.nodes.find((n) => n.kind === 'reeds')!;
      h.x = node.x;
      h.y = node.y;
      sim.state.discoveryChanceMultiplier = 1e6;
      expect(startAction(sim.state, h, 'GATHER_REEDS', { kind: 'node', id: node.id })).toBe(true);
      runTicks(sim, h, 20);
      expect(hasDiscovery(h, 'BASKETRY')).toBe(true);
    }
    // spring -> FARMING
    {
      const sim = makeSim(8);
      const h = spawn(sim, NAMES[6]!);
      sim.state.discoveryChanceMultiplier = 1e6;
      dailyTriggers(sim.state, h, 'spring', false);
      expect(hasDiscovery(h, 'FARMING')).toBe(true);
    }
    // lean-to built -> HUT (requires SHELTER + STONE_TOOLS)
    {
      const sim = makeSim(9);
      const h = spawn(sim, NAMES[7]!);
      h.knowledge = ['SHELTER', 'STONE_TOOLS'];
      give(h, 'wood', 6);
      sim.state.discoveryChanceMultiplier = 1e6;
      expect(startAction(sim.state, h, 'BUILD', null)).toBe(true);
      runTicks(sim, h, 8);
      expect(sim.state.structures.some((s) => s.kind === 'lean_to' && s.builtTick !== null)).toBe(true);
      expect(hasDiscovery(h, 'HUT')).toBe(true);
    }
    // clay near a fire -> POTTERY (requires FIRE)
    {
      const sim = makeSim(10);
      const h = spawn(sim, NAMES[8]!);
      h.knowledge = ['FIRE'];
      const node = sim.state.nodes.find((n) => n.kind === 'clay')!;
      h.x = node.x;
      h.y = node.y;
      const pit = createStructure(sim.state, 'fire_pit', h.x, h.y, h.id);
      pit.litUntilTick = sim.state.tick + 100;
      pit.progress = 100;
      pit.builtTick = sim.state.tick;
      sim.state.discoveryChanceMultiplier = 1e6;
      expect(startAction(sim.state, h, 'GATHER_CLAY', { kind: 'node', id: node.id })).toBe(true);
      runTicks(sim, h, 20);
      expect(hasDiscovery(h, 'POTTERY')).toBe(true);
    }
    // goats near home -> DOMESTICATION (requires FARMING)
    {
      const sim = makeSim(11);
      const h = spawn(sim, NAMES[9]!);
      h.knowledge = ['FARMING'];
      sim.state.herds.push({ id: 998, kind: 'goat', x: h.homeX + 5, y: h.homeY + 2, size: 2, state: 'graze', lastKillTick: null, lastDrinkTick: null });
      sim.state.discoveryChanceMultiplier = 1e6;
      humansDaily(sim.state, 'summer');
      expect(hasDiscovery(h, 'DOMESTICATION')).toBe(true);
    }
    // idle with stone -> CARVING (requires STONE_TOOLS)
    {
      const sim = makeSim(12);
      const h = spawn(sim, NAMES[10]!);
      h.knowledge = ['STONE_TOOLS'];
      give(h, 'stone', 2);
      h.action = null;
      sim.state.tick = 12 * 144; // midnight, no action
      sim.state.discoveryChanceMultiplier = 1e6;
      dailyTriggers(sim.state, h, 'summer', false);
      expect(hasDiscovery(h, 'CARVING')).toBe(true);
    }
    // The same blocked trip can inspire either a toolmaker or a basket weaver.
    for (const skill of ['STONE_TOOLS', 'BASKETRY'] as const) {
      const sim = makeSim(13);
      const h = spawn(sim, NAMES[11]!);
      const map = sim.state.map!;
      const index = map.biome.findIndex((id) => biomeNameOf(id) === 'river');
      const target = { kind: 'tile' as const, x: index % map.size, y: Math.floor(index / map.size) };
      const bank = nearestPassable(sim.state, [target.x, target.y], 3)!;
      [h.x,h.y] = bank;
      sim.state.discoveryChanceMultiplier = 1e6;
      h.knowledge = [skill];
      expect(startAction(sim.state,h,'MOVE',target)).toBe(false);
      expect(hasDiscovery(h,'RAFT')).toBe(false);
      give(h,'wood',2);
      dailyTriggers(sim.state,h,'summer',false);
      expect(hasDiscovery(h,'RAFT')).toBe(false);
      expect(startAction(sim.state,h,'MOVE',target)).toBe(false);
      expect(hasDiscovery(h,'RAFT')).toBe(true);
    }
    // 20 stored items -> COUNTING
    {
      const sim = makeSim(14);
      const h = spawn(sim, NAMES[0]!);
      give(h, 'stone', 20);
      sim.state.discoveryChanceMultiplier = 1e6;
      dailyTriggers(sim.state, h, 'summer', false);
      expect(hasDiscovery(h, 'COUNTING')).toBe(true);
    }
    // caring for the sick -> MEDICINE
    {
      const sim = makeSim(15);
      const carer = spawn(sim, NAMES[1]!, 0);
      const sick = spawn(sim, NAMES[2]!, 1);
      sick.x = carer.x;
      sick.y = carer.y;
      sick.illUntilTick = sim.state.tick + 144;
      sim.state.discoveryChanceMultiplier = 1e6;
      completeAction(sim.state, carer, 'CARE', { kind: 'human', id: sick.id });
      expect(hasDiscovery(carer, 'MEDICINE')).toBe(true);
    }
    // observing the sky -> ASTRONOMY (requires FARMING + COUNTING)
    {
      const sim = makeSim(16);
      const h = spawn(sim, NAMES[3]!);
      h.knowledge = ['FARMING', 'COUNTING'];
      sim.state.discoveryChanceMultiplier = 1e6;
      completeAction(sim.state, h, 'OBSERVE_SKY', null);
      expect(hasDiscovery(h, 'ASTRONOMY')).toBe(true);
    }
    // idle story-keeper with stone -> WRITING (requires COUNTING), no office needed
    {
      const sim = makeSim(17);
      const h = spawn(sim, NAMES[4]!);
      h.knowledge = ['COUNTING'];
      give(h, 'stone', 1);
      h.action = null;
      sim.state.stories.push({
        id: 1,
        originKind: 'event',
        originalText: 'A weighty story',
        originTick: 0,
        importance: 9,
        versions: [{ holderId: h.id, text: 'A weighty story', fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false }],
      });
      sim.state.tick = 12 * 144;
      sim.state.discoveryChanceMultiplier = 1e6;
      dailyTriggers(sim.state, h, 'summer', false);
      expect(hasDiscovery(h, 'WRITING')).toBe(true);
    }
    // cold winter with reeds -> WEAVING (requires BASKETRY)
    {
      const sim = makeSim(18);
      const h = spawn(sim, NAMES[5]!);
      h.knowledge = ['BASKETRY'];
      give(h, 'reeds', 2);
      h.needs.warmth = 50;
      sim.state.discoveryChanceMultiplier = 1e6;
      dailyTriggers(sim.state, h, 'winter', false);
      expect(hasDiscovery(h, 'WEAVING')).toBe(true);
    }
    // ten devotees of one deity -> MASONRY (requires CARVING)
    {
      const sim = makeSim(19);
      const people: Human[] = [];
      for (let i = 0; i < 10; i++) people.push(spawn(sim, NAMES[i % NAMES.length]!, i));
      for (const p of people) p.belief.devotions = [{ deityId: 7, devotion: 0.6 }];
      const h = people[0]!;
      h.knowledge = ['CARVING'];
      sim.state.discoveryChanceMultiplier = 1e6;
      dailyTriggers(sim.state, h, 'summer', false);
      expect(hasDiscovery(h, 'MASONRY')).toBe(true);
    }
    // burying a respected person -> TOMBS (requires CARVING)
    {
      const sim = makeSim(20);
      const h = spawn(sim, NAMES[6]!, 0);
      const dead = spawn(sim, NAMES[7]!, 1);
      dead.alive = false;
      dead.deathTick = sim.state.tick;
      dead.deathCause = 'illness';
      dead.x = h.x;
      dead.y = h.y;
      for (let i = 0; i < 4; i++) {
        sim.state.regards.push({ from: h.id + 100 + i, to: dead.id, affinity: 60, trust: 70, respect: 88 });
      }
      expect(respectOf(sim.state, dead.id)).toBeGreaterThanOrEqual(70);
      h.knowledge = ['CARVING'];
      sim.state.discoveryChanceMultiplier = 1e6;
      completeAction(sim.state, h, 'BURY', null);
      expect(hasDiscovery(h, 'TOMBS')).toBe(true);
      expect(sim.state.structures.some((s) => s.kind === 'grave' && s.data.bodyId === dead.id)).toBe(true);
    }
  }, 60_000);

  it('gives each discovery a usable consequence in play', () => {
    // FIRE -> MAKE_FIRE
    {
      const sim = makeSim(31);
      const h = spawn(sim, NAMES[0]!);
      h.knowledge = ['FIRE'];
      give(h, 'wood', 1);
      expect(canStart(sim.state, h, 'MAKE_FIRE', null)).toBe(true);
    }
    // SHELTER -> BUILD a lean-to
    {
      const sim = makeSim(32);
      const h = spawn(sim, NAMES[1]!);
      h.knowledge = ['SHELTER'];
      give(h, 'wood', 6);
      expect(canStart(sim.state, h, 'BUILD', null)).toBe(true);
    }
    // COOKING -> COOK at a lit fire
    {
      const sim = makeSim(33);
      const h = spawn(sim, NAMES[2]!);
      h.knowledge = ['COOKING'];
      give(h, 'meat', 1);
      const pit = createStructure(sim.state, 'fire_pit', h.x, h.y, h.id);
      pit.progress = 100;
      pit.builtTick = sim.state.tick;
      pit.litUntilTick = sim.state.tick + 100;
      expect(canStart(sim.state, h, 'COOK', null)).toBe(true);
    }
    // STONE_TOOLS -> hunt with crude tools / craft
    {
      const sim = makeSim(34);
      const h = spawn(sim, NAMES[3]!);
      h.knowledge = ['STONE_TOOLS'];
      sim.state.herds = [{ id: 999, kind: 'deer', x: h.x, y: h.y, size: 6, state: 'graze', lastKillTick: null, lastDrinkTick: null }];
      expect(canStart(sim.state, h, 'HUNT', null)).toBe(true);
    }
    // SPEAR -> hunt also succeeds better; here the rule accepts spear
    {
      const sim = makeSim(35);
      const h = spawn(sim, NAMES[4]!);
      h.knowledge = ['SPEAR'];
      give(h, 'spear', 1);
      sim.state.herds = [{ id: 999, kind: 'deer', x: h.x, y: h.y, size: 6, state: 'graze', lastKillTick: null, lastDrinkTick: null }];
      expect(canStart(sim.state, h, 'HUNT', null)).toBe(true);
    }
    // FISHING -> catch a fish
    {
      const sim = makeSim(36);
      const h = spawn(sim, NAMES[5]!);
      h.knowledge = ['FISHING'];
      const fish = sim.state.nodes.find((n) => n.kind === 'fish')!;
      const bank = nearestPassable(sim.state, [fish.x, fish.y], 1);
      expect(bank).not.toBeNull();
      h.x = bank![0];
      h.y = bank![1];
      sim.state.rng.humans![0] = 3; // A successful cast at any skill level.
      expect(startAction(sim.state, h, 'FISH', { kind: 'node', id: fish.id })).toBe(true);
      runTicks(sim, h, 24);
      expect(countItem(h, 'fish')).toBeGreaterThan(0);
    }
    // BASKETRY -> a basket raises carry capacity; CRAFT makes it
    {
      const sim = makeSim(37);
      const h = spawn(sim, NAMES[6]!);
      h.knowledge = ['BASKETRY'];
      give(h, 'reeds', 4);
      expect(startAction(sim.state, h, 'CRAFT', null)).toBe(true);
      runTicks(sim, h, 20);
      expect(countItem(h, 'basket')).toBe(1);
      expect(h.inventory.some((i) => i.item === 'basket')).toBe(true);
    }
    // FARMING -> plant a field
    {
      const sim = makeSim(38);
      const h = spawn(sim, NAMES[7]!);
      h.knowledge = ['FARMING'];
      give(h, 'grain', 1);
      const field = createStructure(sim.state, 'field', h.x, h.y, h.id);
      field.progress = 100;
      field.builtTick = sim.state.tick;
      expect(canStart(sim.state, h, 'PLANT', null)).toBe(true);
    }
    // HUT -> a hut is buildable and shelters
    expect(STRUCTURE_DEFS.hut.discovery).toBe('HUT');
    expect(STRUCTURE_DEFS.hut.shelter).toBe(true);
    // POTTERY -> granary and pot recipe become available
    expect(STRUCTURE_DEFS.granary.discovery).toBe('POTTERY');
    {
      const sim = makeSim(39);
      const h = spawn(sim, NAMES[8]!);
      h.knowledge = ['POTTERY'];
      give(h, 'clay', 3);
      expect(startAction(sim.state, h, 'CRAFT', null)).toBe(true);
      runTicks(sim, h, 20);
      expect(countItem(h, 'pot')).toBe(1);
    }
    // DOMESTICATION -> herd at a pen
    {
      const sim = makeSim(40);
      const h = spawn(sim, NAMES[9]!);
      h.knowledge = ['DOMESTICATION'];
      const pen = createStructure(sim.state, 'pen', h.x, h.y, h.id);
      pen.progress = 100;
      pen.builtTick = sim.state.tick;
      expect(canStart(sim.state, h, 'HERD', null)).toBe(true);
    }
    // CARVING -> carve an idol
    {
      const sim = makeSim(41);
      const h = spawn(sim, NAMES[10]!);
      h.knowledge = ['CARVING'];
      give(h, 'stone_knife', 1);
      give(h, 'stone', 4);
      expect(canStart(sim.state, h, 'CARVE', null)).toBe(true);
    }
    // RAFT -> raft structure is discoverable and buildable
    expect(STRUCTURE_DEFS.raft.discovery).toBe('RAFT');
    // COUNTING -> writing prerequisite; ASTRONOMY prerequisite
    expect(DISCOVERY_DEFS.find((d) => d.discovery === 'WRITING')!.prereqs).toContain('COUNTING');
    // MEDICINE -> care shortens illness
    {
      const sim = makeSim(42);
      const carer = spawn(sim, NAMES[11]!, 0);
      const sick = spawn(sim, NAMES[0]!, 1);
      carer.knowledge = ['MEDICINE'];
      sick.x = carer.x;
      sick.y = carer.y;
      sick.illUntilTick = sim.state.tick + 200;
      const before = sick.illUntilTick;
      completeAction(sim.state, carer, 'CARE', { kind: 'human', id: sick.id });
      expect(sick.illUntilTick).toBeLessThan(before);
    }
    // ASTRONOMY -> observing the sky remains available and awareness rises
    {
      const sim = makeSim(43);
      const h = spawn(sim, NAMES[1]!);
      h.knowledge = ['ASTRONOMY'];
      expect(canStart(sim.state, h, 'OBSERVE_SKY', null)).toBe(true);
    }
    // WRITING -> inscription becomes startable
    {
      const sim = makeSim(44);
      const h = spawn(sim, NAMES[2]!);
      h.knowledge = ['WRITING'];
      give(h, 'stone', 4);
      expect(canStart(sim.state, h, 'WRITE', null)).toBe(true);
    }
    // WEAVING -> cloak recipe is craftable
    {
      const sim = makeSim(45);
      const h = spawn(sim, NAMES[3]!);
      h.knowledge = ['WEAVING', 'BASKETRY'];
      give(h, 'reeds', 6);
      expect(canStart(sim.state, h, 'CRAFT', null)).toBe(true);
    }
    // MASONRY -> temple and TOMBS -> tomb structure definitions
    expect(STRUCTURE_DEFS.temple.discovery).toBe('MASONRY');
    expect(STRUCTURE_DEFS.tomb.discovery).toBe('TOMBS');
  });

  it('rejects a writing trigger without Counting even when all else is present', () => {
    const sim = makeSim(50);
    const h = spawn(sim, NAMES[0]!);
    give(h, 'stone', 1);
    h.action = null;
    sim.state.stories.push({
      id: 1,
      originKind: 'event',
      originalText: 'Weighty',
      originTick: 0,
      importance: 9,
      versions: [{ holderId: h.id, text: 'Weighty', fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false }],
    });
    sim.state.tick = 12 * 144;
    sim.state.discoveryChanceMultiplier = 1e6;
    dailyTriggers(sim.state, h, 'summer', false);
    expect(hasDiscovery(h, 'WRITING')).toBe(false);
  });
});

it('learns pottery by working clay, not by keeping it in the inventory', () => {
  for (const distance of [3, 4, null]) {
    const sim = makeSim(10);
    const h = spawn(sim, 'Cedar');
    h.knowledge = ['FIRE'];
    const node = sim.state.nodes.find(n=>n.kind==='clay')!;
    h.x = node.x; h.y = node.y;
    const pit = createStructure(sim.state,'fire_pit', h.x+(distance??1), h.y,h.id);
    pit.progress=100; pit.builtTick=0; pit.litUntilTick=distance===null?null:sim.state.tick+100;
    sim.state.discoveryChanceMultiplier=1e6;
    completeAction(sim.state,h,'GATHER_CLAY',{kind:'node',id:node.id});
    dailyTriggers(sim.state,h,'summer',false);
    expect(hasDiscovery(h,'POTTERY')).toBe(distance===3);
    if (distance!==3) {
      h.knowledge.push('STONE_TOOLS');
      h.inventory=h.inventory.filter(i=>i.item==='clay');
      expect(canStart(sim.state,h,'CRAFT',null)).toBe(true);
      completeAction(sim.state,h,'CRAFT',null);
      expect(hasDiscovery(h,'POTTERY')).toBe(true);
    }
  }
});
it('checks skill before taking fish, and leaves the resource alone on a miss',()=>{
  const sim=makeSim(36);
  const h=spawn(sim,'Ash');
  const fish=sim.state.nodes.find(n=>n.kind==='fish')!;
  [h.x,h.y]=nearestPassable(sim.state,[fish.x,fish.y],1)!;
  const qty=fish.qty;
  h.knowledge=['FISHING'];
  for (const skill of [0,100]){
    sim.state.rng.humans![0]=5; // Same roll (0.51845) for both attempts
    h.skills.fishing=skill;
    completeAction(sim.state,h,'FISH',{kind:'node',id:fish.id});
    expect(fish.qty).toBe(qty-(skill?1:0));
    expect(countItem(h,'fish')).toBe(skill?3:0);
  }
});

it('pursues wild game on whole tiles and spares domesticated herds', () => {
  const sim = makeSim(6);
  const h = spawn(sim, 'Briar');
  h.knowledge = ['STONE_TOOLS'];
  const deer = { id: 998, kind: 'deer' as const, x: h.x + 1.5, y: h.y + 0.5, size: 4, state: 'graze' as const, lastKillTick: null, lastDrinkTick: null };
  const goats = { ...deer, kind: 'goat' as const, id: 999, domesticated: true };
  sim.state.herds = [goats];
  expect(canStart(sim.state, h, 'HUNT', null)).toBe(false);
  sim.state.herds.push(deer);
  expect(startAction(sim.state, h, 'HUNT', null)).toBe(true);
  sim.state.rng.humans![0] = 3;
  runTicks(sim, h, 20);
  expect(goats.size).toBe(4);
  expect(deer.size).toBe(3);
  deer.x = h.x + 7;
  expect(canStart(sim.state, h, 'HUNT', null)).toBe(false);
});

it('walks all the way to the bank before casting', () => {
  const sim = makeSim(36);
  const h = spawn(sim, 'Rowan');
  const finder = pathFinderFor(sim.state);
  const fish = sim.state.nodes.find((n) => {
    if (n.kind !== 'fish' || finder.passable(n.x, n.y)) return false;
    const bank = nearestPassable(sim.state, [n.x, n.y], 1);
    return bank && finder.passable(2 * bank[0] - n.x, 2 * bank[1] - n.y);
  })!;
  const bank = nearestPassable(sim.state, [fish.x, fish.y], 1)!;
  h.x = bank[0] + Math.sign(bank[0] - fish.x);
  h.y = bank[1] + Math.sign(bank[1] - fish.y);
  expect(Math.max(Math.abs(h.x - fish.x), Math.abs(h.y - fish.y))).toBe(2);
  h.knowledge = ['FISHING'];
  expect(startAction(sim.state, h, 'FISH', { kind: 'node', id: fish.id })).toBe(true);
  tickAction(sim.state, h, (person, tile) => { [person.x, person.y] = tile; return true; });
  expect(Math.max(Math.abs(h.x - fish.x),Math.abs(h.y - fish.y))).toBeLessThanOrEqual(1);
});
