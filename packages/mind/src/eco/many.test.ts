// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). A great many lines: every choice stays as quick, and all of them get their turn.
import type { MindKind, MindRequest, PersonContext, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';
import { NOTHING_RECENT, type RecentLines } from './recent.js';
import type { EcoFragment } from './types.js';

const TIMES = 40;
const today = loadCorpus();
/** Every line of today forty times: the first keeps its name, the others are called "…~1" to "…~39". */
const many = new EcoEngine({ ...today, fragments: today.fragments.flatMap((f) => Array.from({ length: TIMES }, (_, i): EcoFragment => (i === 0 ? f : { ...f, id: `${f.id}~${i}`, text: f.text }))) });
const few = new EcoEngine(today);

const ASH: PersonContext = {
  id: 7, name: 'Ash', sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the Meadow folk', traitsText: 'very curious, patient, rarely afraid', needsText: 'a little thirsty', mood: 10,
  knowledge: ['FIRE', 'SHELTER'], roles: [], inventoryText: 'berries (3)', planText: null, creatorText: 'You have never heard the voice.', deitiesText: 'none',
  relationshipsText: 'Cedar (partner, trusts deeply); Tam (child, loves)', sharedWords: [], lifeSummary: 'Born by the river.',
};
const HERE: Situation = {
  tick: 400, calendarText: 'Year 3, autumn, day 12, morning', weatherText: 'Clear; cool.', placeText: 'the meadow near the Old Ford', nearbyText: 'Cedar (partner), two steps away', recentEventsText: ['Rain fell all night.'],
};
const request = (kind: MindKind, id: string, persons: PersonContext[], payload: Record<string, unknown> = {}): MindRequest => ({
  id, worldId: 'w_many', kind, tier: 'fast', priority: 2, createdTick: 400, expiresTick: 500, subjects: persons.map((p) => p.id), persons, situation: HERE, payload, memoryQuery: 'river',
});
const ids = (value: unknown): string[] => [...JSON.stringify(value).matchAll(/"fragmentId":"([^"]+)"/g)].map((m) => m[1]!);
const answer = (engine: EcoEngine, r: MindRequest, recent: RecentLines = NOTHING_RECENT): string[] => ids(engine.complete(r, [], extractFeatures(r, [], 42, recent)));
const child: PersonContext = { ...ASH, id: 9, name: 'Tam', ageYears: 8, stage: 'child' };
const talk = (i: number): MindRequest => request('CONVERSE_SCENE', `many-talk:${i}`, [ASH, { ...ASH, id: 8, name: 'Cedar', sex: 'M' }]);

describe('a great many lines', () => {
  it('one choice looks at some hundred lines, however many fit', () => {
    for (const kind of ['PLAN', 'REFLECT'] as const) {
      const asked = new Set<string>();
      const recent: RecentLines = { ...NOTHING_RECENT, own: (_person, id) => void asked.add(id) };
      const seen: number[] = [];
      for (let i = 0; i < 20; i++) {
        asked.clear();
        expect(answer(many, request(kind, `many-look:${kind}:${i}`, [ASH]), recent).length).toBeGreaterThan(0);
        seen.push(asked.size);
      }
      // a thought and a prayer, or two insights
      expect(Math.max(...seen), kind).toBeLessThanOrEqual(1000);
    }
  });

  it('all of them get their turn, the old ones and the new ones', () => {
    const said = new Map<number, number>();
    for (let i = 0; i < 1500; i++) for (const id of answer(many, request('PLAN', `many-turn:${i}`, [ASH]))) {
      const copy = Number(id.split('~')[1] ?? 0);
      said.set(copy, (said.get(copy) ?? 0) + 1);
    }
    expect(said.size).toBe(TIMES);
    const counts = [...said.values()];
    const mean = counts.reduce((a, b) => a + b) / TIMES;
    expect(Math.min(...counts), counts.join(' ')).toBeGreaterThan(0.4 * mean);
    expect(Math.max(...counts), counts.join(' ')).toBeLessThan(1.8 * mean);
  });

  it('children keep the lines that were written for children', () => {
    const lines = new Map(today.fragments.map((f) => [f.id, f]));
    const own = (engine: EcoEngine): number => {
      let theirs = 0;
      let all = 0;
      for (let i = 0; i < 150; i++) for (const id of answer(engine, request('REPLY', `many-child:${i}`, [child], { creatorMessage: 'Are you afraid of the dark?' }))) {
        all++;
        if (lines.get(id.split('~')[0]!)!.when.stage === 'child') theirs++;
      }
      return theirs / all;
    };
    expect(own(few)).toBeGreaterThan(0.4);
    expect(own(many)).toBeGreaterThan(0.9 * own(few));
  });

  it('two people never say the same line twice in one talk', () => {
    for (let i = 0; i < 200; i++) {
      const said = answer(many, talk(i));
      expect(new Set(said).size, said.join(' ')).toBe(said.length);
    }
  });
});
