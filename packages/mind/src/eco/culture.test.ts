import { Rng } from '@qh/contracts';
import type { MemoryItem, MindRequest, MindKind, PersonContext, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../schemas.js';
import { loadCorpus } from './corpus.js';
import { validateCorpus } from './validateCorpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';
import { STOPWORDS, contentWords, paraphrase, truncateToBudget } from './retell.js';

const corpus = loadCorpus();
const engine = new EcoEngine(corpus);

const BASE_PERSON: PersonContext = {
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

const EVENING: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, evening',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: ['Rain fell all night.'],
};

function memory(id: number, text: string, tick = 400): MemoryItem {
  return { id, humanId: 7, tick, kind: 'observation', text, importance: 4, people: [], tags: [], core: false };
}

function request(kind: MindKind, id: string, over: Partial<MindRequest> = {}, payload: Record<string, unknown> = {}): MindRequest {
  const persons = over.persons ?? [BASE_PERSON, { ...BASE_PERSON, id: 8, name: 'Cedar', sex: 'M' as const }];
  return {
    id: `w_test:${kind}:${id}`,
    worldId: 'w_test',
    kind,
    tier: 'fast',
    priority: 2,
    createdTick: 400,
    expiresTick: 500,
    subjects: persons.map((p) => p.id),
    persons,
    situation: EVENING,
    payload: { ...payload },
    memoryQuery: 'river',
    ...over,
  };
}

/** C-STORY fidelity on the mind side (same formula as the sim). */
function fidelity(version: string, original: string): number {
  const v = contentWords(version);
  const o = contentWords(original);
  let shared = 0;
  for (const w of o) if (v.has(w)) shared += 1;
  return shared / Math.max(1, o.size);
}

describe('P5.9 RETELL paraphrase (C-STORY)', () => {
  const swaps = corpus.fragments
    .filter((f) => f.kind === 'RETELL' && f.part === 'line' && typeof f.when.from === 'string' && typeof f.when.to === 'string')
    .map((f) => ({ from: String(f.when.from), to: String(f.when.to) }));

  it('only swaps function words: both sides of every corpus swap are STOPWORDS', () => {
    expect(swaps.length).toBeGreaterThanOrEqual(8);
    for (const s of swaps) {
      expect(STOPWORDS.has(s.from), `${s.from} must be a stopword`).toBe(true);
      expect(STOPWORDS.has(s.to), `${s.to} must be a stopword`).toBe(true);
    }
    // the paraphrase can fire at all
    expect(paraphrase('the river and the sky', swaps, Rng.fromSeed(1, 'swap'), 1)).not.toBe('the river and the sky');
  });

  it('never adds a content word absent from the teller version, so fidelity falls only through truncation', () => {
    const tellers = [
      'A voice came in the dark and told us to leave the river and never eat of the violet tree.',
      'The night of the voice: we were by the water and the sky was full of stars and the voice spoke of a flood that would come in seven days and take the low ground.',
      'Remember the first idol, the carved stone by the old ford, and the offerings we left there in the cold season.',
      'Our grandmother said the river gave us fish and the forest gave us deer and we should not forget the voice.',
    ];
    let paraphrased = 0;
    let runs = 0;
    for (const told of tellers) {
      for (let i = 0; i < 25; i++) {
        const budget = told.split(/\s+/).length; // no truncation: fidelity must be exactly 1
        const req = request('RETELL', `paraphrase:${runs}`, {}, { tellerVersion: told, budgetWords: budget, storyTitle: 'A story', listenerNames: ['Cedar'] });
        const out = engine.complete(req, [], extractFeatures(req, [], 42)) as { text: string };
        expect(SCHEMAS.RETELL.safeParse(out).success).toBe(true);
        const got = contentWords(out.text);
        for (const w of got) expect(contentWords(told).has(w), `${w} appeared from nowhere`).toBe(true);
        expect(out.text.split(/\s+/).length).toBe(told.split(/\s+/).length);
        expect(fidelity(out.text, told)).toBe(1);
        const plain = truncateToBudget(told, budget);
        if (out.text !== plain) paraphrased += 1;
        runs += 1;
      }
    }
    expect(paraphrased).toBeGreaterThan(0);

    // With a tight budget, fidelity equals the fidelity of pure truncation.
    const told = tellers[1]!;
    for (let i = 0; i < 15; i++) {
      const req = request('RETELL', `trunc:${i}`, {}, { tellerVersion: told, budgetWords: 12, storyTitle: 'A story', listenerNames: ['Cedar'] });
      const out = engine.complete(req, [], extractFeatures(req, [], 42)) as { text: string };
      expect(fidelity(out.text, told)).toBe(fidelity(truncateToBudget(told, 12), told));
    }
  });
});

describe('P5.9 relevant topics (evening talk)', () => {
  // Round 3 hand-written lines rarely repeat the topic word verbatim, so the
  // rate is measured from the chosen fragments' `when.topic` (provenance),
  // not from keywords in the text.
  const talkRate = (scenario: string, person: PersonContext, memories: MemoryItem[], topic: string): number => {
    let talked = 0;
    const N = 60;
    for (let i = 0; i < N; i++) {
      const req = request('CONVERSE_SCENE', `hot:${scenario}:${i}`, { persons: [person, { ...BASE_PERSON, id: 8, name: 'Cedar', sex: 'M' as const }] });
      const view = extractFeatures(req, memories, 42);
      const out = engine.complete(req, memories, view) as {
        lines: Array<{ text: string; parts?: Array<{ fragmentId: string }> }>;
      };
      expect(SCHEMAS.CONVERSE_SCENE.safeParse(out).success).toBe(true);
      const onTopic = out.lines.some((l) =>
        (l.parts ?? []).some((p) => corpus.fragments.find((f) => f.id === p.fragmentId)?.when.topic === topic),
      );
      if (onTopic) talked += 1;
    }
    return talked / N;
  };

  it('someone who saw an idol today talks about it in at least 30% of their evening conversations', () => {
    const seen = [memory(1, 'Someone carved a figure by the meadow today.')];
    const rate = talkRate('idol', BASE_PERSON, seen, 'idol');
    console.log(`idol talk rate ${(rate * 100).toFixed(0)}%`);
    expect(rate).toBeGreaterThanOrEqual(0.3);
  });

  it('people talk to the messenger about the voice in at least 30% of their evening conversations', () => {
    const messenger: PersonContext = { ...BASE_PERSON, roles: ['messenger'] };
    // r5: with the messenger, people talk to the messenger, not about them.
    const rate = talkRate('messenger', messenger, [], 'to_messenger');
    console.log(`messenger talk rate ${(rate * 100).toFixed(0)}%`);
    expect(rate).toBeGreaterThanOrEqual(0.3);
  });

  it('someone who heard a prophecy today talks about it in at least 30% of their evening conversations', () => {
    const heard = [memory(1, 'A prophecy was spoken by the fire today.')];
    const rate = talkRate('prophecy', BASE_PERSON, heard, 'prophecy');
    console.log(`prophecy talk rate ${(rate * 100).toFixed(0)}%`);
    expect(rate).toBeGreaterThanOrEqual(0.3);
  });

  it('ignores stale memories and carries the sim payload hotTopics', () => {
    const stale = [memory(1, 'Someone carved a figure by the meadow.', 100)];
    const req = request('CONVERSE_SCENE', 'stale:1');
    expect(extractFeatures(req, stale, 42).hotTopics).toEqual([]);
    const carried = request('CONVERSE_SCENE', 'payload:1', {}, { hotTopics: ['mob'] });
    expect(extractFeatures(carried, [], 42).hotTopics).toContain('mob');
  });
});

describe('P5.9 mob voice', () => {
  it('incitement names the real target', () => {
    for (let i = 0; i < 12; i++) {
      const req = request(
        'DECIDE',
        `join:${i}`,
        { persons: [BASE_PERSON] },
        {
          decision: 'join_mob',
          inciterName: 'Ash',
          targetName: 'Cedar',
          options: [
            { id: 'join', label: 'join' },
            { id: 'refuse', label: 'refuse' },
          ],
        },
      );
      const out = engine.complete(req, [], extractFeatures(req, [], 42)) as { says: string | null };
      expect(SCHEMAS.DECIDE.safeParse(out).success).toBe(true);
      expect(out.says, `run ${i}`).toContain('Cedar');
      expect(out.says).not.toMatch(/[{}#]/);
    }
  });

  it('defence names the real defender', () => {
    for (let i = 0; i < 12; i++) {
      const req = request(
        'DECIDE',
        `defend:${i}`,
        { persons: [BASE_PERSON] },
        {
          decision: 'defend_mob',
          defenderName: 'Oren',
          joinChance: 0.5,
          options: [
            { id: 'join', label: 'join' },
            { id: 'refuse', label: 'refuse' },
          ],
        },
      );
      const out = engine.complete(req, [], extractFeatures(req, [], 42)) as { says: string | null };
      expect(SCHEMAS.DECIDE.safeParse(out).success).toBe(true);
      expect(out.says, `run ${i}`).toContain('Oren');
      expect(out.says).not.toMatch(/[{}#]/);
    }
  });
});

describe('P5.9 culture corpus coverage', () => {
  it('meets the C-ECO minimums for the culture topics and event classes', () => {
    const verdict = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
    expect(verdict.problems).toEqual([]);
    const scene = corpus.fragments.filter((f) => f.kind === 'CONVERSE_SCENE' && f.part === 'beat');
    for (const topic of ['temple', 'offering', 'prophecy', 'split', 'mob', 'defence', 'inscription']) {
      for (const band of ['warm', 'neutral', 'cold']) {
        const n = scene.filter((f) => f.when.topic === topic && f.when.stanceBand === band).length;
        expect(n, `${topic}/${band}`).toBeGreaterThanOrEqual(6);
      }
    }
    // r5: these are the ones that happen to people; validateCorpus asks for lines about every one of them.
    const react = corpus.fragments.filter((f) => f.kind === 'REACT' && f.part === 'memory');
    for (const cls of ['idol', 'temple', 'prophecy', 'split', 'mob']) {
      expect(react.filter((f) => f.when.eventClass === cls).length, cls).toBeGreaterThanOrEqual(3);
    }
    const decideLines = corpus.fragments.filter((f) => f.kind === 'DECIDE' && f.part === 'line');
    expect(decideLines.filter((f) => f.when.decision === 'join_mob').length).toBeGreaterThanOrEqual(4);
    expect(decideLines.filter((f) => f.when.decision === 'defend_mob').length).toBeGreaterThanOrEqual(4);
  });

  it('gives every name kind a gloss from naming.yaml', () => {
    for (const [payload, kind] of [
      [{ peopleId: 2 }, 'people'],
      [{ settlementId: 3 }, 'settlement'],
      [{ artifactId: 4, nearRiver: true }, 'idol'],
      [{ childId: 5 }, 'child'],
    ] as const) {
      const req = request('NAME', `name:${kind}`, { persons: [BASE_PERSON] }, { ...payload, exampleWords: ['karo', 'mithe'] });
      const out = engine.complete(req, [], extractFeatures(req, [], 42)) as { name: string; gloss: string; domain: string | null };
      expect(SCHEMAS.NAME.safeParse(out).success).toBe(true);
      const glosses = corpus.fragments.filter((f) => f.kind === 'NAME' && f.part === 'line' && f.when.nameKind === kind).map((f) => f.text);
      expect(glosses.length).toBeGreaterThanOrEqual(2);
      expect(glosses).toContain(out.gloss);
    }
  });
});
