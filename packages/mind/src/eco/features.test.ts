import type { MindRequest, PersonContext, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { extractFeatures } from './features.js';
import { fillWhisperSlots } from './murmur.js';

const PERSON: PersonContext = {
  id: 7,
  name: 'Ash',
  sex: 'F',
  ageYears: 30,
  stage: 'adult',
  peopleName: 'the Meadow folk',
  traitsText: 'very curious, patient, rarely afraid',
  needsText: 'a little thirsty',
  mood: 10,
  knowledge: ['FARMING'],
  roles: [],
  inventoryText: 'berries (3)',
  planText: null,
  creatorText: 'You have never heard the voice.',
  deitiesText: 'none',
  relationshipsText: 'Cedar (partner, trusts deeply)',
  sharedWords: [],
  lifeSummary: 'Born by the river.',
};

const SITUATION: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, morning',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: [],
};

describe('P11.4 slot values in speech (C-ECO-R3 §6b)', () => {
  it('achievement and discovery slot values are lowercase', () => {
    const req: MindRequest = {
      id: 'features:discovery',
      worldId: 'w_features',
      kind: 'CONVERSE_SCENE',
      tier: 'fast',
      priority: 2,
      createdTick: 400,
      expiresTick: 500,
      subjects: [PERSON.id, 8],
      persons: [PERSON, { ...PERSON, id: 8, name: 'Cedar', sex: 'M' }],
      situation: SITUATION,
      payload: {},
      memoryQuery: 'river',
    };
    const view = extractFeatures(req, [], 42);
    expect(view.slots.discovery).toBe('farming');
    // The Murmur's achievement slot reads "learned farming", never "learned FARMING".
    const filled = fillWhisperSlots('{name} is proud of what they did: {achievement}.', {
      name: 'Ash',
      faith: 30,
      knowsCreator: true,
      latestAchievement: 'learned FARMING',
    });
    expect(filled).toBe('Ash is proud of what they did: learned farming.');
    expect(filled).not.toContain('FARMING');
  });
});
