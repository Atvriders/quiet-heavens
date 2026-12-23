import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { giveBirth, kill, lifeDaily } from '../humans/life.js';
import {
  childPlansDaily,
  familyEducationDaily,
  familyMembersFor,
  familyTraditionsFor,
  householdsDaily,
  inheritFamilyBeliefsDaily,
  orphanCareDaily,
  registerBirthBonds,
  relationshipDramaDaily,
  rememberDeadDaily,
} from '../family/family.js';
import { ensureTie, getRegardRaw, hasRivalNear, keepCompany } from '../social/relationships.js';

function makeSim(seed = 81): Sim {
  return Sim.create({ worldId: `w_r5family_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'family' } as never });
}

function spawn(sim: Sim, name: string, sex: 'F' | 'M', _index = 0, ageYears = 25): Human {
  const [mx, my] = sim.state.map!.meadow;
  for (let r = 0; r < 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        try {
          const id = sim.createHuman({ name, sex, x: mx + dx, y: my + dy, ageYears, surprise: false }).humanId;
          return sim.state.humans.find((h) => h.id === id)!;
        } catch {
          // next
        }
      }
    }
  }
  throw new Error('no room');
}

function couple(sim: Sim, motherName: string, fatherName: string): { mother: Human; father: Human } {
  const mother = spawn(sim, motherName, 'F', 0);
  const father = spawn(sim, fatherName, 'M', 1);
  const household = { id: sim.state.households.length + 1, peopleId: mother.peopleId, memberIds: [mother.id, father.id], homeStructureId: null, createdTick: sim.state.tick };
  sim.state.households.push(household);
  mother.householdId = household.id;
  father.householdId = household.id;
  mother.partnerId = father.id;
  father.partnerId = mother.id;
  father.x = mother.x;
  father.y = mother.y;
  father.homeX = mother.homeX;
  father.homeY = mother.homeY;
  return { mother, father };
}

function makeChild(sim: Sim, mother: Human, father: Human | null, ageYears: number): Human {
  mother.pregnantUntilTick = sim.state.tick;
  giveBirth(sim.state, mother);
  const child = sim.state.humans[sim.state.humans.length - 1]!;
  child.birthTick = sim.state.tick - ageYears * TICKS_PER_YEAR;
  registerBirthBonds(sim.state, child, mother, father);
  return child;
}

describe('R5.5 family, children and relationships', () => {
  it('forms parent, child and sibling bonds and keeps a family tree after death', () => {
    const sim = makeSim();
    const { mother, father } = couple(sim, 'Ash', 'Briar');
    const first = makeChild(sim, mother, father, 8);
    const second = makeChild(sim, mother, father, 4);
    expect(first.parents).toEqual([mother.id, father.id]);
    expect(first.householdId).toBe(mother.householdId);
    expect(getRegardRaw(sim.state, mother.id, first.id).affinity).toBeGreaterThanOrEqual(65);
    expect(getRegardRaw(sim.state, first.id, mother.id).trust).toBeGreaterThanOrEqual(70);
    expect(getRegardRaw(sim.state, first.id, second.id).affinity).toBeGreaterThan(0);
    const fam = familyMembersFor(sim.state, first);
    expect(fam.some((m) => m.id === mother.id && m.relation === 'parent' && m.alive)).toBe(true);
    expect(fam.some((m) => m.id === second.id && m.relation === 'sibling')).toBe(true);

    const story = {
      id: 1,
      originKind: 'event' as const,
      originalText: 'The first fire on the shore.',
      originTick: 0,
      importance: 9,
      versions: [{ holderId: mother.id, text: 'The first fire on the shore.', fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false }],
    };
    sim.state.stories.push(story);
    kill(sim.state, mother, 'illness');
    // Story passed to the children with reduced fidelity.
    const heir = story.versions.find((v) => v.holderId === first.id);
    expect(heir).toBeDefined();
    expect(heir!.fidelity).toBeCloseTo(0.9, 5);
    expect(heir!.fromId).toBe(mother.id);
    expect(sim.state.eventBuffer.some((e) => e.type === 'story.inherited')).toBe(true);
    expect(first.recentMoments.some((m) => m.includes('Ash'))).toBe(true);
    // Dead parent remains visible in the family tree and in relationships.
    const after = familyMembersFor(sim.state, first);
    const deadParent = after.find((m) => m.id === mother.id)!;
    expect(deadParent.alive).toBe(false);
    expect(deadParent.deathCause).toBe('illness');
    const detail = sim.views.human(first.id);
    expect(detail.family?.some((m) => m.id === mother.id && !m.alive)).toBe(true);
    expect(detail.relationships.some((r) => r.otherId === mother.id && r.alive === false)).toBe(true);
    // And the family survives a save/restore cycle.
    const restored = Sim.restore(sim.snapshot());
    const restoredFirst = restored.state.humans.find((h) => h.id === first.id)!;
    expect(familyMembersFor(restored.state, restoredFirst).some((m) => m.id === mother.id && !m.alive)).toBe(true);
  });

  it('teaches children gradually from parents and develops their own personalities', () => {
    const sim = makeSim(82);
    const { mother, father } = couple(sim, 'Cedar', 'Dune');
    const child = makeChild(sim, mother, father, 8);
    mother.knowledge = ['FIRE', 'SHELTER', 'WRITING'];
    mother.skills.foraging = 50;
    mother.traits.curiosity = 0.9;
    child.traits.curiosity = 0.2;
    child.knowledge = [];
    const traitBefore = child.traits.curiosity;
    familyEducationDaily(sim.state);
    expect(child.skills.foraging).toBeGreaterThan(0);
    expect(child.traits.curiosity).toBeGreaterThan(traitBefore);
    for (let i = 0; i < 80; i++) {
      sim.state.tick += 5 * TICKS_PER_DAY;
      familyEducationDaily(sim.state);
    }
    expect(child.knowledge.includes('FIRE') || child.knowledge.includes('SHELTER')).toBe(true);
    // Writing is an adult topic, not taught to an 8-year-old.
    expect(child.knowledge).not.toContain('WRITING');
    expect(sim.state.eventBuffer.some((e) => e.type === 'family.taught')).toBe(true);
    expect(familyTraditionsFor(sim.state, child).length).toBeGreaterThan(0);
    // Once older, the same child can learn writing.
    child.birthTick = sim.state.tick - 12 * TICKS_PER_YEAR;
    for (let i = 0; i < 120 && !child.knowledge.includes('WRITING'); i++) {
      sim.state.tick += 5 * TICKS_PER_DAY;
      familyEducationDaily(sim.state);
    }
    expect(child.knowledge).toContain('WRITING');
    // The family tradition is now part of the child's history.
    expect(familyTraditionsFor(sim.state, child).some((t) => t.discovery === 'WRITING')).toBe(true);
  });

  it('gives children age-appropriate plans and lets parents shape their beliefs', () => {
    const sim = makeSim(83);
    const { mother, father } = couple(sim, 'Elm', 'Fern');
    const little = makeChild(sim, mother, father, 4);
    const child = makeChild(sim, mother, father, 8);
    const teen = makeChild(sim, mother, father, 14);
    childPlansDaily(sim.state);
    expect(little.planSteps.length).toBeGreaterThan(0);
    expect(little.planSteps.some((s) => s.action === 'PLAY')).toBe(true);
    expect(child.planSteps.some((s) => s.action === 'EXPLORE' || s.action === 'FORAGE')).toBe(true);
    expect(teen.planSteps.some((s) => s.action === 'GATHER_WOOD')).toBe(true);
    for (const h of [little, child, teen]) {
      for (const s of h.planSteps) {
        expect(s.source).toBe('template');
        expect(s.why).toBeTruthy();
      }
    }
    // A mind-provided plan is not overwritten.
    child.planSteps = [{ action: 'TALK', when: 'morning', target: null, source: 'llm', why: 'I will speak with my mother.' }];
    childPlansDaily(sim.state);
    expect(child.planSteps).toHaveLength(1);
    expect(child.planSteps[0]!.source).toBe('llm');

    mother.belief.stance = 0.8;
    mother.belief.trustInVoice = 60;
    mother.belief.faith = 40;
    father.belief.stance = 0.4;
    father.belief.trustInVoice = 40;
    father.belief.faith = 20;
    const ageSix = makeChild(sim, mother, father, 6);
    inheritFamilyBeliefsDaily(sim.state);
    expect(ageSix.beliefsInherited).toBe(true);
    expect(ageSix.belief.stance).toBeCloseTo(0.3, 5);
    expect(ageSix.belief.trustInVoice).toBeCloseTo(25, 5);
    expect(sim.state.eventBuffer.some((e) => e.type === 'family.beliefs_inherited')).toBe(true);
  });

  it('cares for orphans, remembers the dead and keeps household homes', () => {
    const sim = makeSim(84);
    const { mother, father } = couple(sim, 'Glen', 'Heath');
    const child = makeChild(sim, mother, father, 5);
    const carer = spawn(sim, 'Ivy', 'F', 2);
    const house = { id: sim.state.households.length + 1, peopleId: carer.peopleId, memberIds: [carer.id], homeStructureId: null, createdTick: sim.state.tick };
    sim.state.households.push(house);
    carer.householdId = house.id;
    house.memberIds = [carer.id];
    kill(sim.state, mother, 'illness');
    kill(sim.state, father, 'illness');
    house.memberIds = [carer.id];
    sim.state.households = sim.state.households.filter((hh) => hh.id === house.id || hh.memberIds.some((id) => sim.state.humans.find((h) => h.id === id)?.alive));
    // Attach a roof to the carer's household.
    const roof = { id: 900, kind: 'lean_to', x: carer.homeX, y: carer.homeY, progress: 100, condition: 80, builtTick: 0, builderId: carer.id, litUntilTick: null, ownerId: null, data: {} };
    sim.state.structures.push(roof as never);
    householdsDaily(sim.state);
    expect(house.homeStructureId).toBe(900);
    const adopted = orphanCareDaily(sim.state);
    expect(adopted).toBeGreaterThanOrEqual(0);
    expect(child.carerId).not.toBeNull();
    expect(sim.state.eventBuffer.some((e) => e.type === 'family.adopted')).toBe(true);
    // Remembrance on the day of death and on the anniversary.
    child.emotionBias = 0;
    rememberDeadDaily(sim.state);
    expect(child.emotionBias).toBeLessThan(0);
    expect(child.recentMoments.some((m) => m.includes('Glen'))).toBe(true);
    const eventsBefore = sim.state.eventBuffer.filter((e) => e.type === 'family.remembrance').length;
    sim.state.tick += Math.round(TICKS_PER_YEAR / TICKS_PER_DAY) * TICKS_PER_DAY;
    rememberDeadDaily(sim.state);
    expect(sim.state.eventBuffer.filter((e) => e.type === 'family.remembrance').length).toBeGreaterThan(eventsBefore);
  });

  it('forms friendships, rivalries, reconciles them and stirs jealousy', () => {
    const sim = makeSim(85);
    const a = spawn(sim, 'Juniper', 'F', 0);
    const b = spawn(sim, 'Kite', 'M', 1);
    b.x = a.x;
    b.y = a.y;
    const ra = getRegardRaw(sim.state, a.id, b.id);
    const rb = getRegardRaw(sim.state, b.id, a.id);
    ra.affinity = 50;
    rb.affinity = 50;
    ra.trust = 40;
    rb.trust = 40;
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.familiarity = 35;
    relationshipDramaDaily(sim.state);
    expect(tie.bond).toBe('friend');
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.friends')).toBe(true);

    ra.affinity = -30;
    ra.trust = 10;
    relationshipDramaDaily(sim.state);
    expect(tie.bond).toBe('rival');
    expect(hasRivalNear(sim.state, a, 2)).toBe(true);
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.rivals')).toBe(true);
    // Kind company slowly reconciles.
    ra.affinity = -2;
    rb.affinity = -2;
    ra.trust = 28;
    rb.trust = 28;
    keepCompany(sim.state, a, b);
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.reconciled')).toBe(true);
    expect(tie.bond).not.toBe('rival');

    // Jealousy: a partner shows marked affection toward another.
    const c = spawn(sim, 'Lark', 'F', 2);
    c.x = b.x;
    c.y = b.y;
    a.partnerId = b.id;
    b.partnerId = a.id;
    getRegardRaw(sim.state, a.id, b.id).affinity = 20;
    getRegardRaw(sim.state, a.id, c.id).affinity = 70;
    ensureTie(sim.state, a.id, c.id).familiarity = 50;
    const trustBefore = getRegardRaw(sim.state, b.id, a.id).trust;
    b.emotionBias = 0;
    relationshipDramaDaily(sim.state);
    expect(getRegardRaw(sim.state, b.id, a.id).trust).toBeLessThan(trustBefore);
    expect(sim.state.eventBuffer.some((e) => e.type === 'relationship.jealousy')).toBe(true);
  });
});

it('requires a reciprocal, age-eligible pair in a shared household before conception', () => {
  for (const situation of ['separate', 'widowed', 'older', 'together']) {
    const sim = makeSim(92);
    const { mother, father } = couple(sim, 'Birch', 'Ash');
    for (const h of [mother, father]) {
      h.needs.satiety = 90;
      h.needs.health = 90;
    }
    if (situation === 'separate') mother.householdId = father.householdId = null;
    if (situation === 'widowed') father.partnerId = null;
    if (situation === 'older') father.birthTick = -66 * TICKS_PER_YEAR;
    lifeDaily(sim.state, { conceptionChance: 1 });
    expect(mother.pregnantUntilTick !== null).toBe(situation === 'together');
  }
});
