import { Rng } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { hygiene } from '../../../../scripts/eco/check-lines.mjs';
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

  it('tic is a sentence-opening word and lowercases only function words', () => {
    for (const tic of TICS) {
      const lowerTic = tic.charAt(0).toLowerCase() + tic.slice(1);
      const forced = voice({ tic: lowerTic });
      const functionStart = applyVoice('The river runs high tonight.', forced, fakeRng([0.01, 0.5, 0.5]));
      expect(functionStart.startsWith(`${tic}, `)).toBe(true);
      expect(functionStart).toBe(`${tic}, the river runs high tonight.`);
      const nameStart = applyVoice('Cedar walks the river path.', forced, fakeRng([0.01, 0.5, 0.5]));
      expect(nameStart).toBe(`${tic}, Cedar walks the river path.`);
      const multi = applyVoice('The river runs high. Cedar walks home.', forced, fakeRng([0.01, 0.5, 0.5]));
      expect(multi.indexOf(`${tic}, `)).toBe(0);
      expect(multi.indexOf(`${tic}, `, 1)).toBe(-1);
    }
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
