import type { MindRequest, PersonContext, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';

const corpus = loadCorpus();
const engine = new EcoEngine(corpus);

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
  knowledge: ['FIRE', 'SHELTER'],
  roles: [],
  inventoryText: 'berries (3)',
  planText: null,
  creatorText: 'You have never heard the voice.',
  deitiesText: 'none',
  relationshipsText: 'Cedar (partner, trusts deeply); Tam (child, loves)',
  sharedWords: [],
  lifeSummary: 'Born by the river.',
};

const SITUATION: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, morning',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: ['Rain fell all night.'],
};

function sceneRequest(id: string): MindRequest {
  return {
    id,
    worldId: 'w_scene',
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
}

describe('P11.3 scene shape (C-ECO-R3 §5b)', () => {
  it('an opener with p 0.6 and a closer with p 0.5 over 1,000 seeded scenes', () => {
    let scenes = 0;
    let openers = 0;
    let closers = 0;
    const partOf = (fragmentId: string): string => corpus.fragments.find((f) => f.id === fragmentId)?.part ?? '';
    for (let i = 0; i < 1000; i++) {
      const req = sceneRequest(`scene-shape:${i}`);
      const view = extractFeatures(req, [], 42);
      const out = engine.complete(req, [], view) as {
        lines: Array<{ text: string; parts?: Array<{ fragmentId: string }> }>;
      };
      scenes += 1;
      const first = out.lines[0]?.parts?.[0]?.fragmentId ?? '';
      const last = out.lines[out.lines.length - 1]?.parts?.[0]?.fragmentId ?? '';
      if (partOf(first) === 'opener') openers += 1;
      if (partOf(last) === 'closer') closers += 1;
    }
    const openerRate = openers / scenes;
    const closerRate = closers / scenes;
    console.log(`scene shape over ${scenes}: opener ${(openerRate * 100).toFixed(1)}%, closer ${(closerRate * 100).toFixed(1)}%`);
    expect(openerRate).toBeGreaterThanOrEqual(0.55);
    expect(openerRate).toBeLessThanOrEqual(0.65);
    expect(closerRate).toBeGreaterThanOrEqual(0.45);
    expect(closerRate).toBeLessThanOrEqual(0.55);
  }, 180_000);
});
