import { Rng, type MindRequest, type PersonContext, type Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { hygiene } from '../../../../scripts/eco/check-lines.mjs';
import { loadCorpus } from './corpus.js';
import { EcoEngine } from './engine.js';
import { extractFeatures } from './features.js';
import { applyVoice, canTakeTic, stageLimit, TICS, type Voice } from './voice.js';

const opening = (tic: string): string => tic.charAt(0).toUpperCase() + tic.slice(1);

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
        tic: TICS[i % TICS.length]!,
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

  it('a tic opens a plain statement only; its old first word is lowercased unless it is I (C-ECO-R4 §4)', () => {
    for (const tic of TICS) {
      const forced = voice({ tic });
      const say = (text: string): string => applyVoice(text, forced, fakeRng([0.01, 0.5, 0.5]));
      expect(say('The river runs high tonight.')).toBe(`${opening(tic)}, the river runs high tonight.`);
      expect(say('I will go down to the river.')).toBe(`${opening(tic)}, I will go down to the river.`);
      expect(say("I'm cold, and the fire is low.")).toBe(`${opening(tic)}, I'm cold, and the fire is low.`);
      const multi = say('The river runs high. Cedar walks home.');
      expect(multi).toBe(`${opening(tic)}, the river runs high. Cedar walks home.`);
      // An order, a name, a question, an interjection, a short line or a cry stays as it was written.
      for (const line of [
        'Keep the fire alive tonight.', 'Dune walks the river path.', 'Who is going down to the river?', 'Hm, that is not mine.',
        'The sky heard.', 'The river is rising, run!', 'You came all this way for that?',
      ]) expect(say(line)).toBe(line);
    }
    // The tic word is not said twice in one line ("Still, it is still raining.").
    expect(canTakeTic('It is still raining on the hill.', 'still')).toBe(false);
    expect(canTakeTic('Someone left the gate open again.', 'so')).toBe(true);
    // 1,000 real lines with a tic forced: no H8 (capital in mid-sentence).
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
    let withTic = 0;
    for (let i = 0; i < 1000; i++) {
      const fragment = spoken[(i * 7) % spoken.length]!;
      let text = fragment.text.replace(/\{([a-z_]+)\}/g, (_a, n: string) => slots[n] ?? 'Dune');
      text = text.replace(/(^|[.!?]\s+)([a-z])/g, (_a: string, p: string, c: string) => p + c.toUpperCase());
      const out = applyVoice(text, voice({ tic: TICS[i % TICS.length]! }), fakeRng([0.01, 0.5, 0.5]));
      if (out !== text) withTic += 1;
      const h8 = hygiene(out).filter((h: string) => h.startsWith('H8'));
      expect(h8, out).toEqual([]);
    }
    expect(withTic).toBeGreaterThan(200);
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

  it('word limits by age pick shorter lines; there is no function that cuts one (C-ECO-R4 §1, §2)', async () => {
    expect([stageLimit('infant'), stageLimit('child'), stageLimit('adolescent')]).toEqual([4, 7, 12]);
    expect(stageLimit('adult')).toBe(Infinity);
    expect(stageLimit('elder')).toBe(Infinity);
    expect(Object.keys(await import('./voice.js'))).not.toContain('clipWords');
    // A terse voice says the whole line.
    const line = 'Turn from the gods I can touch, after you left me talking to the air?';
    expect(applyVoice(line, voice({ terse: true }), fakeRng([0.01, 0.01, 0.01]))).toBe(line);
  });
});
