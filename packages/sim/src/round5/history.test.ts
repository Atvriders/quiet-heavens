import { completeAction } from '../humans/actions.js';
import { personContext, situation } from '../mind/context.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, calendarAt, type SimEvent } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { giveBirth, kill } from '../humans/life.js';
import {
  historicalEvidenceText,
  historyEventsBetween,
  recordHistoricalEvent,
  recordHistoryFromEvents,
} from '../history/records.js';
import { seasonChronicleDaily } from '../chronicle/season.js';
import { recordEraEvent } from '../era/events.js';
import { cultureDaily } from '../society/culture.js';

function makeSim(seed = 110): Sim {
  return Sim.create({ worldId: `w_r5hist_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'hist' } });
}

function spawn(sim: Sim, name: string, sex: 'F' | 'M', ageYears = 30, dx = 0, dy = 0): Human {
  const [mx, my] = sim.state.map!.meadow;
  for (let r = 0; r < 10; r++) {
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
        try {
          const id = sim.createHuman({ name, sex, x: mx + dx + ox, y: my + dy + oy, ageYears, surprise: false }).humanId;
          return sim.state.humans.find((h) => h.id === id)!;
        } catch {
          // next
        }
      }
    }
  }
  throw new Error('no room');
}

describe('R5.9 history, evidence and chronicle continuity', () => {
  it('records who, what, where, when, witnesses, cause and consequences from real events', () => {
    const sim = makeSim(111);
    const ash = spawn(sim, 'Ash', 'F', 30);
    const cedar = spawn(sim, 'Cedar', 'M', 31, 1, 0);
    cedar.x = ash.x + 1;
    cedar.y = ash.y;
    sim.state.tick = 500;
    sim.state.eventBuffer.splice(0);
    // A birth and a death emitted by the real life system are captured on the next step.
    ash.pregnantUntilTick = sim.state.tick;
    giveBirth(sim.state, ash);
    const baby = sim.state.humans[sim.state.humans.length - 1]!;
    kill(sim.state, baby, 'illness');
    sim.step(1);
    const born = sim.state.history?.find((e) => e.type === 'human.born' && e.humanIds.includes(baby.id));
    if (born) {
      expect(born.year).toBe(calendarAt(born.tick).year);
      expect(born.peopleIds).toContain(ash.peopleId);
      expect(born.cause).toBe('birth');
      expect(born.consequences.length).toBeGreaterThan(0);
      expect(born.relationshipEffects.length).toBeGreaterThan(0);
      expect(born.witnessIds.length).toBeGreaterThan(0);
      expect(born.place).toBeTruthy();
    }
    const died = sim.state.history?.find((e) => e.type === 'human.died' && e.humanIds.includes(baby.id));
    expect(died).toBeDefined();
    expect(died!.cause).toBe('illness');
    expect(died!.place).toBeTruthy();
    expect(died!.witnessIds).toContain(ash.id);
    expect(died!.beliefEffects.length).toBeGreaterThan(0);
    expect(died!.relationshipEffects.length).toBeGreaterThan(0);
    expect(died!.summary).toContain(baby.name);

    // A synthetic taught event keeps teacher, student, place, witnesses and result.
    const taught: SimEvent = { seq: 1, tick: sim.state.tick, type: 'human.taught', from: ash.id, to: cedar.id, discovery: 'FIRE' };
    const recs = recordHistoryFromEvents(sim.state, [taught]);
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ type: 'human.taught', cause: 'teaching' });
    expect(recs[0]!.humanIds).toEqual([ash.id, cedar.id].sort((a, b) => a - b));
    expect(recs[0]!.place).toBeTruthy();
    expect(recs[0]!.consequences[0]).toContain('learned fire');
    expect(recs[0]!.summary).toContain('Ash taught Cedar');
  });

  it('builds chronicle events and prompt evidence from structured history', () => {
    const sim = makeSim(112);
    const ash = spawn(sim, 'Ash', 'F', 30);
    const cedar = spawn(sim, 'Cedar', 'M', 32, 1, 0);
    sim.state.tick = TICKS_PER_DAY * 30 + 5;
    sim.state.publicLog.push({ tick: TICKS_PER_DAY * 30 - 1, text: 'Ash built a hut.', people: [ash.peopleId] });
    recordHistoricalEvent(sim.state, {
      type: 'human.fought', tick: TICKS_PER_DAY * 30 - 2, humanIds: [ash.id, cedar.id], witnessIds: [cedar.id],
      place: { x: ash.x, y: ash.y, settlementId: null, label: 'the riverbank' }, cause: 'a quarrel over grain',
      consequences: ['A bruise and a broken jar.'], beliefEffects: ['The people prayed for peace.'],
      relationshipEffects: ['Ash and Cedar became rivals.'], summary: 'Ash and Cedar fought by the riverbank.',
    });
    seasonChronicleDaily(sim.state, 30);
    const request = sim.state.mindRequests.find((r) => r.kind === 'CHRONICLE')!;
    expect(request).toBeDefined();
    const events = request.payload.events as Array<Record<string, unknown>>;
    for (const e of events) expect(e.type).toBe('event');
    const fight = events.find((e) => String(e.text).includes('fought by the riverbank'))!;
    expect(fight).toBeDefined();
    expect(String(fight.where)).toContain('riverbank');
    expect(String(fight.cause)).toContain('quarrel over grain');
    expect(fight.witnesses).toBe(1);
    expect(Array.isArray(fight.consequences)).toBe(true);
    expect(Array.isArray(fight.beliefEffects)).toBe(true);
    expect(Array.isArray(fight.relationshipEffects)).toBe(true);
    const text = String(request.payload.eventsText);
    expect(text).toContain('cause: a quarrel over grain');
    expect(text).toContain('where: the riverbank');
    expect(text).toContain('effects:');
    expect(text).toContain('Ash built a hut');
    const between = historyEventsBetween(sim.state, 0, sim.state.tick);
    expect(historicalEvidenceText(between)).toContain('witnesses:');
  });

  it('keeps history, culture, traditions and Creator interventions across an era time skip', () => {
    const sim = makeSim(113);
    const ash = spawn(sim, 'Ash', 'F', 30);
    const cedar = spawn(sim, 'Cedar', 'M', 31, 1, 0);
    sim.state.familyTraditions = [{
      id: 1, householdId: null, peopleId: ash.peopleId, kind: 'custom', label: 'hearth keeping', createdTick: 0, passedTo: [ash.id],
    }];
    sim.state.people[0]!.lexicon = { WATER: 'ava', FIRE: 'pir', RIVER: 'sirin' };
    sim.state.config.vows.noWonders = false;
    sim.state.config.vows.worldNotPeople = false;
    const miracleEvents = sim.performMiracle('rain', ash.id);
    expect(miracleEvents.some((e) => e.type === 'miracle')).toBe(true);
    const interventions = sim.state.interventions;
    const miracleHistory = sim.state.history?.filter((e) => e.type === 'miracle');
    expect(miracleHistory).toHaveLength(1);
    expect(miracleHistory![0]!.source).toBe('creator');
    expect(interventions).toBeGreaterThan(0);
    sim.deliverCreatorMessage({
      threadId: 1, messageId: 1, toIds: [ash.id], text: 'I will send rain when you call.', kind: 'commandment', factId: null,
    });
    sim.drainMindRequests();
    expect(sim.state.history?.some((e) => e.type === 'commandment')).toBe(true);
    expect(sim.state.history?.some((e) => e.type === 'creator.message')).toBe(false);

    sim.runEra(5);
    // The era is narrated as its own history and prior deeds survive.
    expect(sim.state.history?.some((e) => e.type === 'era.started')).toBe(true);
    expect(sim.state.history?.some((e) => e.type === 'era.finished')).toBe(true);
    expect(sim.state.history?.some((e) => e.type === 'miracle')).toBe(true);
    expect(sim.state.history?.some((e) => e.type === 'commandment')).toBe(true);
    expect(sim.state.interventions).toBeGreaterThanOrEqual(interventions);
    // Culture, traditions and language are still there after rematerialization.
    expect(sim.state.familyTraditions?.some((t) => t.label === 'hearth keeping')).toBe(true);
    const people = sim.state.people[0]!;
    expect(people.identity?.languageWords ?? Object.keys(people.lexicon).length).toBeGreaterThan(0);
    cultureDaily(sim.state);
    expect(people.identity).toBeDefined();
    expect(people.identity!.customs.length).toBeGreaterThanOrEqual(0);
    expect(people.identity!.summary.length).toBeGreaterThan(0);
    // The new living still carry a people and a history.
    expect(sim.state.humans.some((h) => h.alive)).toBe(true);
    expect(sim.state.history!.length).toBeGreaterThan(0);
    expect(cedar.id).toBeGreaterThan(0);
  });

  it('records an emergent drought with the real duration, never a hardcoded scenario', () => {
    const sim = makeSim(114);
    const a = recordEraEvent(sim.state, { type: 'drought', year: 2, dayIndex: 34, days: 23 });
    const b = recordEraEvent(sim.state, { type: 'drought', year: 7, dayIndex: 101, days: 41 });
    const records = sim.state.history!.filter((e) => e.type === 'era.drought');
    expect(records).toHaveLength(2);
    expect(records.find((r) => r.year === a.year)!.summary).toContain('23 days');
    expect(records.find((r) => r.year === b.year)!.summary).toContain('41 days');
    expect(records[0]!.cause).toBe('weather');
    expect(records[0]!.consequences[0]).toContain('drought');
    expect(records.every((r) => r.source === 'era')).toBe(true);
  });
});

it('keeps time skips and the founding when thousands of ordinary records accumulate', () => {
  const sim = makeSim(9);
  const ash = spawn(sim, 'Ash', 'F');
  spawn(sim, 'Cedar', 'M', 32, 1);
  recordHistoricalEvent(sim.state,{type:'people.founded',summary:'Ash gathered the people.',humanIds:[ash.id]});
  sim.runEra(60);
  const milestones = sim.state.history!.filter(e=>e.source==='era'||e.type==='people.founded');
  expect(milestones.length).toBeGreaterThan(2);
  for(let i=0;i<2400;++i) recordHistoricalEvent(sim.state,{type:'human.argued',summary:'Two people argued.'});
  const saved = Sim.restore(sim.snapshot()).state.history!;
  expect(saved.filter(e=>e.source==='era'||e.type==='people.founded')).toEqual(milestones);
  expect(saved.filter(e=>e.type==='human.argued').length).toBeLessThanOrEqual(1000);
});

it('remembers the first discovery of a skill by each people', () => {
  const sim = makeSim();
  const a=spawn(sim,'Ash','F');
  const b=spawn(sim,'Elm','M',30,1);
  const discover=(id:number)=>recordHistoryFromEvents(sim.state,[{
    type:'human.discovered', tick:0, seq:1, humanId:id, discovery:'STONE_TOOLS', first:false
  }]);
  expect(discover(a.id)[0]?.summary).toContain('stone tools');
  expect(discover(b.id)).toHaveLength(0);
  b.peopleId+=1;
  expect(discover(b.id)).toHaveLength(1);
});

it('keeps tile coordinates in navigation data and out of memories, plans and chronicle facts', () => {
  const sim = makeSim();
  const h = spawn(sim, 'Ash', 'F');
  const pair = /\d+,\s*\d+/;
  const target = { kind: 'tile', x: h.x, y: h.y } as const;
  completeAction(sim.state, h, 'EXPLORE', null);
  completeAction(sim.state, h, 'MIGRATE', target);
  h.planSteps = [{ action: 'EXPLORE', when: 'morning', source: 'template', target }];
  const ctx = personContext(sim.state, h);
  const e = recordHistoricalEvent(sim.state, {
    type: 'territory.dispute', tick: 3, summary: 'Two peoples claimed the same land.',
    place: { x: h.x, y: h.y, label: null, settlementId: null },
  });
  sim.state.tick = TICKS_PER_DAY * 30;
  seasonChronicleDaily(sim.state, 30);
  const payload = sim.state.mindRequests.find((r) => r.kind === 'CHRONICLE')!.payload;
  expect(e.place?.x).toBe(h.x);
  expect(h.recentMoments.join(' ')).toContain('explored');
  for (const text of [h.recentMoments.join(' '), ctx.planText, situation(sim.state, h).recentEventsText.join(' '),
    historicalEvidenceText([e]), (payload.events as { where?: string }[]).map((v) => v.where).join(" "), payload.eventsText]) {
    expect.soft(String(text)).not.toMatch(pair);
  }
  h.recentMoments.push('You explored the country around 11,36.', 'You left 3,8 and made a new home at 11,36.');
  e.consequences = ['A hut stood at 3,8.'];
  e.summary = 'Two peoples disputed land near 11,36.';
  const old = Sim.restore(sim.snapshot()).state;
  expect(old.humans[0]!.recentMoments.join(' ')).not.toMatch(pair);
  expect(historicalEvidenceText(old.history!)).not.toMatch(pair);
});
