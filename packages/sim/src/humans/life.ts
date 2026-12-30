import { Rng, TICKS_PER_DAY, TICKS_PER_YEAR, WATER_DEATHS } from '@qh/contracts';
import { inheritDevotions } from '../religion/devotion.js';
import { passRelicsAtDeath } from '../items/relics.js';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import type { Human } from './model.js';
import { clamp01, clamp100, freshBelief, freshSkills, freshTraits, round3, stageFor, ageOf, round3 as r3 } from './model.js';
import { buildHuman } from './utility.js';
import { getRegard, ensureTie, respectOf, regardBetween, bumpRelationshipText, setBond } from '../social/relationships.js';
import { humanById, invalidateLivingCount } from '../core/humansIndex.js';
import { spoilDaily } from './items.js';
import { coinBondWord } from '../lexicon/coin.js';
import { learnLexiconAtTwelve, proceduralNameFor } from '../lexicon/names.js';
import { inheritFamilyStories, registerBirthBonds } from '../family/family.js';
import { wholeHuman } from '../core/shapes.js';

/** P3.6: names come from the people's own phonology (replaces the P2.6 stub). */
export function proceduralName(state: WorldState, surnameOf: Human | null): string {
  return proceduralNameFor(state, surnameOf);
}

export function isBetweenAges(h: Human, tick: number, min: number, max: number): boolean {
  const a = ageOf(h, tick);
  return a >= min && a <= max;
}

export function kinOf(state: WorldState, a: Human, b: Human): 'parent' | 'child' | 'sibling' | 'partner' | 'grandparent' | 'none' {
  if (a.partnerId === b.id) return 'partner';
  if (a.parents.includes(b.id)) return 'parent';
  if (b.parents.includes(a.id)) return 'child';
  const shared = a.parents.filter((p) => p !== null && b.parents.includes(p));
  if (shared.length > 0) return 'sibling';
  return 'none';
}

export function kinshipAllowed(state: WorldState, a: Human, b: Human): boolean {
  const kin = kinOf(state, a, b);
  if (kin === 'parent' || kin === 'child') return false;
  if (kin === 'sibling') {
    if (state.config.kinship !== 'founders_exception') return false;
    // Siblings only when no eligible non-sibling adult of the opposite sex exists.
    const eligible = state.humans.filter(
      (o) =>
        o.alive &&
        o.id !== a.id &&
        o.sex !== a.sex &&
        stageFor(ageOf(o, state.tick)) === 'adult' &&
        o.partnerId === null &&
        kinOf(state, a, o) !== 'sibling' &&
        kinOf(state, a, o) !== 'parent' &&
        kinOf(state, a, o) !== 'child',
    );
    return eligible.length === 0;
  }
  return true;
}

export function bondPair(state: WorldState, a: Human, b: Human): void {
  a.partnerId = b.id;
  b.partnerId = a.id;
  const tie = ensureTie(state, a.id, b.id);
  setBond(state, tie, 'partner');
  bumpRelationshipText(state, a.id);
  bumpRelationshipText(state, b.id);
  emit(state, 'human.bonded', { a: a.id, b: b.id });
  coinBondWord(state, a, b);
  // Household: the pair forms one, taking either's previous household or a new one.
  let household = state.households.find((hh) => hh.id === a.householdId) ?? state.households.find((hh) => hh.id === b.householdId);
  if (!household) {
    household = { id: state.households.length + 1, peopleId: a.peopleId, memberIds: [], homeStructureId: null, createdTick: state.tick };
    state.households.push(household);
  }
  // C-DAYS §8: one household, one home.
  [b.homeX, b.homeY] = [a.homeX, a.homeY];
  for (const p of [a, b]) {
    if (p.householdId !== household.id) {
      const old = state.households.find((hh) => hh.id === p.householdId);
      if (old) old.memberIds = old.memberIds.filter((id) => id !== p.id);
      p.householdId = household.id;
      if (!household.memberIds.includes(p.id)) household.memberIds.push(p.id);
    }
  }
}

export function conceive(state: WorldState, mother: Human, father: Human): void {
  mother.conceivedTick = state.tick;
  mother.pregnantUntilTick = state.tick + 90 * TICKS_PER_DAY;
  father.postpartumUntilTick = null;
}

export function giveBirth(state: WorldState, mother: Human): void {
  const twinRng: Rng = new Rng([...state.rng.life!] as [number, number, number, number]);
  const isTwins = twinRng.next() < 0.01;
  state.rng.life = twinRng.s;
  const father = state.humans.find((h) => h.id === mother.partnerId) ?? null;
  const count = isTwins ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const rng: Rng = new Rng([...state.rng.life!] as [number, number, number, number]);
    const sex = rng.next() < 0.5 ? 'F' : 'M';
    const traits = freshTraits();
    for (const key of Object.keys(traits) as Array<keyof typeof traits>) {
      const mv = mother.traits[key];
      const fv = father ? father.traits[key] : mv;
      const mean = (mv + fv) / 2;
      traits[key] = round3(clamp01(mean + rng.normal(0, 0.12)));
    }
    const appearance = { ...mother.appearance };
    if (!father || rng.next() < 0.5) appearance.skin = mother.appearance.skin;
    else appearance.skin = father.appearance.skin;
    if (rng.next() < 0.1) appearance.skin = Math.floor(rng.next() * 6);
    appearance.clothingHue = Math.floor(rng.next() * 360);
    state.rng.life = rng.s;
    const id = ++state.counters.human!;
    const child = wholeHuman({
      ...buildHuman(state, { name: proceduralName(state, mother), sex, x: mother.x, y: mother.y, ageYears: 16 }),
      id,
      birthTick: state.tick,
      generation: Math.max(mother.generation, father?.generation ?? 0) + 1,
      parents: [mother.id, father?.id ?? null],
      appearance,
      traits,
      inventory: [],
      itemSources: {},
      ruleKeeps: [],
      knowledge: [],
      skills: freshSkills(),
      belief: freshBelief(),
      carerId: mother.id,
      householdId: mother.householdId,
      peopleId: mother.peopleId,
      homeX: mother.homeX,
      homeY: mother.homeY,
      ...(mother.refugeId
        ? { refugeId: mother.refugeId, x: mother.x, y: mother.y }
        : {}),
      ...(mother.houseGuestId ? { houseGuestId: mother.houseGuestId } : {}),
    });
    // buildHuman created its own id; put the human back with the intended id.
    state.humans.push(child);
    mother.children.push(child.id);
    bumpRelationshipText(state, mother.id);
    if (father) { father.children.push(child.id); bumpRelationshipText(state, father.id); }
    const household = state.households.find((hh) => hh.id === mother.householdId);
    if (household && !household.memberIds.includes(child.id)) household.memberIds.push(child.id);
    registerBirthBonds(state, child, mother, father);
    emit(state, 'human.born', { humanId: child.id, motherId: mother.id, fatherId: father?.id ?? null });
  }
  mother.conceivedTick = null;
  mother.pregnantUntilTick = null;
  mother.postpartumUntilTick = state.tick + 120 * TICKS_PER_DAY;
}

export function annualHazard(ageYears: number): number {
  return 0.0005 * Math.exp(0.08 * ageYears) + (ageYears < 1 ? 0.04 : 0) + (ageYears < 5 ? 0.01 : 0);
}

export interface LifeOptions {
  /** test hook: force a conception roll */
  conceptionChance?: number;
}

/** Runs once per day for every living human. */
export function lifeDaily(state: WorldState, tweaks: LifeOptions = {}): void {
  const rng = new Rng([...state.rng.life!] as [number, number, number, number]);
  const take = () => rng.next();
  const haven = state.config.kind === 'haven';
  const granaries = state.structures.filter((st) => st.kind === 'granary' && st.builtTick !== null);
  // Bond candidates need a tie with familiarity >= 50; index those ties once
  // instead of scanning all O(n²) pairs every day.
  let bondCandidates: Map<number, Array<{ o: Human; tie: WorldState['ties'][number] }>> | null = null;
  for (const h of [...state.humans]) {
    if (!h.alive) continue;
    // C-HAVEN: aging is off — keep every age constant by moving the birth tick with the calendar.
    if (haven) h.birthTick += TICKS_PER_DAY;
    const age = ageOf(h, state.tick);
    const stage = stageFor(age);
    // mortal hazard (off in a haven: they live on)
    if (!haven) {
      const p = annualHazard(age) / 120;
      if (take() < p) {
        kill(state, h, age >= 50 ? 'old_age' : 'illness');
        continue;
      }
    }
    // C-STRUCTURES: food kept at a built granary spoils at half rate.
    let nearGranary = false;
    for (const st of granaries) {
      if (Math.max(Math.abs(st.x - h.x), Math.abs(st.y - h.y)) <= 3) { nearGranary = true; break; }
    }
    spoilDaily(state, h, nearGranary);
    // conception (C-HAVEN: births are off)
    if (
      !haven &&
      h.sex === 'F' &&
      h.partnerId !== null &&
      age >= 16 &&
      age < 46 &&
      h.pregnantUntilTick === null &&
      (h.postpartumUntilTick === null || state.tick >= h.postpartumUntilTick) &&
      h.needs.health > 50 &&
      h.needs.satiety > 40
    ) {
      const father = humanById(state, h.partnerId);
      const fatherAge = father ? ageOf(father, state.tick) : -1;
      const sameHousehold = h.householdId !== null && father?.householdId === h.householdId;
      const eligible = father?.alive && father.partnerId === h.id && father.sex === 'M' && fatherAge >= 16 && fatherAge < 66;
      if (eligible && sameHousehold && father.needs.health > 50 && father.needs.satiety > 40) {
        const pc = tweaks.conceptionChance ?? 0.006;
        if (take() < pc) conceive(state, h, father);
      }
    }
    // birth (C-HAVEN: births are off)
    if (!haven && h.sex === 'F' && h.pregnantUntilTick !== null && state.tick >= h.pregnantUntilTick) {
      giveBirth(state, h);
    }
    // Eco bond rule (only pairs with an existing tie of familiarity >= 50).
    if (stage === 'adult' && h.partnerId === null && h.bondsTestedDay !== null) {
      if (!bondCandidates) {
        bondCandidates = new Map();
        for (const t of state.ties) {
          if (t.familiarity < 50) continue;
          const lo = humanById(state, t.a);
          const hi = humanById(state, t.b);
          if (!lo || !hi || !lo.alive || !hi.alive) continue;
          const arr = bondCandidates.get(lo.id) ?? [];
          arr.push({ o: hi, tie: t });
          bondCandidates.set(lo.id, arr);
        }
        for (const arr of bondCandidates.values()) arr.sort((a, b) => a.o.id - b.o.id);
      }
      const candidates = bondCandidates.get(h.id);
      if (candidates) {
        for (const { o, tie } of candidates) {
          if (!o.alive) continue;
          if (stageFor(ageOf(o, state.tick)) !== 'adult' || o.partnerId !== null) continue;
          if (o.sex === h.sex) continue;
          if (!kinshipAllowed(state, h, o)) continue;
          const regard = regardBetween(state, h.id, o.id);
          const regardBack = regardBetween(state, o.id, h.id);
          if (regard && regardBack && regard.affinity >= 60 && tie.familiarity >= 50 && regardBack.affinity >= 60) {
            if (take() < 0.05) {
              bondPair(state, h, o);
              break; // Once bonded this person is no longer eligible for a second partner.
            }
          }
        }
      }
    }
    if (age >= 12 && !h.lexiconLearned) learnLexiconAtTwelve(state, h);
    // C-RELIGION: a child inherits half their parents' mean devotion at age 12.
    if (age >= 12 && !h.devotionInherited) {
      inheritDevotions(state, h);
      h.devotionInherited = true;
    }
    h.bondsTestedDay = state.tick;
    h.mood = round3(clamp100(0.15 * h.needs.satiety + 0.15 * h.needs.hydration + 0.1 * h.needs.energy + 0.1 * h.needs.warmth + 0.2 * h.needs.health + 0.15 * h.needs.social + 0.15 * h.needs.safety + h.emotionBias));
  }
  state.rng.life = rng.s;
}

export function kill(state: WorldState, h: Human, cause: import('@qh/contracts').DeathCause): void {
  if (!h.alive) return;
  if (state.flood && state.tick >= state.flood.riseTick && WATER_DEATHS.includes(cause)) {
    state.flood.lost += 1;
  }
  if (cause === 'violence' && h.belief.messenger.status === 'follower') {
    (state.exodusHarm ??= []).push({ kind: 'mob_death', humanId: h.id, tick: state.tick });
  }
  passRelicsAtDeath(state, h);
  h.alive = false;
  invalidateLivingCount(state);
  bumpRelationshipText(state);
  h.deathTick = state.tick;
  h.deathCause = cause;
  h.action = null;
  emit(state, 'human.died', { humanId: h.id, cause });
  // C-FAMILY: stories and memories pass to the living before grief sets in.
  inheritFamilyStories(state, h);
  // P6.1: living kin carry the loss (C-MURMUR perception strain).
  for (const o of state.humans) {
    if (o.alive && o.id !== h.id && kinOf(state, o, h) !== 'none') o.kinDeathTick = state.tick;
  }
}

/** Care obligations: children under 6 follow their carer; infants need CARE. */
export function careTick(state: WorldState, h: Human): void {
  if (!h.alive) return;
  const age = ageOf(h, state.tick);
  if (age >= 6) return;
  // Any living adult of the household (or the nearest adult) cares for a small child.
  const household = state.households.find((hh) => hh.id === h.householdId);
  const inHouse = (o: Human) => o.alive && o.id !== h.id && (household?.memberIds.includes(o.id) ?? false);
  const isCarer = (o: Human) => inHouse(o) && stageFor(ageOf(o, state.tick)) !== 'infant' && stageFor(ageOf(o, state.tick)) !== 'child';
  const carer =
    state.humans.find((o) => o.id === h.carerId && isCarer(o)) ??
    state.humans.find((o) => isCarer(o)) ??
    state.humans.find((o) => o.alive && o.id !== h.id && stageFor(ageOf(o, state.tick)) === 'adult' && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 12);
  if (!carer) return;
  h.carerId = carer.id;
  const dist = Math.max(Math.abs(h.x - carer.x), Math.abs(h.y - carer.y));
  if (age < 3) {
    // Infants cannot walk: they are carried.
    if (dist > 1) {
      h.x = carer.x;
      h.y = carer.y;
    }
    return;
  }
  // Children walk themselves: only nudge them home when they are idle and far.
  if (dist > 8 && h.action === null && state.tick % 36 === 0 && !isWaterTileFor(state, h.x, h.y)) {
    h.x = carer.x;
    h.y = carer.y;
    h.path = null;
    h.pathIndex = 0;
  }
}

function isWaterTileFor(state: WorldState, x: number, y: number): boolean {
  const size = state.map!.size;
  if (x < 0 || y < 0 || x >= size || y >= size) return true;
  const b = state.map!.biome[y * size + x]!;
  return b === 0 || b === 1 || b === 11 || b === 13;
}

export { getRegard, respectOf, r3, TICKS_PER_YEAR };
