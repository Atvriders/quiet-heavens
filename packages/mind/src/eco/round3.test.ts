import type { MemoryItem, MindRequest, PersonContext, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../schemas.js';
import { loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures, eventClassOf } from './features.js';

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
  relationshipsText: 'Cedar (partner, trusts deeply)',
  sharedWords: [],
  lifeSummary: 'Born by the river.',
};
const SITUATION: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, evening',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: [],
};
const MEMORIES: MemoryItem[] = [];

const EVENT_CLASSES = [
  'sign_seen',
  'herald_idea',
  'recitation',
  'copy_error_found',
  'messenger_denounced',
  'missionary_preached',
  'taken_to_serve',
  'made_servants',
  'household_punished',
  'rescued',
  'ship_built',
] as const;

function request(id: string, payload: Record<string, unknown>): MindRequest {
  return {
    id: `w_r3:DECIDE:${id}`,
    worldId: 'w_r3',
    kind: 'DECIDE',
    tier: 'fast',
    priority: 2,
    createdTick: 400,
    expiresTick: 500,
    subjects: [PERSON.id],
    persons: [PERSON],
    situation: SITUATION,
    payload,
    memoryQuery: 'river',
  };
}

describe('P12.7 round-3 corpus and prompt wiring', () => {
  it('maps the eleven round-3 event classes and has REACT lines and memories for each', () => {
    const memories = corpus.fragments.filter((f) => f.kind === 'REACT' && f.part === 'memory');
    for (const cls of EVENT_CLASSES) {
      for (const group of ['warm', 'proud', 'anxious', 'steady']) {
        const n = memories.filter((f) => f.when.eventClass === cls && f.when.profileGroup === group).length;
        expect(n, `${cls}/${group}`).toBeGreaterThanOrEqual(3);
      }
      const lines = corpus.fragments.filter(
        (f) => f.kind === 'REACT' && f.part === 'line' && f.when.eventClass === cls,
      );
      expect(lines.length, `${cls} lines`).toBeGreaterThanOrEqual(6);
    }
    expect(eventClassOf('The old stone moved in the night. It stands here now.')).toBe('sign_seen');
    expect(eventClassOf('An idea came to you in the night.')).toBe('herald_idea');
    expect(eventClassOf('At dawn the old words were read aloud among us.')).toBe('recitation');
    expect(eventClassOf('You found the copy was wrong.')).toBe('copy_error_found');
    expect(eventClassOf('An elder denounced the messenger before the people.')).toBe('messenger_denounced');
    expect(eventClassOf('A missionary came to preach to your people.')).toBe('missionary_preached');
    expect(eventClassOf('Someone was taken to serve the temple.')).toBe('taken_to_serve');
    expect(eventClassOf('Your people were made servants of another people.')).toBe('made_servants');
    expect(eventClassOf('Households were punished for hiding the messenger.')).toBe('household_punished');
    expect(eventClassOf('They pulled you out of the mob and rescued you.')).toBe('rescued');
    expect(eventClassOf('A great ship was finished on dry land.')).toBe('ship_built');
  });

  it('chooses round-3 DECIDE reasons for the six mapped decisions', () => {
    const decisions = [
      'accept_idea',
      'denounce_messenger',
      'rescue_messenger',
      'send_missionary',
      'take_tribute',
      'hide_messenger',
    ];
    const options: Record<string, Array<{ id: string; label: string }>> = {
      accept_idea: [
        { id: 'act', label: 'act' },
        { id: 'ignore', label: 'ignore' },
      ],
      denounce_messenger: [
        { id: 'denounce', label: 'denounce' },
        { id: 'listen', label: 'listen' },
        { id: 'say_nothing', label: 'say nothing' },
      ],
      rescue_messenger: [
        { id: 'rescue', label: 'rescue' },
        { id: 'stay_back', label: 'stay back' },
      ],
      send_missionary: [
        { id: 'send', label: 'send' },
        { id: 'let_them_be', label: 'let them be' },
      ],
      take_tribute: [
        { id: 'take', label: 'take' },
        { id: 'let_it_pass', label: 'let it pass' },
      ],
      hide_messenger: [
        { id: 'hide', label: 'hide' },
        { id: 'refuse', label: 'refuse' },
      ],
    };
    const reasons = corpus.fragments.filter((f) => f.kind === 'DECIDE' && f.part === 'reason');
    for (const decision of decisions) {
      expect(reasons.filter((f) => f.when.decision === decision).length, decision).toBeGreaterThanOrEqual(6);
      const req = request(decision, {
        decision,
        questionText: 'A round-three choice is before you.',
        options: options[decision],
        acceptChance: 0.5,
        denounceChance: 0.5,
        rescueChance: 0.5,
        missionaryChance: 0.5,
        takeChance: 0.5,
        hideChance: 0.5,
      });
      const out = engine.complete(req, MEMORIES, extractFeatures(req, MEMORIES, 42)) as {
        reason: string;
        reasonParts: Array<{ fragmentId: string }>;
        choice: string;
      };
      expect(SCHEMAS.DECIDE.safeParse(out).success, `${decision} schema`).toBe(true);
      expect(out.reasonParts[0]?.fragmentId, `${decision} reason fragment`).toContain(
        'r3.15-events-e4.decide-reason',
      );
    }
  });

  it('has at least six chronicle sentences for each of the eleven round-3 event classes', () => {
    for (const type of EVENT_CLASSES) {
      const frames = corpus.fragments.filter(
        (f) => f.kind === 'CHRONICLE' && f.part === 'sentence' && f.when.event === type,
      );
      expect(frames.length, type).toBeGreaterThanOrEqual(6);
    }
  });

  it('accepts the eight round-three P-DECIDE decisions with their documented options', () => {
    const rows: Array<[string, string[]]> = [
      ['accept_idea', ['act', 'ignore']],
      ['denounce_messenger', ['denounce', 'listen', 'say_nothing']],
      ['rescue_messenger', ['rescue', 'stay_back']],
      ['make_servants', ['make_servants', 'leave_them']],
      ['take_tribute', ['take', 'let_it_pass']],
      ['send_missionary', ['send', 'let_them_be']],
      ['hunt_fugitive', ['hunt', 'ignore']],
      ['hide_messenger', ['hide', 'refuse']],
    ];
    for (const [decision, ids] of rows) {
      const req = request(decision, {
        decision,
        questionText: 'Choose now.',
        options: ids.map((id) => ({ id, label: id.replace(/_/g, ' ') })),
      });
      const out = engine.complete(req, MEMORIES, extractFeatures(req, MEMORIES, 42)) as { choice: string };
      expect(ids, decision).toContain(out.choice);
    }
  });
});
