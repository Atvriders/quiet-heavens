import type { MindKind, MindRequest, PersonContext, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';
import { loadCorpus } from './corpus.js';
import { derives, hygiene, loadCorpus as loadCheckCorpus } from '../../../../scripts/eco/check-lines.mjs';

const corpus = loadCorpus();
const engine = new EcoEngine(corpus);
const checked = loadCheckCorpus('packages/mind/eco/corpus') as {
  fragments: Map<string, { id: string; kind: string; part: string; text: string }>;
  grammar: Record<string, string[]>;
};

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

function request(kind: MindKind, over: Partial<MindRequest> = {}, payload: Record<string, unknown> = {}): MindRequest {
  const persons = over.persons ?? [BASE_PERSON, { ...BASE_PERSON, id: 8, name: 'Cedar', sex: 'M' }];
  return {
    id: `r2-test:${kind}:${Math.random()}`,
    worldId: 'w_r2',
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

function seededLines(): Array<{ text: string; parts?: unknown[] }> {
  const out: Array<{ text: string; parts?: unknown[] }> = [];
  for (let i = 0; i < 120 && out.length < 200; i++) {
    const scene = request('CONVERSE_SCENE', { id: `r2-scene:${i}`, persons: [BASE_PERSON, { ...BASE_PERSON, id: 8, name: 'Cedar', sex: 'M' }] });
    const view = extractFeatures(scene, [], 42);
    const value = engine.complete(scene, [], view) as { lines?: Array<{ text: string; parts?: unknown[] }> };
    for (const line of value.lines ?? []) out.push(line);
    if (out.length >= 200) break;
    const turn = request('CONVERSE_TURN', { id: `r2-turn:${i}`, persons: [BASE_PERSON] }, { otherNames: ['Cedar'], transcript: [] });
    const tview = extractFeatures(turn, [], 42);
    const tvalue = engine.complete(turn, [], tview) as { says?: string; parts?: unknown[] };
    if (tvalue.says) out.push({ text: tvalue.says, parts: tvalue.parts });
  }
  return out.slice(0, 200);
}

type Part = { fragmentId: string; text: string; slots: Record<string, string> };

describe('P9.2 written Eco speech', () => {
  it('scene and turn lines are their fragments text', () => {
    const lines = seededLines();
    expect(lines.length).toBe(200);
    for (const line of lines) {
      expect(Array.isArray(line.parts) && line.parts.length > 0, `missing parts for: ${line.text}`).toBe(true);
      const parts = line.parts as Part[];
      for (const part of parts) {
        const fragment = checked.fragments.get(part.fragmentId);
        expect(fragment, `unknown fragment ${part.fragmentId}`).toBeTruthy();
        expect(derives(part.text, fragment!, checked.grammar, part.slots), `${part.text} !~ ${fragment?.text}`).toBe(true);
      }
      expect(parts.map((p) => p.text).join(' ')).toBe(line.text);
    }
  });

  it('no sentence starts lowercase and no doubled article', () => {
    const lines = seededLines();
    for (const line of lines) {
      const bad = hygiene(line.text).filter((h) => h.startsWith('H2') || h.startsWith('H6'));
      expect(bad, line.text).toEqual([]);
    }
  });
});
