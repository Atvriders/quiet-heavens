// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-ATTITUDE: what the voice says and does decides how they stand to it.
import { describe, expect, it } from 'vitest';
import { reopened, say, village } from '../../test/village.js';
import { factsFor } from '../creator/facts.js';
import type { Human } from '../humans/model.js';
import type { Sim } from '../index.js';
import { stateHash } from '../testing.js';

const CRUEL = 'Cruel words came from the sky.';
const first = (sim: Sim): Human => sim.state.humans[0]!;
const reason = (sim: Sim, h: Human): string | null | undefined => factsFor(sim.state, h, 'Hello.').belief?.doubtReason;

describe('C-ATTITUDE: what the voice says and does decides how they stand to it', () => {
  it('a friendly question brings a little trust, cruel words cost more than that, and an apology takes the doubt away', () => {
    const sim = village({ adults: 4, trust: 0.4, faith: 45 });
    const h = first(sim);
    const { left } = say(sim, h, 'What did you do yesterday?');
    expect(left.tone).toBeGreaterThan(0);
    expect(h.belief.trustInVoice).toBeCloseTo(0.45);
    const before = h.belief.stance;
    expect(before).toBeGreaterThan(-0.1);

    expect(say(sim, h, 'You are stupid.').left.tone).toBeLessThan(-0.5);
    expect(h.belief.trustInVoice).toBeCloseTo(0.35);
    expect(h.belief.stance).toBeLessThan(before - 0.2);
    expect(h.belief.doubts).toEqual([CRUEL]);
    expect(h.talk!.hurt).toMatchObject({ times: 1 });
    say(sim, h, 'I hate you.');
    expect(h.belief.doubts).toEqual([CRUEL]);
    expect(reason(sim, h)).toContain('ruel words came from the sky');

    // What hurts is saved with the world.
    const again = reopened(sim);
    const same = again.state.humans.find((p) => p.id === h.id)!;
    for (const words of ['I am sorry.', 'Please forgive me.', 'How are you?']) expect(say(again, same, words).text).toBe(say(sim, h, words).text);
    expect(stateHash(again)).toBe(stateHash(sim));
    expect(h.talk!.hurt).toBeNull();
    expect(h.belief.doubts).toEqual([]);
  });

  it('a day of friendly talk makes nobody an enemy, and a day of insults wins nobody', () => {
    const talk = (words: string[]): number[] => {
      const sim = village({ adults: 12, trust: 0, faith: 0 });
      return sim.state.humans.map((h) => {
        h.belief.heardVoice = false;
        for (const w of words) say(sim, h, w);
        return h.belief.stance;
      });
    };
    const kind = talk(['Hello! How are you?', 'What did you do yesterday?', 'Do you like the sea?', 'Who is your best friend?']);
    const cruel = talk(['Hello! You are stupid.', 'What did you do yesterday?', 'I will destroy you.', 'Who is your best friend?']);
    expect(Math.min(...kind)).toBeGreaterThan(-0.1);
    expect(Math.max(...cruel)).toBeLessThan(-0.2);
  });

  it('"You were silent when I called" says only somebody who has called', () => {
    const sim = village({ adults: 2, trust: 0.1, faith: 10 });
    const h = first(sim);
    expect(reason(sim, h)).toBe('I hardly know you yet');
    sim.state.prayers.push({ id: 1, humanId: h.id, tick: 0, text: 'Send rain.', status: 'dismissed', chargedThroughDay: 0 });
    expect(reason(sim, h)).toBe('you have been silent when I called');
  });
});
