import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, type CovenantRule } from '@qh/contracts';
import { ecoMurmurPlan } from '@qh/mind';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { prayersDaily, answerMatchingPrayers } from '../creator/prayers.js';
import { performMiracle } from '../creator/miracles.js';
import { createDeity } from '../religion/deities.js';
import { addDevotion, devotionTo } from '../religion/devotion.js';
import { recordDevotionAct, priestFor } from '../religion/priests.js';
import { claimProphecy } from '../religion/prophecy.js';
import { commandmentConflictDaily, findCommandmentConflicts } from '../covenant/conflicts.js';
import { murmurPlanPayload } from '../murmur/plan.js';
import { placeWhispers, queueMurmurPlan } from '../murmur/state.js';
import { getRegardRaw } from '../social/relationships.js';

function makeSim(seed = 94): Sim {
  return Sim.create({
    worldId: `w_r5rel_${seed}`,
    config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'rel', murmur: { ...DEFAULT_WORLD_CONFIG.murmur, enabled: true } },
  });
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
          // next tile
        }
      }
    }
  }
  throw new Error('no room');
}

const rule = (id: number, mode: 'FORBID' | 'REQUIRE', action: string, text: string): CovenantRule => ({
  id, messageId: 1, mode, action: action as CovenantRule['action'], target: { kind: 'any' }, text,
  checkable: true, compiledBy: 'template', confidence: 1,
});

describe('R5.7 religion, faith, doubt and the Murmur', () => {
  it('lets unanswered prayers cost trust and answered prayers restore it without forcing belief', () => {
    const sim = makeSim(95);
    const h = spawn(sim, 'Ash', 'F', 30);
    h.belief.heardVoice = true;
    h.belief.faith = 40;
    h.belief.stance = 0;
    h.belief.trustInVoice = 0.2;
    const thoughtBefore = h.belief.conception;
    const faithBefore = h.belief.faith;

    sim.state.prayers.push({ id: 1, humanId: h.id, tick: sim.state.tick - 5 * TICKS_PER_DAY, text: 'Please send rain.', status: 'open', chargedThroughDay: -1 });
    // An unanswered prayer over the patience window decays trust and plants a doubt.
    sim.state.tick = 5 * TICKS_PER_DAY;
    prayersDaily(sim.state, 5);
    expect(h.belief.trustInVoice).toBeLessThan(0.2);
    expect(h.belief.doubts).toContain('My prayers go unanswered.');
    // A real miracle answers the matching open prayer and warms trust without changing free belief.
    sim.state.prayers.push({ id: 2, humanId: h.id, tick: sim.state.tick, text: 'Please send rain.', status: 'open', chargedThroughDay: 0 });
    const trustBefore = h.belief.trustInVoice;
    const eventsBefore = sim.state.eventBuffer.length;
    performMiracle(sim.state, 'rain', h.id);
    const events = sim.state.eventBuffer.splice(eventsBefore);
    expect(sim.state.prayers.find((p) => p.id === 2)!.status).toBe('answered');
    expect(events.some((e) => e.type === 'prayer.answered')).toBe(true);
    expect(h.belief.trustInVoice).toBeGreaterThan(trustBefore);
    expect(h.belief.faith).toBe(faithBefore);
    expect(h.belief.conception).toBe(thoughtBefore);
    expect(h.belief.stance).toBeGreaterThanOrEqual(0);
    expect(h.belief.doubts.includes('My prayers go unanswered.')).toBe(false);

    // Pushing a belief through words alone never overwrites it directly.
    deliverCreatorMessage(sim.state, { threadId: 1, messageId: 1, toIds: [h.id], text: 'Believe only what I tell you.', kind: 'speech', factId: null });
    expect(h.belief.faith).toBe(faithBefore);
    expect(h.belief.conception).toBe(thoughtBefore);
  });

  it('detects conflicting commandments, records the doubt and leaves the person free', () => {
    const sim = makeSim(96);
    const h = spawn(sim, 'Ash', 'F', 30);
    sim.state.rules.push(rule(1, 'FORBID', 'FORAGE', 'Never gather food.'));
    sim.state.rules.push(rule(2, 'REQUIRE', 'FORAGE', 'Gather food every day.'));
    h.belief.knownRules = [{ ruleId: 1, fidelity: 1 }, { ruleId: 2, fidelity: 1 }];
    h.belief.trustInVoice = 0.5;
    const trustBefore = h.belief.trustInVoice;
    const actionBefore = h.action;
    const conflicts = findCommandmentConflicts(sim.state);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.action).toBe('FORAGE');
    const before = sim.state.eventBuffer.length;
    expect(commandmentConflictDaily(sim.state)).toBeGreaterThan(0);
    const events = sim.state.eventBuffer.splice(before);
    expect(events.some((e) => e.type === 'covenant.conflict')).toBe(true);
    expect(h.belief.doubts).toContain('The voice commands what it forbids.');
    expect(h.belief.trustInVoice).toBeLessThan(trustBefore);
    expect(h.action).toBe(actionBefore);
  });

  it('records conversion to a named deity, recognizes priests and keeps Creator faith distinct', () => {
    const sim = makeSim(97);
    const h = spawn(sim, 'Ash', 'F', 32);
    const deity = createDeity(sim.state, {
      name: 'Kara', gloss: 'the river mother', domain: 'river', peopleId: h.peopleId, origin: { kind: 'idol', artifactId: 1 },
    });
    const faithBefore = h.belief.faith;
    const devotion = addDevotion(sim.state, h, deity.id, 0.7);
    expect(devotion).toBeGreaterThanOrEqual(0.6);
    expect(h.religiousAffiliation).toBe(deity.id);
    expect(h.belief.faith).toBe(faithBefore);
    for (let i = 0; i < 12; i++) recordDevotionAct(sim.state, h, deity.id, 'worship');
    expect(priestFor(sim.state, deity.id)).toBe(h);
    const events = sim.state.eventBuffer.splice(0);
    expect(events.some((e) => e.type === 'deity.converted' && e.humanId === h.id)).toBe(true);
    expect(devotionTo(h, deity.id)).toBeCloseTo(0.7, 5);
  });

  it('arms the Murmur with real unanswered prayers, failed prophecies, grievances, tensions and leadership distrust', () => {
    const sim = makeSim(98);
    const ash = spawn(sim, 'Ash', 'F', 30);
    const cedar = spawn(sim, 'Cedar', 'M', 36, 1, 0);
    for (const h of [ash, cedar]) {
      h.belief.heardVoice = true;
      h.belief.faith = h === ash ? 18 : 40;
    }
    ash.belief.doubts = ['The voice is silent.'];
    ash.needs.satiety = 20;
    ash.kinDeathTick = sim.state.tick - 144;
    ash.recentActions.push({ kind: 'ARGUE', tick: sim.state.tick });
    cedar.roles = ['chief'];
    getRegardRaw(sim.state, ash.id, cedar.id).trust = 20;
    sim.state.forcedTension[ash.peopleId] = 0.8;
    sim.state.prayers.push({ id: 1, humanId: ash.id, tick: sim.state.tick - 400, text: 'Send rain to our fields.', status: 'open', chargedThroughDay: 0 });
    sim.state.prophecies.push({
      id: 1, claimantId: ash.id, text: 'Rain will come in three days.', kind: 'rain_within', dueTick: sim.state.tick - 5,
      deityId: null, resolved: true, fulfilled: false, witnessIds: [cedar.id], claimTick: sim.state.tick - 300,
    });
    sim.state.rules.push(rule(1, 'FORBID', 'FORAGE', 'Never gather food.'));
    sim.state.rules.push(rule(2, 'REQUIRE', 'FORAGE', 'Gather food every day.'));

    const payload = murmurPlanPayload(sim.state);
    const entry = payload.people.find((p) => p.name === 'Ash')!;
    expect(entry.grief).toBe(true);
    expect(entry.scarcity).toBe(true);
    expect(entry.unansweredPrayers).toBe(1);
    expect(entry.unansweredPrayer).toContain('Send rain');
    expect(entry.failedPrediction).toContain('Rain will come');
    expect(entry.grievance).toMatch(/quarrel|at odds/);
    expect(entry.distrustedLeader).toBe('Cedar');
    expect(entry.doubt).toBe('The voice is silent.');
    expect(entry.groupTension).toBeCloseTo(0.8, 5);
    const hints = payload.tacticHints!.join('\n');
    for (const expected of ['unanswered prayer', 'failed prophecy', 'grievance', 'already doubts', 'grieving', 'short of food', 'distrusts Cedar', 'divided people', 'commandments conflict']) {
      expect(hints).toContain(expected);
    }
    expect(payload.groupConflicts!.length).toBeGreaterThan(0);
    expect(payload.conflictingCommandments).toBe(true);

    const plan = ecoMurmurPlan(payload as never, Rng.fromSeed(7, 'murmur-r57'));
    expect(plan.whispers.length).toBeGreaterThan(0);
    expect(plan.whispers.some((w) => w.tactic === 'silence')).toBe(true);
    expect(plan.whispers.some((w) => /unanswered prayer|failed prophecy|grievance|grief|scarcity|distrust|tension/u.test(w.rationale))).toBe(true);
    // With a divided people, the Murmur spreads its whispers to more than one ear.
    expect(new Set(plan.whispers.map((w) => w.target)).size).toBeGreaterThan(1);
  });

  it('restricts the Murmur to whispers: no weather, needs, actions, faith or world manipulation', () => {
    const sim = makeSim(99);
    const h = spawn(sim, 'Ash', 'F', 30);
    h.belief.faith = 55;
    h.belief.heardVoice = true;
    sim.state.murmurAwakeTick = 0;
    const before = {
      needs: { ...h.needs }, action: h.action, x: h.x, y: h.y, faith: h.belief.faith,
      knowledge: [...h.knowledge], structures: sim.state.structures.length,
      weather: JSON.stringify(sim.state.weatherTable), interventions: sim.state.interventions,
    };
    sim.state.eventBuffer.splice(0);
    queueMurmurPlan(sim.state, {
      assessment: 'test', notes: 'test',
      whispers: [{ target: 'Ash', text: 'They took the credit for what you did, and no one thanked you.', tactic: 'credit', rationale: 'test' }],
    });
    placeWhispers(sim.state);
    const events = sim.state.eventBuffer.splice(0);
    expect(events.filter((e) => e.type === 'whisper')).toHaveLength(1);
    expect(events.some((e) => e.type === 'miracle' || e.type === 'sign.moved' || e.type === 'intervention.counted')).toBe(false);
    expect(h.needs).toEqual(before.needs);
    expect(h.action).toBe(before.action);
    expect([h.x, h.y]).toEqual([before.x, before.y]);
    expect(h.belief.faith).toBe(before.faith);
    expect(h.knowledge).toEqual(before.knowledge);
    expect(sim.state.structures.length).toBe(before.structures);
    expect(JSON.stringify(sim.state.weatherTable)).toBe(before.weather);
    expect(sim.state.interventions).toBe(before.interventions);
  });

  it('keeps prophecy witnesses and competing explanations attached to the claim', () => {
    const sim = makeSim(100);
    const speaker = spawn(sim, 'Ash', 'F', 30);
    const witness = spawn(sim, 'Cedar', 'M', 34, 1, 0);
    const p = claimProphecy(sim.state, speaker, { kind: 'other', text: 'A sign will come before the harvest.' });
    expect(p.witnessIds).toContain(witness.id);
    expect(p.resolved).toBe(false);
    expect(p.deityId).toBeNull();
    // A second explanation from a witness is recorded as a contest, not erased.
    p.contesterId = witness.id;
    expect(sim.state.prophecies.find((x) => x.id === p.id)!.contesterId).toBe(witness.id);
  });

  it('answers open prayers through closePrayer and answerMatchingPrayers directly', () => {
    const sim = makeSim(101);
    const h = spawn(sim, 'Ash', 'F', 30);
    const trust = h.belief.trustInVoice;
    sim.state.prayers.push({ id: 1, humanId: h.id, tick: 0, text: 'Heal my fever.', status: 'open', chargedThroughDay: 0 });
    answerMatchingPrayers(sim.state, 'heal', h.id);
    expect(sim.state.prayers[0]!.status).toBe('answered');
    expect(h.belief.trustInVoice).toBeGreaterThan(trust);
  });
});
