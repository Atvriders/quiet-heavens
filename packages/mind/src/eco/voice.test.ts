import { Rng, type MindRequest, type PersonContext, type Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { hygiene } from '../../../../scripts/eco/check-lines.mjs';
import { loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';
import { applyVoice, clipWords, stageLimit, type Voice } from './voice.js';

const TICS = ['Well', 'So', 'Still', 'You see', 'I think', 'Truly', 'Maybe'];

function fakeRng(values: number[]): Rng {
  let i = 0;
  return { next: () => values[i++ % values.length]! } as unknown as Rng;
}

function voice(over: Partial<Voice> = {}): Voice {
  return { terse: false, sociable: false, anxious: false, tic: 'well', voiceName: 'Voice', ...over };
}

describe('P9.4 voice rules', () => {
  it('never stacks end marks across 1,000 voiced lines', () => {
    const endings = ['.', '!', '?', '…', ''];
    const rng = Rng.fromSeed(20261218, 'voice-stack');
    for (let i = 0; i < 1000; i++) {
      const v = voice({
        terse: i % 3 === 0,
        sociable: i % 2 === 0,
        anxious: i % 5 === 0,
        tic: ['well', 'so', 'still', 'you see', 'I think', 'truly', 'maybe'][i % 7]!,
      });
      const base = `The river runs high near the old ford and the people watch the water${endings[i % endings.length]}`;
      const out = applyVoice(base, v, rng);
      const h7 = hygiene(out).filter((h) => h.startsWith('H7'));
      expect(h7, out).toEqual([]);
    }
    for (const vals of [[0.01, 0.01, 0.01], [0.01, 0.5, 0.01], [0.5, 0.01, 0.01], [0.01, 0.01, 0.5]]) {
      const out = applyVoice('The river runs high near the old ford.', voice({ sociable: true, anxious: false }), fakeRng(vals));
      expect(hygiene(out).filter((h) => h.startsWith('H7')), out).toEqual([]);
    }
  });

  it('after a tic the old first word is lowercased unless it is I or a name', () => {
    for (const tic of TICS) {
      const lowerTic = tic.charAt(0).toLowerCase() + tic.slice(1);
      const forced = voice({ tic: lowerTic });
      const commonStart = applyVoice('Keep the fire alive tonight.', forced, fakeRng([0.01, 0.5, 0.5]));
      expect(commonStart).toBe(`${tic}, keep the fire alive tonight.`);
      const theStart = applyVoice('The river runs high tonight.', forced, fakeRng([0.01, 0.5, 0.5]));
      expect(theStart).toBe(`${tic}, the river runs high tonight.`);
      const iStart = applyVoice('I will go down to the river.', forced, fakeRng([0.01, 0.5, 0.5]));
      expect(iStart).toBe(`${tic}, I will go down to the river.`);
      const nameStart = applyVoice('Dune walks the river path.', forced, fakeRng([0.01, 0.5, 0.5]), { names: ['Dune'] });
      expect(nameStart).toBe(`${tic}, Dune walks the river path.`);
      const multi = applyVoice('The river runs high. Cedar walks home.', forced, fakeRng([0.01, 0.5, 0.5]));
      expect(multi.indexOf(`${tic}, `)).toBe(0);
      expect(multi.indexOf(`${tic}, `, 1)).toBe(-1);
    }
    // 1,000 voiced lines with a tic forced: no H8 (capital in mid-sentence).
    const corpus = loadCorpus();
    const spoken = corpus.fragments.filter(
      (f) => ['CONVERSE_SCENE', 'CONVERSE_TURN', 'REPLY', 'PLAN', 'MURMUR_PLAN', 'MURMUR_CHAT'].includes(f.kind) && !f.text.includes('#'),
    );
    expect(spoken.length).toBeGreaterThan(100);
    const slots: Record<string, string> = {
      other: 'Dune', name: 'Ash', place: 'the meadow', landmark: 'the White Stone', voice_name: 'Voice',
      entities: 'Dune', need: 'food', weather: 'rain', season: 'spring', discovery: 'farming',
      creator_noun: 'river', deity: 'the River Mother', partner: 'Cedar', child: 'Tam', achievement: 'learned farming',
    };
    for (let i = 0; i < 1000; i++) {
      const fragment = spoken[(i * 7) % spoken.length]!;
      let text = fragment.text.replace(/\{([a-z_]+)\}/g, (_a, n: string) => slots[n] ?? 'Dune');
      text = text.replace(/(^|[.!?]\s+)([a-z])/g, (_a: string, p: string, c: string) => p + c.toUpperCase());
      const forcedVoice = voice({ tic: TICS[i % TICS.length]!.toLowerCase() });
      const out = applyVoice(text, forcedVoice, fakeRng([0.01, 0.5, 0.5]), { names: Object.values(slots) });
      const h8 = hygiene(out).filter((h: string) => h.startsWith('H8'));
      expect(h8, out).toEqual([]);
    }
  });

  it('"!" only on openers, closers and joy/hope lines (C-ECO-R3 §6a)', () => {
    const sociable = voice({ sociable: true });
    for (let i = 0; i < 40; i++) {
      expect(applyVoice('The fire is warm.', sociable, fakeRng([0.5, 0.01]), { allowExclaim: false })).toBe('The fire is warm.');
    }
    expect(applyVoice('The fire is warm.', sociable, fakeRng([0.5, 0.01]), { allowExclaim: true })).toBe('The fire is warm!');
    // Engine: only opener/closer or joy/hope fragments may gain "!" from a full stop.
    const corpus = loadCorpus();
    const engine = new EcoEngine(corpus);
    const byId = new Map(corpus.fragments.map((f) => [f.id, f]));
    const person: PersonContext = {
      id: 7, name: 'Ash', sex: 'F', ageYears: 30, stage: 'adult', peopleName: 'the Meadow folk',
      traitsText: 'very sociable', needsText: 'a little thirsty', mood: 10,
      knowledge: ['FIRE', 'SHELTER'], roles: [], inventoryText: 'berries (3)', planText: null,
      creatorText: 'You have never heard the voice.', deitiesText: 'none',
      relationshipsText: 'Cedar (partner, trusts deeply)', sharedWords: [], lifeSummary: 'Born.',
    };
    const situation: Situation = {
      tick: 400, calendarText: 'Year 3, autumn, day 12, morning', weatherText: 'Clear; cool.',
      placeText: 'the meadow near the Old Ford', nearbyText: 'Cedar (partner), two steps away', recentEventsText: [],
    };
    let checked = 0;
    let exclaims = 0;
    for (let i = 0; i < 200; i++) {
      const req: MindRequest = {
        id: `voice-ex:${i}`, worldId: 'w_voice', kind: 'CONVERSE_SCENE', tier: 'fast', priority: 2,
        createdTick: 400, expiresTick: 500, subjects: [person.id, 8],
        persons: [person, { ...person, id: 8, name: 'Cedar', sex: 'M' }], situation, payload: {}, memoryQuery: 'river',
      };
      const view = extractFeatures(req, [], 42);
      const out = engine.complete(req, [], view) as { lines: Array<{ text: string; parts?: Array<{ fragmentId: string }> }> };
      for (const line of out.lines) {
        const part = line.parts?.[0];
        if (!part) continue;
        const f = byId.get(part.fragmentId);
        if (!f) continue;
        checked += 1;
        if (f.text.endsWith('.') && line.text.endsWith('!')) {
          exclaims += 1;
          const allowed = f.part === 'opener' || f.part === 'closer' || (f.tags.emotions ?? []).some((e) => e === 'joy' || e === 'hope');
          expect(allowed, `${line.text} (${f.id}, ${f.part})`).toBe(true);
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(exclaims).toBeGreaterThan(0);
  });

  it('clipped lines trail off with … and strip trailing punctuation first', () => {
    const line = 'The river runs high, and the people watch the water.';
    for (const max of [4, 7, 12, 20]) {
      const out = clipWords(line, max);
      if (line.split(/\s+/).length <= max) {
        expect(out).toBe(line);
      } else {
        expect(out.endsWith('…')).toBe(true);
        expect(out).not.toMatch(/[.,;:!?…]\s*…$/);
        expect(out.split(/\s+/).length).toBeLessThanOrEqual(max);
      }
    }
    expect(stageLimit('child')).toBe(7);
    expect(clipWords('Short line.', 7)).toBe('Short line.');
  });
});
