import { clipText, BIOMES, Rng, TICKS_PER_YEAR, type Discovery, type ItemKind, type MindRequest, type Role, type Sex } from '@qh/contracts';
import { createStructure, type StructureState } from '../build/basic.js';
import type { HouseholdState, PeopleState, SettlementState, StoryState, WorldState } from '../core/state.js';
import { fidelity as fidelityOf } from '../story/fidelity.js';
import { ageOf, clamp01, freshBelief, freshSkills, freshTraits, fullNeeds, round3, type Human } from '../humans/model.js';
import { ensurePhonology, makeName, makeWord, type Phonology } from '../lexicon/phonology.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';
import { createDeity } from '../religion/deities.js';
import { UNNAMED_SETTLEMENT } from '../groups/peoples.js';
import { findSplitSite } from '../groups/siteSearch.js';
import {
  ERA_AGE_BANDS,
  ERA_REMATERIALIZE_MAX,
  eraRng,
  type EraAggregate,
  type EraModelState,
} from './model.js';
import { wholeHuman, wholeSlot } from '../core/shapes.js';

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function biomeAt(state: WorldState, x: number, y: number): string {
  const map = state.map!;
  if (x < 0 || y < 0 || x >= map.size || y >= map.size) return 'ocean';
  return BIOMES[map.biome[y * map.size + x]!] ?? 'ocean';
}

/** Nearest land tile to (x, y): rings 0..14, deterministic scan order. */
export function nearestLand(state: WorldState, x: number, y: number): [number, number] {
  const size = state.map?.size ?? 64;
  const cx = clamp(Math.round(x), 0, size - 1);
  const cy = clamp(Math.round(y), 0, size - 1);
  for (let r = 0; r <= 14; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        if (!WATER.has(biomeAt(state, nx, ny))) return [nx, ny];
      }
    }
  }
  return [cx, cy];
}

/** Spiral offsets around a settlement site (Chebyshev rings, deterministic). */
function ringOffsets(maxR: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r) out.push([dx, dy]);
      }
    }
  }
  return out;
}
const HUT_OFFSETS = ringOffsets(34);

/** C-ERA-R4 §2: as many people as the land around one settlement can feed. */
export const ERA_SITE_PEOPLE = 50;
/** C-ERA-R4 §3: roots in hand for each person of 3 or more when an era ends; they do not spoil, and they last about three days. */
export const ERA_FOOD_IN_HAND = 8;

const MADE_THINGS: ReadonlyArray<[Discovery, ItemKind[]]> = [
  ['STONE_TOOLS', ['stone_knife', 'axe']],
  ['BASKETRY', ['basket']],
  ['POTTERY', ['pot']],
  ['WEAVING', ['cloak']],
];
/** C-DAYS §3: what people who live somewhere have: food, some wood and stones, and what their people knows how to make. */
function belongings(age: number, knowledge: readonly Discovery[]): Array<[ItemKind, number]> {
  if (age < 3) return [];
  const food: Array<[ItemKind, number]> = [['roots', ERA_FOOD_IN_HAND]];
  if (age < 12) return food;
  const made = MADE_THINGS.flatMap(([discovery, items]) => (knowledge.includes(discovery) ? items : []));
  return [...food, ['wood', 4], ['stone', 2], ...made.map((item): [ItemKind, number] => [item, 1])];
}

// ---- phonology check (C-LEXICON): every syllable is CV / CVC / V / VC ---------

function syllablesOf(phon: Phonology): string[] {
  const real: string[] = [];
  for (const c of phon.consonants) {
    for (const v of phon.vowels) {
      real.push(c + v);
      for (const c2 of phon.consonants) real.push(c + v + c2);
    }
  }
  for (const v of phon.vowels) {
    real.push(v);
    for (const c of phon.consonants) real.push(v + c);
  }
  return real;
}

function parses(phon: Phonology, word: string): boolean {
  const options = syllablesOf(phon);
  const seen = new Set<number>();
  const walk = (index: number, depth: number): boolean => {
    if (index === word.length) return true;
    if (depth >= 3) return false;
    const key = index * 4 + depth;
    if (seen.has(key)) return false;
    seen.add(key);
    for (const syl of options) {
      if (word.startsWith(syl, index) && walk(index + syl.length, depth + 1)) return true;
    }
    return false;
  };
  return walk(0, 0);
}

function safeWord(phon: Phonology, word: string | undefined, rng: ReturnType<typeof eraRng>): string {
  if (word && word.length > 0 && parses(phon, word)) return word;
  return makeWord(phon, rng);
}

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function uniqueName(phon: Phonology, rng: ReturnType<typeof eraRng>, used: Set<string>, lineage: string | null): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    const first = makeName(phon, rng);
    let name = first;
    if (lineage && rng.next() < 0.5) {
      const fam = capital(lineage.replace(/[^A-Za-z]/g, ''));
      if (fam && `${first} ${fam}`.length <= 24) name = `${first} ${fam}`;
    }
    if (name.length > 24) name = name.slice(0, 24);
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  const fallback = makeName(phon, rng).slice(0, 20) + String(used.size % 10);
  used.add(fallback);
  return fallback.slice(0, 24);
}

function traitRoll(rng: ReturnType<typeof eraRng>): ReturnType<typeof freshTraits> {
  const t = freshTraits();
  for (const key of Object.keys(t) as Array<keyof typeof t>) {
    t[key] = round3(clamp01(0.5 + rng.normal(0, 0.18)));
  }
  return t;
}

/** Allocates the rematerialization count per people (total capped at 300). */
function allocation(aggregates: EraAggregate[]): Map<number, number> {
  const out = new Map<number, number>();
  const total = aggregates.reduce((s, a) => s + a.pop, 0);
  if (total <= ERA_REMATERIALIZE_MAX) {
    for (const a of aggregates) out.set(a.peopleId, a.pop);
    return out;
  }
  // Proportional share; every surviving people keeps at least one person.
  const items = aggregates.map((a) => {
    const raw = (a.pop * ERA_REMATERIALIZE_MAX) / total;
    return { id: a.peopleId, n: Math.max(1, Math.floor(raw)), frac: raw - Math.floor(raw) };
  });
  let sum = items.reduce((s, i) => s + i.n, 0);
  // if minimums overshoot, shave from the largest
  while (sum > ERA_REMATERIALIZE_MAX) {
    let best = items[0]!;
    for (const it of items) if (it.n > best.n) best = it;
    best.n -= 1;
    sum -= 1;
  }
  // hand out the rest by largest fractional part (tie: lowest peopleId)
  const order = [...items].sort((a, b) => b.frac - a.frac || a.id - b.id);
  let i = 0;
  while (sum < ERA_REMATERIALIZE_MAX) {
    const it = order[i % order.length]!;
    it.n += 1;
    sum += 1;
    i += 1;
  }
  for (const it of items) out.set(it.id, it.n);
  return out;
}

interface Draft {
  human: Human;
  ageYears: number;
  band: number;
  isMessenger?: boolean;
}

/** Notables per people: messenger, chief, priests, elders, carvers, then the oldest. */
function pickNotables(members: Draft[]): Draft[] {
  const rank = (d: Draft): number => {
    const roles = d.human.roles;
    if (roles.includes('messenger')) return 0;
    if (roles.includes('chief')) return 1;
    if (roles.includes('priest')) return 2;
    if (roles.includes('elder')) return 3;
    if (roles.includes('carver')) return 4;
    return 5;
  };
  return [...members].sort((a, b) => rank(a) - rank(b) || b.ageYears - a.ageYears || a.human.id - b.human.id).slice(0, 6);
}

export interface RematerializeResult {
  biographyRequests: MindRequest[];
}

/**
 * C-ERA §12 rematerialization: turn the final aggregates back into living
 * people — individuals, households, names, traits, beliefs (T = A = X =
 * faith/100, n = 10), awareness, devotions, roles, cultural memories,
 * structures on the settlement sites, and up to 6 BIOGRAPHY requests per
 * people. The total is capped at ERA_REMATERIALIZE_MAX; scaled peoples are
 * flagged `represented`.
 */
export function rematerialize(state: WorldState, model: EraModelState): RematerializeResult {
  const rng = eraRng(state);

  // 1. Shared cultural memory, read before the old holders are gone.
  const creatorVersion = new Map<number, string>();
  for (const p of state.people) {
    const versions: Array<{ text: string; fidelity: number; learnedTick: number; holderId: number }> = [];
    for (const story of state.stories) {
      if (story.originKind !== 'creator_message' && story.originKind !== 'commandment') continue;
      for (const v of story.versions) {
        const holder = state.humans.find((h) => h.id === v.holderId);
        if (holder && holder.peopleId === p.id) {
          versions.push({ text: v.text, fidelity: v.fidelity, learnedTick: v.learnedTick, holderId: v.holderId });
        }
      }
    }
    versions.sort((a, b) => b.fidelity - a.fidelity || b.learnedTick - a.learnedTick || a.holderId - b.holderId);
    if (versions.length > 0) creatorVersion.set(p.id, versions[0]!.text);
  }
  // ext: r3 C-CANON: an inscribed stele survives the era with its story.
  const preservedSteles = new Map<number, { story: StoryState; text: string; fidelity: number }>();
  for (const a of state.artifacts) {
    if (a.kind !== 'stele' || a.storyId === undefined || typeof a.text !== 'string' || a.text.length === 0) continue;
    const story = state.stories.find((s) => s.id === a.storyId);
    if (!story || (story.originKind !== 'creator_message' && story.originKind !== 'commandment')) continue;
    const ownerId = a.peopleId ?? state.humans.find((h) => h.id === a.makerId)?.peopleId;
    if (ownerId === undefined || preservedSteles.has(ownerId)) continue;
    preservedSteles.set(ownerId, {
      story,
      text: a.text,
      fidelity: a.fidelity ?? fidelityOf(a.text, story.originalText),
    });
  }
  const historySummary = new Map<number, string>();
  const worldChron = [...state.chronicle].reverse().find((c) => c.scope === 'world');
  for (const p of state.people) {
    const own = [...state.chronicle].reverse().find((c) => c.scope === 'people' && c.peopleId === p.id);
    const text = (own?.text ?? worldChron?.text ?? '').trim();
    historySummary.set(
      p.id,
      text ? clipText(text, 220) : `The people lived through the era of Years ${model.fromYear}–${model.toYear}.`,
    );
  }

  // 2. The old living become ancestors; their households, ties and story
  // versions are gone (the shared memory carries the Maker's words forward).
  const oldLiving = state.humans.filter((h) => h.alive);
  const messengerSex: Sex =
    model.messenger ? (oldLiving.find((h) => h.id === model.messenger!.humanId)?.sex ?? 'M') : 'M';
  for (const h of oldLiving) {
    h.alive = false;
    h.deathTick = state.tick;
    h.deathCause = 'old_age';
    h.action = null;
    h.path = null;
    h.partnerId = null;
  }
  for (const h of state.humans) {
    h.householdId = null;
    if (!h.alive) h.laidToRest = true;
  }
  state.households = [];
  state.regards = [];
  state.ties = [];
  for (const story of state.stories) story.versions = [];
  state.structures = [];
  state.artifacts = [];
  state.deities = state.deities.filter((d) => d.origin.kind !== 'idol');
  state.mobs = [];
  state.pendingMob = null;
  state.pendingSplit = null;
  state.tension = {};
  state.habitRolls = {};

  // 3. Population allocation (total capped at 300; scaled peoples flagged).
  const aggregates = model.aggregates.filter((a) => a.pop > 0);
  const keep = allocation(aggregates);
  const draftsByPeople = new Map<number, Draft[]>();
  const createdAll: Draft[] = [];
  let messengerDraft: Draft | null = null;

  for (const agg of aggregates) {
    const people = state.people.find((p) => p.id === agg.peopleId);
    if (!people) continue;
    ensurePhonology(state, people.id);
    if (Object.keys(people.lexicon).length === 0) {
      // give the people a fresh vocabulary from their own phonology
      const phon = ensurePhonology(state, people.id);
      const lex: Record<string, string> = {};
      for (const c of ['WATER', 'FOOD', 'FIRE', 'SUN', 'RAIN', 'TREE', 'RIVER', 'STONE', 'NIGHT', 'DAY']) {
        lex[c] = makeWord(phon, rng);
      }
      people.lexicon = lex;
    }
    const keepN = keep.get(agg.peopleId) ?? 0;
    if (keepN < agg.pop) {
      agg.represented = true;
      people.represented = true;
    } else {
      people.represented = false;
    }
    const phon = ensurePhonology(state, people.id);
    const usedNames = new Set<string>();
    const members: Draft[] = [];
    // the surviving messenger is rematerialized as a named notable
    const hasMessenger =
      model.messenger !== null && model.messenger.alive && state.messengerId !== null && model.messenger.peopleId === agg.peopleId;
    let general = keepN;
    if (hasMessenger && keepN > 0) {
      const ageYears = clamp(Math.floor(model.messenger!.ageYears), 16, 94);
      const band = Math.min(ERA_AGE_BANDS - 1, Math.floor(ageYears / 5));
      const d = makeDraft(state, agg, people, phon, rng, usedNames, {
        sex: messengerSex,
        ageYears,
        band,
        name: model.messenger!.name,
        messenger: true,
      });
      members.push(d);
      general -= 1;
    }
    // sample the remaining slots from the aggregate's band×sex distribution
    if (general > 0) {
      const slots: Array<{ band: number; sex: Sex }> = [];
      for (let b = 0; b < ERA_AGE_BANDS; b++) {
        for (let i = 0; i < agg.bands.f[b]!; i++) slots.push({ band: b, sex: 'F' });
        for (let i = 0; i < agg.bands.m[b]!; i++) slots.push({ band: b, sex: 'M' });
      }
      if (hasMessenger && slots.length > 0) {
        // remove one slot matching the messenger's band so counts add up
        const mBand = Math.min(ERA_AGE_BANDS - 1, Math.floor(clamp(Math.floor(model.messenger!.ageYears), 16, 94) / 5));
        const idx = slots.findIndex((s) => s.band === mBand && s.sex === messengerSex);
        if (idx >= 0) slots.splice(idx, 1);
      }
      rng.shuffle(slots);
      const chosen = slots.slice(0, Math.min(general, slots.length));
      for (const s of chosen) {
        const ageYears = s.band >= ERA_AGE_BANDS - 1 ? rng.int(95, 99) : s.band * 5 + rng.int(0, 4);
        members.push(makeDraft(state, agg, people, phon, rng, usedNames, { sex: s.sex, ageYears, band: s.band, messenger: false }));
      }
    }
    if (members.length > 0) {
      assignRoles(agg, members);
      draftsByPeople.set(agg.peopleId, members);
      createdAll.push(...members);
      for (const d of members) if (d.isMessenger) messengerDraft = d;
    }
  }

  // 4. Households: adults with partners and children; parents older than children.
  for (const agg of aggregates) {
    const members = draftsByPeople.get(agg.peopleId);
    if (!members) continue;
    buildHouseholds(state, members, rng);
  }

  // 5. Structures on the settlement sites: a hut per household, a temple if
  // eligible, one idol per deity, a tomb for every ancestor deity.
  for (const agg of aggregates) {
    const members = draftsByPeople.get(agg.peopleId);
    if (!members) continue;
    layoutStructures(state, agg, members, rng);
  }

  // 6a. ext: r3 C-CANON: restore each kept stele near its people's settlement
  // and give every new member the stele's words at its fidelity (1.0 for a
  // faithful stele).
  for (const agg of aggregates) {
    const kept = preservedSteles.get(agg.peopleId);
    const members = draftsByPeople.get(agg.peopleId);
    if (!kept || !members || members.length === 0) continue;
    const settlement = state.settlements.find((s) => s.peopleId === agg.peopleId);
    const baseX = settlement?.x ?? Math.round(agg.cx);
    const baseY = settlement?.y ?? Math.round(agg.cy);
    const [sx, sy] = nearestLand(state, baseX + 1, baseY - 1);
    const maker = members.find((d) => d.ageYears >= 16)?.human ?? members[0]!.human;
    const fidelity = clamp01(kept.fidelity);
    state.artifacts.push({
      id: ++state.counters.artifact!,
      kind: 'stele',
      makerId: maker.id,
      x: sx,
      y: sy,
      createdTick: state.tick,
      deityId: null,
      text: kept.text,
      storyId: kept.story.id,
      fidelity,
      peopleId: agg.peopleId,
    });
    for (const d of members) {
      const h = d.human;
      kept.story.versions.push({
        holderId: h.id,
        text: kept.text,
        fidelity,
        generation: h.generation,
        learnedTick: state.tick,
        fromId: maker.id,
        written: true,
      });
    }
  }

  // 6. Beliefs, devotions, awareness, knowledge, lexicon, cultural memories.
  for (const agg of aggregates) {
    const members = draftsByPeople.get(agg.peopleId);
    if (!members) continue;
    const people = state.people.find((p) => p.id === agg.peopleId)!;
    const phon = ensurePhonology(state, people.id);
    const deities = state.deities.filter((d) => d.peopleId === agg.peopleId);
    const sharedVersion = creatorVersion.get(agg.peopleId) ?? null;
    const summary = historySummary.get(agg.peopleId) ?? '';
    for (const d of members) {
      const h = d.human;
      // belief: knowers with faith ~ N(μ, σ); T = A = X = faith/100, n = 10
      const b = freshBelief();
      if (rng.next() < agg.kappa) {
        const faith = clamp(rng.normal(agg.mu, agg.sigma), 0, 100);
        const t = faith / 100;
        b.heardVoice = true;
        b.firstHeardTick = Math.max(0, h.birthTick + 12 * TICKS_PER_YEAR);
        b.faith = faith;
        b.components = { T: t, A: t, X: t };
        b.counts = { T: 10, A: 10, X: 10 };
        b.conception = sharedVersion ?? 'The voice of the Maker is real.';
        b.stance = clamp((faith / 50 - 1) * 0.8, -1, 1);
        b.trustInVoice = clamp(faith / 100, 0, 1);
      } else {
        b.conception = 'I have never heard the voice.';
      }
      // awareness: per-band distribution (levels 1..3), age 5+
      if (d.ageYears >= 5) {
        const bandPop = agg.bands.f[d.band]! + agg.bands.m[d.band]!;
        if (bandPop > 0) {
          const aw = agg.awareness[d.band]!;
          const roll = rng.next() * bandPop;
          const lvl = roll < aw.l3 ? 3 : roll < aw.l3 + aw.l2 ? 2 : roll < aw.l3 + aw.l2 + aw.l1 ? 1 : 0;
          b.awareness = lvl as 0 | 1 | 2 | 3;
          if (lvl >= 1) b.sightings.sky = Math.max(0, state.tick - 1440);
        }
      }
      // devotions: share devShare to one of the people's deities
      if (agg.devShare > 0 && deities.length > 0 && rng.next() < agg.devShare) {
        const deity = deities[rng.int(0, deities.length - 1)]!;
        b.devotions.push({ deityId: deity.id, devotion: round3(0.5 + rng.next() * 0.4) });
      }
      h.belief = b;
      h.traits = traitRoll(rng);
      // knowledge: the people's known discoveries
      h.knowledge = [...agg.knowledge];
      for (const [item, qty] of belongings(d.ageYears, h.knowledge)) h.inventory.push(wholeSlot({ item, qty, acquiredTick: state.tick }));
      // lexicon from the people's words, kept inside its phonology
      const lex: Record<string, string> = {};
      for (const concept of Object.keys(people.lexicon).sort()) {
        lex[concept] = safeWord(phon, people.lexicon[concept], rng);
      }
      if (Object.keys(lex).length === 0) lex['WATER'] = makeWord(phon, rng);
      h.lexicon = lex;
      h.lexiconLearned = true;
      // cultural memories: the Maker's words, the history, and one personal line
      emitMemoryWrite(state, h.id, {
        kind: 'story',
        text: sharedVersion
          ? `The old words of the Maker, kept by ${people.name}: "${clipText(sharedVersion, 200)}"`
          : `Our people, ${people.name}, have kept no words of the Maker.`,
        importance: 9,
        core: true,
        tags: ['culture', 'maker'],
      });
      emitMemoryWrite(state, h.id, {
        kind: 'summary',
        text: summary,
        importance: 7,
        core: false,
        tags: ['history'],
      });
      emitMemoryWrite(state, h.id, {
        kind: 'observation',
        text: personalMemory(state, h, d, people, rng),
        importance: 3,
        tags: ['life'],
      });
    }
  }

  // 6b. C-RELICS: each people keeps its relic counts per linked story.
  for (const agg of aggregates) {
    const members = draftsByPeople.get(agg.peopleId);
    if (!members || members.length === 0 || !agg.relics || agg.relics.length === 0) continue;
    let slotIndex = 0;
    for (const entry of agg.relics) {
      for (let i = 0; i < entry.count; i++) {
        const d = members[slotIndex % members.length]!;
        const id = ++state.counters.relic!;
        d.human.inventory.push(wholeSlot({
          item: 'stone',
          qty: 1,
          acquiredTick: state.tick,
          id,
          relic: {
            kind: 'stone',
            label: 'a relic of the old story',
            storyId: entry.storyId,
            giverId: null,
            holders: [d.human.id],
          },
        }));
        slotIndex += 1;
      }
    }
  }

  // 7. The age keeps its living messenger (a new person with the old name).
  if (messengerDraft) {
    state.messengerId = messengerDraft.human.id;
    messengerDraft.human.belief.messenger = { messengerId: messengerDraft.human.id, status: 'follower' };
    const roles: Role[] = ['messenger', ...messengerDraft.human.roles.filter((r) => r !== 'messenger')];
    messengerDraft.human.roles = roles.slice(0, 4);
  }

  // 8. BIOGRAPHY requests: up to 6 notables per people.
  const biographyRequests: MindRequest[] = [];
  for (const agg of aggregates) {
    const members = draftsByPeople.get(agg.peopleId);
    if (!members || members.length === 0) continue;
    const people = state.people.find((p) => p.id === agg.peopleId)!;
    const notables = pickNotables(members);
    const persons = notables.map((d) => {
      const h = d.human;
      const faith = Math.round(h.belief.faith);
      const band = faith >= 70 ? 'devout' : faith >= 35 ? 'steadfast' : faith > 0 ? 'wavering' : 'unbelieving';
      const lineage = h.name.includes(' ') ? h.name.split(' ').slice(1).join(' ') : 'no recorded line';
      return {
        key: String(h.id),
        name: h.name,
        ageYears: d.ageYears,
        role: h.roles.join(', ') || 'no office',
        lineage,
        faithBand: band,
      };
    });
    const personsText = persons
      .map((p) => `${p.key}: ${p.name}, age ${p.ageYears}, ${p.role}, lineage: ${p.lineage}, faith: ${p.faithBand}`)
      .join('\n');
    const req = createMindRequest(
      state,
      'BIOGRAPHY',
      notables.map((d) => d.human),
      {
        peopleName: people.name,
        peopleSummary: `${people.name}, ${members.length} people, ${agg.knowledge.length} crafts known`,
        personsText,
        peopleCreatorVersion: creatorVersion.get(agg.peopleId) ?? '',
        persons,
      },
      { priority: 4 },
    );
    biographyRequests.push(req);
  }

  // runEra returns these to the server; keep them out of the drain queue.
  const ids = new Set(biographyRequests.map((r) => r.id));
  state.newMindRequests = state.newMindRequests.filter((r) => !ids.has(r.id));
  state.rng.era = rng.s;
  return { biographyRequests };
}

interface DraftOpts {
  sex: Sex;
  ageYears: number;
  band: number;
  messenger: boolean;
  name?: string;
}

function makeDraft(
  state: WorldState,
  agg: EraAggregate,
  people: PeopleState,
  phon: Phonology,
  rng: ReturnType<typeof eraRng>,
  usedNames: Set<string>,
  opts: DraftOpts,
): Draft {
  const id = ++state.counters.human!;
  const lineage = agg.lineages.length > 0 && !opts.messenger ? agg.lineages[rng.int(0, agg.lineages.length - 1)]! : null;
  const name = opts.name ?? uniqueName(phon, rng, usedNames, lineage);
  if (!usedNames.has(name)) usedNames.add(name);
  const settlement = state.settlements.find((s) => s.peopleId === people.id);
  const sx = settlement?.x ?? Math.round(agg.cx);
  const sy = settlement?.y ?? Math.round(agg.cy);
  const [px, py] = nearestLand(state, sx, sy);
  const h = wholeHuman({
    id,
    name,
    sex: opts.sex,
    birthTick: state.tick - Math.round(opts.ageYears * TICKS_PER_YEAR),
    generation: 1,
    parents: [null, null],
    partnerId: null,
    children: [],
    peopleId: people.id,
    householdId: null,
    appearance: {
      skin: rng.int(0, 5),
      hair: rng.int(0, 5),
      hairStyle: rng.int(0, 5),
      clothingHue: people.hue,
    },
    traits: freshTraits(),
    needs: fullNeeds(),
    mood: 65,
    emotionBias: 0,
    x: px,
    y: py,
    action: null,
    path: null,
    pathIndex: 0,
    inventory: [],
    itemSources: {},
    ruleKeeps: [],
    knowledge: [],
    skills: freshSkills(),
    roles: [],
    influence: 0,
    roleActs: {},
    lod: 'BACKGROUND',
    planSteps: [],
    forcedAction: null,
    belief: freshBelief(),
    alive: true,
    deathTick: null,
    deathCause: null,
    illUntilTick: null,
    conceivedTick: null,
    pregnantUntilTick: null,
    postpartumUntilTick: null,
    carerId: null,
    followingId: null,
    homeX: px,
    homeY: py,
    recentActions: [],
    actionCounts: {},
    visited: [],
    lastUnderRoofTick: null,
    bondsTestedDay: null,
    lifeSummary: '',
    recentMoments: [],
    mind: { planDebt: 0, reflectDebt: 0, lastPlanTick: null, lastReflectTick: null },
    lexicon: {},
    heardWords: {},
    privateWords: {},
    lexiconLearned: true,
    recentLines: [],
  });
  state.humans.push(h);
  return { human: h, ageYears: opts.ageYears, band: opts.band, ...(opts.messenger ? { isMessenger: true } : {}) };
}

function addRole(h: Human, role: Role, influence: number): void {
  if (!h.roles.includes(role)) h.roles.push(role);
  h.influence = Math.max(h.influence, influence);
}

function assignRoles(agg: EraAggregate, members: Draft[]): void {
  const adults = members.filter((d) => d.ageYears >= 16).sort((a, b) => b.ageYears - a.ageYears || a.human.id - b.human.id);
  const pool = adults.length > 0 ? adults : members;
  const messenger = members.find((d) => d.isMessenger);
  if (messenger) addRole(messenger.human, 'messenger', 80);
  const chief = pool.find((d) => d !== messenger) ?? pool[0]!;
  addRole(chief.human, 'chief', 60);
  const used = new Set<Human>([chief.human]);
  if (messenger) used.add(messenger.human);
  const next = (): Draft | null => {
    for (const d of pool) {
      if (!used.has(d.human)) {
        used.add(d.human);
        return d;
      }
    }
    return null;
  };
  // priests: as many as the aggregate's priest count (at least 1 when there is an idol)
  const priestN = agg.priests > 0 ? Math.min(agg.priests, Math.max(1, Math.floor(pool.length / 4))) : 0;
  for (let i = 0; i < priestN; i++) {
    const d = next();
    if (!d) break;
    addRole(d.human, 'priest', 40);
  }
  if (agg.knowledge.includes('CARVING')) {
    const d = next();
    if (d) addRole(d.human, 'carver', 25);
  }
  if (agg.knowledge.includes('RAFT')) {
    const d = next();
    if (d) addRole(d.human, 'ferryman', 25);
  }
  if (agg.knowledge.includes('FARMING')) {
    const d = next();
    if (d) addRole(d.human, 'farmer', 20);
  }
  if (agg.knowledge.includes('SPEAR')) {
    const d = next();
    if (d) addRole(d.human, 'hunter', 20);
  }
  for (const d of pool) {
    if (d.ageYears >= 60) addRole(d.human, 'elder', 30);
    if (d.human.influence === 0) d.human.influence = 10;
  }
  for (const d of members) if (d.human.influence === 0) d.human.influence = 5;
}

function buildHouseholds(state: WorldState, members: Draft[], rng: ReturnType<typeof eraRng>): void {
  const adults = members.filter((d) => d.ageYears >= 16).sort((a, b) => b.ageYears - a.ageYears || a.human.id - b.human.id);
  const children = members.filter((d) => d.ageYears < 16).sort((a, b) => b.ageYears - a.ageYears || a.human.id - b.human.id);
  const newHousehold = (peopleId: number, adultDrafts: Draft[]): HouseholdState => {
    const hh: HouseholdState = {
      id: state.households.length + 1,
      peopleId,
      memberIds: adultDrafts.map((d) => d.human.id),
      homeStructureId: null,
      createdTick: state.tick,
    };
    state.households.push(hh);
    for (const d of adultDrafts) d.human.householdId = hh.id;
    return hh;
  };
  const adultsLeft = [...adults];
  while (adultsLeft.length > 0) {
    const a = adultsLeft.shift()!;
    const partnerIdx = adultsLeft.findIndex((b) => b.human.sex !== a.human.sex && Math.abs(b.ageYears - a.ageYears) <= 20);
    const partner = partnerIdx >= 0 ? adultsLeft.splice(partnerIdx, 1)[0]! : null;
    const hh = newHousehold(a.human.peopleId, partner ? [a, partner] : [a]);
    if (partner) {
      a.human.partnerId = partner.human.id;
      partner.human.partnerId = a.human.id;
    }
    const mother = a.human.sex === 'F' ? a.human : partner?.human.sex === 'F' ? partner.human : null;
    const father = a.human.sex === 'M' ? a.human : partner?.human.sex === 'M' ? partner.human : null;
    const oldest = Math.max(a.ageYears, partner?.ageYears ?? 0);
    const want = rng.int(0, 2);
    let taken = 0;
    for (let i = 0; i < children.length && taken < want; i++) {
      const c = children[i]!;
      if (c.ageYears > oldest - 14) continue;
      children.splice(i, 1);
      i -= 1;
      taken += 1;
      const m = mother ?? (a.human.sex === 'F' ? a.human : (partner?.human ?? a.human));
      const f = father ?? (a.human.sex === 'M' ? a.human : (partner?.human ?? null));
      c.human.parents = [m.id, f && f.id !== m.id ? f.id : null];
      c.human.householdId = hh.id;
      c.human.carerId = m.id;
      hh.memberIds.push(c.human.id);
      if (!m.children.includes(c.human.id)) m.children.push(c.human.id);
      if (f && f.id !== m.id && !f.children.includes(c.human.id)) f.children.push(c.human.id);
    }
  }
  // children whose household adult was too young / none left
  for (const c of children) {
    const host = state.households
      .filter((hh) => hh.peopleId === c.human.peopleId)
      .find((hh) => {
        const adultId = hh.memberIds[0]!;
        const adult = state.humans.find((h) => h.id === adultId);
        return adult && ageOf(adult, state.tick) > c.ageYears + 12;
      });
    if (host) {
      const adultsIn = host.memberIds
        .map((id) => state.humans.find((h) => h.id === id))
        .filter((h): h is Human => !!h && ageOf(h, state.tick) >= 16);
      const m = adultsIn.find((h) => h.sex === 'F') ?? adultsIn[0]!;
      const f = adultsIn.find((h) => h.sex === 'M') ?? null;
      c.human.householdId = host.id;
      c.human.parents = [m.id, f && f.id !== m.id ? f.id : null];
      c.human.carerId = m.id;
      host.memberIds.push(c.human.id);
      if (!m.children.includes(c.human.id)) m.children.push(c.human.id);
      if (f && f.id !== m.id && !f.children.includes(c.human.id)) f.children.push(c.human.id);
    } else {
      const hh = newHousehold(c.human.peopleId, [c]);
      hh.memberIds = [c.human.id];
      c.human.householdId = hh.id;
    }
  }
}

/** C-ERA-R4 §2: a people's settlements, all of them named, with new ones by site search until each has about ERA_SITE_PEOPLE people or the island has no room. */
function sitesFor(state: WorldState, people: PeopleState, count: number): SettlementState[] {
  const own = state.settlements.filter((s) => s.peopleId === people.id).sort((a, b) => a.id - b.id);
  const names = Rng.fromSeed(state.worldSeed >>> 0, `era-sites|${people.id}|${state.tick}`);
  const taken = new Set(state.settlements.map((s) => s.name));
  const freshName = (): string => {
    let name = '';
    for (let i = 0; i < 20 && (name === '' || taken.has(name)); i++) name = makeName(ensurePhonology(state, people.id), names);
    taken.add(name);
    return name;
  };
  while (own.length < Math.ceil(count / ERA_SITE_PEOPLE)) {
    const spot = findSplitSite(state, people.id);
    if (!spot) break;
    const site: SettlementState = {
      id: ++state.counters.settlement!,
      peopleId: people.id,
      name: freshName(),
      x: spot.x,
      y: spot.y,
      foundedTick: state.tick,
      lastDwellingTick: state.tick,
    };
    state.settlements.push(site);
    own.push(site);
  }
  for (const site of own) {
    site.lastDwellingTick = state.tick;
    // Nobody was there to name the ones founded during the era.
    if (site.name === UNNAMED_SETTLEMENT) site.name = freshName();
  }
  return own;
}

function layoutStructures(state: WorldState, agg: EraAggregate, members: Draft[], rng: ReturnType<typeof eraRng>): void {
  const people = state.people.find((p) => p.id === agg.peopleId)!;
  let settlement: SettlementState | undefined = state.settlements.find((s) => s.peopleId === people.id);
  if (!settlement) {
    const [x, y] = nearestLand(state, Math.round(agg.cx), Math.round(agg.cy));
    settlement = {
      id: ++state.counters.settlement!,
      peopleId: people.id,
      name: people.name,
      x,
      y,
      foundedTick: state.tick,
      lastDwellingTick: state.tick,
    };
    state.settlements.push(settlement);
  }
  settlement.lastDwellingTick = state.tick;
  const sites = sitesFor(state, people, members.length);
  const build = (kind: StructureState['kind'], x: number, y: number, builderId: number | null): StructureState => {
    const s = createStructure(state, kind, x, y, builderId);
    s.progress = 100;
    s.builtTick = state.tick;
    s.condition = 100;
    return s;
  };
  const households = state.households.filter((hh) => hh.peopleId === people.id);
  // Dwellings keep at least 3 tiles between them so neighbours do not pile up.
  const blocked = new Set<string>();
  const block = (x: number, y: number): void => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) blocked.add(`${x + dx},${y + dy}`);
  };
  for (const s of state.structures) block(s.x, s.y);
  let offset = 0;
  let siteIndex = 0;
  let housed = 0;
  for (const hh of households) {
    // C-ERA-R4 §2: fill the settlements evenly, one after the other.
    if (housed >= members.length / sites.length && siteIndex < sites.length - 1) {
      siteIndex += 1;
      housed = 0;
      offset = 0;
    }
    housed += hh.memberIds.length;
    const site = sites[siteIndex]!;
    const builderId = hh.memberIds[0] ?? null;
    let placed: [number, number] = nearestLand(state, site.x, site.y);
    for (let tries = 0; tries < HUT_OFFSETS.length; tries++) {
      const [dx, dy] = HUT_OFFSETS[(offset + tries) % HUT_OFFSETS.length]!;
      const cand = nearestLand(state, site.x + dx, site.y + dy);
      if (blocked.has(`${cand[0]},${cand[1]}`)) continue;
      placed = cand;
      offset = (offset + tries + 1) % HUT_OFFSETS.length;
      break;
    }
    block(placed[0], placed[1]);
    const hut = build('hut', placed[0], placed[1], builderId);
    hut.ownerId = builderId;
    hh.homeStructureId = hut.id;
    // members live at / near their hut
    for (const id of hh.memberIds) {
      const h = state.humans.find((x) => x.id === id);
      if (!h) continue;
      const [hx, hy] = nearestLand(state, placed[0], placed[1]);
      h.x = hx | 0;
      h.y = hy | 0;
      h.homeX = h.x;
      h.homeY = h.y;
    }
  }
  if (agg.hasTemple) {
    let placed: [number, number] = nearestLand(state, settlement.x + 2, settlement.y + 2);
    for (let tries = 0; tries < HUT_OFFSETS.length; tries++) {
      const [dx, dy] = HUT_OFFSETS[(tries + 3) % HUT_OFFSETS.length]!;
      placed = nearestLand(state, settlement.x + dx, settlement.y + dy);
      if (state.structures.some((s) => s.x === placed[0] && s.y === placed[1])) continue;
      break;
    }
    build('temple', placed[0], placed[1], null);
  }
  // one idol (artifact + deity) per idol in the aggregate
  const phon = ensurePhonology(state, people.id);
  const maker = members.find((d) => d.human.roles.includes('carver'))?.human ?? members[0]!.human;
  for (let i = 0; i < agg.idols; i++) {
    const [ix, iy] = nearestLand(state, settlement.x + ((i % 3) - 1), settlement.y + 1);
    const artifactId = state.counters.artifact! + 1;
    const domain = i % 4 === 0 ? 'river' : i % 4 === 1 ? 'stone' : i % 4 === 2 ? 'sun' : 'sky';
    const deity = createDeity(state, {
      name: makeName(phon, rng),
      gloss: 'a god of the people',
      domain,
      peopleId: people.id,
      origin: { kind: 'idol', artifactId },
    });
    state.artifacts.push({
      id: ++state.counters.artifact!,
      kind: 'idol',
      makerId: maker.id,
      x: ix,
      y: iy,
      createdTick: state.tick,
      deityId: deity.id,
      peopleId: people.id,
    });
  }
  // a tomb for every ancestor deity of this people
  const ancestors = state.deities.filter((d) => d.peopleId === people.id && d.origin.kind === 'ancestor');
  let ti = 0;
  for (const deity of ancestors) {
    if (deity.origin.kind !== 'ancestor') continue;
    const [tx, ty] = nearestLand(state, settlement.x - 1 - (ti % 3), settlement.y - 2);
    const tomb = build('tomb', tx, ty, null);
    tomb.data.bodyId = deity.origin.humanId;
    ti += 1;
  }
}

function personalMemory(state: WorldState, h: Human, d: Draft, people: PeopleState, rng: ReturnType<typeof eraRng>): string {
  const lines = [
    `I was born among ${people.name}.`,
    `I grew up in ${people.name} and learned its ways.`,
    `The huts of ${people.name} have stood since before I could walk.`,
    `I have lived ${d.ageYears} years among ${people.name}.`,
  ];
  void state;
  void h;
  return lines[rng.int(0, lines.length - 1)]!;
}
