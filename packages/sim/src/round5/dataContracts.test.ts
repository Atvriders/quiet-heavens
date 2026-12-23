import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { createStructure, structureView } from '../build/basic.js';
import { completeAction, startAction, tickAction } from '../humans/actions.js';
import { recordHistoricalEvent } from '../history/records.js';
import { getRegardRaw } from '../social/relationships.js';

function makeSim(seed = 140): Sim {
  return Sim.create({ worldId: `w_r5data_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'data' } as never });
}

function spawn(sim: Sim, name: string, index = 0, dx = 0): Human {
  const [mx, my] = sim.state.map!.meadow;
  for (let r = 0; r < 10; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let ox = -r; ox <= r; ox++) {
        if (Math.max(Math.abs(ox), Math.abs(dy)) !== r) continue;
        try {
          const id = sim.createHuman({
            name,
            sex: index % 2 ? 'M' : 'F',
            x: mx + dx + ox,
            y: my + dy,
            ageYears: 28,
            surprise: false,
          }).humanId;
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
  s.ownerId = builder.id;
  return s;
}

describe('R5.10 data contracts for Codex', () => {
  it('exposes occupations, religious identity and people-level society fields from real state', () => {
    const sim = makeSim(141);
    const ash = spawn(sim, 'Ash', 0);
    spawn(sim, 'Cedar', 1, 1);
    ash.roles = ['priest'];
    ash.belief.devotions = [{ deityId: 1, devotion: 0.7, acts: Array.from({ length: 12 }, () => sim.state.tick) }];
    ash.religiousAffiliation = 1;
    ash.lexicon = { WATER: 'ava', FIRE: 'pir' };
    sim.state.people[0]!.lexicon = { WATER: 'ava', FIRE: 'pir' };
    sim.state.deities.push({
      id: 1,
      name: 'River Mother',
      gloss: 'the river',
      domain: 'river',
      peopleId: ash.peopleId,
      bornTick: 0,
      origin: { kind: 'idol', artifactId: 1 },
      store: [{ item: 'grain', qty: 2 }],
    });
    sim.state.history ??= [];
    recordHistoricalEvent(sim.state, {
      type: 'deity.born', humanIds: [ash.id], peopleIds: [ash.peopleId], summary: 'The River Mother was named.',
    });

    const view = sim.views.human(ash.id);
    expect(view.occupation).toBe('priest');
    expect(view.religiousAffiliation).toBe(1);
    expect(view.religiousAffiliationName).toBe('River Mother');
    expect(view.lexicon).toMatchObject({ WATER: 'ava', FIRE: 'pir' });

    const deities = sim.views.deities();
    expect(deities).toHaveLength(1);
    expect(deities[0]).toMatchObject({ id: 1, name: 'River Mother', domain: 'river', followers: 1 });
    expect(deities[0]!.priests).toContain(ash.id);
    expect(deities[0]!.store).toEqual([{ item: 'grain', qty: 2 }]);

    const people = sim.views.peoples()[0]!;
    expect(people.specializations?.some((x) => x.occupation === 'priest')).toBe(true);
    expect(people.identity?.summary).toContain(people.name);
    expect(people.language?.lexicon.WATER).toBe('ava');
    expect(people.deities?.[0]?.name).toBe('River Mother');
    expect(people.religiousLeaders).toEqual(
      expect.arrayContaining([{ humanId: ash.id, name: 'Ash', role: 'priest', deityIds: [1] }]),
    );
    expect(sim.views.history()[0]).toMatchObject({ type: 'deity.born', summary: 'The River Mother was named.' });
    expect(sim.views.history()[0]!.humanNames?.[String(ash.id)]).toBe('Ash');
  });

  it('exposes field growth, pen herds, domestic animal ownership, settlement boundaries and society links', () => {
    const sim = makeSim(142);
    const herder = spawn(sim, 'Ivy', 0);
    herder.knowledge = ['DOMESTICATION', 'FARMING'];
    const pen = built(sim, 'pen', herder.x, herder.y, herder);
    sim.state.herds.push({ id: 900, kind: 'goat', x: pen.x + 2, y: pen.y, size: 3, state: 'graze', lastKillTick: null, lastDrinkTick: null });
    expect(startAction(sim.state, herder, 'HERD', { kind: 'structure', id: pen.id })).toBe(true);
    for (let i = 0; i < 26 && herder.action; i++) {
      sim.state.tick += 1;
      tickAction(sim.state, herder, () => false);
    }
    const goat = sim.state.herds.find((h) => h.id === 900)!;
    expect(goat.domesticated).toBe(true);
    expect(goat.penId).toBe(pen.id);
    expect(goat.ownerId).toBe(herder.id);
    completeAction(sim.state, herder, 'HERD', { kind: 'structure', id: pen.id });
    const animal = sim.views.dynamicSnapshot().animals.find((a) => a.id === 900)!;
    expect(animal).toMatchObject({ size: 3, domesticated: true, penId: pen.id, ownerId: herder.id, peopleId: herder.peopleId });

    const field = built(sim, 'field', herder.x + 1, herder.y, herder);
    const day = 30;
    sim.state.tick = day * TICKS_PER_DAY + 10;
    field.data.plantedDay = day - 20;
    field.data.tended = 2;
    const fieldView = structureView(field, sim.state);
    expect(fieldView.builderId).toBe(herder.id);
    expect(fieldView.crop).toMatchObject({ stage: 'growing', plantedDay: 10, readyDay: 50, tended: 2 });
    expect(fieldView.crop!.growth).toBe(50);
    const penView = structureView(pen, sim.state);
    expect(penView.herd).toMatchObject({ herdId: 900, headCount: 3 });
    expect(penView.herd!.cycles).toBeGreaterThan(0);

    sim.state.settlements.push({ id: 1, peopleId: herder.peopleId, name: 'Ashford', x: herder.x, y: herder.y, foundedTick: 0, lastDwellingTick: 0, territoryRadius: 6, claimedTick: 10 });
    sim.state.tradeLinks = [{ id: 1, aSettlementId: 1, bSettlementId: 2, aPeopleId: herder.peopleId, bPeopleId: 2, firstTick: 1, lastTick: 9, exchanges: 3 }];
    sim.state.territorialDisputes = [{ id: 1, aPeopleId: herder.peopleId, bPeopleId: 2, aSettlementId: 1, bSettlementId: 2, x: 5, y: 5, overlap: 2, startedTick: 3, resolvedTick: null, resolution: null, winnerPeopleId: null }];
    const people = sim.views.peoples().find((p) => p.id === herder.peopleId)!;
    expect(people.settlements[0]).toMatchObject({
      name: 'Ashford', x: herder.x, y: herder.y, foundedTick: 0, peopleName: people.name, territoryRadius: 6,
      boundary: { kind: 'claimed_radius', centerX: herder.x, centerY: herder.y, radius: 6, claimedTick: 10 },
    });
    expect(people.tradeLinks?.[0]).toMatchObject({ id: 1, exchanges: 3, aSettlementName: 'Ashford' });
    expect(people.territorialDisputes?.[0]).toMatchObject({ id: 1, overlap: 2, resolvedTick: null });
  });

  it('enriches monument pins and travelling groups with evidence and participant details', () => {
    const sim = makeSim(143);
    const ash = spawn(sim, 'Ash', 0);
    const cedar = spawn(sim, 'Cedar', 1, 1);
    sim.state.tick = TICKS_PER_DAY * 400;
    sim.state.artifacts.push({
      id: 7, kind: 'stele', makerId: ash.id, x: ash.x, y: ash.y, createdTick: 100, deityId: null,
      text: 'Ash remembered the river.', peopleId: ash.peopleId, condition: 99,
    });
    const hist = recordHistoricalEvent(sim.state, {
      type: 'artifact.made', tick: 100, humanIds: [ash.id], place: { x: ash.x, y: ash.y, settlementId: null, label: 'the river' },
      summary: 'Ash raised a stele.', source: 'sim',
    });
    const pin = sim.views.pins().find((p) => p.kind === 'stele' && p.artifactId === 7)!;
    expect(pin).toMatchObject({ artifactId: 7, makerId: ash.id, text: 'Ash remembered the river.', peopleId: ash.peopleId });
    expect(pin.historyEventIds).toContain(hist.id);

    sim.state.exoduses.push({
      id: 1, leaderId: cedar.id, sourcePeopleId: cedar.peopleId, memberIds: [cedar.id], goatHerdIds: [900],
      fromX: cedar.x, fromY: cedar.y, toX: cedar.x + 8, toY: cedar.y + 4, waterFactId: null, direction: null,
      startedTick: 10, arrivedTick: null, settlementId: null, peopleId: null,
    });
    getRegardRaw(sim.state, ash.id, cedar.id);
    const exodus = sim.views.dynamicSnapshot().pressure.exoduses[0]!;
    expect(exodus).toMatchObject({
      leaderId: cedar.id, leaderName: 'Cedar', sourcePeopleId: cedar.peopleId, goatHerdIds: [900], startedTick: 10, arrivedTick: null,
    });
  });
});
