import {
  BIOMES,
  CONCEPTS,
  DEFAULT_WORLD_CONFIG,
  DISCOVERIES,
  Rng,
  TICKS_PER_YEAR,
  calendarAt,
  type WorldConfig,
} from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { foundPeople } from '../groups/peoples.js';
import { annualHazard } from '../humans/life.js';
import { coinWord } from '../lexicon/coin.js';
import { intelligibility } from '../lexicon/intelligibility.js';
import { ensurePhonology } from '../lexicon/phonology.js';
import { Sim } from '../sim.js';
import { weatherDay } from '../weather/table.js';
import { eraConvert } from './convert.js';
import type { EraEvent } from './events.js';
import {
  ERA_AGE_BANDS,
  emptyBandAwareness,
  emptyBandCounts,
  eraSeasonExpectation,
  kIslandOf,
  popOf,
  stepEraYear,
  totalPopulation,
  type EraAggregate,
  type EraModelState,
} from './model.js';

function conf(seed: number, size: 'S' | 'M' | 'L' = 'S', extra: Partial<WorldConfig> = {}): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size, name: `era-${seed}`, ...extra };
}

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);

/** Valid land tiles in rings around the meadow (for creating test humans). */
function landSpots(sim: Sim, n: number): Array<[number, number]> {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  const out: Array<[number, number]> = [];
  for (let r = 0; r <= 10 && out.length < n; r++) {
    for (let dy = -r; dy <= r && out.length < n; dy++) {
      for (let dx = -r; dx <= r && out.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (WATER.has(BIOMES[map.biome[y * map.size + x]!] ?? 'ocean')) continue;
        out.push([x, y]);
      }
    }
  }
  if (out.length < n) throw new Error('no land near the meadow');
  return out;
}

function spawnFounders(sim: Sim, n = 6): number[] {
  const spots = landSpots(sim, n);
  const names = ['Ash', 'Cedar', 'Rowan', 'Tam', 'Wren', 'Birch', 'Lark', 'Sage'];
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    ids.push(
      sim.createHuman({
        name: names[i % names.length]!,
        sex: i % 2 === 0 ? 'F' : 'M',
        x: spots[i]![0],
        y: spots[i]![1],
        surprise: true,
        ageYears: 24,
      }).humanId,
    );
  }
  return ids;
}

/** A bare world with a single people slot and no humans — for aggregate tests. */
function barePeople(seed: number, extra: Partial<WorldConfig> = {}): { sim: Sim; model: EraModelState } {
  const sim = Sim.create({ worldId: `w_${seed}`, config: conf(seed, 'M', extra) });
  sim.state.people = [
    { id: 1, name: 'Test folk', gloss: 'the test', hue: 24, foundedTick: 0, parentId: null, consonants: [], vowels: [], soundRules: [], lexicon: {} },
  ];
  sim.state.counters.people = 1;
  const model = eraConvert(sim.state, 5);
  return { sim, model };
}

function knownAgg(overrides: Partial<EraAggregate> = {}): EraAggregate {
  const agg: EraAggregate = {
    peopleId: 1,
    name: 'Test folk',
    bands: emptyBandCounts(),
    awareness: emptyBandAwareness(),
    kappa: 0.5,
    mu: 40,
    sigma: 20,
    devShare: 0.05,
    priests: 1,
    idols: 1,
    hasTemple: false,
    hasInscription: false,
    knowledge: [...DISCOVERIES],
    foodSec: 0.5,
    settlements: 1,
    tension: 0,
    murmurPressure: 0,
    lineages: [],
    phi: 0,
    pop: 0,
    cx: 20,
    cy: 20,
    ...overrides,
  };
  return agg;
}

function fullLexicon(sim: Sim, peopleId: number): Record<string, string> {
  ensurePhonology(sim.state, peopleId);
  const out: Record<string, string> = {};
  for (const c of CONCEPTS) out[c] = coinWord(sim.state.worldSeed, peopleId, c, 1);
  return out;
}

describe('P7.2 era model', () => {
  it('equations: μ, σ, devShare and the population expectation for years 1–5 match hand-computed values to 1e-9', () => {
    const seed = 7;
    const { sim, model } = barePeople(seed, {
      murmur: { enabled: false, name: 'the Murmur', whispersPerDay: 3 },
      memoryDecay: true,
    });
    const state = sim.state;
    // Fix the stream state so the whole run is pinned.
    state.rng.era = Rng.fromSeed(seed, 'era').s;
    const agg = knownAgg();
    agg.bands.f[3] = 10;
    agg.bands.f[6] = 10;
    agg.bands.m[6] = 10;
    agg.bands.m[9] = 10;
    agg.bands.m[12] = 10;
    agg.pop = 50;
    model.aggregates = [agg];
    const k = model.kIsland;

    // Hand-computed yearly recurrence: r = 0.70 (memoryDecay on, no inscription),
    // no Murmur, no age (ϕ = 0).
    const decay = Math.pow(0.7, 1 / 25);
    const hand: Array<{ kappa: number; mu: number; sigma: number; devShare: number }> = [];
    {
      let kappa = 0.5;
      let mu = 40;
      let sigma = 20;
      let devShare = 0.05;
      for (let y = 0; y < 5; y++) {
        kappa = Math.max(0, Math.min(1, kappa * decay));
        mu = Math.max(0, Math.min(90, mu * decay - 0.5 * devShare));
        const star = Math.max(5, Math.min(40, 8 + 20 * devShare));
        sigma = Math.max(5, Math.min(40, sigma + 0.1 * (star - sigma)));
        devShare = Math.max(0, Math.min(1, devShare + 0.05 * devShare * (1 - devShare / 0.6)));
        hand.push({ kappa, mu, sigma, devShare });
      }
    }
    // literal anchors for year 1
    expect(hand[0]!.kappa).toBeCloseTo(0.4929171467875272, 9);
    expect(hand[0]!.mu).toBeCloseTo(39.40837174300218, 9);
    expect(hand[0]!.sigma).toBeCloseTo(18.9, 9);
    expect(hand[0]!.devShare).toBeCloseTo(0.05229166666666667, 9);

    const midOf = (b: number): number => (b === ERA_AGE_BANDS - 1 ? 97.5 : b * 5 + 2.5);
    const qOf = (b: number, foodSec: number, epidemic: boolean): number => {
      const h = annualHazard(midOf(b)) / 4;
      return Math.max(0, Math.min(1, h * (1 + 2 * (1 - foodSec)) * (epidemic ? 3 : 1)));
    };
    let seasonChecks = 0;
    for (let y = 0; y < 5; y++) {
      state.tick = y * TICKS_PER_YEAR;
      stepEraYear(model, state, y, ({ agg: a, foodSec, totalPop, epidemic }) => {
        const s = seasonChecks % 4;
        // hand-computed foodSec from the weather table: wf = mean of {normal .3, wet .3, dry 0, drought −.5}
        const wfWeight: Record<string, number> = { normal: 0.3, wet: 0.3, dry: 0, drought: -0.5 };
        let wfSum = 0;
        for (let d = 0; d < 30; d++) wfSum += wfWeight[weatherDay(state, y * 120 + s * 30 + d).regime]!;
        const wf = wfSum / 30;
        const perPeopleCrowd = Math.max(0, a.pop / (60 * a.settlements) - 1);
        const islandCrowd = Math.max(0, totalPop / k - 0.8) / 0.2;
        const handFood = Math.max(0, Math.min(1, 0.5 + 0.1 * 5 + 0.3 * wf - 0.4 * Math.max(perPeopleCrowd, islandCrowd)));
        expect(Math.abs(foodSec - handFood)).toBeLessThan(1e-9);
        const fertile = a.bands.f.slice(3, 9).reduce((s2, n) => s2 + n, 0);
        const birthCap = Math.max(0, 1 - totalPop / k);
        const births = fertile * (0.45 / 4) * foodSec * birthCap;
        let deaths = 0;
        for (let b = 0; b < ERA_AGE_BANDS; b++) deaths += (a.bands.f[b]! + a.bands.m[b]!) * qOf(b, foodSec, epidemic);
        const exp = eraSeasonExpectation(a, foodSec, totalPop, k, epidemic);
        expect(Math.abs(exp.births - births)).toBeLessThan(1e-9);
        expect(Math.abs(exp.deaths - deaths)).toBeLessThan(1e-9);
        expect(Math.abs(exp.popAfter - (a.pop + births - deaths))).toBeLessThan(1e-9);
        // epidemics triple the death probabilities
        let epiDeaths = 0;
        for (let b = 0; b < ERA_AGE_BANDS; b++) epiDeaths += (a.bands.f[b]! + a.bands.m[b]!) * qOf(b, foodSec, true);
        expect(Math.abs(eraSeasonExpectation(a, foodSec, totalPop, k, true).deaths - epiDeaths)).toBeLessThan(1e-9);
        seasonChecks += 1;
      });
      expect(Math.abs(agg.kappa - hand[y]!.kappa)).toBeLessThan(1e-9);
      expect(Math.abs(agg.mu - hand[y]!.mu)).toBeLessThan(1e-9);
      expect(Math.abs(agg.sigma - hand[y]!.sigma)).toBeLessThan(1e-9);
      expect(Math.abs(agg.devShare - hand[y]!.devShare)).toBeLessThan(1e-9);
    }
    expect(seasonChecks).toBe(20);
    expect(agg.pop).toBeGreaterThan(0);
    expect(agg.pop).toBe(popOf(agg));
    // The stochastic population stays in the neighbourhood of the expectation.
    expect(agg.pop).toBeGreaterThan(30);
    expect(agg.pop).toBeLessThan(120);
  });

  it('weather alignment: drought events are exactly the DROUGHT regime days of the weather table for those years', () => {
    const sim = Sim.create({ worldId: 'w_dr', config: conf(3, 'S') });
    spawnFounders(sim);
    const state = sim.state;
    const startDay = calendarAt(state.tick).dayIndex;
    const startYear = calendarAt(state.tick).year;
    const years = 40;
    sim.runEra(years);
    const droughts = state.eraEvents.filter((e): e is Extract<EraEvent, { type: 'drought' }> => e.type === 'drought');
    expect(droughts.length).toBeGreaterThan(0);
    const covered = new Set<number>();
    for (const ev of droughts) {
      expect(ev.year).toBeGreaterThanOrEqual(startYear);
      expect(ev.year).toBeLessThanOrEqual(startYear + years - 1);
      expect(weatherDay(state, ev.dayIndex).regime).toBe('drought');
      for (let i = 0; i < ev.days; i++) {
        expect(weatherDay(state, ev.dayIndex + i).regime).toBe('drought');
        expect(covered.has(ev.dayIndex + i)).toBe(false);
        covered.add(ev.dayIndex + i);
      }
    }
    const actual = new Set<number>();
    for (let d = startDay; d < startDay + years * 120; d++) {
      if (weatherDay(state, d).regime === 'drought') actual.add(d);
    }
    expect(covered.size).toBe(actual.size);
    for (const d of actual) expect(covered.has(d)).toBe(true);
  });

  it('S12 timing: 500 years from six founders finish in < 120 s CPU and end with ≥ 2 peoples (seed 1)', () => {
    const sim = Sim.create({ worldId: 'w_s12', config: conf(1, 'M') });
    spawnFounders(sim, 6);
    const before = process.cpuUsage();
    const res = sim.runEra(500);
    const cpu = process.cpuUsage(before);
    const cpuMs = (cpu.user + cpu.system) / 1000;
    expect(cpuMs).toBeLessThan(120_000);
    const model = sim.state.eraModel!;
    expect(model.aggregates.length).toBeGreaterThanOrEqual(2);
    expect(model.aggregates.length).toBeLessThanOrEqual(10);
    expect(sim.state.people.length).toBe(model.aggregates.length);
    expect(sim.state.eraEvents.length).toBeGreaterThan(0);
    expect(calendarAt(sim.tick).year).toBe(501);
    expect(res.events.some((e) => e.type === 'era.started')).toBe(true);
    const finished = res.events.find((e) => e.type === 'era.finished');
    expect(finished).toBeDefined();
    expect((finished as { population: number }).population).toBe(totalPopulation(model));
    expect(sim.state.eraFraction).toBeNull();
    // snapshot/restore keeps the era log and model
    const restored = Sim.restore(sim.snapshot());
    expect(restored.state.eraEvents.length).toBe(sim.state.eraEvents.length);
    expect(restored.state.eraModel!.aggregates.length).toBe(model.aggregates.length);
  });

  it('invariants: population ≥ 0, μ ∈ [0,90], σ ≥ 5, devShare ∈ [0,1] hold for every season', () => {
    const sim = Sim.create({ worldId: 'w_inv', config: conf(5, 'M') });
    spawnFounders(sim);
    const state = sim.state;
    const model = eraConvert(state, 60);
    const check = (agg: EraAggregate, where: string): void => {
      expect(agg.pop, where).toBeGreaterThanOrEqual(0);
      expect(agg.mu, where).toBeGreaterThanOrEqual(0);
      expect(agg.mu, where).toBeLessThanOrEqual(90);
      expect(agg.sigma, where).toBeGreaterThanOrEqual(5);
      expect(agg.devShare, where).toBeGreaterThanOrEqual(0);
      expect(agg.devShare, where).toBeLessThanOrEqual(1);
      for (let b = 0; b < ERA_AGE_BANDS; b++) {
        expect(agg.bands.f[b]!, where).toBeGreaterThanOrEqual(0);
        expect(agg.bands.m[b]!, where).toBeGreaterThanOrEqual(0);
        const aware = agg.awareness[b]!.l1 + agg.awareness[b]!.l2 + agg.awareness[b]!.l3;
        expect(aware, where).toBeLessThanOrEqual(agg.bands.f[b]! + agg.bands.m[b]!);
      }
    };
    for (let y = 0; y < 60; y++) {
      stepEraYear(model, state, y, ({ agg }) => check(agg, `year ${y} season start`));
      state.tick += TICKS_PER_YEAR;
      for (const agg of model.aggregates) check(agg, `year ${y} end`);
    }
  });

  it('S8 era part: a split people’s intelligibility falls strictly over 3 drift passes; unsplit twins stay identical', () => {
    // split at the start of an era
    const sim = Sim.create({ worldId: 'w_s8', config: conf(12, 'S') });
    const state = sim.state;
    state.people[0]!.lexicon = fullLexicon(sim, 1);
    const spots = landSpots(sim, 20);
    const ids: number[] = [];
    for (let i = 0; i < 20; i++) {
      ids.push(
        sim.createHuman({
          name: `Folk${String.fromCharCode(65 + i)}`,
          sex: i % 2 === 0 ? 'F' : 'M',
          x: spots[i]![0],
          y: spots[i]![1],
          surprise: true,
          ageYears: 24,
        }).humanId,
      );
    }
    foundPeople(state, {
      parentId: 1,
      leaderId: ids[0]!,
      memberIds: ids.slice(0, 10),
      name: 'the River folk',
      gloss: 'the ones who left',
    });
    const model = eraConvert(state, 75);
    const p1 = () => state.people.find((p) => p.id === 1)!;
    const p2 = () => state.people.find((p) => p.id === 2)!;
    const trace = [intelligibility(p1().lexicon, p2().lexicon)];
    expect(trace[0]!).toBeLessThan(1);
    for (let y = 0; y < 75; y++) {
      stepEraYear(model, state, y);
      state.tick += TICKS_PER_YEAR;
      if ((y + 1) % 25 === 0) trace.push(intelligibility(p1().lexicon, p2().lexicon));
    }
    expect(trace).toHaveLength(4);
    expect(trace[1]!).toBeLessThan(trace[0]!);
    expect(trace[2]!).toBeLessThan(trace[1]!);
    expect(trace[3]!).toBeLessThan(trace[2]!);

    // two peoples that never split stay identical
    const twinSim = Sim.create({ worldId: 'w_s8t', config: conf(12, 'S') });
    const st = twinSim.state;
    const lex = fullLexicon(twinSim, 1);
    const phon = ensurePhonology(st, 1);
    st.people[0]!.lexicon = { ...lex };
    st.people.push({
      id: 2,
      name: 'Twin folk',
      gloss: 'the twins',
      hue: 100,
      foundedTick: 0,
      parentId: null,
      consonants: [...phon.consonants],
      vowels: [...phon.vowels],
      soundRules: [...phon.soundRules],
      lexicon: { ...lex },
    });
    st.counters.people = 2;
    const twinSpots = landSpots(twinSim, 20);
    for (let i = 0; i < 20; i++) {
      const id = twinSim.createHuman({
        name: `Twin${String.fromCharCode(65 + i)}`,
        sex: i % 2 === 0 ? 'F' : 'M',
        x: twinSpots[i]![0],
        y: twinSpots[i]![1],
        surprise: true,
        ageYears: 24,
      }).humanId;
      if (i >= 10) st.humans.find((h) => h.id === id)!.peopleId = 2;
    }
    const twinModel = eraConvert(st, 75);
    expect(intelligibility(st.people[0]!.lexicon, st.people[1]!.lexicon)).toBe(1);
    for (let y = 0; y < 75; y++) {
      stepEraYear(twinModel, st, y);
      st.tick += TICKS_PER_YEAR;
      if ((y + 1) % 25 === 0) {
        expect(intelligibility(st.people[0]!.lexicon, st.people[1]!.lexicon)).toBe(1);
      }
    }
  });

  it('bounds: seeds 1–10 over 500 years from six founders – M: 2–10 peoples, pop ≤ 1.1·K; S: ≤ 6 peoples', async () => {
    for (let seed = 1; seed <= 10; seed++) {
      await new Promise<void>((r) => setTimeout(r, 0));
      const sim = Sim.create({ worldId: `w_m${seed}`, config: conf(seed, 'M') });
      spawnFounders(sim, 6);
      sim.runEra(500);
      const model = sim.state.eraModel!;
      const pop = totalPopulation(model);
      expect(model.aggregates.length, `M seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(model.aggregates.length, `M seed ${seed}`).toBeLessThanOrEqual(10);
      expect(pop, `M seed ${seed}`).toBeLessThanOrEqual(1.1 * model.kIsland);
      expect(sim.state.people.length, `M seed ${seed}`).toBe(model.aggregates.length);
      expect(model.kIsland, `M seed ${seed}`).toBe(kIslandOf(sim.state));
    }
    for (let seed = 1; seed <= 10; seed++) {
      await new Promise<void>((r) => setTimeout(r, 0));
      const sim = Sim.create({ worldId: `w_s${seed}`, config: conf(seed, 'S') });
      spawnFounders(sim, 6);
      sim.runEra(500);
      const model = sim.state.eraModel!;
      expect(model.aggregates.length, `S seed ${seed}`).toBeLessThanOrEqual(6);
      expect(totalPopulation(model), `S seed ${seed}`).toBeLessThanOrEqual(1.1 * model.kIsland);
    }
  }, 300_000);

  it('knowers only: a people whose κ is 0 keeps κ = 0 and μ = 0 for a century', () => {
    const { sim, model } = barePeople(4);
    const agg = knownAgg({ kappa: 0, mu: 0, sigma: 8, devShare: 0, priests: 0, idols: 0, knowledge: [] });
    agg.bands.f[6] = 10;
    agg.bands.m[6] = 10;
    agg.pop = 20;
    model.aggregates = [agg];
    const state = sim.state;
    for (let y = 0; y < 100; y++) {
      stepEraYear(model, state, y);
      state.tick += TICKS_PER_YEAR;
    }
    expect(agg.kappa).toBe(0);
    expect(agg.mu).toBe(0);
    expect(agg.kappa * agg.mu).toBe(0);
    // non-knowers' faith is 0 by definition: the aggregate faith share is κ·μ
  });

  it('σ is driven by state: with devShare 0, no Murmur and no age, σ converges to 8 (not 50)', () => {
    const seed = 1;
    const { sim, model } = barePeople(seed, { murmur: { enabled: false, name: 'the Murmur', whispersPerDay: 3 } });
    const agg = knownAgg({
      kappa: 0,
      mu: 0,
      sigma: 40,
      devShare: 0,
      priests: 0,
      idols: 0,
      knowledge: DISCOVERIES.filter((d) => d !== 'CARVING' && d !== 'STONE_TOOLS'),
    });
    agg.bands.f[3] = 4;
    agg.bands.m[3] = 4;
    agg.pop = 8;
    model.aggregates = [agg];
    const state = sim.state;
    for (let y = 0; y < 150; y++) {
      stepEraYear(model, state, y);
      state.tick += TICKS_PER_YEAR;
    }
    // the people never learned CARVING, so no idol and devShare stayed 0
    expect(state.eraEvents.some((e) => e.type === 'idol')).toBe(false);
    expect(state.eraEvents.some((e) => e.type === 'technology' && e.discovery === 'CARVING')).toBe(false);
    expect(agg.devShare).toBe(0);
    // σ ← σ + 0.1(8 − σ): 8 + 32·0.9^150 ≈ 8 + 4.5e-6
    const expected = 8 + 32 * Math.pow(0.9, 150);
    expect(Math.abs(agg.sigma - expected)).toBeLessThan(0.01);
    expect(agg.sigma).toBeLessThan(8.05);
    expect(agg.sigma).toBeGreaterThanOrEqual(5);

    // With the Murmur awake σ* = 8 + 8 = 16: σ converges to 16 instead.
    const awake = barePeople(seed);
    const agg2 = knownAgg({
      kappa: 0,
      mu: 0,
      sigma: 40,
      devShare: 0,
      priests: 0,
      idols: 0,
      knowledge: DISCOVERIES.filter((d) => d !== 'CARVING' && d !== 'STONE_TOOLS'),
    });
    agg2.bands.f[3] = 4;
    agg2.bands.m[3] = 4;
    agg2.pop = 8;
    awake.model.aggregates = [agg2];
    for (let y = 0; y < 150; y++) {
      stepEraYear(awake.model, awake.sim.state, y);
      awake.sim.state.tick += TICKS_PER_YEAR;
    }
    expect(awake.model.murmurAwake).toBe(true);
    expect(Math.abs(agg2.sigma - 16)).toBeLessThan(0.01);
  });

  it('active age during an era: ϕ grows while the messenger lives and decays 0.98/year after death', () => {
    const { sim, model } = barePeople(3, { murmur: { enabled: false, name: 'the Murmur', whispersPerDay: 3 } });
    const agg = knownAgg();
    agg.bands.f[6] = 10;
    agg.bands.m[6] = 10;
    agg.pop = 20;
    model.aggregates = [agg];
    model.messenger = { humanId: 999, name: 'Ash', peopleId: 1, ageYears: 20, alive: true };
    agg.phi = 0.2;
    const state = sim.state;
    const decay = Math.pow(0.7, 1 / 25);
    let kappa = agg.kappa;
    let phi = agg.phi;
    for (let y = 0; y < 10; y++) {
      stepEraYear(model, state, y);
      state.tick += TICKS_PER_YEAR;
      kappa = Math.max(0, Math.min(1, kappa * decay + 0.02 * phi));
      phi = Math.max(0, Math.min(1, phi + 0.03 * (1 - phi) * kappa));
      expect(model.messenger.alive, 'the messenger survives the ten years').toBe(true);
      expect(Math.abs(agg.kappa - kappa)).toBeLessThan(1e-9);
      expect(Math.abs(agg.phi - phi)).toBeLessThan(1e-9);
    }
    // the age ends: ϕ decays by 0.98 a year
    model.messenger.alive = false;
    const before = agg.phi;
    for (let y = 10; y < 15; y++) {
      stepEraYear(model, state, y);
      state.tick += TICKS_PER_YEAR;
    }
    expect(Math.abs(agg.phi - before * Math.pow(0.98, 5))).toBeLessThan(1e-12);
  });

  it('era religion: CARVING without an idol gains one within 100 years in ≥ 7 of seeds 1–10; an idol never appears before CARVING is known', async () => {
    let hits = 0;
    for (let seed = 1; seed <= 10; seed++) {
      await new Promise<void>((r) => setTimeout(r, 0));
      const { sim, model } = barePeople(seed);
      const agg = knownAgg({
        kappa: 0,
        mu: 0,
        sigma: 8,
        devShare: 0,
        priests: 0,
        idols: 0,
        knowledge: ['STONE_TOOLS', 'CARVING'],
      });
      agg.bands.f[6] = 10;
      agg.bands.m[6] = 10;
      agg.pop = 20;
      model.aggregates = [agg];
      const state = sim.state;
      for (let y = 0; y < 100; y++) {
        stepEraYear(model, state, y);
        state.tick += TICKS_PER_YEAR;
      }
      if (agg.idols > 0) {
        hits += 1;
        expect(agg.devShare).toBeGreaterThanOrEqual(0.05);
        expect(agg.priests).toBeGreaterThanOrEqual(1);
      }
    }
    expect(hits).toBeGreaterThanOrEqual(7);
    // Without CARVING no idol ever appears: an idol event requires CARVING to be known first.
    for (let seed = 1; seed <= 10; seed++) {
      await new Promise<void>((r) => setTimeout(r, 0));
      const { sim, model } = barePeople(seed);
      const agg = knownAgg({
        kappa: 0,
        mu: 0,
        sigma: 8,
        devShare: 0,
        priests: 0,
        idols: 0,
        knowledge: ['STONE_TOOLS'],
      });
      agg.bands.f[6] = 10;
      agg.bands.m[6] = 10;
      agg.pop = 20;
      model.aggregates = [agg];
      const state = sim.state;
      for (let y = 0; y < 100; y++) {
        stepEraYear(model, state, y);
        state.tick += TICKS_PER_YEAR;
      }
      let hasCarving = false;
      for (const ev of state.eraEvents) {
        if (ev.type === 'technology' && ev.discovery === 'CARVING') hasCarving = true;
        if (ev.type === 'idol') expect(hasCarving).toBe(true);
      }
    }
  });
});
