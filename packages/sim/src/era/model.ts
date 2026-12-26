import {
  DAYS_PER_YEAR,
  DISCOVERIES,
  Rng,
  TICKS_PER_YEAR,
  type Discovery,
  type Regime,
  type RngState,
} from '@qh/contracts';
import { AGE_LENGTH_TICKS, ageActive, endAge } from '../ages/ages.js';
import type { PeopleState, SettlementState, WorldState } from '../core/state.js';
import { UNNAMED_SETTLEMENT } from '../groups/peoples.js';
import { findSplitSite } from '../groups/siteSearch.js';
import { maxPeoples } from '../groups/tension.js';
import { annualHazard } from '../humans/life.js';
import { copyWithDrift } from '../lexicon/drift.js';
import { forkPeopleLexicon } from '../lexicon/fork.js';
import { ensurePhonology, makeName } from '../lexicon/phonology.js';
import { DISCOVERY_DEFS, meetsPrerequisites } from '../tech/discoveries.js';
import { weatherDay } from '../weather/table.js';
import { recordEraEvent } from './events.js';

/** C-ERA constants. */
export const ERA_AGE_BANDS = 20; // 0-4, 5-9, ..., 90-94, 95+
export const ERA_FERTILE_BANDS = [3, 4, 5, 6, 7, 8] as const; // ages 15-44
export const ERA_FOOD_TECH: readonly Discovery[] = ['FARMING', 'DOMESTICATION', 'FISHING', 'POTTERY', 'COOKING'];
export const ERA_FOOD_WEIGHT: Record<Regime, number> = { normal: 0.3, wet: 0.3, dry: 0, drought: -0.5 };
export const ERA_K_ISLAND_DIVISOR = 11.5;
export const ERA_TECH_CHANCE = 0.15;
export const ERA_SPLIT_CHANCE = 0.2;
export const ERA_SPLIT_SHARE = 0.3;
export const ERA_IDOL_CHANCE = 0.2;
export const ERA_CULT_CHANCE = 0.1;
export const ERA_SETTLEMENT_CHANCE = 0.3;
export const ERA_EPIDEMIC_CHANCE = 0.01;
export const ERA_PROPHET_CHANCE = 0.3;
export const ERA_DECADE_YEARS = 10;
export const ERA_DRIFT_YEARS = 25;
export const ERA_MERGE_BELOW = 4;
export const ERA_REMATERIALIZE_MAX = 300;
/** C-ERA-R4 §1: what a winter teaches, and the chance per year until it is known. */
export const ERA_WINTER_CRAFTS: ReadonlyArray<[Discovery, number]> = [['SHELTER', 1], ['FIRE', 0.5]];
export const ERA_FAMINE_FOODSEC = 0.3;
export const ERA_PRIEST_SHARE = 0.05;
export const ERA_IDOL_DEVSHARE = 0.05;
export const ERA_TEMPLE_DEVSHARE = 0.3;
export const ERA_TEMPLE_POP = 30;

export interface EraBandCounts {
  f: number[];
  m: number[];
}

export interface EraBandAwareness {
  l1: number;
  l2: number;
  l3: number;
}

/** One people as the era model sees it (C-ERA "individuals → aggregates"). */
export interface EraAggregate {
  peopleId: number;
  name: string;
  bands: EraBandCounts;
  awareness: EraBandAwareness[];
  /** share of members who know the Creator, 0..1 */
  kappa: number;
  /** faith mean among knowers only, 0..90 */
  mu: number;
  /** faith spread among knowers, 5..40 */
  sigma: number;
  devShare: number;
  priests: number;
  /** idol deities of this people */
  idols: number;
  hasTemple: boolean;
  hasInscription: boolean;
  knowledge: Discovery[];
  /** ext: r2 C-RELICS: relic counts per linked story */
  relics?: Array<{ storyId: number | null; count: number }>;
  foodSec: number;
  settlements: number;
  tension: number;
  murmurPressure: number;
  lineages: string[];
  /** the active age's follower fraction (only the messenger's people) */
  phi: number;
  pop: number;
  /** coordinates used for nearest-people merging */
  cx: number;
  cy: number;
  represented?: boolean;
  /** runtime famine streak (not persisted meaningfully) */
  famineStreak?: number;
  famineFired?: boolean;
}

export interface EraMessenger {
  humanId: number;
  name: string;
  peopleId: number;
  ageYears: number;
  alive: boolean;
}

export interface EraModelState {
  /** Living people at the end of the skip. Aggregates retain the uncapped projection. */
  livingPopulation?: number;
  fromYear: number;
  toYear: number;
  /** weather table day index the first era year starts on */
  startDay: number;
  /** tick the era started at */
  startTick: number;
  kIsland: number;
  landTiles: number;
  murmurAwake: boolean;
  messenger: EraMessenger | null;
  aggregates: EraAggregate[];
  /** names of every people that existed during the era, by id (for event text) */
  names: Record<number, string>;
  /** the peoples present at conversion (the chronicle's per-people scopes) */
  startPeoples: Array<{ peopleId: number; name: string }>;
  /** state.eraEvents.length at conversion (index of the era's first event) */
  eventStart: number;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function eraRng(state: WorldState): Rng {
  const s = state.rng.era ?? Rng.fromSeed(state.worldSeed, 'era').s;
  return new Rng([...s] as RngState);
}

/** Knuth Poisson for small λ, normal approximation above 30. */
export function poisson(lambda: number, rng: Rng): number {
  if (!(lambda > 0)) return 0;
  if (lambda >= 30) return Math.max(0, Math.round(rng.normal(lambda, Math.sqrt(lambda))));
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rng.next();
  } while (p > L);
  return k - 1;
}

/** Bernoulli-sum binomial (exact) up to n = 64; normal approximation above. */
export function binomial(n: number, p: number, rng: Rng): number {
  if (n <= 0 || !(p > 0)) return 0;
  if (p >= 1) return n;
  if (n <= 64) {
    let k = 0;
    for (let i = 0; i < n; i++) if (rng.next() < p) k += 1;
    return k;
  }
  return clamp(Math.round(rng.normal(n * p, Math.sqrt(n * p * (1 - p)))), 0, n);
}

export function bandOf(ageYears: number): number {
  return clamp(Math.floor(ageYears / 5), 0, ERA_AGE_BANDS - 1);
}

/** Mid-point of a 5-year band; the top band is open (95+). */
export function midAgeOf(band: number): number {
  return band >= ERA_AGE_BANDS - 1 ? 97.5 : band * 5 + 2.5;
}

export function popOf(agg: EraAggregate): number {
  let n = 0;
  for (let b = 0; b < ERA_AGE_BANDS; b++) n += agg.bands.f[b]! + agg.bands.m[b]!;
  return n;
}

export function fertileFemales(agg: EraAggregate): number {
  let n = 0;
  for (const b of ERA_FERTILE_BANDS) n += agg.bands.f[b]!;
  return n;
}

export function techFoodCount(known: readonly Discovery[]): number {
  let n = 0;
  for (const d of ERA_FOOD_TECH) if (known.includes(d)) n += 1;
  return n;
}

export function totalPopulation(model: EraModelState): number {
  return model.livingPopulation ?? projectedPopulation(model);
}

function projectedPopulation(model: EraModelState): number {
  let n = 0;
  for (const a of model.aggregates) n += a.pop;
  return n;
}

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);
const BIOME_NAMES = ['ocean', 'shallows', 'beach', 'grass', 'forest', 'dense_forest', 'scrub', 'desert',
  'hills', 'mountain', 'peak', 'river', 'ford', 'lake', 'marsh'];

export function landTilesOf(state: WorldState): number {
  const map = state.map;
  if (!map) return 0;
  let land = 0;
  for (const b of map.biome) if (!WATER.has(BIOME_NAMES[b] ?? 'ocean')) land += 1;
  return land;
}

export function kIslandOf(state: WorldState): number {
  return Math.max(1, Math.round(landTilesOf(state) / ERA_K_ISLAND_DIVISOR));
}

/** C-ERA crowd: max(per-people crowd, island crowd (totalPop/K − 0.8)/0.2). */
export function eraCrowd(agg: EraAggregate, totalPop: number, kIsland: number): number {
  const perPeople = Math.max(0, agg.pop / (60 * Math.max(1, agg.settlements)) - 1);
  const island = Math.max(0, totalPop / kIsland - 0.8) / 0.2;
  return Math.max(perPeople, island);
}

/** C-ERA foodSecrety: 0.5 + 0.1·techFood + 0.3·wf − 0.4·crowd, clamped [0,1]. */
export function eraFoodSec(agg: EraAggregate, wf: number, totalPop: number, kIsland: number): number {
  return clamp(0.5 + 0.1 * techFoodCount(agg.knowledge) + 0.3 * wf - 0.4 * eraCrowd(agg, totalPop, kIsland), 0, 1);
}

export interface EraSeasonExpectation {
  /** expected births this season (Poisson λ) */
  births: number;
  /** expected deaths this season (sum of band expectations) */
  deaths: number;
  /** expected population after the season */
  popAfter: number;
}

/**
 * Deterministic expectation of one season: births λ and the per-band death
 * probabilities. Also used verbatim by the stochastic step, so the tests can
 * pin the equations to 1e-9.
 */
export function eraSeasonExpectation(
  agg: EraAggregate,
  foodSec: number,
  totalPop: number,
  kIsland: number,
  epidemic: boolean,
): EraSeasonExpectation {
  const birthCap = Math.max(0, 1 - totalPop / kIsland);
  const births = fertileFemales(agg) * ((0.45 / 4) * foodSec) * birthCap;
  let deaths = 0;
  for (let b = 0; b < ERA_AGE_BANDS; b++) {
    const n = agg.bands.f[b]! + agg.bands.m[b]!;
    if (n <= 0) continue;
    deaths += n * eraDeathChance(b, foodSec, epidemic);
  }
  return { births, deaths, popAfter: agg.pop + births - deaths };
}

/** 1 − (1 − h)^... per season: hAnnual(mid)/4 × (1 + 2(1 − foodSec)), ×3 in an epidemic. */
export function eraDeathChance(band: number, foodSec: number, epidemic: boolean): number {
  const h = annualHazard(midAgeOf(band)) / 4;
  return clamp(h * (1 + 2 * (1 - foodSec)) * (epidemic ? 3 : 1), 0, 1);
}

function scaleBandAwareness(a: EraBandAwareness, newPop: number): void {
  const total = a.l1 + a.l2 + a.l3;
  const cap = Math.max(0, newPop);
  if (total <= cap) return;
  const f = cap / total;
  a.l3 = Math.floor(a.l3 * f);
  a.l2 = Math.floor(a.l2 * f);
  a.l1 = Math.max(0, Math.min(a.l1, cap - a.l2 - a.l3));
}

function shiftBands(agg: EraAggregate): void {
  for (const sex of ['f', 'm'] as const) {
    const arr = agg.bands[sex];
    for (let b = ERA_AGE_BANDS - 1; b > 0; b--) arr[b] = arr[b - 1]!;
    arr[0] = 0;
  }
  for (let b = ERA_AGE_BANDS - 1; b > 0; b--) {
    const top = agg.awareness[b]!;
    const prev = agg.awareness[b - 1]!;
    top.l1 += prev.l1;
    top.l2 += prev.l2;
    top.l3 += prev.l3;
    agg.awareness[b] = top;
    agg.awareness[b - 1] = { l1: 0, l2: 0, l3: 0 };
  }
  // band-0 awareness never exists (awareness counts age 5+)
  agg.awareness[0] = { l1: 0, l2: 0, l3: 0 };
}

function meanSeasonWeight(state: WorldState, day0: number): number {
  let sum = 0;
  for (let d = 0; d < 30; d++) {
    sum += ERA_FOOD_WEIGHT[weatherDay(state, day0 + d).regime];
  }
  return sum / 30;
}

/**
 * C-ERA event list: every drought spell in the weather table becomes one
 * event (consecutive DROUGHT regime days). Returns the drought day count for
 * the prophet roll.
 */
export function recordDroughts(state: WorldState, startDay: number, year: number): number {
  let days = 0;
  let runStart = -1;
  let run = 0;
  for (let i = 0; i < DAYS_PER_YEAR; i++) {
    const day = startDay + i;
    const drought = weatherDay(state, day).regime === 'drought';
    if (drought) {
      days += 1;
      if (run === 0) runStart = day;
      run += 1;
    } else if (run > 0) {
      recordEraEvent(state, { type: 'drought', year, dayIndex: runStart, days: run });
      run = 0;
    }
  }
  if (run > 0) recordEraEvent(state, { type: 'drought', year, dayIndex: runStart, days: run });
  return days;
}

const DISCOVERY_ORDER = new Map<Discovery, number>(DISCOVERIES.map((d, i) => [d, i]));

export function sortKnowledge(list: Iterable<Discovery>): Discovery[] {
  return [...new Set(list)].sort((a, b) => (DISCOVERY_ORDER.get(a) ?? 0) - (DISCOVERY_ORDER.get(b) ?? 0));
}

/** 30% of every band leaves with a forked lexicon: the C-ERA split. */
function doSplit(
  state: WorldState,
  agg: EraAggregate,
  site: { x: number; y: number },
  year: number,
  out: EraAggregate[],
  names: Record<number, string>,
): boolean {
  const leave: EraBandCounts = { f: [], m: [] };
  for (let b = 0; b < ERA_AGE_BANDS; b++) {
    leave.f.push(Math.round(agg.bands.f[b]! * ERA_SPLIT_SHARE));
    leave.m.push(Math.round(agg.bands.m[b]! * ERA_SPLIT_SHARE));
  }
  const newPop = leave.f.reduce((s, n) => s + n, 0) + leave.m.reduce((s, n) => s + n, 0);
  if (newPop <= 0) return false;
  const parentPopBefore = agg.pop;
  const newId = ++state.counters.people!;
  const { phonology, lexicon } = forkPeopleLexicon(state, agg.peopleId, newId);
  const parentPeople = state.people.find((p) => p.id === agg.peopleId);
  const people: PeopleState = {
    id: newId,
    // Nobody can ask them in an age, so they take a word of their own language.
    name: makeName(phonology, Rng.fromSeed(state.worldSeed >>> 0, `era-people|${newId}`)),
    gloss: 'the ones who left',
    hue: ((parentPeople?.hue ?? 24) + 137) % 360,
    foundedTick: state.tick + TICKS_PER_YEAR,
    parentId: agg.peopleId,
    consonants: phonology.consonants,
    vowels: phonology.vowels,
    soundRules: phonology.soundRules,
    lexicon,
  };
  state.people.push(people);
  names[newId] = people.name;
  const settlement: SettlementState = {
    id: ++state.counters.settlement!,
    peopleId: newId,
    name: people.name,
    x: site.x,
    y: site.y,
    foundedTick: state.tick + TICKS_PER_YEAR,
    lastDwellingTick: state.tick + TICKS_PER_YEAR,
  };
  state.settlements.push(settlement);
  const awareness: EraBandAwareness[] = [];
  for (let b = 0; b < ERA_AGE_BANDS; b++) {
    const bandPopBefore = agg.bands.f[b]! + agg.bands.m[b]!;
    const newBandPop = leave.f[b]! + leave.m[b]!;
    const src = agg.awareness[b]!;
    const child: EraBandAwareness = {
      l1: bandPopBefore > 0 ? Math.round((src.l1 * newBandPop) / bandPopBefore) : 0,
      l2: bandPopBefore > 0 ? Math.round((src.l2 * newBandPop) / bandPopBefore) : 0,
      l3: bandPopBefore > 0 ? Math.round((src.l3 * newBandPop) / bandPopBefore) : 0,
    };
    scaleBandAwareness(child, newBandPop);
    awareness.push(child);
    agg.bands.f[b]! -= leave.f[b]!;
    agg.bands.m[b]! -= leave.m[b]!;
    agg.awareness[b] = {
      l1: src.l1 - child.l1,
      l2: src.l2 - child.l2,
      l3: src.l3 - child.l3,
    };
    scaleBandAwareness(agg.awareness[b]!, bandPopBefore - newBandPop);
  }
  agg.pop = popOf(agg);
  const childAgg: EraAggregate = {
    peopleId: newId,
    name: people.name,
    bands: leave,
    awareness,
    kappa: agg.kappa,
    mu: agg.mu,
    sigma: agg.sigma,
    devShare: agg.devShare,
    priests: agg.idols > 0 ? Math.max(1, Math.round(ERA_PRIEST_SHARE * agg.devShare * newPop)) : 0,
    idols: agg.idols > 0 ? 1 : 0,
    hasTemple: false,
    hasInscription: agg.hasInscription,
    knowledge: [...agg.knowledge],
    foodSec: agg.foodSec,
    settlements: 1,
    tension: agg.tension,
    murmurPressure: agg.murmurPressure,
    lineages: [...agg.lineages],
    phi: 0,
    pop: newPop,
    cx: site.x,
    cy: site.y,
  };
  out.push(childAgg);
  recordEraEvent(state, { type: 'split', year, peopleId: newId, parentId: agg.peopleId, count: newPop });
  void parentPopBefore;
  return true;
}

function cleanAwareness(agg: EraAggregate): void {
  for (let b = 0; b < ERA_AGE_BANDS; b++) {
    scaleBandAwareness(agg.awareness[b]!, agg.bands.f[b]! + agg.bands.m[b]!);
  }
}

function mergeInto(target: EraAggregate, src: EraAggregate): void {
  const popA = target.pop;
  const popB = src.pop;
  const total = popA + popB;
  const knowA = popA * target.kappa;
  const knowB = popB * src.kappa;
  const knowTotal = knowA + knowB;
  const muNew = knowTotal > 0 ? (target.mu * knowA + src.mu * knowB) / knowTotal : 0;
  const variance =
    knowTotal > 0
      ? (knowA * (target.sigma * target.sigma + (target.mu - muNew) ** 2) +
          knowB * (src.sigma * src.sigma + (src.mu - muNew) ** 2)) /
        knowTotal
      : 8 * 8;
  for (let b = 0; b < ERA_AGE_BANDS; b++) {
    target.bands.f[b]! += src.bands.f[b]!;
    target.bands.m[b]! += src.bands.m[b]!;
    target.awareness[b]!.l1 += src.awareness[b]!.l1;
    target.awareness[b]!.l2 += src.awareness[b]!.l2;
    target.awareness[b]!.l3 += src.awareness[b]!.l3;
  }
  target.pop = popOf(target);
  cleanAwareness(target);
  target.kappa = total > 0 ? clamp((target.kappa * popA + src.kappa * popB) / total, 0, 1) : 0;
  target.mu = clamp(muNew, 0, 90);
  target.sigma = clamp(Math.sqrt(Math.max(0, variance)), 5, 40);
  target.devShare = total > 0 ? clamp((target.devShare * popA + src.devShare * popB) / total, 0, 1) : 0;
  target.knowledge = sortKnowledge([...target.knowledge, ...src.knowledge]);
  target.idols += src.idols;
  target.hasTemple = target.hasTemple || src.hasTemple;
  target.hasInscription = target.hasInscription || src.hasInscription;
  target.settlements += src.settlements;
  target.priests = target.idols > 0 ? Math.max(1, Math.round(ERA_PRIEST_SHARE * target.devShare * target.pop)) : 0;
  target.phi = Math.max(target.phi, src.phi);
  target.tension = total > 0 ? (target.tension * popA + src.tension * popB) / total : 0;
  target.lineages = [...new Set([...target.lineages, ...src.lineages])].slice(0, 5);
}

/** C-ERA merging: a people below 4 members joins the nearest other people. */
function mergeSmall(model: EraModelState, state: WorldState, year: number): void {
  let changed = true;
  while (changed) {
    changed = false;
    const small = model.aggregates
      .filter((a) => a.pop < ERA_MERGE_BELOW)
      .sort((a, b) => a.peopleId - b.peopleId);
    if (small.length === 0) break;
    if (model.aggregates.length <= 1) break;
    const src = small[0]!;
    if (src.pop <= 0) {
      // an empty people is simply gone
      model.aggregates = model.aggregates.filter((a) => a.peopleId !== src.peopleId);
      state.people = state.people.filter((p) => p.id !== src.peopleId);
      state.settlements = state.settlements.filter((s) => s.peopleId !== src.peopleId);
      delete state.tension[src.peopleId];
      recordEraEvent(state, { type: 'extinct', year, peopleId: src.peopleId });
      changed = true;
      continue;
    }
    let best: EraAggregate | null = null;
    let bestD = Infinity;
    for (const o of model.aggregates) {
      if (o.peopleId === src.peopleId) continue;
      const d = Math.hypot(src.cx - o.cx, src.cy - o.cy);
      if (d < bestD || (d === bestD && best && o.peopleId < best.peopleId)) {
        best = o;
        bestD = d;
      }
    }
    if (!best) break;
    mergeInto(best, src);
    model.aggregates = model.aggregates.filter((a) => a.peopleId !== src.peopleId);
    state.people = state.people.filter((p) => p.id !== src.peopleId);
    for (const st of state.settlements) if (st.peopleId === src.peopleId) st.peopleId = best.peopleId;
    delete state.tension[src.peopleId];
    if (model.messenger && model.messenger.peopleId === src.peopleId) model.messenger.peopleId = best.peopleId;
    recordEraEvent(state, { type: 'merge', year, peopleId: src.peopleId, intoId: best.peopleId, count: src.pop });
    changed = true;
  }
}

export function emptyBandCounts(): EraBandCounts {
  return { f: new Array<number>(ERA_AGE_BANDS).fill(0), m: new Array<number>(ERA_AGE_BANDS).fill(0) };
}

export function emptyBandAwareness(): EraBandAwareness[] {
  return Array.from({ length: ERA_AGE_BANDS }, () => ({ l1: 0, l2: 0, l3: 0 }));
}

function weightedBandPick(agg: EraAggregate, rng: Rng): number {
  let total = 0;
  for (let b = 1; b < ERA_AGE_BANDS; b++) total += agg.bands.f[b]! + agg.bands.m[b]!;
  if (total <= 0) return -1;
  let r = rng.next() * total;
  for (let b = 1; b < ERA_AGE_BANDS; b++) {
    r -= agg.bands.f[b]! + agg.bands.m[b]!;
    if (r < 0) return b;
  }
  return ERA_AGE_BANDS - 1;
}

export interface EraSeasonInfo {
  agg: EraAggregate;
  foodSec: number;
  totalPop: number;
  epidemic: boolean;
}

/**
 * C-ERA: one era year for every people. Seasons first (weather-aligned
 * demography), then the yearly faith, religion and age updates, then the
 * decade rolls, the drift pass every 25 years and the merge step.
 * `onSeason` (tests) sees each people's state at the start of every season.
 */
export function stepEraYear(
  model: EraModelState,
  state: WorldState,
  yearIndex: number,
  onSeason?: (info: EraSeasonInfo) => void,
): void {
  const rng = eraRng(state);
  const year = model.fromYear + yearIndex;
  const yearStartDay = model.startDay + yearIndex * DAYS_PER_YEAR;
  const virtualEndTick = state.tick + TICKS_PER_YEAR;

  // C-MURMUR: silence lets the Murmur wake at Year 2 Day 1 even mid-era.
  if (!model.murmurAwake && state.config.murmur.enabled && yearStartDay + DAYS_PER_YEAR - 1 >= DAYS_PER_YEAR) {
    model.murmurAwake = true;
  }

  // C-ERA event list: droughts from the table.
  const droughtDays = recordDroughts(state, yearStartDay, year);

  // Epidemics: p 0.01 per people per year, deaths ×3 for that year.
  const epidemic = new Map<number, boolean>();
  for (const agg of model.aggregates) {
    const hit = rng.next() < ERA_EPIDEMIC_CHANCE;
    epidemic.set(agg.peopleId, hit);
    if (hit) recordEraEvent(state, { type: 'epidemic', year, peopleId: agg.peopleId });
  }

  // The messenger ages; C-LIFE hazard decides whether they see the year out.
  if (model.messenger && model.messenger.alive) {
    model.messenger.ageYears += 1;
    if (rng.next() < annualHazard(model.messenger.ageYears)) {
      model.messenger.alive = false;
      const mPeople = model.aggregates.find((a) => a.peopleId === model.messenger!.peopleId);
      if (mPeople) {
        recordEraEvent(state, {
          type: 'notable_death',
          year,
          peopleId: mPeople.peopleId,
          name: model.messenger.name,
          messenger: true,
        });
      }
      if (state.messengerId === model.messenger.humanId) {
        state.age.endTick = virtualEndTick;
        state.messengerId = null;
      }
    }
  }

  // Seasons.
  for (let s = 0; s < 4; s++) {
    const day0 = yearStartDay + s * 30;
    const wf = meanSeasonWeight(state, day0);
    const totalPop = projectedPopulation(model);
    for (const agg of model.aggregates) {
      if (agg.pop <= 0) continue;
      const crowd = eraCrowd(agg, totalPop, model.kIsland);
      const foodSec = clamp(
        0.5 + 0.1 * techFoodCount(agg.knowledge) + 0.3 * wf - 0.4 * crowd,
        0,
        1,
      );
      agg.foodSec = foodSec;
      const epid = epidemic.get(agg.peopleId) === true;
      onSeason?.({ agg, foodSec, totalPop, epidemic: epid });
      const births = poisson(fertileFemales(agg) * ((0.45 / 4) * foodSec) * Math.max(0, 1 - totalPop / model.kIsland), rng);
      let femaleBirths = 0;
      if (births > 0) femaleBirths = binomial(births, 0.5, rng);
      // deaths per 5-year age band (combined sexes), then split back
      for (let b = 0; b < ERA_AGE_BANDS; b++) {
        const f = agg.bands.f[b]!;
        const m = agg.bands.m[b]!;
        const n = f + m;
        if (n <= 0) continue;
        const d = binomial(n, eraDeathChance(b, foodSec, epid), rng);
        if (d <= 0) continue;
        const mDeaths = Math.min(m, Math.round(d * (m / n)));
        const fDeaths = Math.min(f, d - mDeaths);
        const leftover = d - mDeaths - fDeaths;
        const mLeft = Math.min(m - mDeaths, leftover);
        agg.bands.m[b]! = m - mDeaths - mLeft;
        agg.bands.f[b]! = f - fDeaths - (leftover - mLeft);
        scaleBandAwareness(agg.awareness[b]!, agg.bands.f[b]! + agg.bands.m[b]!);
      }
      agg.bands.f[0]! += femaleBirths;
      agg.bands.m[0]! += births - femaleBirths;
      agg.pop = popOf(agg);
      if (foodSec < ERA_FAMINE_FOODSEC) {
        agg.famineStreak = (agg.famineStreak ?? 0) + 1;
        if (agg.famineStreak >= 2 && !agg.famineFired) {
          agg.famineFired = true;
          recordEraEvent(state, { type: 'famine', year, peopleId: agg.peopleId, season: s });
        }
      } else {
        agg.famineStreak = 0;
        agg.famineFired = false;
      }
    }
  }

  // Cohorts age one 5-year band every 5 years.
  if ((yearIndex + 1) % 5 === 0) for (const agg of model.aggregates) shiftBands(agg);

  const decade = (yearIndex + 1) % ERA_DECADE_YEARS === 0;
  const newAggregates: EraAggregate[] = [];
  const totalPopNow = projectedPopulation(model);
  for (const agg of [...model.aggregates]) {
    if (agg.pop <= 0) continue;
    const r = !state.config.memoryDecay ? 1 : agg.hasInscription ? 0.95 : 0.7;
    const decay = Math.pow(r, 1 / 25);
    // C-ERA faith among knowers (yearly).
    agg.kappa = clamp(agg.kappa * decay + 0.02 * agg.phi, 0, 1);
    agg.mu = clamp(
      agg.mu * decay - 0.3 * (model.murmurAwake ? 1 : 0) - 0.5 * agg.devShare + 10 * agg.phi,
      0,
      90,
    );
    const sigmaStar = clamp(
      8 + 20 * agg.devShare + 8 * (model.murmurAwake ? 1 : 0) + 16 * agg.phi * (1 - agg.phi),
      5,
      40,
    );
    agg.sigma = clamp(agg.sigma + 0.1 * (sigmaStar - agg.sigma), 5, 40);
    // C-ERA religion (yearly).
    agg.devShare = clamp(agg.devShare + 0.05 * agg.devShare * (1 - agg.devShare / 0.6), 0, 1);
    agg.priests = agg.idols > 0 ? Math.max(1, Math.round(ERA_PRIEST_SHARE * agg.devShare * agg.pop)) : 0;
    if (
      !agg.hasTemple &&
      agg.devShare > ERA_TEMPLE_DEVSHARE &&
      agg.knowledge.includes('MASONRY') &&
      agg.pop > ERA_TEMPLE_POP
    ) {
      agg.hasTemple = true;
      recordEraEvent(state, { type: 'temple', year, peopleId: agg.peopleId });
    }
    // C-ERA active age: the messenger's people grows ϕ, everyone else decays.
    if (model.messenger && model.messenger.alive && model.messenger.peopleId === agg.peopleId) {
      agg.phi = clamp(agg.phi + 0.03 * (1 - agg.phi) * agg.kappa, 0, 1);
    } else {
      agg.phi = clamp(0.98 * agg.phi, 0, 1);
    }
    // C-ERA-R4 §1: whoever comes through a winter has learned to build a roof, and before long to keep a fire.
    const hearth = Rng.fromSeed(state.worldSeed >>> 0, `era-hearth|${agg.peopleId}|${year}`);
    for (const [discovery, chance] of ERA_WINTER_CRAFTS) {
      if (agg.knowledge.includes(discovery) || hearth.next() >= chance) continue;
      agg.knowledge = sortKnowledge([...agg.knowledge, discovery]);
      recordEraEvent(state, { type: 'technology', year, peopleId: agg.peopleId, discovery });
    }
    // Prophets: a drought year with priests > 0, p 0.3.
    if (droughtDays > 0 && agg.priests > 0) {
      if (rng.next() < ERA_PROPHET_CHANCE) recordEraEvent(state, { type: 'prophet', year, peopleId: agg.peopleId });
    }
    if (!decade) continue;
    // C-ERA technology, per decade.
    for (const def of DISCOVERY_DEFS) {
      if (agg.knowledge.includes(def.discovery)) continue;
      if (!meetsPrerequisites(def, agg.knowledge)) continue;
      // Keep the standard roll sequence for existing worlds. Extra opportunities
      // through an alternative prerequisite must not reroll births or deaths.
      const alternative = def.requireAny && !def.prereqs.every((d) => agg.knowledge.includes(d));
      const tech = alternative ? Rng.fromSeed(state.worldSeed >>> 0, `era-tech|${agg.peopleId}|${year}|${def.discovery}`) : rng;
      if (tech.next() < ERA_TECH_CHANCE * Math.min(1, agg.pop / 20)) {
        agg.knowledge = sortKnowledge([...agg.knowledge, def.discovery]);
        recordEraEvent(state, { type: 'technology', year, peopleId: agg.peopleId, discovery: def.discovery });
      }
    }
    // C-ERA awareness, per decade.
    const pNotice = Math.min(0.5, 0.02 * agg.pop * (agg.knowledge.includes('ASTRONOMY') ? 0.05 : 0.01));
    if (rng.next() < pNotice) {
      const b = weightedBandPick(agg, rng);
      if (b >= 0) {
        agg.awareness[b]!.l1 += 1;
        recordEraEvent(state, { type: 'awareness', year, peopleId: agg.peopleId, level: 1, count: 1 });
      }
    }
    if (agg.knowledge.includes('ASTRONOMY') && agg.knowledge.includes('WRITING')) {
      for (let b = 0; b < ERA_AGE_BANDS; b++) {
        const a = agg.awareness[b]!;
        if (a.l1 > 0) {
          const up = binomial(a.l1, 0.3, rng);
          if (up > 0) {
            a.l1 -= up;
            a.l2 += up;
            recordEraEvent(state, { type: 'awareness', year, peopleId: agg.peopleId, level: 2, count: up });
          }
        }
        if (a.l2 > 0) {
          const up = binomial(a.l2, 0.1, rng);
          if (up > 0) {
            a.l2 -= up;
            a.l3 += up;
            recordEraEvent(state, { type: 'awareness', year, peopleId: agg.peopleId, level: 3, count: up });
          }
        }
      }
    }
    // C-ERA religion, per decade: first idol with CARVING, then cults.
    if (agg.knowledge.includes('CARVING') && agg.idols === 0) {
      if (rng.next() < ERA_IDOL_CHANCE) {
        agg.idols = 1;
        agg.devShare = ERA_IDOL_DEVSHARE;
        agg.priests = 1;
        recordEraEvent(state, { type: 'idol', year, peopleId: agg.peopleId });
      }
    }
    if (agg.priests > 0) {
      if (rng.next() < ERA_CULT_CHANCE) {
        agg.idols += 1;
        recordEraEvent(state, { type: 'cult', year, peopleId: agg.peopleId });
      }
    }
    // C-ERA settlements, by site search.
    if (agg.pop > 60 * agg.settlements) {
      if (rng.next() < ERA_SETTLEMENT_CHANCE) {
        const site = findSplitSite(state, agg.peopleId);
        if (site) {
          state.settlements.push({
            id: ++state.counters.settlement!,
            peopleId: agg.peopleId,
            name: UNNAMED_SETTLEMENT,
            x: site.x,
            y: site.y,
            foundedTick: virtualEndTick,
            lastDwellingTick: virtualEndTick,
          });
          agg.settlements += 1;
          agg.cx = (agg.cx * (agg.settlements - 1) + site.x) / agg.settlements;
          agg.cy = (agg.cy * (agg.settlements - 1) + site.y) / agg.settlements;
          recordEraEvent(state, { type: 'settlement', year, peopleId: agg.peopleId, x: site.x, y: site.y });
        }
      }
    }
    // C-ERA splits.
    const peoplesNow = state.people.length + newAggregates.length;
    if (agg.pop > 60 && peoplesNow < maxPeoples(state)) {
      const crowd = eraCrowd(agg, totalPopNow, model.kIsland);
      if (agg.sigma / 40 + crowd > 0.75) {
        const site = findSplitSite(state, agg.peopleId);
        if (site && rng.next() < ERA_SPLIT_CHANCE) {
          doSplit(state, agg, site, year, newAggregates, model.names);
        }
      }
    }
  }
  // Keep newly split peoples for the next year (they are already in model.aggregates for later steps).
  for (const a of newAggregates) model.aggregates.push(a);

  // C-LEXICON drift: every 25 years, one drift pass over each people's lexicon.
  if ((yearIndex + 1) % ERA_DRIFT_YEARS === 0) {
    const pass = (yearIndex + 1) / ERA_DRIFT_YEARS;
    for (const agg of model.aggregates) {
      const people = state.people.find((p) => p.id === agg.peopleId);
      if (!people) continue;
      const phon = ensurePhonology(state, people.id);
      if (Object.keys(people.lexicon).length === 0) continue;
      const lexRng = Rng.fromSeed(state.worldSeed, `era|drift|${model.fromYear}|${pass}`);
      people.lexicon = copyWithDrift(phon, people.lexicon, lexRng);
    }
  }

  // C-ERA merging after every year.
  mergeSmall(model, state, year);

  state.rng.era = rng.s;
}

/** Ends the age at the C-MESSENGER 50-year limit during an era (after the year). */
export function checkEraAgeEnd(state: WorldState): void {
  if (ageActive(state) && state.tick - state.age.startTick >= AGE_LENGTH_TICKS) {
    endAge(state, 'time');
  }
}
