import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  KIND_TIER,
  MIND_KINDS,
  type MemoryItem,
  type MindKind,
  type MindRequest,
  type PersonContext,
  type Situation,
} from '@qh/contracts';
import { renderRequest, STABLE_HUMAN, type RenderExtra } from './prompts/index.js';

const GOLDEN_DIR = fileURLToPath(new URL('../test/golden/', import.meta.url));
const UPDATE = process.env.UPDATE_GOLDEN === '1';

function person(over: Partial<PersonContext> = {}): PersonContext {
  return {
    id: 7,
    name: 'Ner',
    sex: 'F',
    ageYears: 30,
    stage: 'adult',
    peopleName: 'the Meadow folk',
    traitsText: 'very curious, patient, rarely afraid',
    needsText: 'thirsty, a little cold',
    mood: 12,
    knowledge: ['FIRE', 'SHELTER'],
    roles: [],
    inventoryText: 'berries (3), reeds (2)',
    planText: 'gather reeds by the river',
    creatorText:
      'You think something made all this and it sometimes speaks. You keep its one rule: do not take from the river at night.',
    deitiesText: 'none',
    relationshipsText: 'Ren (partner, trusts deeply); Tam (child, loves)',
    sharedWords: [
      { concept: 'WATER', word: 'apa' },
      { concept: 'FIRE', word: 'kes' },
    ],
    lifeSummary: 'Born by the river. Raised a child. Survived the dry summer.',
    ...over,
  };
}

const situation: Situation = {
  tick: 200,
  calendarText: 'Year 2, autumn, day 12, morning',
  weatherText: 'Cool and clear; rain fell yesterday.',
  placeText: 'the meadow by the river',
  nearbyText: 'Tam (child) two steps away; a lean-to; berry bushes',
  recentEventsText: ['Rain fell all night.', 'Tam woke coughing.'],
};

const memories: MemoryItem[] = [
  {
    id: 1, humanId: 7, tick: 100, kind: 'observation', text: 'Rain fell for three days.',
    importance: 4, people: [], tags: [], core: false,
  },
  {
    id: 2, humanId: 7, tick: 150, kind: 'revelation',
    text: 'The voice said: do not take from the river at night.',
    importance: 9, people: [], tags: [], core: true,
  },
];

const PAYLOADS: Record<MindKind, Record<string, unknown>> = {
  PLAN: {},
  REACT: { eventText: 'Tam fell into the river and was pulled out wet and crying.' },
  CONVERSE_SCENE: {},
  CONVERSE_TURN: {
    otherNames: ['Ren'],
    transcript: [{ speaker: 'Ren', text: 'The reeds are wet. We wait.' }],
  },
  REFLECT: {
    sightings: ['a ring of stones in the riverbed'],
    oldMemories: ['The dry summer, when the river thinned.'],
  },
  DECIDE: {
    questionText: 'Will you bond with Ren?',
    options: [
      { id: 'yes', label: 'bond with Ren' },
      { id: 'no', label: 'refuse' },
      { id: 'not_yet', label: 'wait' },
    ],
  },
  REPLY: {
    creatorMessage: 'Do not take from the river at night.',
    priorContacts: ['I am here.'],
    verification: { fact: 'the rain would come', status: 'true' },
    otherNames: ['Ren'],
  },
  NAME: {
    nameQuestion: 'A child was born to the Meadow folk. Name her.',
    exampleWords: ['apa', 'kes', 'nur'],
  },
  RETELL: {
    listenerNames: ['Tam'],
    storyTitle: 'The night of the voice',
    tellerVersion: 'A voice came in the dark and told us to leave the river.',
    budgetWords: 120,
  },
  COMPILE: {
    text: 'Never take fish from the river at night.',
    landmarks: [{ id: 'river', name: 'the river' }],
  },
  MURMUR_PLAN: {
    murmurName: 'the Whisper',
    forecastText: 'Rain in three days; then a cold wind.',
    peopleDigest: 'Ner, 30, the Meadow folk, faith mid, mood low, said: "The reeds are wet."',
    whisperHistory: 'Three days ago Ren was told the voice had gone quiet.',
    murmurNotes: 'Ren listens. Ner doubts.',
    whispersAvailable: 3,
  },
  MURMUR_CHAT: {
    creatorMessage: 'Why do you trouble them?',
    chatHistory: 'You said you were testing them.',
    murmurSummary: 'Two whispers this week; one took root.',
  },
  CHRONICLE: {
    scopeText: 'The story of the Meadow folk',
    fromYear: 1,
    toYear: 2,
    eventsText: 'Year 1: two founders landed. Year 2: a child was born.',
  },
  BIOGRAPHY: {
    peopleName: 'the Meadow folk',
    peopleSummary: 'twelve people by the river',
    personsText: 'ner: Ner, 30, adult, no role, faith mid',
    peopleCreatorVersion: 'A maker they call the Voice.',
  },
};

function request(kind: MindKind, over: Partial<MindRequest> = {}): MindRequest {
  const persons =
    kind === 'CONVERSE_SCENE'
      ? [person(), person({ id: 8, name: 'Ren', sex: 'M', ageYears: 32, roles: ['hunter'] })]
      : [person()];
  const noPersons = kind === 'MURMUR_PLAN' || kind === 'CHRONICLE' || kind === 'BIOGRAPHY';
  return {
    id: `req-${kind.toLowerCase()}`,
    worldId: 'w1',
    kind,
    tier: KIND_TIER[kind],
    priority: 2,
    createdTick: 200,
    expiresTick: 300,
    subjects: noPersons ? [] : persons.map((p) => p.id),
    persons: noPersons ? [] : persons,
    situation,
    payload: PAYLOADS[kind],
    memoryQuery: 'river voice',
    ...over,
  };
}

const EXTRA: RenderExtra = { model: 'test-model' };

function goldenText(kind: MindKind, req: MindRequest = request(kind)): string {
  const r = renderRequest(req, memories, EXTRA);
  return [
    `kind: ${r.kind}`,
    `tier: ${r.tier}`,
    `effort: ${r.effort}`,
    `schema: ${r.schemaName}`,
    '--- stable ---',
    r.system.stable,
    '--- persona ---',
    r.system.persona ?? '(none)',
    '--- user ---',
    r.user,
    '',
  ].join('\n');
}

function readGolden(kind: MindKind): string {
  return readFileSync(`${GOLDEN_DIR}${kind.toLowerCase()}.txt`, 'utf8');
}

describe('P3.4 prompt rendering', () => {
  it('renders every kind to its golden file', () => {
    if (UPDATE) mkdirSync(GOLDEN_DIR, { recursive: true });
    const mismatches: string[] = [];
    for (const kind of MIND_KINDS) {
      const path = `${GOLDEN_DIR}${kind.toLowerCase()}.txt`;
      const rendered = goldenText(kind);
      if (UPDATE || !existsSync(path)) {
        writeFileSync(path, rendered);
        continue;
      }
      if (readGolden(kind) !== rendered) mismatches.push(kind);
    }
    expect(mismatches).toEqual([]);
  });

  it('keeps the stable prefix byte-identical across humans and worlds', () => {
    const a = request('PLAN');
    const b = request('PLAN', {
      worldId: 'w2',
      id: 'req-b',
      persons: [person({ id: 99, name: 'Oru', sex: 'M', peopleName: 'the Hill folk' })],
      situation: { ...situation, calendarText: 'Year 40, winter, day 3, morning' },
    });
    const stableA = renderRequest(a, memories, EXTRA).system.stable;
    const stableB = renderRequest(b, [], { model: 'other-model' }).system.stable;
    expect(stableA).toBe(stableB);
    // The locked P-STABLE-HUMAN is verbatim; nothing volatile may be appended.
    expect(stableA).toBe(STABLE_HUMAN);
    // The only digits are the frozen ones in the locked text ("20 words", -1, 0, 1).
    expect([...new Set(stableA.match(/\d+/g) ?? [])].sort()).toEqual(['0', '1', '20']);
  });

  it('puts the word JSON in every rendered user message', () => {
    for (const kind of MIND_KINDS) {
      const r = renderRequest(request(kind), memories, EXTRA);
      expect(r.user, kind).toContain('JSON');
    }
  });

  it('renders missing placeholder values as unknown, never undefined or leftovers', () => {
    for (const kind of MIND_KINDS) {
      const sparse = request(kind, { payload: {} });
      const r = renderRequest(sparse, [], { model: 'm', intrusive: null });
      expect(r.user, kind).not.toContain('undefined');
      expect(r.user, kind).not.toMatch(/\{[a-zA-Z]+\}/);
      if (r.system.persona) {
        expect(r.system.persona, kind).not.toContain('undefined');
        expect(r.system.persona, kind).not.toMatch(/\{[a-zA-Z]+\}/);
      }
    }
    const react = renderRequest(request('REACT', { payload: {} }), [], EXTRA);
    expect(react.user).toContain('Something has just happened: unknown');
  });

  it('turns a pending whisper into an unattributed thought', () => {
    const whisper = 'You did all this yourself. The voice did nothing.';
    const withWhisper = renderRequest(request('PLAN'), memories, { ...EXTRA, intrusive: whisper });
    expect(withWhisper.user).toContain('A thought rises in you:');
    expect(withWhisper.user).toContain(whisper);
    expect(withWhisper.user).not.toMatch(/murmur/i);

    const without = renderRequest(request('PLAN'), memories, EXTRA);
    expect(without.user).not.toContain('A thought rises in you:');
  });

  it('uses medium effort for smart work and a scene system block of personas', () => {
    const reply = renderRequest(request('REPLY'), memories, EXTRA);
    expect(reply.effort).toBe('medium');
    expect(renderRequest(request('PLAN'), memories, EXTRA).effort).toBe('low');

    const scene = renderRequest(request('CONVERSE_SCENE'), memories, EXTRA);
    expect(scene.system.persona).toContain('Persons in this scene:');
    expect(scene.system.persona).toContain('You are Ner.');
    expect(scene.system.persona).toContain('You are Ren.');
    expect(scene.user).toContain('These people are together now: Ner, Ren.');
  });
});
