import { Rng, TICKS_PER_DAY } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { PeopleState, SettlementState, WorldState } from '../core/state.js';
import { forkPeopleLexicon } from '../lexicon/fork.js';
import { copyWithDrift } from '../lexicon/drift.js';
import { ensurePhonology } from '../lexicon/phonology.js';
import { createMindRequest } from '../mind/triggers.js';

/** C-GROUPS settlements. */
export const SETTLEMENT_FOUND_DISTANCE = 12;
export const SETTLEMENT_ABANDON_DAYS = 30;
const DWELLINGS = new Set(['lean_to', 'hut']);

function peopleOfDwelling(state: WorldState, structureId: number): number | undefined {
  const s = state.structures.find((x) => x.id === structureId);
  if (!s || s.builderId === null) return undefined;
  return state.humans.find((h) => h.id === s.builderId)?.peopleId;
}

/** What a settlement is called until its people name it. */
export const UNNAMED_SETTLEMENT = 'a new settlement';

/**
 * C-GROUPS settlements, once a day: a people's first dwelling founds a
 * settlement; a dwelling more than 12 tiles from all of its people's
 * settlements founds another (with a NAME job); a settlement with no dwelling
 * for 30 days is abandoned.
 */
export function settlementsDaily(state: WorldState, _dayIndex: number): void {
  const tick = state.tick;
  for (const s of state.structures) {
    if (s.builtTick === null || !DWELLINGS.has(s.kind)) continue;
    const peopleId = peopleOfDwelling(state, s.id);
    if (peopleId === undefined) continue;
    const own = state.settlements.filter((st) => st.peopleId === peopleId);
    const near = own.find((st) => Math.max(Math.abs(st.x - s.x), Math.abs(st.y - s.y)) <= SETTLEMENT_FOUND_DISTANCE);
    if (near) {
      near.lastDwellingTick = Math.max(near.lastDwellingTick, tick);
      continue;
    }
    const people = state.people.find((p) => p.id === peopleId);
    const settlement: SettlementState = {
      id: ++state.counters.settlement!,
      peopleId,
      name: own.length === 0 ? (people?.name ?? 'the settlement') : UNNAMED_SETTLEMENT,
      x: s.x,
      y: s.y,
      foundedTick: tick,
      lastDwellingTick: tick,
    };
    state.settlements.push(settlement);
    if (own.length > 0) {
      const builder = s.builderId !== null ? state.humans.find((h) => h.id === s.builderId) : undefined;
      createMindRequest(state, 'NAME', builder ? [builder] : [], { settlementId: settlement.id }, { priority: 2 });
    }
  }
  state.settlements = state.settlements.filter((st) => {
    if (tick - st.lastDwellingTick < SETTLEMENT_ABANDON_DAYS * TICKS_PER_DAY) return true;
    return state.structures.some((s) => {
      if (s.builtTick === null || !DWELLINGS.has(s.kind)) return false;
      if (peopleOfDwelling(state, s.id) !== st.peopleId) return false;
      return Math.max(Math.abs(st.x - s.x), Math.abs(st.y - s.y)) <= SETTLEMENT_FOUND_DISTANCE;
    });
  });
}

/**
 * C-GROUPS merging: a people with fewer than 4 living members joins the
 * nearest other people. Their old words survive only as personal lexicon.
 */
export function mergeDaily(state: WorldState, _dayIndex: number): void {
  for (const p of [...state.people]) {
    const members = state.humans.filter((h) => h.alive && h.peopleId === p.id);
    if (members.length >= 4) continue;
    const others = state.people.filter((o) => o.id !== p.id);
    if (others.length === 0) continue;
    if (members.length === 0) {
      state.people = state.people.filter((x) => x.id !== p.id);
      state.settlements = state.settlements.filter((s) => s.peopleId !== p.id);
      delete state.tension[p.id];
      continue;
    }
    const mx = members.reduce((s, h) => s + h.x, 0) / members.length;
    const my = members.reduce((s, h) => s + h.y, 0) / members.length;
    let best: { id: number; d: number } | null = null;
    for (const o of others) {
      const om = state.humans.filter((h) => h.alive && h.peopleId === o.id);
      if (om.length === 0) continue;
      const ox = om.reduce((s, h) => s + h.x, 0) / om.length;
      const oy = om.reduce((s, h) => s + h.y, 0) / om.length;
      const d = Math.hypot(mx - ox, my - oy);
      if (!best || d < best.d || (d === best.d && o.id < best.id)) best = { id: o.id, d };
    }
    if (!best) continue;
    const targetPhon = ensurePhonology(state, best.id);
    for (const h of state.humans) {
      if (h.peopleId !== p.id) continue;
      h.peopleId = best.id;
      if (Object.keys(h.lexicon).length > 0) {
        const rng = Rng.fromSeed(state.worldSeed >>> 0, `lexicon|merge|${best.id}|${h.id}`);
        h.lexicon = copyWithDrift(targetPhon, h.lexicon, rng);
      }
    }
    state.people = state.people.filter((x) => x.id !== p.id);
    state.settlements = state.settlements.filter((s) => s.peopleId !== p.id);
    delete state.tension[p.id];
  }
}

/** Create a daughter people (C-GROUPS): forked phonology and lexicon, a NAME job, people.founded. */
export function foundPeople(
  state: WorldState,
  opts: { parentId: number; leaderId: number; memberIds: number[]; name: string; gloss: string },
): PeopleState {
  const id = ++state.counters.people!;
  const parent = state.people.find((p) => p.id === opts.parentId);
  const { phonology, lexicon } = forkPeopleLexicon(state, opts.parentId, id);
  const people: PeopleState = {
    id,
    name: opts.name,
    gloss: opts.gloss,
    hue: ((parent?.hue ?? 24) + 137) % 360,
    foundedTick: state.tick,
    parentId: opts.parentId,
    consonants: phonology.consonants,
    vowels: phonology.vowels,
    soundRules: phonology.soundRules,
    lexicon,
  };
  state.people.push(people);
  for (const hid of opts.memberIds) {
    const h = state.humans.find((x) => x.id === hid);
    if (!h) continue;
    h.peopleId = people.id;
    // P8.3: members' personal words drift into the daughter phonology on split
    // so every person's lexicon stays writable in their people's inventory.
    if (Object.keys(h.lexicon).length > 0) {
      const rng = Rng.fromSeed(state.worldSeed >>> 0, `lexicon|split|${people.id}|${h.id}`);
      h.lexicon = copyWithDrift(phonology, h.lexicon, rng);
    }
  }
  emit(state, 'people.founded', {
    peopleId: people.id,
    parentId: opts.parentId,
    leaderId: opts.leaderId,
    memberIds: [...opts.memberIds],
  });
  const leader = state.humans.find((h) => h.id === opts.leaderId);
  createMindRequest(state, 'NAME', leader ? [leader] : [], { peopleId: people.id }, { priority: 1 });
  return people;
}

export function namePeople(state: WorldState, peopleId: number, name: string, gloss: string): void {
  const p = state.people.find((x) => x.id === peopleId);
  if (!p) return;
  const clean = name.trim().slice(0, 24);
  if (clean) p.name = clean;
  const g = gloss.trim().slice(0, 60);
  if (g) p.gloss = g;
}

export function nameSettlement(state: WorldState, settlementId: number, name: string): void {
  const s = state.settlements.find((x) => x.id === settlementId);
  const clean = name.trim().slice(0, 24);
  if (s && clean) s.name = clean;
}
