// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
// C-DAYS §4 and C-ECO: twelve characters, and a day that fits each. The simulation calls people "hardworking", "kind" and
// "afraid"; up to v1.2.0 the engine looked for "diligent", "gentle" and "anxious", so 5 of its 12 characters were never
// seen in a game and 4 people in 10 were taken for "curious". And whoever had no pressing need planned the same day as
// everybody else: explore in the morning.
import { ACTION_KINDS, type MindRequest, type PersonContext, type Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { EcoEngine, PROFILES, PlanOut, extractFeatures, loadCorpus, profileOf } from '../index.js';
import { canSpeakOf, needsOf } from '../eco/known.js';

const engine = new EcoEngine(loadCorpus());
const PERSON: PersonContext = {
  id: 7, name: 'Ash', sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the Meadow folk', traitsText: 'even-tempered',
  needsText: 'well fed', mood: 10, knowledge: ['STONE_TOOLS'], roles: [], inventoryText: 'berries (3)', planText: null,
  creatorText: 'You have never heard the voice.', deitiesText: 'none', relationshipsText: 'Cedar (partner, trusts deeply)',
  sharedWords: [], lifeSummary: 'Born by the river.', peopleKnowledge: ['STONE_TOOLS'],
};
const SITUATION: Situation = {
  tick: 5760, calendarText: 'Year 1, summer, day 11, morning', weatherText: 'Clear; warm.', placeText: 'the meadow',
  nearbyText: 'Cedar (partner), 2 steps away', recentEventsText: [],
};
type Plan = { intentions: Array<{ action: string; when: string; why: string }> };

function plans(person: Partial<PersonContext>, situation: Partial<Situation> = {}, n = 200): Plan[] {
  return Array.from({ length: n }, (_, i) => {
    const req = {
      id: `plan:${i}`, worldId: 'w_plans', kind: 'PLAN', tier: 'fast', priority: 3, createdTick: 5760, expiresTick: 5904, subjects: [7],
      persons: [{ ...PERSON, ...person }], situation: { ...SITUATION, ...situation }, payload: {}, memoryQuery: 'river',
    } as MindRequest;
    return PlanOut.parse(engine.complete(req, [], extractFeatures(req, [], 42))) as Plan;
  });
}
/** In how many of a hundred plans somebody means to do this. */
const share = (list: Plan[], ...actions: string[]): number =>
  (100 * list.filter((p) => p.intentions.some((i) => actions.includes(i.action))).length) / list.length;

describe('C-ECO: twelve characters', () => {
  it("knows each of them by the simulation's own words", () => {
    const seen: Record<string, string> = {
      curious: 'very curious, rarely kind, rarely afraid', curious_proud: 'very curious, very proud, rarely afraid',
      gentle: 'very kind, rarely brave, rarely sociable', gentle_anxious: 'very kind, very afraid, rarely proud',
      proud: 'very proud, rarely curious, very hardworking', proud_brave: 'very proud, very brave', anxious: 'very afraid, rarely brave',
      sociable: 'rarely hardworking, very sociable, very brave', diligent: 'very hardworking, very kind, very curious',
      brave: 'very brave, very kind, very afraid', quiet: 'rarely sociable, rarely kind, rarely curious', balanced: 'even-tempered',
    };
    expect(Object.keys(seen).sort()).toEqual([...PROFILES].sort());
    for (const [profile, traitsText] of Object.entries(seen)) expect(profileOf({ ...PERSON, traitsText }), traitsText).toBe(profile);
    expect(profileOf({ ...PERSON, traitsText: 'rarely afraid, rarely kind, rarely brave' })).toBe('balanced');
  });
});

describe('C-DAYS 4: a day that fits the person', () => {
  const curious = plans({ traitsText: 'very curious, rarely afraid' });
  const hardworking = plans({ traitsText: 'very hardworking, rarely proud' });
  const sociable = plans({ traitsText: 'very sociable, rarely proud' });
  const afraid = plans({ traitsText: 'very afraid, rarely brave' });

  it('the curious go exploring, the hardworking work, the sociable look for company', () => {
    expect(share(curious, 'EXPLORE')).toBeGreaterThan(50);
    expect(share(afraid, 'EXPLORE')).toBeLessThan(15);
    expect(share(hardworking, 'GATHER_WOOD', 'GATHER_STONE', 'CRAFT', 'FORAGE')).toBeGreaterThan(80);
    expect(share(sociable, 'TALK')).toBeGreaterThan(50);
    expect(share(sociable, 'TALK')).toBeGreaterThan(share(hardworking, 'TALK') * 2);
  });

  it('elders teach and talk, and leave the long walks to others', () => {
    const elders = plans({ stage: 'elder', ageYears: 66 });
    const adults = plans({});
    expect(share(elders, 'TEACH')).toBeGreaterThan(share(adults, 'TEACH') * 2);
    expect(share(elders, 'EXPLORE')).toBe(0);
    expect(share(plans({ stage: 'adolescent', ageYears: 14 }), 'TEACH')).toBe(0);
  });

  it('winter and rain keep people at home, and the harvest months send them out for food', () => {
    const winter = { calendarText: 'Year 1, winter, day 11, morning', weatherText: 'Snow; cold.' };
    const traitsText = 'very curious, rarely afraid';
    expect(share(plans({ traitsText }, winter), 'EXPLORE', 'SIT_BY_WATER')).toBe(0);
    expect(share(plans({ traitsText }, { weatherText: 'Rain; cool.' }), 'EXPLORE')).toBe(0);
    const autumn = { calendarText: 'Year 1, autumn, day 11, morning' };
    expect(share(plans({}, autumn), 'FORAGE')).toBeGreaterThan(share(plans({}), 'FORAGE') * 1.3);
  });

  it('nobody plans to fetch what they are already carrying', () => {
    const laden = plans({ traitsText: 'very hardworking, rarely proud', inventoryText: 'wood (8), stone (4)' });
    expect(share(laden, 'GATHER_WOOD', 'GATHER_STONE')).toBe(0);
    expect(share(plans({ traitsText: 'very brave' }), 'HUNT')).toBe(0);
    expect(share(plans({ traitsText: 'very brave', inventoryText: 'spear (1)', peopleKnowledge: ['SPEAR'] }), 'HUNT')).toBeGreaterThan(20);
  });

  it('what presses comes first', () => {
    for (const [needsText, action] of [['very hungry', 'FORAGE'], ['very thirsty', 'DRINK'], ['very tired', 'REST'], ['a little lonely', 'TALK']] as const) {
      for (const p of plans({ needsText }, {}, 40)) expect(p.intentions[0]!.action, needsText).toBe(action);
    }
  });

  it('steps come in the order of the day, each one once, with a reason that can be read', () => {
    const order = ['morning', 'midday', 'afternoon', 'evening', 'night'];
    const reasons = new Set<string>();
    const kinds = new Set<string>();
    for (const p of [...curious, ...hardworking, ...sociable, ...afraid]) {
      const { intentions } = p;
      expect(intentions.length).toBeLessThanOrEqual(3);
      expect(new Set(intentions.map((i) => i.action)).size).toBe(intentions.length);
      const at = intentions.map((i) => order.indexOf(i.when));
      expect(at).toEqual([...at].sort((a, b) => a - b));
      for (const i of intentions) {
        expect(ACTION_KINDS).toContain(i.action);
        expect(i.why).toMatch(/^\S.{8,90}[^\s.,]$/);
        expect(canSpeakOf(needsOf(i.why), new Set(['STONE_TOOLS'])), i.why).toBe(true);
        reasons.add(i.why);
      }
      kinds.add(intentions.map((i) => i.action).join('+'));
    }
    expect(reasons.size).toBeGreaterThan(30);
    expect(kinds.size).toBeGreaterThan(60);
  });
});
