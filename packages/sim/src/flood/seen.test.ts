import { BIOMES, WATER_HISTORY, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { village, play } from '../../test/village.js';
import { createStructure } from '../build/basic.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { recordHistoryFromEvents } from '../history/records.js';
import { placeWhisper } from '../murmur/state.js';
import { floodEstimate } from './estimate.js';
import { floodView } from './flood.js';
import { warn } from './warned.js';
import type { Human } from '../humans/model.js';

describe('r6 C-REFUGE §7/§8: the Murmur, the history, and what the player sees', () => {
  it('a whisper weakens what somebody knows', () => {
    const sim = village({ adults: 2, children: 0, seed: 3 });
    const state = sim.state;
    const [a, b] = state.humans as [Human, Human];
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    expect(warn(state, a, 'voice', null, 0.7)).toBe(true);
    state.rng.murmur = [0, 0, 0, 0];
    const heard = placeWhisper(state, a.id, {
      target: a.name,
      text: 'The water is only a story.',
      tactic: 'fear',
      rationale: 'test',
    });
    expect(heard?.perceived).toBe(true);
    expect(state.flood!.warned![a.id]!.sure).toBeCloseTo(0.5, 10);

    state.flood!.warned![a.id]!.sure = 0.1;
    state.rng.murmur = [0, 0, 0, 0];
    placeWhisper(state, a.id, {
      target: a.name,
      text: 'Nothing will come.',
      tactic: 'fear',
      rationale: 'test',
    });
    expect(state.flood!.warned![a.id]!.sure).toBe(0);

    state.rng.murmur = [0, 0, 0, 0];
    placeWhisper(state, b.id, {
      target: b.name,
      text: 'Nothing will come.',
      tactic: 'fear',
      rationale: 'test',
    });
    expect(state.flood!.warned![b.id]).toBeUndefined();
  });

  it('one record each in the history, in these words', () => {
    const sim = village({ adults: 4, children: 0, seed: 3 });
    const state = sim.state;
    const owner = state.humans[0]!;
    const other = state.humans[1]!;
    const map = state.map!;
    const spot = (skip: number): [number, number] => {
      let n = 0;
      for (let y = 0; y < map.size; y++) for (let x = 0; x < map.size; x++) {
        if (state.structures.some((s) => s.x === x && s.y === y)) continue;
        if (n++ === skip) return [x, y];
      }
      return [0, 0];
    };
    const [hx, hy] = spot(0);
    const house = createStructure(state, 'high_house', hx, hy, owner.id);
    Object.assign(house, { builtTick: state.tick, progress: 100 });
    const [sx, sy] = spot(1);
    const ship = createStructure(state, 'ship', sx, sy, owner.id);
    Object.assign(ship, {
      builtTick: state.tick, progress: 100, data: { ...ship.data, great: 1 },
      refuge: { rule: 'helpers', ownerId: owner.id, helpers: [], guests: [], turnedAway: [other.id] },
    });
    const at = state.tick;
    recordHistoryFromEvents(state, [
      { seq: 1, tick: at, type: 'structure.built', structureId: house.id, kind: 'high_house', x: hx, y: hy } as unknown as SimEvent,
      { seq: 2, tick: at, type: 'ship.landed', structureId: ship.id, x: sx, y: sy } as unknown as SimEvent,
      { seq: 3, tick: at, type: 'flood.over', days: 12, lost: 0, aboard: 0, inside: 0, high: 0 } as unknown as SimEvent,
    ]);
    const summaries = (state.history ?? []).map((r) => r.summary);
    expect(summaries.filter((s) => s === WATER_HISTORY.house)).toHaveLength(1);
    expect(summaries.filter((s) => s === WATER_HISTORY.landed)).toHaveLength(1);
    const door = WATER_HISTORY.door.replace('{name}', owner.name).replace('{count}', '1');
    expect(summaries.filter((s) => s === door)).toHaveLength(1);
  });

  it('the four counts add up to the living, at every hour of a great flood', () => {
    const sim = village({ adults: 12, children: 2, seed: 3, food: 100 });
    const state = sim.state;
    const people = state.humans.filter((h) => h.alive);
    deliverCreatorMessage(state, {
      threadId: 1, messageId: 1, toIds: people.slice(0, 3).map((h) => h.id),
      text: 'A great water is coming. It will cover every village.',
      kind: 'speech', factId: null,
    });
    const map = state.map!;
    let placed = 0;
    const build = (kind: 'high_house' | 'ship'): void => {
      for (let y = 0; y < map.size && placed < 2; y++) for (let x = 0; x < map.size; x++) {
        if (state.structures.some((s) => s.x === x && s.y === y)) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(BIOMES[map.biome[y * map.size + x]!]!)) continue;
        const s = createStructure(state, kind, x, y, people[0]!.id);
        Object.assign(s, {
          builtTick: state.tick, progress: 100,
          ...(kind === 'ship' ? { data: { ...s.data, great: 1 } } : {}),
          refuge: { rule: 'everyone' as const, ownerId: people[0]!.id, helpers: [], guests: [], turnedAway: [] },
        });
        placed += 1;
        return;
      }
    };
    build('high_house');
    build('ship');
    const estimate = floodEstimate(state, 'great');
    expect(estimate.people).toBe(people.length);
    expect(estimate.warned).toBe(3);
    expect(estimate.places).toEqual({ ships: 30, houses: 40 });

    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 10 });
    const first = floodView(state)!;
    expect(first.warned).toBe(estimate.warned);
    const refugeViews = sim.views.dynamicSnapshot().structures.filter((s) => s.refuge);
    expect(refugeViews.reduce((n, s) => n + s.refuge!.capacity, 0)).toBe(estimate.places.ships + estimate.places.houses);

    // What is told of it afterwards is where they were when it began to fall: at the end the ships have landed.
    let turn = first;
    const events: SimEvent[] = [];
    const total = state.flood!.endTick - state.tick + 12;
    for (let i = 0; i < total && state.flood; i += 6) {
      const played = play(sim, 6);
      events.push(...played.events);
      if (!state.flood) break;
      const view = floodView(state)!;
      const living = state.humans.filter((h) => h.alive).length;
      const c = view.counts;
      expect(c.aboard + c.inside + c.high + c.home).toBe(living);
      expect(c.aboard).toBeGreaterThanOrEqual(0);
      expect(c.inside).toBeGreaterThanOrEqual(0);
      expect(c.high).toBeGreaterThanOrEqual(0);
      expect(c.home).toBeGreaterThanOrEqual(0);
      if (view.phase !== 'falling' || turn.phase !== 'falling') turn = view;
    }
    expect(state.flood).toBeUndefined();
    const over = events.find((e) => e.type === 'flood.over') as
      | { aboard: number; inside: number; high: number }
      | undefined;
    expect(over).toBeDefined();
    expect(turn.phase).toBe('falling');
    expect(over!.aboard).toBe(turn.counts.aboard);
    expect(over!.inside).toBe(turn.counts.inside);
    expect(over!.high).toBe(turn.counts.high);
    expect(over!.aboard + over!.inside).toBeGreaterThan(0);
  }, 60_000);
});
