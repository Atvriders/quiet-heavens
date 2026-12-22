import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, clipText, type SimEvent } from '@qh/contracts';
import { Sim } from '../index.js';

/**
 * C-TEXT (round 4), locked. Written by the reviewer; copy it unchanged.
 *
 * Until v1.2.0 long texts were cut at a fixed letter, so memories and life
 * stories quoted the Creator as saying "and you shall not ta".
 */

const LONG =
  'Remember the river and the mountain, and share your bread with the stranger who comes hungry to your door in winter. ' +
  'Do not take what another has gathered. Look after the old ones, for they carried you when you were small, and keep the fire burning.';

describe('C-TEXT: nothing is cut inside a word', () => {
  it('clipText keeps short texts as they are and ends long ones after a whole word', () => {
    expect(clipText('  Look up. ', 20)).toBe('Look up.');
    expect(clipText('Look up.', 8)).toBe('Look up.');
    expect(clipText('one two three', 8)).toBe('one two…');
    expect(clipText('one two three', 9)).toBe('one two…');
    expect(clipText('one two, three', 10)).toBe('one two…');
    expect(clipText('abcdefghij', 5)).toBe('abcd…');
    for (let max = 2; max < LONG.length + 5; max++) {
      const cut = clipText(LONG, max);
      expect(cut.length).toBeLessThanOrEqual(max);
      if (max < LONG.length && cut.includes(' ')) expect(LONG.split(' ')).toContain(LONG.slice(cut.lastIndexOf(' ') + 1).split(' ')[0]);
      if (cut.endsWith('…') && cut.includes(' ')) expect(LONG[cut.length - 1]).toMatch(/[\s,;.]/);
    }
  });

  it('what people remember of a long message ends after a whole word', () => {
    const sim = Sim.create({ worldId: 'w_r4quotes', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
    const [x, y] = sim.state.map!.meadow;
    const { humanId } = sim.createHuman({ name: 'Ash', sex: 'F', x, y, surprise: true });
    const events: SimEvent[] = sim.deliverCreatorMessage({ messageId: 1, threadId: 1, toIds: [humanId], text: LONG, kind: 'speech', factId: null } as Parameters<Sim['deliverCreatorMessage']>[0]);
    const quotes = events.flatMap((e) => (e.type === 'memory.write' ? [...e.text.matchAll(/"([^"]+)"/g)].map((m) => m[1]!) : []));
    expect(quotes.length).toBeGreaterThan(0);
    for (const q of quotes) {
      expect(q.endsWith('…')).toBe(true);
      const kept = q.slice(0, -1);
      expect(LONG.startsWith(kept)).toBe(true);
      expect(LONG[kept.length]).toMatch(/[\s,;.]/);
    }
  });

  it('the story they tell of it, and the reason of a plan, end after a whole word too', () => {
    const sim = Sim.create({ worldId: 'w_r4quotes', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
    const [x, y] = sim.state.map!.meadow;
    const { humanId } = sim.createHuman({ name: 'Ash', sex: 'F', x, y, surprise: true });
    const sermon = Array.from({ length: 6 }, () => LONG).join(' ');
    const wholeWords = (text: string): void => {
      expect(text.endsWith('…'), text).toBe(true);
      expect(sermon.startsWith(text.slice(0, -1))).toBe(true);
      expect(sermon[text.length - 1]).toMatch(/[\s,;.]/);
    };
    sim.deliverCreatorMessage({ messageId: 1, threadId: 1, toIds: [humanId], text: sermon, kind: 'speech', factId: null } as Parameters<Sim['deliverCreatorMessage']>[0]);
    const story = sim.state.stories.at(-1)!;
    wholeWords(story.originalText);
    for (const v of story.versions) wholeWords(v.text);

    const h = sim.state.humans.find((o) => o.id === humanId)!;
    h.planSteps = [{ when: 'morning', action: 'GATHER_WOOD', why: sermon, source: 'llm' } as unknown as (typeof h.planSteps)[number]];
    wholeWords(sim.views.human(humanId)!.plan!.summary);
  });
});
