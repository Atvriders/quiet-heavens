// P15.7 C-GOSSIP: what two neighbours say to each other about the news.
import type { MindRequest, Moment, MomentKind, NamedId, NewsKnown, PersonContext, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { ECO_SCHEMAS } from '../../schemas.js';
import { renderRequest } from '../../prompts/render.js';
import { loadCorpus } from '../corpus.js';
import { EcoEngine } from '../engine.js';
import { extractFeatures } from '../features.js';
import { momentText } from './words.js';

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
const OTHER: PersonContext = { ...PERSON, id: 8, name: 'Cedar', sex: 'M' };
const SITUATION: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, morning',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: ['Rain fell all night.'],
};

const named = (name = 'Tam', id = 9): NamedId[] => (name ? [{ id, name }] : []);
const momentOf = (kind: MomentKind, part: Moment['part'] = 'saw', who: NamedId[] = named()): Moment => ({
  kind, tick: 380, part, who, where: null, thing: null, count: null, weight: 5,
});

function sceneRequest(news: NewsKnown | undefined, id = 'gossip-scene'): MindRequest {
  return {
    id,
    worldId: 'w_scene',
    kind: 'CONVERSE_SCENE',
    tier: 'fast',
    priority: 2,
    createdTick: 400,
    expiresTick: 500,
    subjects: [PERSON.id, OTHER.id],
    persons: [PERSON, OTHER],
    situation: SITUATION,
    payload: news ? { news } : {},
    memoryQuery: 'river',
  };
}

interface RawScene {
  lines: Array<{ speaker: string; text: string; parts?: Array<{ fragmentId: string }> }>;
  told?: boolean;
}
function rawScene(news: NewsKnown | undefined, seed = 42, id = 'gossip-scene'): RawScene {
  const req = sceneRequest(news, id);
  return engine.complete(req, [], extractFeatures(req, [], seed)) as RawScene;
}
const idsOf = (raw: RawScene): string => raw.lines.flatMap((l) => (l.parts ?? []).map((p) => p.fragmentId)).join(' ');

describe('R7 C-GOSSIP: gossip in the scene', () => {
  it('one tells it, the other one answers by what it is and whom they like', () => {
    const good: NewsKnown = { teller: PERSON.id, moment: momentOf('built'), known: false, liking: 30 };
    const glad = rawScene(good, 1, 'gossip-glad');
    expect(idsOf(glad)).toContain('gossip.tell/what/saw');
    expect(idsOf(glad)).toContain('gossip.react/what/glad');
    expect(glad.lines.length).toBeLessThanOrEqual(8);
    expect(ECO_SCHEMAS.CONVERSE_SCENE.safeParse(glad).success).toBe(true);

    const bad: NewsKnown = { teller: PERSON.id, moment: momentOf('death'), known: false, liking: 30 };
    expect(idsOf(rawScene(bad, 2, 'gossip-sorry'))).toContain('gossip.react/what/sorry');

    const spite: NewsKnown = { teller: PERSON.id, moment: momentOf('built'), known: false, liking: -20 };
    expect(idsOf(rawScene(spite, 3, 'gossip-spite'))).toContain('gossip.react/what/spite');

    const knew: NewsKnown = { teller: PERSON.id, moment: momentOf('built'), known: true, liking: 0 };
    expect(idsOf(rawScene(knew, 4, 'gossip-knew'))).toContain('gossip.react/what/knew');

    const own: NewsKnown = { teller: PERSON.id, moment: momentOf('fished', 'did', []), known: false, liking: null };
    expect(idsOf(rawScene(own, 5, 'gossip-own'))).toContain('gossip.tell/what/own');

    const plain = rawScene({ teller: PERSON.id, moment: momentOf('death'), known: false, liking: null }, 6, 'gossip-plain');
    expect(idsOf(plain)).toContain('gossip.react/what/plain');
    const goodNull = rawScene({ teller: PERSON.id, moment: momentOf('built'), known: false, liking: null }, 10, 'gossip-good-null');
    expect(idsOf(goodNull)).toContain('gossip.react/what/plain');
    expect(idsOf(goodNull)).not.toContain('gossip.react/what/envy');
  });

  it('told is only there when it was said', () => {
    const none = rawScene(undefined, 7, 'gossip-none');
    expect(none.told).toBeUndefined();
    expect('told' in none).toBe(false);
    expect(ECO_SCHEMAS.CONVERSE_SCENE.safeParse(none).success).toBe(true);
    const news: NewsKnown = { teller: PERSON.id, moment: momentOf('built'), known: false, liking: null };
    expect(rawScene(news, 8, 'gossip-told').told).toBe(true);
    const stranger: NewsKnown = { ...news, teller: 999 };
    expect(rawScene(stranger, 9, 'gossip-stranger').told).toBeUndefined();
  });

  it('among themselves nobody says "you" and means the voice', () => {
    const base = momentOf('voice', 'got', []);
    expect(momentText({ ...base, kind: 'voice' }, 'Ash', 'neighbour')).toBe('I heard the voice for the first time');
    expect(momentText({ ...base, kind: 'kept' }, 'Ash', 'neighbour')).toBe('the voice kept its word');
    expect(momentText({ ...base, kind: 'broken' }, 'Ash', 'neighbour')).toBe('the voice did not keep its word');
    for (const kind of ['voice', 'kept', 'broken', 'answered', 'preached', 'came_true', 'errand'] as const) {
      for (const part of ['did', 'got', 'saw'] as const) {
        const text = momentText({ ...base, kind, part, who: named('Cedar', 8), count: 1 }, 'Ash', 'neighbour');
        expect(text, `${kind}/${part}: ${text}`).not.toMatch(/\byou\b/i);
        expect(text, `${kind}/${part}: ${text}`).not.toMatch(/\byour\b/i);
      }
    }
    expect(momentText({ ...base, kind: 'kept' }, 'Ash')).toBe('you kept your word');
    expect(momentText({ ...base, kind: 'voice' }, 'Ash')).toBe('I heard you for the first time');
  });

  it('the prompt of an AI scene never holds the news', () => {
    const news: NewsKnown = {
      teller: PERSON.id,
      moment: { kind: 'death', tick: 380, part: 'saw', who: [{ id: 19, name: 'XylophoneSecret' }], where: 'UniqueWhereSecret', thing: 'ill', count: null, weight: 5 },
      known: false,
      liking: 30,
    };
    const req = sceneRequest(news, 'gossip-prompt');
    const prompt = renderRequest(req, [], { model: 'test-model' });
    const all = [prompt.system.stable, prompt.system.persona ?? '', prompt.user].join('\n');
    expect(all).not.toContain('XylophoneSecret');
    expect(all).not.toContain('UniqueWhereSecret');
    expect(all).not.toContain('Have you heard?');
    expect(req.payload.news).toBeDefined();
  });
});
