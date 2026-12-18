import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { intentOf } from './features.js';
import { contactState, SILENCE_DAYS } from './nlu/state.js';
import { entitiesIn } from './nlu/entities.js';
import { questionType } from './nlu/normalize.js';
import { sentimentOf } from './nlu/sentiment.js';
import { validateCorpus } from './validateCorpus.js';
import { loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';
import { PROFILES } from './profiles.js';
import type { MindRequest, PersonContext, Situation } from '@qh/contracts';
import { hygiene } from '../../../../scripts/eco/check-lines.mjs';

interface Fixture {
  text: string;
  intent: string;
}

function fixtures(): Fixture[] {
  const path = fileURLToPath(new URL('../../eco/fixtures/creator-messages.yaml', import.meta.url));
  return parse(readFileSync(path, 'utf8')) as Fixture[];
}

describe('P4.9 Eco understanding of the Creator', () => {
  it('finds the labelled intent in at least 85% of the hand-written fixtures', () => {
    const list = fixtures();
    expect(list).toHaveLength(60);
    const misses: string[] = [];
    for (const f of list) {
      const got = intentOf(f.text);
      if (got !== f.intent) misses.push(`${f.intent} → ${got}: ${f.text.slice(0, 40)}`);
    }
    const accuracy = (list.length - misses.length) / list.length;
    // The confusion is printed so the evidence log carries the matrix.
    console.log(`intent accuracy ${(accuracy * 100).toFixed(1)}% · misses: ${misses.length}`);
    for (const m of misses) console.log('  miss', m);
    expect(accuracy).toBeGreaterThanOrEqual(0.85);
  });

  it('reads question types, sentiment and entities from plain words', () => {
    expect(questionType('Who made the river?')).toBe('who');
    expect(questionType('Where did they go?')).toBe('where');
    expect(questionType('Do you hear me?')).toBe('yesno');
    expect(questionType('Speak now.')).toBe('none');
    expect(sentimentOf('thank you, I love the gift')).toBeGreaterThan(0);
    expect(sentimentOf('I hate this pain and fear')).toBeLessThan(0);
    const named = entitiesIn('Ash, take the fruit from the Violet Tree', {
      people: ['Ash', 'Cedar'],
      landmarks: ['the Violet Tree', 'the White Stone'],
      concepts: ['fruit'],
    });
    expect(named).toContain('Ash');
    expect(named).toContain('the Violet Tree');
    expect(named).toContain('fruit');
    expect(named).not.toContain('Cedar');
  });

  it('tells first, repeat, after silence and after unanswered prayers apart', () => {
    expect(contactState({})).toBe('first');
    expect(contactState({ priorMessages: 2 })).toBe('repeat');
    expect(contactState({ priorMessages: 2, silentDays: SILENCE_DAYS })).toBe('after_silence');
    expect(contactState({ priorMessages: 2, unansweredPrayers: 1 })).toBe('after_unanswered');
  });

  it('meets the C-ECO REPLY coverage minimums', () => {
    const corpus = loadCorpus();
    const verdict = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
    expect(verdict.problems).toEqual([]);
    const reply = corpus.fragments.filter((f) => f.kind === 'REPLY');
    expect(reply.length).toBeGreaterThanOrEqual(800);
    const cores = reply.filter((f) => f.part === 'core');
    for (const intent of ['origin_question', 'identity_claim', 'unclear']) {
      for (const contact of ['first', 'repeat', 'after_silence', 'after_unanswered']) {
        const n = cores.filter((f) => f.when.intent === intent && f.when.contact === contact).length;
        expect(n, `${intent}/${contact}`).toBeGreaterThanOrEqual(4);
      }
    }
  });
});

const REPLY_PERSON: PersonContext = {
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

const REPLY_SITUATION: Situation = {
  tick: 400,
  calendarText: 'Year 3, autumn, day 12, morning',
  weatherText: 'Clear; cool.',
  placeText: 'the meadow near the Old Ford',
  nearbyText: 'Cedar (partner), two steps away',
  recentEventsText: ['Rain fell all night.'],
};

function replyRequest(message: string, id: string): MindRequest {
  return {
    id,
    worldId: 'w_reply',
    kind: 'REPLY',
    tier: 'fast',
    priority: 2,
    createdTick: 400,
    expiresTick: 500,
    subjects: [REPLY_PERSON.id],
    persons: [REPLY_PERSON],
    situation: REPLY_SITUATION,
    payload: { creatorMessage: message, contact: 'first' },
    memoryQuery: 'river',
  };
}

describe('P9.3 replies read as sentences', () => {
  it('no reply has a glued clause, a run-on, or the speaker\'s own name as a memory', () => {
    const fixturesList = fixtures();
    const intents = [...new Set(fixturesList.map((f) => f.intent))];
    const engine = new EcoEngine(loadCorpus());
    const contacts = ['first', 'repeat', 'after_silence', 'after_unanswered'];
    const ownMemory = new RegExp(`\\bI remember ${REPLY_PERSON.name}\\b`, 'i');
    for (let i = 0; i < 300; i++) {
      const fixture = fixturesList.find((f) => f.intent === intents[i % intents.length])!;
      const req = replyRequest(fixture.text, `reply:${i}`);
      const view = extractFeatures(req, [], 42);
      view.profile = PROFILES[i % PROFILES.length]!;
      view.contact = contacts[i % contacts.length]!;
      const output = engine.complete(req, [], view) as { reply: string; memory?: { text: string } };
      const bad = hygiene(output.reply).filter((h) => h.startsWith('H1') || h.startsWith('H3'));
      expect(bad, `${view.profile}/${view.intent}: ${output.reply}`).toEqual([]);
      expect(output.reply, `${view.profile}/${view.intent}`).not.toMatch(ownMemory);
    }
  });

  it('openers do not share endings, and cover every intent x actual profile cell', () => {
    const openers = loadCorpus().fragments.filter((f) => f.kind === 'REPLY' && f.part === 'opener');
    const endings = new Map<string, number>();
    for (const opener of openers) {
      const words = opener.text.trim().split(/\s+/);
      const ending = words.slice(-4).join(' ');
      endings.set(ending, (endings.get(ending) ?? 0) + 1);
    }
    const shared = [...endings.entries()].filter(([, count]) => count > 3);
    expect(shared).toEqual([]);
    const realProfiles = new Set<string>(PROFILES);
    expect(new Set(openers.map((f) => String(f.when.profile)))).toEqual(realProfiles);
    const intents = [...new Set(openers.map((f) => String(f.when.intent)))];
    for (const intent of intents) {
      for (const profile of PROFILES) {
        const count = openers.filter(
          (f) => f.when.intent === intent && f.when.profile === profile,
        ).length;
        expect(count, `${intent}/${profile}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
