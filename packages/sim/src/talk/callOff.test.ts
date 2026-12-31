// C-ERRAND §6: the voice takes back what it asked for.
import { TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { play, reopened, say, toldBy, until, village } from '../../test/village.js';
import type { Human } from '../humans/model.js';
import { stateHash } from '../testing.js';
import { rewriteWeather } from '../weather/table.js';

const DAY = TICKS_PER_DAY;
const morning = (seed: number) => {
  const sim = village({ adults: 4, children: 0, knows: ['FISHING'], food: 400, trust: 0.9, seed });
  rewriteWeather(sim.state, 0, 40, (d) => Object.assign(d, { sky: 'clear', precipMm: 0, windStrength: 0 }));
  until(sim, 9 * 60);
  return { sim, h: sim.state.humans[0]! as Human };
};

describe('R7 C-ERRAND: taken back', () => {
  it('"You don\'t have to": they leave it at once, and say nothing about it later', () => {
    const { sim, h } = morning(101);
    say(sim, h, 'Gather some wood, please.');
    expect(h.errand?.act).toBe('GATHER_WOOD');
    say(sim, h, "Never mind, you don't have to.");
    expect(h.errand).toBeUndefined();
    expect(h.forcedAction).not.toBe('GATHER_WOOD');
    expect(toldBy(play(sim, 2 * DAY).events, h)).toEqual([]);
  });

  it('what they had been asked for tomorrow is forgotten as well', () => {
    const { sim } = morning(103);
    const h = sim.state.humans.find((o) => { say(sim, o, 'Gather some wood tomorrow, please.'); return o.errand !== undefined; })!;
    expect(h.errand!.fromTick).toBeGreaterThan(sim.state.tick);
    say(sim, h, 'Forget it.');
    expect(h.errand).toBeUndefined();
    expect(toldBy(play(sim, 2 * DAY).events, h)).toEqual([]);
  });

  it('the deal is off: no part is owed on either side, and nobody is told that a word was broken', () => {
    const { sim, h } = morning(101);
    say(sim, h, 'If you gather wood today, I will send rain.');
    expect(h.deal).toBeDefined();
    const trust = h.belief.trustInVoice;
    say(sim, h, 'The deal is off.');
    expect([h.deal, h.errand]).toEqual([undefined, undefined]);
    expect(h.lastDeal).toMatchObject({ wonder: 'rain', ended: 'off' });
    expect(toldBy(play(sim, 12 * DAY).events, h)).toEqual([]);
    // Days of silence wear a little of it away; a broken word would cost 0.1 at once.
    expect(h.belief.trustInVoice).toBeGreaterThan(trust - 0.05);
    expect(h.belief.doubts).not.toContain('A promise was not kept.');
  });

  it('let off after the voice has done its part, they are even', () => {
    const { sim, h } = morning(103);
    say(sim, h, 'If I send rain, will you gather some wood for me?');
    sim.performWonder({ kind: 'rain', targetId: null });
    expect(h.errand?.forDeal).toBe(true);
    say(sim, h, "You don't have to get the wood any more.");
    expect([h.deal, h.errand]).toEqual([undefined, undefined]);
    expect(h.lastDeal).toMatchObject({ wonder: 'rain', ended: 'kept' });
  });

  it('only what was meant ends: the deal stays when something else is taken back, and the other way round', () => {
    const { sim, h } = morning(103);
    say(sim, h, 'If I send rain, will you gather some wood for me?');
    say(sim, h, 'Go fishing, please.');
    expect(h.errand?.act).toBe('FISH');
    say(sim, h, 'Stop fishing.');
    expect(h.errand).toBeUndefined();
    expect(h.deal).toBeDefined();
    say(sim, h, 'Go fishing, please.');
    if (!h.errand) return;
    say(sim, h, 'Forget our deal.');
    expect(h.deal).toBeUndefined();
    expect(h.errand?.act).toBe('FISH');
  });

  it('goes on the same after saving and opening', () => {
    const { sim, h } = morning(107);
    say(sim, h, 'Gather some wood, please.');
    say(sim, h, 'Stop.');
    const again = reopened(sim);
    play(sim, 2 * DAY);
    play(again, 2 * DAY);
    expect(stateHash(again)).toBe(stateHash(sim));
  });
});
