import { Rng, type MindRequest, type MindKind, type MemoryItem, type PersonContext, type Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../schemas.js';
import { postCheck } from '../validate.js';
import { loadCorpus } from './corpus.js';
import { validateCorpus } from './validateCorpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';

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

const SITUATION: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, morning',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: ['Rain fell all night.'],
};

function memory(id: number, text: string): MemoryItem {
  return { id, humanId: 7, tick: 100, kind: 'observation', text, importance: 4, people: [], tags: [], core: false };
}

function request(kind: MindKind, over: Partial<MindRequest> = {}, payload: Record<string, unknown> = {}): MindRequest {
  const persons = over.persons ?? [BASE_PERSON, { ...BASE_PERSON, id: 8, name: 'Cedar', sex: 'M' }];
  return {
    id: `w_test:${kind}:${Math.random()}`,
    worldId: 'w_test',
    kind,
    tier: 'fast',
    priority: 2,
    createdTick: 400,
    expiresTick: 500,
    subjects: persons.map((p) => p.id),
    persons,
    situation: SITUATION,
    payload: { ...payload },
    memoryQuery: 'river',
    ...over,
  };
}

function outputStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) outputStrings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) outputStrings(v, out);
  return out;
}

const KINDS: MindKind[] = ['PLAN', 'REACT', 'CONVERSE_SCENE', 'CONVERSE_TURN', 'REFLECT', 'DECIDE', 'NAME', 'RETELL'];
const PAYLOADS: Record<string, Record<string, unknown>> = {
  PLAN: {},
  REACT: { eventText: 'The river rose in the night and took the fish nets.' },
  CONVERSE_SCENE: {},
  CONVERSE_TURN: { otherNames: ['Cedar'], transcript: [{ speaker: 'Cedar', text: 'The reeds are wet.' }] },
  REFLECT: { todayAction: 'FORAGE' },
  DECIDE: {
    decision: 'bond',
    otherId: 8,
    questionText: 'Will you bond with Cedar?',
    options: [{ id: 'yes', label: 'bond' }, { id: 'no', label: 'refuse' }, { id: 'not_yet', label: 'wait' }],
  },
  NAME: { nameQuestion: 'Name the child.', exampleWords: ['karo', 'mithe', 'lus a'] },
  RETELL: { listenerNames: ['Tam'], storyTitle: 'The night of the voice', tellerVersion: 'A voice came in the dark and told us to leave the river.', budgetWords: 30 },
};

describe('P3.8 corpus validator', () => {
  it('passes on the real corpus', () => {
    const result = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'P3' });
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    expect(corpus.fragments.length).toBeGreaterThanOrEqual(1300);
  });

  it('fails on planted fragments', () => {
    const good = corpus.fragments[0]!;
    const planted = [
      { ...good, id: 'plant.unknown', text: 'The {moon_phase} is here.' },
      { ...good, id: 'plant.modern', text: 'We went to the money house.' },
      { ...good, id: 'plant.long', text: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone' },
      { ...good, id: good.id },
    ];
    const result = validateCorpus([...corpus.fragments, ...planted], corpus.grammar, { phase: 'P3' });
    const joined = result.problems.join('\n');
    expect(joined).toContain('unknown slot');
    expect(joined).toContain('blocklisted word');
    expect(joined).toContain('more than 20 words');
    expect(joined).toContain('duplicate id');

    const missing = validateCorpus(
      corpus.fragments.filter((f) => !(f.part === 'closer')),
      corpus.grammar,
      { phase: 'P3' },
    );
    expect(missing.ok).toBe(false);
  });
});

describe('P3.8 engine output', () => {
  it('passes the schemas and post-parse checks for 2,000 random requests', () => {
    const rng = Rng.fromSeed(9, 'eco-test');
    let checked = 0;
    for (let i = 0; i < 2000; i++) {
      const kind = KINDS[i % KINDS.length]!;
      const persons = [
        { ...BASE_PERSON, id: 100 + i, mood: Math.round(rng.next() * 100 - 50) },
        { ...BASE_PERSON, id: 5000 + i, name: 'Cedar', sex: 'M' as const },
      ];
      const req = request(kind, { persons, id: `w_test:${i}` }, PAYLOADS[kind]);
      const view = extractFeatures(req, [memory(1, 'Rain fell all night.')], 42);
      const output = engine.complete(req, [], view);
      const parsed = SCHEMAS[kind].safeParse(output);
      expect(parsed.success, `${kind}: ${JSON.stringify(parsed.error?.issues?.slice(0, 2))}`).toBe(true);
      const post = postCheck(kind, parsed.data, {
        optionIds: kind === 'DECIDE' ? ['yes', 'no', 'not_yet'] : undefined,
      });
      expect(post.ok, kind).toBe(true);
      checked += 1;
    }
    expect(checked).toBe(2000);
  });

  it('is deterministic for a request id and varies across ids', () => {
    const req = request('CONVERSE_SCENE', { id: 'w_test:same' });
    const view = extractFeatures(req, [], 42);
    // fresh engines with the same corpus and request are identical
    const a = JSON.stringify(new EcoEngine(corpus).complete(req, [], view));
    const b = JSON.stringify(new EcoEngine(corpus).complete(req, [], view));
    expect(a).toBe(b);
    const other = request('CONVERSE_SCENE', { id: 'w_test:other' });
    const c = JSON.stringify(new EcoEngine(corpus).complete(other, [], extractFeatures(other, [], 42)));
    expect(c).not.toBe(a);
  });

  it('leaves no placeholders, hashes or null words in any output', () => {
    for (const kind of KINDS) {
      const req = request(kind, { id: `w_test:clean:${kind}` }, PAYLOADS[kind]);
      const output = engine.complete(req, [], extractFeatures(req, [], 42));
      for (const text of outputStrings(output)) {
        expect(text).not.toContain('{');
        expect(text).not.toContain('#');
        expect(text).not.toMatch(/\bundefined\b/);
        expect(text).not.toMatch(/\bnull\b/);
      }
    }
  });

  it('reports how many spoken lines mention a live slot value (grounding is measured, not gated: C-ECO-R3 §8)', () => {
    // Forty scenes: one scene of three lines says nothing about a rate.
    const lines = Array.from({ length: 40 }, (_, i) => {
      const req = request('CONVERSE_SCENE', { id: `w_test:ground:${i}` });
      const view = extractFeatures(req, [memory(1, 'Rain fell all night.')], 42);
      return (engine.complete(req, [], view) as { lines: Array<{ text: string }> }).lines;
    }).flat();
    const live = [
      'Ash',
      'Cedar',
      'meadow',
      'Old Ford',
      'autumn',
      'clear',
      'hunger',
      'rain fell all night',
      'Voice',
    ];
    const grounded = lines.filter((l) => live.some((v) => l.text.toLowerCase().includes(v.toLowerCase())));
    const rate = grounded.length / lines.length;
    console.log(`scene grounding ${(rate * 100).toFixed(0)}% (${grounded.length}/${lines.length})`);
    // Sanity only: hand-written lines name the listener less often than the
    // generated corpus did (Claude's baseline: conversation grounding 35%).
    expect(Number.isFinite(rate)).toBe(true);
    expect(lines.length).toBeGreaterThan(80);
    expect(grounded.length).toBeGreaterThan(5);
  });

  it('gives opposite profiles measurably different voices', () => {
    const texts = (profile: string) => {
      const person = {
        ...BASE_PERSON,
        traitsText: profile === 'quiet' ? 'rarely sociable, rarely curious' : 'very sociable, very curious',
      };
      const req = request('CONVERSE_SCENE', { id: `w_test:voice:${profile}`, persons: [person, { ...BASE_PERSON, id: 8, name: 'Cedar' }] });
      const view = extractFeatures(req, [], 42);
      view.profile = profile;
      const output = engine.complete(req, [], view) as { lines: Array<{ text: string }> };
      return output.lines.map((l) => l.text).join(' ');
    };
    const quiet = texts('quiet');
    const sociable = texts('sociable');
    expect(quiet).not.toBe(sociable);
    expect(sociable.length).toBeGreaterThan(quiet.length * 0.9);
  });

  it('echoes only names the Creator message actually names, never concept words', () => {
    const req = request(
      'REPLY',
      { id: 'w_test:reply-entity', persons: [BASE_PERSON] },
      {
        creatorMessage: 'Birch, do you know the Violet Tree and the river?',
        entities: ['Birch', 'the Violet Tree'],
        entityPeople: ['Birch'],
        entityLandmarks: ['the Violet Tree'],
        otherNames: ['Birch'],
      },
    );
    const view = extractFeatures(req, [], 1);
    expect(view.creatorEntities).toContain('Birch');
    expect(view.creatorEntities).toContain('the Violet Tree');
    expect(view.creatorEntities).not.toContain('river');
    expect(view.creatorEntities).not.toContain('tree');
  });

  it('drives stance from faith for lines about the voice', () => {
    const run = (faithBand: string) => {
      const req = request('CONVERSE_SCENE', { id: `w_test:faith:${faithBand}` });
      const view = extractFeatures(req, [], 42);
      view.faithBand = faithBand;
      view.profile = 'gentle';
      const output = engine.complete(req, [], view) as {
        lines: Array<{ mentionsCreator: boolean; stance: number }>;
      };
      const voiceLines = output.lines.filter((l) => l.mentionsCreator);
      return voiceLines.length ? voiceLines.reduce((s, l) => s + l.stance, 0) / voiceLines.length : 0;
    };
    // both bands have the same corpus; the tag jitter must not invert the sign
    const high = run('high');
    const doubting = run('doubting');
    expect(high).toBeGreaterThanOrEqual(0);
    expect(doubting).toBeLessThanOrEqual(high);
  });
});

describe('P3.8 freshness over thirty days', () => {
  it('does not repeat a spoken line per person and repeats few overall', () => {
    const counts = new Map<string, number>();
    const perPerson = new Map<string, Set<string>>();
    let repeatsPerPerson = 0;
    let total = 0;
    const said: string[] = [];
    for (let day = 0; day < 30; day++) {
      for (const slot of ['morning', 'evening']) {
        const req = request(
          'CONVERSE_SCENE',
          {
            id: `w_test:day${day}:${slot}`,
            createdTick: day * 144,
          },
          { recentLines: [...said] },
        );
        const view = extractFeatures(req, [memory(1, `Day ${day} rain.`)], 1);
        view.slots.event = `Day ${day} rain.`;
        const output = engine.complete(req, [], view) as { lines: Array<{ speaker: string; text: string }> };
        for (const line of output.lines) {
          total += 1;
          said.push(line.text);
          counts.set(line.text, (counts.get(line.text) ?? 0) + 1);
          const set = perPerson.get(line.speaker) ?? new Set<string>();
          if (set.has(line.text)) repeatsPerPerson += 1;
          set.add(line.text);
          perPerson.set(line.speaker, set);
        }
      }
    }
    const repeated = [...counts.values()].filter((n) => n > 1).reduce((s, n) => s + n, 0);
    expect(repeatsPerPerson).toBe(0);
    expect(repeated / total).toBeLessThan(0.05);
  });
});

describe('P5.2 Eco retelling (C-STORY)', () => {
  it('truncates deterministically: remove the word at floor(len * 0.618) until the budget', () => {
    const words = Array.from({ length: 20 }, (_, i) => `w${i}`);
    const req = request('RETELL', {}, { tellerVersion: words.join(' '), budgetWords: 14, storyTitle: 'A story', listenerNames: ['Cedar'] });
    const out = engine.complete(req, [], extractFeatures(req, [], 42)) as { text: string };
    // hand-computed removals: len 20 -> 12, 19 -> 11, 18 -> 11, 17 -> 10, 16 -> 9, 15 -> 9
    const expected = [...words];
    for (const i of [12, 11, 11, 10, 9, 9]) expected.splice(i, 1);
    expect(expected).toHaveLength(14);
    expect(out.text).toBe(expected.join(' '));
  });

  it('leaves a version shorter than the budget untouched', () => {
    const req = request('RETELL', {}, { tellerVersion: 'one two three', budgetWords: 5, storyTitle: 'A story', listenerNames: ['Cedar'] });
    const out = engine.complete(req, [], extractFeatures(req, [], 42)) as { text: string };
    expect(out.text).toBe('one two three');
  });
});
