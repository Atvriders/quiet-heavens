import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { applySignatureTag, tryRiverbedSighting, trySkySighting, trySummitSighting, worldAwareness } from './awareness.js';
import { WARMUP_START, ensureWeatherThrough } from '../weather/table.js';

function config(seed = 4): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name: `p45-${seed}` };
}

function makeSim(seed = 4): Sim {
  return Sim.create({ worldId: 'w_p45awareness', config: config(seed) });
}

function spawn(sim: Sim, name: string, dx = 0): Sim['state']['humans'][number] {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx + dx, y: my, surprise: true }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

/** The tick at a given hour; day 0 starts at 06:00 (C-SIM's clock). */
function atHour(day: number, hour: number): number {
  return day * TICKS_PER_DAY - 36 + hour * 6;
}

/** Direct access to one day's weather row (the table starts at WARMUP_START). */
function dayRow(sim: Sim, day: number) {
  ensureWeatherThrough(sim.state, day + 1);
  return sim.state.weatherTable[day - WARMUP_START]!;
}

/** A clear night at the given day (hour 23). */
function clearNight(sim: Sim, day: number): void {
  const entry = dayRow(sim, day);
  entry.sky = 'clear';
  entry.regime = 'normal';
  sim.state.tick = atHour(day, 23);
  sim.step(0);
}

describe('P4.5 signature and awareness', () => {
  it('gives an astronomer the sky sigil on a clear night (S14)', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash');
    h.traits.curiosity = 1;
    h.knowledge.push('ASTRONOMY');
    sim.state.discoveryChanceMultiplier = 50; // C-AWARE tests use this hook
    sim.state.tick = 0;
    sim.step(0);

    let sighted = false;
    for (let night = 0; night < 10 && !sighted; night++) {
      clearNight(sim, night + 1);
      sighted = trySkySighting(sim.state, h);
      if (!sighted) sim.state.tick += TICKS_PER_DAY;
    }
    expect(sighted).toBe(true);
    expect(h.belief.sightings.sky).not.toBeNull();
    expect(h.belief.awareness).toBe(1);
    const events = sim.state.eventBuffer.splice(0);
    expect(events.some((e) => e.type === 'signature.sighted')).toBe(true);
    expect(events.some((e) => e.type === 'memory.write')).toBe(true);
    expect(h.belief.sightings.sky).not.toBeNull();
    expect(worldAwareness(sim.state)).toBeGreaterThan(0);
  });

  it('raises awareness by tag only after a sighting, and never lowers it', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Cedar');
    applySignatureTag(sim.state, h, 'maker');
    expect(h.belief.awareness).toBe(0); // hearsay alone raises nobody

    h.belief.sightings.sky = 12; // they have seen it for themselves
    h.belief.awareness = 1;
    applySignatureTag(sim.state, h, 'meaningful');
    expect(h.belief.awareness).toBe(2);
    applySignatureTag(sim.state, h, 'maker');
    expect(h.belief.awareness).toBe(3);
    applySignatureTag(sim.state, h, 'pattern');
    expect(h.belief.awareness).toBe(3); // levels never decrease
  });

  it('rolls the riverbed only in a low river, close to the stones', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Fern');
    h.traits.curiosity = 1;
    sim.state.discoveryChanceMultiplier = 50;
    const stones = sim.state.map!.riverbedSigil;
    expect(stones.length).toBeGreaterThan(0);
    const [sx, sy] = stones[0]!;

    ensureWeatherThrough(sim.state, 2);
    // A high river: no roll at all.
    for (const day of [0, 1]) dayRow(sim, day).riverLevel = 0.5;
    h.x = sx;
    h.y = sy;
    expect(tryRiverbedSighting(sim.state, h)).toBe(false);
    expect(h.belief.sightings.riverbed).toBeNull();

    // The same person, the same place, a dry river.
    sim.state.tick = TICKS_PER_DAY;
    dayRow(sim, 1).riverLevel = 0.1;
    expect(tryRiverbedSighting(sim.state, h)).toBe(true);
    expect(h.belief.sightings.riverbed).not.toBeNull();
    expect(h.belief.awareness).toBe(1);

    // At most one roll a day: the second attempt that day does nothing.
    const again = spawn(sim, 'Moss', 1);
    again.traits.curiosity = 1;
    again.x = sx;
    again.y = sy;
    expect(tryRiverbedSighting(sim.state, again)).toBe(true);
    again.belief.sightings.riverbed = null;
    again.lastRiverbedRollDay = Math.floor(sim.state.tick / TICKS_PER_DAY);
    expect(tryRiverbedSighting(sim.state, again)).toBe(false);
  });

  it('rolls the summit only at midday on a clear day', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ridge');
    h.traits.curiosity = 1;
    sim.state.discoveryChanceMultiplier = 50;
    const [px, py] = sim.state.map!.peak;
    h.x = px;
    h.y = py;
    ensureWeatherThrough(sim.state, 2);
    dayRow(sim, 1).sky = 'clear';
    sim.state.tick = atHour(1, 18);
    expect(trySummitSighting(sim.state, h)).toBe(false);
    sim.state.tick = atHour(1, 12);
    expect(trySummitSighting(sim.state, h)).toBe(true);
    expect(h.belief.sightings.summit).not.toBeNull();
  });

  it('counts world awareness over the living aged five and up', () => {
    const sim = makeSim();
    const grown = spawn(sim, 'Elder');
    grown.belief.awareness = 3;
    const [mx, my] = sim.state.map!.meadow;
    const childId = sim
      .createHuman({ name: 'Sprout', sex: 'F', x: mx + 2, y: my, surprise: true, ageYears: 16 })
      .humanId;
    const child = sim.state.humans.find((h) => h.id === childId)!;
    child.birthTick = sim.state.tick - 3 * TICKS_PER_YEAR;
    child.belief.awareness = 0;
    expect(worldAwareness(sim.state)).toBe(100); // only the grown count
  });
});
