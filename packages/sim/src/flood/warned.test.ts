import { TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { village, play } from '../../test/village.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { getRegardRaw } from '../social/relationships.js';
import type { Human } from '../humans/model.js';
import { tellOfWater, warn } from './warned.js';

function speak(sim: ReturnType<typeof village>, h: Human, messageId: number, text: string): void {
  deliverCreatorMessage(sim.state, { threadId: 1, messageId, toIds: [h.id], text, kind: 'speech', factId: null });
}

describe('r6 C-REFUGE §1: who knows of the great water', () => {
  it('sure by voice is 0.3 + 0.5 × trust + 0.2 × faith / 100, by a person it is theirs × (0.4 + 0.6 × trust / 100), each with numbers worked out by hand', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const state = sim.state;
    const [a, b] = state.humans as [Human, Human];
    a.belief.trustInVoice = 0.4;
    a.belief.faith = 60;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    speak(sim, a, 1, 'A great water is coming. It will cover every village.');
    expect(state.flood!.warned![a.id]!.by).toBe('voice');
    expect(state.flood!.warned![a.id]!.sure).toBeCloseTo(0.62, 10);

    const one = state.flood!.warned![b.id];
    expect(one).toBeUndefined();
    state.flood!.warned![a.id]!.sure = 0.8;
    getRegardRaw(state, b.id, a.id).trust = 60;
    expect(tellOfWater(state, a, b)).toBe(true);
    expect(state.flood!.warned![b.id]!.by).toBe('person');
    expect(state.flood!.warned![b.id]!.fromId).toBe(a.id);
    expect(state.flood!.warned![b.id]!.sure).toBeCloseTo(0.608, 10);
  });

  it("what was heard up to 120 days before the calling counts, what is older doesn't", () => {
    const recent = village({ adults: 2, children: 0, seed: 3 });
    const rh = recent.state.humans[0]!;
    speak(recent, rh, 1, 'The sea will rise over the valley.');
    expect(recent.state.heardOfWater?.[rh.id]).toBe(recent.state.tick);
    recent.state.tick = 120 * TICKS_PER_DAY;
    recent.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    expect(recent.state.flood!.warned?.[rh.id]?.by).toBe('voice');

    const old = village({ adults: 2, children: 0, seed: 3 });
    const oh = old.state.humans[0]!;
    speak(old, oh, 1, 'The sea will rise over the valley.');
    old.state.tick = 120 * TICKS_PER_DAY + 1;
    old.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    expect(old.state.flood!.warned?.[oh.id]).toBeUndefined();
  });

  it('knowing it better replaces knowing it less, never the other way round', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const state = sim.state;
    const [a, b] = state.humans as [Human, Human];
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    state.eventBuffer = [];
    expect(warn(state, a, 'voice', null, 0.4)).toBe(true);
    expect(warn(state, a, 'person', b.id, 0.2)).toBe(false);
    expect(state.flood!.warned![a.id]).toMatchObject({ by: 'voice', sure: 0.4, fromId: null });
    expect(warn(state, a, 'dream', null, 0.7)).toBe(true);
    expect(state.flood!.warned![a.id]).toMatchObject({ by: 'dream', sure: 0.7, fromId: null });
    expect(warn(state, a, 'person', b.id, 0.5)).toBe(false);
    expect(state.flood!.warned![a.id]!.sure).toBe(0.7);
    expect(state.eventBuffer.filter((e) => e.type === 'flood.warned')).toHaveLength(1);
  });

  it('a message about the harvest, rain or a swim warns nobody', () => {
    for (const text of ['The harvest will be good this year.', 'Rain is coming tomorrow.', 'Let us go for a swim.']) {
      const sim = village({ adults: 2, children: 0, seed: 3 });
      sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
      const h = sim.state.humans[0]!;
      speak(sim, h, 1, text);
      expect(Object.keys(sim.state.flood!.warned ?? {})).toHaveLength(0);
      const dry = village({ adults: 2, children: 0, seed: 3 });
      const dh = dry.state.humans[0]!;
      speak(dry, dh, 1, text);
      expect(dry.state.heardOfWater?.[dh.id]).toBeUndefined();
    }
  });

  it('thirty days after one person was told, at least eight know it from others', () => {
    const sim = village({ adults: 24, children: 0, seed: 3, size: 'S' });
    const state = sim.state;
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 40 });
    const one = state.humans[0]!;
    one.belief.trustInVoice = 1;
    speak(sim, one, 1, 'A great water is coming. It will cover every village. Build a ship, or carry your food up to the high ground.');
    play(sim, 30 * TICKS_PER_DAY, (s) => {
      for (const h of s.state.humans) {
        if (h.alive) Object.assign(h.needs, { satiety: 100, hydration: 100, warmth: 100, health: 100 });
      }
    });
    const heard = Object.values(state.flood!.warned ?? {}).filter((w) => w.by === 'person');
    expect(heard.length).toBeGreaterThanOrEqual(8);
    expect(heard.every((w) => w.fromId !== null)).toBe(true);
  }, 120_000);
});
