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

function request(id: string, payload: Record<string, unknown>): MindRequest {
  return {
    id: `w_r2:DECIDE:${id}`,
    worldId: 'w_r2',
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

describe('P10.7 round-2 corpus and prompt wiring', () => {
  it('has REACT lines for every round-2 event class across all profile groups', () => {
    const react = corpus.fragments.filter((f) => f.kind === 'REACT' && f.part === 'memory');
    for (const cls of ['persecution', 'recant', 'exodus', 'relic', 'contest', 'haven']) {
      for (const group of ['warm', 'proud', 'anxious', 'steady']) {
        const n = react.filter((f) => f.when.eventClass === cls && f.when.profileGroup === group).length;
        expect(n, `${cls}/${group}`).toBeGreaterThanOrEqual(3);
      }
      const lines = corpus.fragments.filter(
        (f) => f.kind === 'REACT' && f.part === 'line' && f.when.eventClass === cls,
      );
      expect(lines.length, `${cls} lines`).toBeGreaterThanOrEqual(3);
    }
    expect(eventClassOf('A dwelling was burned in the night.')).toBe('persecution');
    expect(eventClassOf('They marked our door.')).toBe('persecution');
    expect(eventClassOf('I took it back at the temple.')).toBe('recant');
    expect(eventClassOf('The faithful left by night for a new home.')).toBe('exodus');
    expect(eventClassOf('A chip of the broken stele was kept close.')).toBe('relic');
    expect(eventClassOf('A priest stood against the named day.')).toBe('contest');
    expect(eventClassOf('A dead messenger was given a quiet haven.')).toBe('haven');
  });

  it('has DECIDE reasons for the five round-2 decisions and chooses them', () => {
    const reasons = corpus.fragments.filter((f) => f.kind === 'DECIDE' && f.part === 'reason');
    const decisions = ['contest_prophecy', 'persecute', 'recant_or_stand', 'lead_exodus', 'join_exodus'];
    for (const decision of decisions) {
      expect(reasons.filter((f) => f.when.decision === decision).length, decision).toBeGreaterThanOrEqual(4);
    }
    const options: Record<string, Array<{ id: string; label: string }>> = {
      contest_prophecy: [
        { id: 'contest', label: 'contest' },
        { id: 'let_it_pass', label: 'let it pass' },
      ],
      persecute: [
        { id: 'persecute', label: 'make a list' },
        { id: 'let_it_pass', label: 'let them pass' },
      ],
      recant_or_stand: [
        { id: 'recant', label: 'recant' },
        { id: 'stand', label: 'stand' },
        { id: 'flee', label: 'flee' },
      ],
      lead_exodus: [
        { id: 'lead', label: 'lead them out' },
        { id: 'stay', label: 'stay' },
      ],
      join_exodus: [
        { id: 'go', label: 'go' },
        { id: 'stay', label: 'stay' },
      ],
    };
    for (const decision of decisions) {
      const req = request(decision, {
        decision,
        questionText: 'A round-two choice is before you.',
        options: options[decision],
        pRecant: 0.4,
        contestChance: 0.5,
        persecutionChance: 0.5,
        joinChance: 0.5,
      });
      const out = engine.complete(req, MEMORIES, extractFeatures(req, MEMORIES, 42)) as {
        reason: string;
        reasonParts: Array<{ fragmentId: string }>;
        choice: string;
      };
      expect(SCHEMAS.DECIDE.safeParse(out).success, `${decision} schema`).toBe(true);
      expect(out.reasonParts[0]?.fragmentId, `${decision} reason fragment`).toContain(`.r2.${decision}.`);
    }
  });

  it('has at least six chronicle frames for each new round-2 event type', () => {
    for (const type of ['contest', 'persecution', 'recant', 'exodus', 'relic', 'haven']) {
      const frames = corpus.fragments.filter(
        (f) => f.kind === 'CHRONICLE' && f.part === 'sentence' && f.when.event === type,
      );
      expect(frames.length, type).toBeGreaterThanOrEqual(6);
    }
  });

  it('has REPLY cores for intents a persecuted or exiled person would answer', () => {
    // C-ECO-R3 §1 replaces every REPLY fragment with the hand-written r3 ones.
    const cores = corpus.fragments.filter((f) => f.kind === 'REPLY' && f.part === 'core' && f.added === 'r3');
    for (const intent of [
      'comfort', 'rebuke_threat', 'test_of_faith', 'commandment', 'command',
      'praise_blessing', 'revelation', 'life_question', 'ask_prayer_or_tell_others', 'identity_claim',
    ]) {
      expect(cores.filter((f) => f.when.intent === intent).length, intent).toBeGreaterThanOrEqual(4);
    }
  });
});
