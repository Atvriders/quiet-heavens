// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-ECO-R4 §7: nobody talks about a thing that their people have not worked out yet. In v1.2.0 somebody could say
// "Goat meat is tough, Fern. Cook it slow." on the first morning of the world, before anybody had fire, goats or a pot.
import { DISCOVERIES, Rng, type MindKind, type MindRequest, type PersonContext, type Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { EcoEngine, PROFILES, extractFeatures, loadCorpus } from '../index.js';
import { ecoMurmurPlan } from '../templates/murmur.js';
import { canSpeakOf, needsOf } from '../eco/known.js';
import type { EcoWorldView } from '../eco/types.js';

const corpus = loadCorpus();
const engine = new EcoEngine(corpus);
const FAITH = ['unknowing', 'doubting', 'low', 'mid', 'high'];
const PERSON: PersonContext = {
  id: 7, name: 'Ash', sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the Meadow folk', traitsText: 'very curious',
  needsText: 'a little thirsty', mood: 10, knowledge: [], roles: [], inventoryText: 'berries (3)', planText: null,
  creatorText: 'You have heard the voice.', deitiesText: 'none', relationshipsText: 'Cedar (partner, trusts deeply)',
  sharedWords: [], lifeSummary: 'Born by the river.', peopleKnowledge: [],
};
const CEDAR: PersonContext = { ...PERSON, id: 8, name: 'Cedar', sex: 'M', relationshipsText: 'Ash (partner, trusts deeply)' };
const SITUATION: Situation = {
  tick: 400, calendarText: 'Year 1, spring, day 3, morning', weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford', nearbyText: 'Cedar (partner), 2 steps away', recentEventsText: [],
};

interface Said { text: string }
function ask<T>(kind: MindKind, id: string, persons: PersonContext[], payload: Record<string, unknown> = {}, over: Partial<EcoWorldView> = {}, nearbyText = SITUATION.nearbyText): T {
  const req = {
    id, worldId: 'w_known', kind, tier: 'fast', priority: 2, createdTick: 400, expiresTick: 500, subjects: persons.map((p) => p.id),
    persons, situation: { ...SITUATION, nearbyText }, payload, memoryQuery: 'river',
  } as MindRequest;
  return engine.complete(req, [], { ...extractFeatures(req, [], 42), ...over }) as T;
}
/** Everything people say, pray and think over many moments, for every profile and faith. */
function spoken(knows: Partial<PersonContext>, rounds = 12): string[] {
  const [a, b] = [{ ...PERSON, ...knows }, { ...CEDAR, ...knows }];
  const out: string[] = [];
  for (let i = 0; i < rounds; i++) for (const [p, profile] of PROFILES.entries()) for (const faithBand of FAITH) {
    const id = `known:${i}:${p}:${faithBand}`;
    out.push(...ask<{ lines: Said[] }>('CONVERSE_SCENE', id, [a, b], {}, { profile, faithBand }).lines.map((l) => l.text));
    out.push(ask<{ says: string }>('CONVERSE_TURN', id, [a, b], {}, { profile, faithBand }).says);
    const plan = ask<{ thought: string; prayer: string | null }>('PLAN', id, [a], {}, { profile, faithBand });
    out.push(plan.thought, plan.prayer ?? '');
    if (faithBand !== 'unknowing') out.push(ask<{ reply: string }>('REPLY', id, [a], { creatorMessage: 'Hello.' }, { profile, faithBand }).reply);
  }
  return out;
}

describe('C-ECO-R4 §7: people speak of what they know', () => {
  it('knows which discoveries a line depends on', () => {
    expect(needsOf('Smell that, Fern? Fish on the coals, and every bit of it ours.')).toEqual([['FIRE'], ['FISHING', 'SPEAR', 'BASKETRY']]);
    expect(needsOf('Goat meat is tough, Fern. Cook it slow.')).toEqual([['COOKING'], ['DOMESTICATION']]);
    expect(needsOf('Our roof leaks in the rain and bakes in the sun.')).toEqual([['SHELTER', 'HUT']]);
    expect(needsOf('We have a temple, and the god has a house.')).toEqual([['SHELTER', 'HUT'], ['MASONRY']]);
    for (const wild of ['Quick, the wild goats are up on the ridge!', 'The grain is ready by the ford.', 'Today I keep near shelter.', 'Will you sing to me, Ash?']) {
      expect(needsOf(wild), wild).toEqual([]);
    }
    expect(canSpeakOf([['FISHING', 'SPEAR', 'BASKETRY']], new Set(['SPEAR']))).toBe(true);
    expect(canSpeakOf([['FIRE'], ['COOKING']], new Set(['FIRE']))).toBe(false);
  });

  it('people who know nothing yet never mention fire, huts, goats or anything else to be discovered', () => {
    const lines = spoken({});
    expect(lines.length).toBeGreaterThan(3500);
    expect(lines.filter((t) => !canSpeakOf(needsOf(t), new Set())).slice(0, 5)).toEqual([]);
    // They still have plenty to say.
    expect(new Set(lines).size).toBeGreaterThan(900);
  }, 60_000);

  it('once one person in the village knows how, everybody there can talk about it', () => {
    const fire = (list: string[]): number => list.filter((t) => /\bfires?\b/i.test(t)).length;
    const village = spoken({ peopleKnowledge: ['FIRE'] }, 6);
    expect(fire(village)).toBeGreaterThan(20);
    expect(village.filter((t) => !canSpeakOf(needsOf(t), new Set(['FIRE'])))).toEqual([]);
    const all = spoken({ peopleKnowledge: [...DISCOVERIES] }, 6);
    expect(all.filter((t) => needsOf(t).length > 0).length).toBeGreaterThan(150);
  }, 60_000);

  it('what happened, what stands nearby and what the message names can be talked about', () => {
    const says = (payload: Record<string, unknown>, nearbyText?: string): string[] => Array.from({ length: 200 }, (_, i) =>
      ask<{ memory: Said }>('REACT', `seen:${i}`, [PERSON], payload, { profile: PROFILES[i % PROFILES.length]! }, nearbyText).memory.text);
    const burned = says({ eventText: 'They marked our door in the night.' });
    expect(burned.filter((t) => /\bdoor\b/.test(t)).length).toBeGreaterThan(10);
    const scene = Array.from({ length: 400 }, (_, i) =>
      ask<{ lines: Said[] }>('CONVERSE_SCENE', `near:${i}`, [PERSON, CEDAR], {}, {}, 'Cedar (partner), 2 steps away; Fire pit, Hut').lines).flat();
    expect(scene.filter((l) => /\b(?:fires?|roofs?|huts?)\b/i.test(l.text)).length).toBeGreaterThan(5);
    expect(scene.filter((l) => /\b(?:pots?|temples?|goats?)\b/i.test(l.text))).toEqual([]);
    const told = { persons: [PERSON], situation: SITUATION, kind: 'REPLY', createdTick: 400, payload: { creatorMessage: 'Build a hut with a good roof.' } } as unknown as MindRequest;
    expect([...extractFeatures(told, [], 42).known!].sort()).toEqual(['HUT', 'SHELTER']);
  }, 60_000);

  it('the Murmur does not whisper about unheard-of things either', () => {
    const whispers = (known: string[]): string[] => Array.from({ length: 40 }, (_, i) =>
      ecoMurmurPlan({ people: [{ name: 'Ash', faith: 20, knowsCreator: true }], whispersAvailable: 9, known }, Rng.fromSeed(i, 'whisper'), corpus.fragments)
        .whispers.map((w) => w.text)).flat();
    expect(whispers([]).length).toBeGreaterThan(300);
    expect(whispers([]).filter((t) => needsOf(t).length > 0)).toEqual([]);
    expect(whispers([...DISCOVERIES]).filter((t) => needsOf(t).length > 0).length).toBeGreaterThan(20);
  });
});
