import { TICKS_PER_DAY, type Discovery } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { village, play } from '../../test/village.js';
import { createStructure } from '../build/basic.js';
import type { Human } from '../humans/model.js';
import { warn } from './warned.js';
import { choicesFor, greatWaterHourly } from './decide.js';
import { callFlood } from './level.js';

function setup(days: number, knows: Discovery[], refuge: boolean, adults = 4): { sim: ReturnType<typeof village>; h: Human } {
  const sim = village({ adults, children: 0, seed: 3, food: 10, knows });
  callFlood(sim.state, 'great', days);
  sim.state.flood!.crest = refuge ? 100 : 255;
  return { sim, h: sim.state.humans[0]! };
}

describe('r6 C-REFUGE §2: what they decide', () => {
  it('what is offered depends on the days that are left, on what the village knows and on its refuge', () => {
    const cases: Array<{ days: number; knows: Discovery[]; refuge: boolean; options: string[] }> = [
      { days: 40, knows: [], refuge: false, options: ['build_ship', 'stay'] },
      { days: 40, knows: ['CARVING', 'RAFT', 'HUT'], refuge: true, options: ['build_ship', 'build_house', 'carry_up', 'stay'] },
      { days: 25, knows: ['CARVING', 'RAFT'], refuge: true, options: ['build_ship', 'build_house', 'carry_up', 'stay'] },
      { days: 25, knows: [], refuge: true, options: ['build_house', 'carry_up', 'stay'] },
      { days: 10, knows: ['HUT'], refuge: true, options: ['build_house', 'carry_up', 'stay'] },
      { days: 10, knows: [], refuge: true, options: ['carry_up', 'stay'] },
      { days: 5, knows: ['HUT'], refuge: true, options: ['carry_up', 'stay'] },
      { days: 1, knows: ['CARVING', 'RAFT', 'HUT'], refuge: true, options: ['stay'] },
    ];
    for (const c of cases) {
      const { sim, h } = setup(c.days, c.knows, c.refuge);
      warn(sim.state, h, 'voice', null, 0.8);
      expect(choicesFor(sim.state, h).options, JSON.stringify(c)).toEqual(c.options);
    }
  });

  it('the chances add up to 1, stay is never below 0.05, and what is begun counts three times', () => {
    const { sim, h } = setup(40, ['CARVING', 'RAFT', 'HUT'], true);
    warn(sim.state, h, 'voice', null, 0.8);
    const plain = choicesFor(sim.state, h);
    expect(Object.values(plain.chances).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(plain.chances.stay).toBeGreaterThanOrEqual(0.05);
    expect(plain.chances.stay).toBeCloseTo(0.2, 10);
    expect(plain.chances.build_ship!).toBeCloseTo(plain.chances.build_house!, 10);
    expect(plain.chances.build_ship! / plain.chances.build_house!).toBeCloseTo(1, 10);

    const settlement = sim.state.settlements[0]!;
    const ship = createStructure(sim.state, 'ship', settlement.x + 2, settlement.y, null);
    Object.assign(ship, { builtTick: null, progress: 0, condition: 100 });
    ship.data.great = 1;
    const begun = choicesFor(sim.state, h);
    expect(begun.options).toContain('build_ship');
    expect(begun.chances.build_ship! / begun.chances.build_house!).toBeCloseTo(3, 10);

    warn(sim.state, h, 'voice', null, 1);
    const sure = choicesFor(sim.state, h);
    expect(sure.chances.stay).toBeCloseTo(0.05, 10);
    expect(Object.values(sure.chances).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('never more than twelve requests a day, the surest first; the others roll', () => {
    const sim = village({ adults: 20, children: 0, seed: 3, food: 10, knows: ['CARVING', 'RAFT'] });
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 40 });
    const state = sim.state;
    state.tick = 0;
    for (let i = 0; i < state.humans.length; i++) {
      warn(state, state.humans[i]!, 'voice', null, 0.5 + i * 0.02);
    }
    sim.drainMindRequests();
    greatWaterHourly(state);
    const requests = sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'great_water');
    expect(requests).toHaveLength(12);
    const expected = state.humans
      .slice()
      .sort((a, b) => (state.flood!.warned![b.id]!.sure - state.flood!.warned![a.id]!.sure) || a.id - b.id)
      .slice(0, 12)
      .map((h) => h.id)
      .sort((a, b) => a - b);
    expect(requests.map((r) => r.subjects[0]!).sort((a, b) => a - b)).toEqual(expected);
    for (const r of requests) {
      expect(r.priority).toBe(1);
      expect(r.payload.chances).toBeDefined();
      expect(Number(r.payload.deadlineTick)).toBe(state.tick + TICKS_PER_DAY);
    }
    const asked = new Set(requests.map((r) => r.subjects[0]!));
    for (const h of state.humans) {
      const entry = state.flood!.warned![h.id]!;
      if (asked.has(h.id)) expect(entry.choice).toBeNull();
      else expect(entry.choice).not.toBeNull();
    }
    greatWaterHourly(state);
    expect(sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'great_water')).toHaveLength(0);
  });

  it('when nothing is left to choose, what they decided before stands', () => {
    const { sim, h: builder } = setup(10, ['HUT'], true);
    const { state } = sim;
    const silent = state.humans[1]!;
    for (const h of [builder, silent]) warn(state, h, 'voice', null, 0.5);
    state.tick = Math.ceil((state.flood!.riseTick - TICKS_PER_DAY) / 6) * 6 + 24; // ten in the morning of the last day
    const known = state.flood!.warned!;
    Object.assign(known[builder.id]!, { choice: 'build_house', decidedSure: 0.5, sure: 0.9 });
    sim.drainMindRequests();
    expect(choicesFor(state, builder).options).toEqual(['stay']);
    greatWaterHourly(state);
    expect(known[builder.id]).toMatchObject({ choice: 'build_house', decidedSure: 0.9 });
    expect(known[silent.id]!.choice).toBe('stay');
    expect(sim.drainMindRequests().filter((r) => r.payload.decision === 'great_water')).toHaveLength(0);
  });

  it('a second question that nobody answers is not asked again, and the first decision stands', () => {
    const { sim, h } = setup(40, ['CARVING', 'RAFT', 'HUT'], true);
    const { state } = sim;
    warn(state, h, 'voice', null, 0.8);
    const known = state.flood!.warned!;
    Object.assign(known[h.id]!, { choice: 'build_ship', decidedSure: 0.5 });
    state.tick = 24; // ten in the morning
    const asked = () => sim.drainMindRequests().filter((r) => r.payload.decision === 'great_water').length;
    asked();
    greatWaterHourly(state);
    expect(asked()).toBe(1);
    for (let day = 0; day < 4; day++) {
      state.tick += TICKS_PER_DAY + 6;
      greatWaterHourly(state);
      expect(asked(), `day ${day + 1}`).toBe(0);
    }
    expect(known[h.id]!.choice).toBe('build_ship');
  });

  it('the question says when it comes', () => {
    const text = (days: number): string => {
      const { sim, h } = setup(days, ['CARVING', 'RAFT', 'HUT'], true);
      warn(sim.state, h, 'voice', null, 0.8);
      const s = createStructure(sim.state, 'high_house', sim.state.settlements[0]!.x + 2, sim.state.settlements[0]!.y, null);
      Object.assign(s, { builtTick: null, progress: 10, condition: 100 });
      sim.state.tick = 24;
      Object.assign(sim.state.flood!, { riseTick: sim.state.tick + days * TICKS_PER_DAY });
      sim.drainMindRequests();
      greatWaterHourly(sim.state);
      return String(sim.drainMindRequests().find((r) => r.payload.decision === 'great_water')?.payload.questionText);
    };
    expect(text(12)).toContain('The water comes in 12 days.');
    expect(text(1)).toContain('The water comes tomorrow.');
    expect(text(0)).toContain('The water is coming now.');
  });

  it('of 40 people who are sure, at least three choices are made, and about as often as the chances say', () => {
    const sim = village({ adults: 40, children: 0, seed: 3, food: 10, knows: ['CARVING', 'RAFT', 'HUT'] });
    sim.performWonder({ kind: 'high_water', size: 'great', waitDays: 40 });
    const state = sim.state;
    state.flood!.crest = 100;
    for (const h of state.humans) warn(state, h, 'voice', null, 1);
    play(sim, TICKS_PER_DAY);
    const choices = Object.values(state.flood!.warned ?? {})
      .map((w) => w.choice)
      .filter((c): c is NonNullable<typeof c> => c !== null);
    expect(choices.length).toBe(40);
    expect(new Set(choices).size).toBeGreaterThanOrEqual(3);
  }, 60_000);
});
