import { TICKS_PER_DAY, TICKS_PER_YEAR } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { getRegardRaw, setBond, tieBetween } from '../social/relationships.js';
import { weatherDay } from '../weather/table.js';
import { play, village } from '../../test/village.js';
import { applySignatureTag, trySummitSighting } from './awareness.js';
import { takeAlong } from './showing.js';
import { summitOf } from './summit.js';

function fullNeeds(h: ReturnType<typeof village>['state']['humans'][number]): void {
  Object.assign(h.needs, { satiety: 100, hydration: 100, energy: 100, warmth: 100, health: 100, social: 70, safety: 100 });
}

describe('r6 C-SUMMIT §5: showing the sign', () => {
  it('up to three who trust them go along, the most trusting first, nobody who is hungry, asleep or a child', () => {
    const sim = village({ adults: 10, children: 0, seed: 3 });
    const leader = sim.state.humans[0]!;
    leader.belief.awareness = 3;
    const [sx, sy] = summitOf(sim.state);
    const target = { kind: 'tile' as const, x: sx, y: sy };
    const adults = sim.state.humans.filter((h) => h.id !== leader.id).slice(0, 8);
    for (const h of adults) fullNeeds(h);
    const trusted = adults.slice(0, 4);
    const hungry = adults[4]!;
    const sleeping = adults[5]!;
    const child = adults[6]!;
    const stranger = adults[7]!;
    trusted.forEach((h, i) => {
      h.x = leader.x;
      h.y = leader.y;
      getRegardRaw(sim.state, h.id, leader.id).trust = [90, 80, 70, 60][i]!;
    });
    hungry.x = leader.x;
    hungry.y = leader.y;
    hungry.needs.satiety = 20;
    getRegardRaw(sim.state, hungry.id, leader.id).trust = 100;
    sleeping.x = leader.x;
    sleeping.y = leader.y;
    sleeping.action = { kind: 'SLEEP', target: null, startedTick: sim.tick, durationTicks: 48, data: {} };
    getRegardRaw(sim.state, sleeping.id, leader.id).trust = 100;
    child.x = leader.x;
    child.y = leader.y;
    child.birthTick = sim.tick - 10 * TICKS_PER_YEAR;
    getRegardRaw(sim.state, child.id, leader.id).trust = 100;
    stranger.x = leader.x;
    stranger.y = leader.y;
    getRegardRaw(sim.state, stranger.id, leader.id).trust = 10;
    // A friend is trusted even with low trust.
    const friend = trusted[3]!;
    getRegardRaw(sim.state, friend.id, leader.id).trust = 10;
    const tie = tieBetween(sim.state, friend.id, leader.id) ?? {
      a: Math.min(friend.id, leader.id),
      b: Math.max(friend.id, leader.id),
      familiarity: 50,
      bond: 'friend' as const,
    };
    setBond(sim.state, tie, 'friend');
    if (!sim.state.ties.includes(tie)) sim.state.ties.push(tie);

    const taken = takeAlong(sim.state, leader, target);
    expect(taken.map((h) => h.id)).toEqual([trusted[0]!.id, trusted[1]!.id, trusted[2]!.id]);
    for (const h of taken) {
      expect(h.shownBy).toBe(leader.id);
      expect(h.action?.kind).toBe('CLIMB');
      expect(h.action?.target).toEqual(target);
    }
    for (const h of [hungry, sleeping, child, stranger]) {
      expect(h.shownBy).toBeUndefined();
      expect(h.action?.kind).not.toBe('CLIMB');
    }
    void sx;
    void sy;
  });

  it('beside the one who shows it the chance is five times as high', () => {
    const run = (shown: boolean): number => {
      const sim = village({ adults: 2, children: 0, seed: 3 });
      const leader = sim.state.humans[0]!;
      const follower = sim.state.humans[1]!;
      const [sx, sy] = summitOf(sim.state);
      sim.state.tick = 36;
      const day = weatherDay(sim.state, 0);
      day.sky = 'clear';
      day.precipMm = 0;
      leader.x = sx;
      leader.y = sy;
      follower.x = sx;
      follower.y = sy;
      follower.traits.curiosity = 0;
      follower.belief.sightings.summit = null;
      if (shown) follower.shownBy = leader.id;
      let hits = 0;
      for (let i = 0; i < 2000; i++) {
        follower.lastSummitRollDay = undefined;
        follower.belief.sightings.summit = null;
        if (trySummitSighting(sim.state, follower)) hits += 1;
        sim.state.eventBuffer.length = 0;
      }
      return hits / 2000;
    };
    const base = run(false);
    const beside = run(true);
    expect(Math.abs(base - 0.1)).toBeLessThanOrEqual(0.03);
    expect(Math.abs(beside - 0.5)).toBeLessThanOrEqual(0.03);
    expect(beside).toBeGreaterThan(base * 3);
  });

  it('hearing about the sign raises nobody\'s awareness', () => {
    const sim = village({ adults: 4, children: 0, seed: 3 });
    const leader = sim.state.humans[0]!;
    leader.belief.awareness = 3;
    const listeners = sim.state.humans.slice(1);
    for (const h of listeners) {
      h.x = leader.x;
      h.y = leader.y;
      fullNeeds(h);
      getRegardRaw(sim.state, h.id, leader.id).trust = 90;
    }
    const [sx, sy] = summitOf(sim.state);
    takeAlong(sim.state, leader, { kind: 'tile', x: sx, y: sy });
    for (const h of listeners) {
      expect(h.belief.awareness).toBe(0);
      expect(h.belief.sightings.summit).toBeNull();
      applySignatureTag(sim.state, h, 'maker');
      expect(h.belief.awareness).toBe(0);
    }
  });

  it('in a grown village with one person of awareness 3 at least one other person sees the sign from the summit within 40 clear days', () => {
    const sim = village({ adults: 12, children: 0, seed: 3, food: 30 });
    const leader = sim.state.humans[0]!;
    leader.belief.awareness = 3;
    leader.belief.sightings.sky = 0;
    leader.traits.curiosity = 0.9;
    for (let d = 0; d <= 45; d++) {
      const day = weatherDay(sim.state, d);
      day.sky = 'clear';
      day.precipMm = 0;
      day.regime = 'normal';
      delete (day as { override?: string }).override;
    }
    let another = false;
    for (let i = 0; i < 40 * TICKS_PER_DAY && !another; i++) {
      play(sim, 1, (world) => {
        if (world.state.humans.some((h) => h.id !== leader.id && h.belief.sightings.summit !== null)) another = true;
      });
    }
    expect(another).toBe(true);
  }, 90_000);
});
