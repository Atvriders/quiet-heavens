// P15.6 C-ADVICE: what they are unsure about, and what they do when told yes.
import { NEEDS, TICKS_PER_DAY } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { agree, play, toldBy, until, village } from '../../test/village.js';
import type { Human } from '../humans/model.js';
import { ensureTie, regardBetween, tieBetween } from '../social/relationships.js';
import { foodUnits } from '../humans/items.js';
import { ageOf, stageFor } from '../humans/model.js';
import { kinOf } from '../humans/life.js';
import { needsRoof, nearbyGame } from '../humans/actions.js';
import { doubtsOf } from './doubts.js';
import { lacksOf, nextStep } from './means.js';

const DAY = TICKS_PER_DAY;
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

describe('R7 C-ADVICE: they ask what they really are unsure about', () => {
  it('what they are unsure about is real, and never something they could not do', () => {
    const sim = village({ adults: 12, children: 4, food: 20, trust: 0.8, seed: 137 });
    const check = (): void => {
      for (const p of sim.state.humans as Human[]) {
        if (!p.alive) continue;
        const doubts = doubtsOf(sim.state, p);
        expect(doubts.length).toBeLessThanOrEqual(3);
        if (ageOf(p, sim.state.tick) < 16) { expect(doubts).toEqual([]); continue; }
        const lacks = new Set(lacksOf(sim.state, p).map((l) => l.act));
        const acts = { makeup: 'TALK', court: 'COURT', gift: 'TALK', teach: 'TEACH', build: 'BUILD', hunt: 'HUNT', rest: 'REST', explore: 'EXPLORE' } as const;
        for (const d of doubts) {
          expect(lacks.has(acts[d.what]), `${p.name} ${d.what}`).toBe(false);
          if (d.what === 'makeup') {
            const o = sim.state.humans.find((x) => x.id === d.who?.id);
            expect(d.who).not.toBeNull();
            expect(o?.alive).toBe(true);
            expect(tieBetween(sim.state, p.id, d.who!.id)?.quarrel).toBeDefined();
          } else if (d.what === 'court') {
            const o = sim.state.humans.find((x) => x.id === d.who?.id)!;
            expect(o.alive).toBe(true);
            expect(p.partnerId).toBeNull();
            expect(o.partnerId).toBeNull();
            expect(stageFor(ageOf(p, sim.state.tick))).toBe('adult');
            expect(stageFor(ageOf(o, sim.state.tick))).toBe('adult');
            expect(o.sex).not.toBe(p.sex);
            expect((regardBetween(sim.state, p.id, o.id)?.affinity ?? 0)).toBeGreaterThanOrEqual(25);
            expect(['parent', 'child', 'sibling', 'partner']).not.toContain(kinOf(sim.state, p, o));
          } else if (d.what === 'gift') {
            const o = sim.state.humans.find((x) => x.id === d.who?.id)!;
            expect(o.alive).toBe(true);
            expect(far(o, p)).toBeLessThanOrEqual(8);
            expect(o.needs.satiety).toBeLessThan(60);
            expect(foodUnits(o)).toBe(0);
            expect(foodUnits(p)).toBeGreaterThanOrEqual(4);
          } else if (d.what === 'teach') {
            const o = sim.state.humans.find((x) => x.id === d.who?.id)!;
            expect(o.alive).toBe(true);
            expect(ageOf(o, sim.state.tick)).toBeGreaterThanOrEqual(6);
            expect(['child', 'sibling']).toContain(kinOf(sim.state, p, o));
            expect(p.knowledge).toContain(d.thing);
            expect(o.knowledge).not.toContain(d.thing);
          } else if (d.what === 'build') {
            expect(needsRoof(sim.state, p)).toBe(true);
          } else if (d.what === 'hunt') {
            expect(foodUnits(p)).toBeLessThan(3);
            expect(typeof nextStep(sim.state, p, 'HUNT', null, true)).not.toBe('string');
            expect(nearbyGame(sim.state, p, 40)).toBeDefined();
          } else if (d.what === 'rest') {
            expect(p.needs.energy).toBeLessThan(35);
          } else if (d.what === 'explore') {
            expect(p.traits.curiosity).toBeGreaterThanOrEqual(0.6);
            expect(NEEDS.every((n) => p.needs[n] >= 50)).toBe(true);
          }
        }
      }
    };
    check();
    for (let d = 0; d < 10; d++) {
      play(sim, DAY);
      check();
    }
  });

  it('whoever is told to share gives food to the hungry one', () => {
    const sim = village({ adults: 2, children: 0, food: 100, trust: 0.8, seed: 139 });
    until(sim, 9 * 60);
    const [h, o] = sim.state.humans as [Human, Human];
    o.needs.satiety = 30;
    o.inventory = [];
    h.inventory = [{ item: 'roots', qty: 4, acquiredTick: 0 }];
    h.needs.satiety = 80;
    h.x = o.x; h.y = o.y;
    agree(sim, h, { act: 'TALK', target: o.name, then: 'gift', done: `I shared with ${o.name}.`, failed: 'I could not share.', lacking: 'I had nothing to share.' });
    const events = play(sim, DAY).events;
    const shared = events.filter((e) => e.type === 'food.shared' && e.fromId === h.id && e.toId === o.id);
    expect(shared.length).toBeGreaterThanOrEqual(1);
    const qty = (shared[0] as { qty: number }).qty;
    expect(qty).toBeGreaterThanOrEqual(1);
    expect(qty).toBeLessThanOrEqual(2);
    expect(foodUnits(o)).toBeGreaterThanOrEqual(qty);
    expect(h.errand).toBeUndefined();
    expect(toldBy(events, h).join(' ')).toMatch(/shared/i);
  });

  it('whoever is told to make up ends the quarrel', () => {
    const sim = village({ adults: 2, children: 0, food: 100, trust: 0.8, seed: 149 });
    until(sim, 9 * 60);
    const [a, b] = sim.state.humans as [Human, Human];
    a.x = b.x; a.y = b.y;
    b.traits.empathy = 1;
    const tie = ensureTie(sim.state, a.id, b.id);
    tie.quarrel = { tick: sim.state.tick, cause: 'work', by: a.id };
    expect(doubtsOf(sim.state, a).some((d) => d.what === 'makeup' && d.who?.id === b.id)).toBe(true);
    agree(sim, a, { act: 'TALK', target: b.name, then: 'peace', done: `I made up with ${b.name}.`, failed: 'It got worse.', lacking: 'I could not go.' });
    const events = play(sim, 2 * DAY).events;
    expect(tieBetween(sim.state, a.id, b.id)?.quarrel).toBeUndefined();
    expect(events.some((e) => e.type === 'relationship.reconciled' && ((e.a === a.id && e.b === b.id) || (e.a === b.id && e.b === a.id)))).toBe(true);
    expect(a.errand).toBeUndefined();
  });
});
