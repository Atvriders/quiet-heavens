import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type CovenantRule } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { addItemForce } from '../humans/items.js';
import { getRegardRaw } from '../social/relationships.js';
import { labourDaily, occupationFor, specializationsFor } from '../society/labour.js';
import { culturalIdentityFor, cultureDaily } from '../society/culture.js';
import { exchangeCrossSettlement, exchangeLocal } from '../society/exchange.js';
import { territoryDaily, activeTerritorialDisputes, territoryRadiusFor } from '../society/territory.js';
import { createStructure } from '../build/basic.js';
import { giveBirth } from '../humans/life.js';

function makeSim(seed = 102): Sim {
  return Sim.create({ worldId: `w_r5soc_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'soc' } });
}

function spawn(sim: Sim, name: string, sex: 'F' | 'M', ageYears = 30, dx = 0, dy = 0): Human {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  for (let r = 0; r < 12; r++) {
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
        try {
          const id = sim.createHuman({ name, sex, x: mx + dx + ox, y: my + dy + oy, ageYears, surprise: false }).humanId;
          return sim.state.humans.find((h) => h.id === id)!;
        } catch {
          // next tile
        }
      }
    }
  }
  throw new Error('no room');
}

function addSecondPeople(sim: Sim): number {
  const base = sim.state.people[0]!;
  const id = 2;
  sim.state.people.push({
    ...base, id, name: 'the Hill folk', gloss: 'people of the hill', foundedTick: sim.state.tick, parentId: base.id,
    consonants: [...base.consonants], vowels: [...base.vowels], soundRules: [...base.soundRules], lexicon: { ...base.lexicon },
  });
  return id;
}

function addSettlement(sim: Sim, id: number, peopleId: number, name: string, x: number, y: number): void {
  sim.state.settlements.push({ id, peopleId, name, x, y, foundedTick: sim.state.tick, lastDwellingTick: sim.state.tick });
}

describe('R5.8 societies, division of labour, trade, territory and culture', () => {
  it('derives specialized occupations from real roles, skills and knowledge and records changes', () => {
    const sim = makeSim(103);
    const leader = spawn(sim, 'Ash', 'F', 35);
    const farmer = spawn(sim, 'Cedar', 'M', 30, 1, 0);
    const healer = spawn(sim, 'Lune', 'F', 28, 0, 1);
    const crafter = spawn(sim, 'Briar', 'M', 40, 1, 1);
    leader.pregnantUntilTick = sim.state.tick;
    giveBirth(sim.state, leader);
    const child = sim.state.humans[sim.state.humans.length - 1]!;
    child.birthTick = sim.state.tick - 8 * TICKS_PER_YEAR;
    leader.roles = ['chief'];
    farmer.skills.farming = 45;
    healer.roles = ['healer'];
    healer.knowledge = ['MEDICINE'];
    crafter.knowledge = ['WEAVING', 'POTTERY'];
    expect(occupationFor(leader)).toBe('leader');
    expect(occupationFor(farmer)).toBe('farmer');
    expect(occupationFor(healer)).toBe('healer');
    expect(occupationFor(crafter)).toBe('crafter');
    sim.state.eventBuffer.splice(0);
    expect(labourDaily(sim.state)).toBeGreaterThan(0);
    const spec = specializationsFor(sim.state, leader.peopleId);
    expect(spec.find((x) => x.occupation === 'leader')?.count).toBe(1);
    expect(spec.find((x) => x.occupation === 'farmer')?.count).toBe(1);
    expect(spec.find((x) => x.occupation === 'healer')?.count).toBe(1);
    expect(spec.find((x) => x.occupation === 'crafter')?.count).toBe(1);
    expect(spec.reduce((s, x) => s + x.count, 0)).toBe(4); // the child is not in the adult labour force
    const events = sim.state.eventBuffer.splice(0);
    expect(events.some((e) => e.type === 'labour.changed')).toBe(true);
    // Nothing changed on the next day: no new event.
    labourDaily(sim.state);
    expect(sim.state.eventBuffer.splice(0).some((e) => e.type === 'labour.changed')).toBe(false);
    // A new role changes the division of labour.
    farmer.skills.speaking = 80;
    farmer.roles = ['messenger'];
    labourDaily(sim.state);
    expect(specializationsFor(sim.state, leader.peopleId).find((x) => x.occupation === 'messenger')?.count).toBe(1);
    expect(specializationsFor(sim.state, leader.peopleId).find((x) => x.occupation === 'farmer')).toBeUndefined();
    void child;
  });

  it('builds cultural identity from customs, values, law, speech, writing and institutions', () => {
    const sim = makeSim(104);
    const h = spawn(sim, 'Ash', 'F', 32);
    h.traits.empathy = 0.95;
    h.traits.diligence = 0.9;
    h.traits.pride = 0.1;
    addSettlement(sim, 1, h.peopleId, 'Naruvo', h.homeX, h.homeY);
    sim.state.familyTraditions = [{
      id: 1, householdId: null, peopleId: h.peopleId, kind: 'custom', label: 'hearth keeping', createdTick: 0, passedTo: [h.id],
    }];
    sim.state.people[0]!.lexicon = { WATER: 'ava', FIRE: 'pir', STONE: 'ton' };
    sim.state.rules.push({ id: 1, messageId: 1, mode: 'REQUIRE', action: 'FORAGE', target: { kind: 'any' }, text: 'Gather food.', checkable: true, compiledBy: 'template', confidence: 1 } as CovenantRule);
    const temple = createStructure(sim.state, 'temple', h.homeX + 1, h.homeY, h.id);
    temple.builtTick = sim.state.tick;
    const field = createStructure(sim.state, 'field', h.homeX, h.homeY + 2, h.id);
    field.builtTick = sim.state.tick;
    sim.state.artifacts.push({ id: 1, kind: 'stele', makerId: h.id, x: h.homeX, y: h.homeY, createdTick: 0, deityId: null, text: 'Ash remembered the river.' });
    const identity = culturalIdentityFor(sim.state, sim.state.people[0]!);
    expect(identity.values).toEqual(expect.arrayContaining(['kinship', 'diligence']));
    expect(identity.customs).toEqual(expect.arrayContaining(['hearth keeping', 'temple rites', 'grain planting', 'keeping records']));
    expect(identity.lawCount).toBe(1);
    expect(identity.languageWords).toBe(3);
    expect(identity.writtenRecords).toBe(1);
    expect(identity.institutions).toBeGreaterThanOrEqual(1);
    expect(identity.summary).toContain(sim.state.people[0]!.name);
    expect(identity.summary).toContain('1 law');
    sim.state.eventBuffer.splice(0);
    expect(cultureDaily(sim.state)).toBeGreaterThan(0);
    const events = sim.state.eventBuffer.splice(0);
    expect(events.some((e) => e.type === 'culture.identity')).toBe(true);
    expect(sim.state.people[0]!.identity?.customs).toContain('temple rites');
    cultureDaily(sim.state);
    expect(sim.state.eventBuffer.splice(0).some((e) => e.type === 'culture.identity')).toBe(false);
    // New writing changes the identity summary and announces it.
    sim.state.artifacts.push({ id: 2, kind: 'tablet', makerId: h.id, x: h.homeX, y: h.homeY, createdTick: 1, deityId: null, text: 'A second record.' });
    cultureDaily(sim.state);
    expect(sim.state.people[0]!.identity?.writtenRecords).toBe(2);
    expect(sim.state.eventBuffer.splice(0).some((e) => e.type === 'culture.identity')).toBe(true);
  });

  it('exchanges goods between complementary households when trust allows, never when they are hostile or have nothing to trade', () => {
    const sim = makeSim(105);
    const a = spawn(sim, 'Ash', 'F', 32);
    const b = spawn(sim, 'Cedar', 'M', 33, 1, 0);
    sim.state.households.push(
      { id: 1, peopleId: a.peopleId, memberIds: [a.id], homeStructureId: null, createdTick: 0 },
      { id: 2, peopleId: b.peopleId, memberIds: [b.id], homeStructureId: null, createdTick: 0 },
    );
    a.householdId = 1;
    b.householdId = 2;
    a.homeX = b.homeX = sim.state.map!.meadow[0];
    a.homeY = b.homeY = sim.state.map!.meadow[1];
    addItemForce(sim.state, a, 'wood', 20);
    addItemForce(sim.state, b, 'stone', 20);
    sim.state.eventBuffer.splice(0);
    expect(exchangeLocal(sim.state)).toBe(1);
    expect(a.inventory.find((i) => i.item === 'wood')!.qty).toBe(19);
    expect(a.inventory.find((i) => i.item === 'stone')!.qty).toBe(1);
    expect(b.inventory.find((i) => i.item === 'stone')!.qty).toBe(19);
    expect(b.inventory.find((i) => i.item === 'wood')!.qty).toBe(1);
    const events = sim.state.eventBuffer.splice(0);
    const trade = events.find((e) => e.type === 'trade.exchange');
    expect(trade).toMatchObject({ fromHouseholdId: 1, toHouseholdId: 2, fromItem: 'wood', toItem: 'stone', fromQty: 1, toQty: 1 });
    expect(getRegardRaw(sim.state, a.id, b.id).affinity).toBeGreaterThan(0);

    // No surplus, no trade.
    const sim2 = makeSim(106);
    const c = spawn(sim2, 'Elm', 'F', 30);
    const d = spawn(sim2, 'Fern', 'M', 31, 1, 0);
    sim2.state.households.push(
      { id: 1, peopleId: c.peopleId, memberIds: [c.id], homeStructureId: null, createdTick: 0 },
      { id: 2, peopleId: d.peopleId, memberIds: [d.id], homeStructureId: null, createdTick: 0 },
    );
    c.householdId = 1;
    d.householdId = 2;
    addItemForce(sim2.state, c, 'wood', 3);
    addItemForce(sim2.state, d, 'stone', 3);
    expect(exchangeLocal(sim2.state)).toBe(0);
    // Hostile neighbours do not trade even with plenty.
    addItemForce(sim2.state, c, 'wood', 20);
    addItemForce(sim2.state, d, 'stone', 20);
    getRegardRaw(sim2.state, c.id, d.id).affinity = -40;
    expect(exchangeLocal(sim2.state)).toBe(0);
  });

  it('trades between settlements of different peoples unless a territorial dispute blocks it', () => {
    const sim = makeSim(107);
    const a = spawn(sim, 'Ash', 'F', 30);
    const b = spawn(sim, 'Cedar', 'M', 32, 2, 0);
    const peopleB = addSecondPeople(sim);
    b.peopleId = peopleB;
    const sx = a.x, sy = a.y;
    addSettlement(sim, 1, a.peopleId, 'Naruvo', sx, sy);
    addSettlement(sim, 2, peopleB, 'Hillstead', sx + 8, sy);
    b.homeX = sx + 8;
    b.homeY = sy;
    b.x = sx + 8;
    b.y = sy;
    addItemForce(sim.state, a, 'wood', 20);
    addItemForce(sim.state, b, 'stone', 20);
    sim.state.eventBuffer.splice(0);
    expect(exchangeCrossSettlement(sim.state)).toBe(1);
    expect(sim.state.tradeLinks?.length).toBe(1);
    const trade = sim.state.eventBuffer.splice(0).find((e) => e.type === 'trade.exchange');
    expect(trade).toMatchObject({ crossSettlement: true, crossPeople: true, peopleA: a.peopleId, peopleB: peopleB });
    // A territorial dispute blocks further exchange.
    sim.state.territorialDisputes = [{
      id: 1, aPeopleId: a.peopleId, bPeopleId: peopleB, aSettlementId: 1, bSettlementId: 2,
      x: sx + 4, y: sy, overlap: 2, startedTick: sim.state.tick, resolvedTick: null,
    }];
    addItemForce(sim.state, a, 'stone', 0);
    expect(exchangeCrossSettlement(sim.state)).toBe(0);
  });

  it('forms territorial disputes from overlapping claims and resolves them conditionally', () => {
    const sim = makeSim(108);
    const a = spawn(sim, 'Ash', 'F', 32);
    const b = spawn(sim, 'Cedar', 'M', 34, 2, 0);
    const peopleB = addSecondPeople(sim);
    b.peopleId = peopleB;
    const sx = a.x, sy = a.y;
    addSettlement(sim, 1, a.peopleId, 'Naruvo', sx, sy);
    addSettlement(sim, 2, peopleB, 'Hillstead', sx + 3, sy);
    b.homeX = sx + 3;
    b.homeY = sy;
    b.x = sx + 3;
    b.y = sy;
    expect(territoryRadiusFor(sim.state, sim.state.settlements[0]!)).toBeGreaterThanOrEqual(4);
    expect(territoryDaily(sim.state)).toBe(1);
    expect(activeTerritorialDisputes(sim.state)).toHaveLength(1);
    expect(sim.state.settlements[0]!.territoryRadius).toBeGreaterThan(0);
    const dispute = sim.state.territorialDisputes![0]!;
    expect(dispute.overlap).toBeGreaterThan(0);
    expect(sim.state.eventBuffer.splice(0).some((e) => e.type === 'territory.dispute')).toBe(true);
    // One side loses all adults near its settlement: the dispute is abandoned.
    b.alive = false;
    territoryDaily(sim.state);
    expect(sim.state.territorialDisputes![0]!.resolvedTick).not.toBeNull();
    expect(sim.state.territorialDisputes![0]!.resolution).toBe('abandoned');
    expect(sim.state.territorialDisputes![0]!.winnerPeopleId).toBe(a.peopleId);
    expect(sim.state.eventBuffer.splice(0).some((e) => e.type === 'territory.resolved' && e.reason === 'abandoned')).toBe(true);

    // A standoff that lasts long enough ends in a treaty with no winner.
    const sim2 = makeSim(109);
    const c = spawn(sim2, 'Elm', 'F', 32);
    const d = spawn(sim2, 'Fern', 'M', 34, 2, 0);
    const p2 = addSecondPeople(sim2);
    d.peopleId = p2;
    const cx = c.x, cy = c.y;
    addSettlement(sim2, 1, c.peopleId, 'Riverside', cx, cy);
    addSettlement(sim2, 2, p2, 'Highcamp', cx + 3, cy);
    d.homeX = cx + 3;
    d.homeY = cy;
    d.x = cx + 3;
    d.y = cy;
    territoryDaily(sim2.state);
    sim2.state.tick += 61 * TICKS_PER_DAY;
    territoryDaily(sim2.state);
    expect(sim2.state.territorialDisputes![0]!.resolution).toBe('treaty');
    expect(sim2.state.territorialDisputes![0]!.winnerPeopleId).toBeNull();
  });
});

it('keeps a settled border for 400 days across restore until a settlement actually grows', () => {
  let sim = makeSim(109);
  const a = spawn(sim, 'Elm', 'F', 32);
  const b = spawn(sim, 'Fern', 'M', 34, 2, 0);
  b.peopleId = addSecondPeople(sim);
  addSettlement(sim, 1, a.peopleId, 'Riverside', a.x, a.y);
  addSettlement(sim, 2, b.peopleId, 'Highcamp', a.x + 3, a.y);
  let created = 0;
  let treaties = 0;
  for (let day = 0; day < 400; day++) {
    if (day === 200) sim = Sim.restore(sim.snapshot());
    created += territoryDaily(sim.state);
    treaties += sim.state.eventBuffer.splice(0).filter((e) => e.type === 'territory.resolved' && e.reason === 'treaty').length;
    sim.state.tick += TICKS_PER_DAY;
  }
  expect.soft([created, treaties]).toEqual([1, 1]);
  const first = sim.state.settlements[0]!;
  const radius = first.territoryRadius!;
  for (const name of ['Ash', 'Birch', 'Pine']) spawn(sim, name, 'F').peopleId = a.peopleId;
  expect.soft(territoryDaily(sim.state)).toBe(1);
  expect(first.territoryRadius).toBeGreaterThan(radius);
  expect(activeTerritorialDisputes(sim.state)).toHaveLength(1);
});
