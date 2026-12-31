import { covered } from '../flood/level.js';
import { arriveCarryUp, creditGreatWork, finishGreatWork, isGreatSite, isGreatSiteOpen } from '../flood/works.js';
import { askDoor } from '../flood/door.js';
import { fromHome } from '../core/places.js';
import { exclusiveWork, occupied, reserveWork, WORK_REACH } from './work.js';
import { FORD_FLOOD_LEVEL } from '@qh/contracts';
import { WARMUP_START } from '../weather/table.js';
import { trySkySighting, trySummitSighting } from '../metrics/awareness.js';
import { revealFact } from '../facts/reveal.js';
import { harvestMultiplier } from '../creator/miracles.js';
import { harvestField, nearestField, plantField } from '../farm/crops.js';
import { canEat, eatFromSources, hasSeed, takeSeed } from '../farm/economy.js';
import { bestStoryToTell, requestRetell } from '../story/stories.js';
import { carveIdol } from '../religion/deities.js';
import { maxDevotion } from '../religion/devotion.js';
import { worshipAt, ritualSiteFor } from '../religion/worship.js';
import { offerAt } from '../religion/offerings.js';
import { claimProphecy } from '../religion/prophecy.js';
import { nameRainDay, namedDayOccasion } from '../religion/contest.js';
import { canBuildWellAt, waterSourceTiles } from '../facts/water.js';
import { breakArtifactRelic, burnArtifactsAt } from '../items/relics.js';
import { prayToAncestor } from '../religion/ancestors.js';
import { recomputeRoles, recordRoleAct } from '../roles/roles.js';
import { incite } from '../mob/incite.js';
import { throwStone } from '../mob/mob.js';
import { defend } from '../mob/defend.js';
import { writeInscription } from '../writing/inscribe.js';
import { preach } from '../ages/preach.js';
import { inscriptionNear, readInscription } from '../writing/read.js';
import {
  CHECK_COPY_RANGE,
  checkableCopyNear,
  checkCopy,
  copyableInscriptionNear,
  copyInscription,
} from '../writing/copy.js';
import type { ActionKind, Discovery, ItemKind, LifeStage, QuarrelCause } from '@qh/contracts';
import { TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { FOOD_NODE_KINDS, nodesWithinRadius } from '../core/nodesIndex.js';
import { humanById } from '../core/humansIndex.js';
import { emit } from '../core/events.js';
import { gateCovenant } from '../covenant/checker.js';
import { createMindRequest } from '../mind/triggers.js';
import type { CovenantRule } from '@qh/contracts';
import type { ActionInstance, Human, PlanStep, TargetRef } from './model.js';
import { clamp100, round3, stageAtLeast, stageFor, ageOf } from './model.js';
import { addItem, addItemForce, carriedUnits, carryCapacity, countItem, haveAll, NUTRITION, RAW, removeItem, takeAll } from './items.js';
import { STRUCTURE_DEFS, createStructure, siteMissing, siteRequired, type StructureKind, type StructureState, recordBurnedStructure } from '../build/basic.js';
import { depositToSite, planSite, siteShortfall } from '../build/sites.js';
import { craftBonusFor, craftTicksFor, dockNear } from '../build/effects.js';
import { injure, makeIll } from './needs.js';
import { grant, tryDiscover, tryTeach } from '../tech/discoveries.js';
import { bumpRelationshipText, ensureTie, getRegardRaw, keepCompany, respectOf, setBond, tieBetween } from '../social/relationships.js';
import { makePeace } from '../social/quarrel.js';
import { coinBondWord } from '../lexicon/coin.js';
import { armful, openGround, sleepsOn, standClear } from './days.js';
import { biomeNameOf, forgetPaths, pathFinderFor } from './path.js';
import { wholeAction } from '../core/shapes.js';

/** Which tile an action happens at (null = where you stand). */
// Id lookups for tiles: maps keyed by array identity + length (a push or a
// replaced array rebuilds the index), so targetTile is O(1) on big maps.
const nodeIndex = new WeakMap<WorldState, { arr: WorldState['nodes']; len: number; map: Map<number, WorldState['nodes'][number]> }>();
function nodeById(state: WorldState, id: number | undefined): WorldState['nodes'][number] | undefined {
  let hit = nodeIndex.get(state);
  if (!hit || hit.arr !== state.nodes || hit.len !== state.nodes.length) {
    const map = new Map<number, WorldState['nodes'][number]>();
    for (const n of state.nodes) map.set(n.id, n);
    hit = { arr: state.nodes, len: state.nodes.length, map };
    nodeIndex.set(state, hit);
  }
  return id === undefined ? undefined : hit.map.get(id);
}

const structureIndex = new WeakMap<WorldState, { arr: WorldState['structures']; len: number; map: Map<number, WorldState['structures'][number]> }>();
function structureById(state: WorldState, id: number | undefined): WorldState['structures'][number] | undefined {
  let hit = structureIndex.get(state);
  if (!hit || hit.arr !== state.structures || hit.len !== state.structures.length) {
    const map = new Map<number, WorldState['structures'][number]>();
    for (const s of state.structures) map.set(s.id, s);
    hit = { arr: state.structures, len: state.structures.length, map };
    structureIndex.set(state, hit);
  }
  return id === undefined ? undefined : hit.map.get(id);
}

export function targetTile(state: WorldState, t: TargetRef | null, h: Human): [number, number] | null {
  if (!t) return null;
  if (t.kind === 'human') {
    if (t.id === undefined) return null;
    const other = humanById(state, t.id);
    return other ? [other.x, other.y] : null;
  }
  if (t.kind === 'node') {
    const node = nodeById(state, t.id);
    return node ? [node.x, node.y] : [h.x, h.y];
  }
  if (t.kind === 'structure') {
    const s = structureById(state, t.id);
    return s ? [s.x, s.y] : null;
  }
  if (t.kind === 'landmark') {
    const l = state.map!.landmarks.find((o) => o.id === t.id);
    return l ? [l.x, l.y] : null;
  }
  if (t.kind === 'artifact') {
    const a = state.artifacts.find((o) => o.id === t.id);
    return a ? [a.x, a.y] : null;
  }
  if (t.kind === 'tile') return [t.x, t.y];
  return null;
}

export interface ActionRule {
  minStage: LifeStage;
  /** may this action start at all (ignoring location)? */
  requires: (state: WorldState, h: Human, t: TargetRef | null) => boolean;
  duration: (state: WorldState, h: Human, t: TargetRef | null) => number;
  /** work ticks after arrival */
  work: (state: WorldState, h: Human, t: TargetRef | null) => number;
  /** range in tiles within which the action can be performed */
  range?: number;
}

const WATER_BIOMES = new Set(['river', 'ford', 'lake', 'shallows', 'ocean', 'marsh']);

export function isWaterTile(state: WorldState, x: number, y: number): boolean {
  const size = state.map!.size;
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  return WATER_BIOMES.has(biomeNameOf(state.map!.biome[y * size + x]!)) || covered(state, x, y);
}

/** Land tiles adjacent to fresh water: where DRINK and FISH happen. */
export function waterAccessTiles(state: WorldState): Array<[number, number]> {
  const size = state.map!.size;
  const out: Array<[number, number]> = [];
  const seen = new Set<string>();
  const add = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    if (isWaterTile(state, x, y)) return;
    const key = `${x}:${y}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push([x, y]);
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (isWaterTile(state, x, y)) continue;
      const fresh =
        isWaterTile(state, x + 1, y) || isWaterTile(state, x - 1, y) || isWaterTile(state, x, y + 1) || isWaterTile(state, x, y - 1);
      if (!fresh) continue;
      if (biomeNameOf(state.map!.biome[y * size + x]!) === 'ocean') continue;
      add(x, y);
    }
  // C-EXODUS: revealed hidden water and built wells are permanent water sources.
  for (const [sx, sy] of waterSourceTiles(state)) {
    add(sx, sy);
    add(sx + 1, sy);
    add(sx - 1, sy);
    add(sx, sy + 1);
    add(sx, sy - 1);
  }
  return out;
}

export function nearestOf(list: Array<[number, number]>, x: number, y: number, maxDist = Infinity): [number, number] | null {
  let best: [number, number] | null = null;
  let bestD = maxDist;
  for (const [lx, ly] of list) {
    const d = Math.hypot(lx - x, ly - y);
    if (d < bestD) {
      bestD = d;
      best = [lx, ly];
    }
  }
  return best;
}

export const NODE_FOR_ITEM: Partial<Record<ItemKind, string[]>> = {
  berries: ['berry_bush'],
  fruit: ['fruit_tree', 'wonder_tree'],
  grain: ['wild_grain'],
  roots: ['roots'],
  eggs: ['eggs'],
  wood: ['timber'],
  stone: ['stone'],
  flint: ['flint'],
  reeds: ['reeds'],
  clay: ['clay'],
  fish: ['fish'],
};

export function nodesOf(state: WorldState, kinds: string[]): Array<{ id: number; kind: string; x: number; y: number; qty: number }> {
  return state.nodes.filter((n) => kinds.includes(n.kind) && n.qty > 0);
}

export function hasDiscovery(h: Human, d: Discovery): boolean {
  return h.knowledge.includes(d);
}

function remember(h: Human, text: string): void {
  h.recentMoments = [...h.recentMoments, text].slice(-8);
}

/** R5.4/R5.5: opposite-sex adult, unmarried, and not a parent/child/sibling. */
function partnerEligible(state: WorldState, h: Human, other: Human): boolean {
  if (!other.alive || other.id === h.id) return false;
  if (stageFor(ageOf(other, state.tick)) !== 'adult') return false;
  if (stageFor(ageOf(h, state.tick)) !== 'adult') return false;
  if (h.partnerId !== null || other.partnerId !== null) return false;
  if (other.sex === h.sex) return false;
  if (other.parents.includes(h.id) || h.parents.includes(other.id)) return false;
  const shared = h.parents.filter((p) => p !== null && other.parents.includes(p));
  if (shared.length > 0) return false;
  return true;
}

function partnerAt(state: WorldState, h: Human, target: TargetRef | null, radius = 2): Human | null {
  if (target?.kind === 'human' && typeof target.id === 'number') {
    const t = state.humans.find((o) => o.id === target.id);
    if (t && partnerEligible(state, h, t)) return t;
  }
  return (
    state.humans
      .filter((o) => partnerEligible(state, h, o) && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= radius)
      .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)) || a.id - b.id)[0] ?? null
  );
}

function migrationDestination(state: WorldState, h: Human): [number, number] | null {
  // A short walk outward from home to dry, free land; deterministic by id.
  const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  for (let step = 8; step <= 16; step++) {
    for (let i = 0; i < dirs.length; i++) {
      const [dx, dy] = dirs[(i + h.id) % dirs.length]!;
      const x = h.homeX + dx * step;
      const y = h.homeY + dy * step;
      if (isWaterTile(state, x, y)) continue;
      if (state.structures.some((s) => s.x === x && s.y === y)) continue;
      return [x, y];
    }
  }
  return null;
}

export const CRAFT_RECIPES: Record<string, { needs: Array<{ item: ItemKind; qty: number }>; discovery: Discovery | null; ticks: number }> = {
  stone_knife: { needs: [{ item: 'flint', qty: 1 }], discovery: 'STONE_TOOLS', ticks: 2 },
  axe: { needs: [{ item: 'flint', qty: 1 }, { item: 'wood', qty: 1 }], discovery: 'STONE_TOOLS', ticks: 3 },
  spear: { needs: [{ item: 'wood', qty: 1 }, { item: 'flint', qty: 1 }], discovery: 'SPEAR', ticks: 3 },
  basket: { needs: [{ item: 'reeds', qty: 4 }], discovery: 'BASKETRY', ticks: 3 },
  pot: { needs: [{ item: 'clay', qty: 3 }], discovery: 'POTTERY', ticks: 4 },
  cloak: { needs: [{ item: 'reeds', qty: 6 }], discovery: 'WEAVING', ticks: 6 },
};

const RECIPES = Object.entries(CRAFT_RECIPES) as Array<[ItemKind, (typeof CRAFT_RECIPES)[string]]>;
/** C-DAYS §3: the first thing they know how to make, can pay for and do not have. */
function toMake(h: Human): (typeof RECIPES)[number] | null {
  return (
    RECIPES.find(
      ([item, recipe]) => (!recipe.discovery || hasDiscovery(h, recipe.discovery)) && countItem(h, item) === 0 && haveAll(h, recipe.needs),
    ) ?? null
  );
}

/** C-DAYS §3: who knows neither fire nor stone tools yet can knock stones together and see what comes of it. */
function canTryClay(h: Human): boolean {
  return hasDiscovery(h, 'FIRE') && !hasDiscovery(h, 'POTTERY') && countItem(h, 'clay') > 0;
}

function canTryThingsOut(h: Human): boolean {
  return (countItem(h, 'flint') > 0 || countItem(h, 'stone') >= 2) && !(hasDiscovery(h, 'FIRE') && hasDiscovery(h, 'STONE_TOOLS'));
}
/** Chances of finding something out in one go at it. */
const TRIES = 3;

// Herd positions use half-tile centres. Pathfinding and people use tile indices.
export function nearbyGame(state: WorldState, h: Human, radius = 6, herdId?: number) {
  let best: WorldState['herds'][number] | undefined;
  let distance = radius + 1;
  for (const herd of state.herds) {
    if (herdId != null && herd.id !== herdId) continue;
    if (herd.domesticated || herd.kind === 'wolf' || herd.size <= 2) continue; // hunters leave a pair to breed
    const d = Math.max(Math.abs(Math.floor(herd.x) - h.x), Math.abs(Math.floor(herd.y) - h.y));
    if (d < distance) {
      best = herd;
      distance = d;
    }
  }
  return best;
}

export const CRAFT_TICKS = 12;

export const ACTION_RULES: Record<ActionKind, ActionRule> = {
  MOVE: { minStage: 'infant', requires: () => true, duration: () => 0, work: () => 0 },
  // C-DAYS §2: the time goes into the walk; with nowhere to go, into looking around.
  WANDER: { minStage: 'child', requires: () => true, duration: () => 6, work: (_s, _h, t) => (t ? 2 : 6) },
  EXPLORE: { minStage: 'child', requires: () => true, duration: () => 30, work: (_s, _h, t) => (t ? 6 : 30) },
  // ext: r6 C-SUMMIT §3
  CLIMB: { minStage: 'adolescent', requires: () => true, duration: () => 6, work: () => 6, range: 1 },
  CROSS: { minStage: 'child', requires: (s, h) => crossAllowed(s, h), duration: () => 4, work: () => 4 },
  FLEE: { minStage: 'child', requires: () => true, duration: () => 6, work: () => 6 },
  MIGRATE: { minStage: 'adult', requires: (_s, h) => (h.status ?? 'free') === 'free', duration: () => 1, work: () => 18, range: 0 },
  DRINK: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 3, range: 1 },
  EAT: { minStage: 'child', requires: (s, h, t) => canEat(s, h, t), duration: () => 1, work: () => 3, range: 2 },
  // C-DAYS §1: in under the roof or up to the fire, and then until they have slept enough (see tickAction).
  SLEEP: { minStage: 'infant', requires: () => true, duration: () => 1, work: () => 48, range: 1 },
  REST: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6 },
  SIT: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6, range: 2 },
  // C-SURVIVAL §6: step in under the roof (a roof shelters one tile around it; a fire warms two).
  WARM: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6, range: 1 },
  FORAGE: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 12, range: 1 },
  HUNT: {
    minStage: 'adolescent',
    requires: (s, h) =>
      (hasDiscovery(h, 'STONE_TOOLS') || countItem(h, 'spear') > 0 || countItem(h, 'stone_knife') > 0) &&
      nearbyGame(s, h) !== undefined,
    duration: () => 1,
    work: (_s, h) => 18 - Math.round(12 * h.skills.hunting / 100),
    range: 2,
  },
  FISH: {
    minStage: 'child',
    requires: (s, h, target) => {
      if (!hasDiscovery(h, 'FISHING')) return false;
      if (target?.kind === 'node') {
        const node = nodeById(s, target.id);
        return node?.kind === 'fish' && node.qty > 0;
      }
      return s.nodes.some(n => n.kind === 'fish' && n.qty > 0);
    },
    duration: () => 1,
    work: () => 6,
    range: 1,
  },
  PLANT: {
    minStage: 'adult',
    requires: (s, h) =>
      hasDiscovery(h, 'FARMING') &&
      hasSeed(s, h) &&
      s.structures.some((x) => x.kind === 'field' && x.builtTick !== null && typeof x.data.plantedDay !== 'number'),
    duration: () => 1,
    work: () => 24,
    range: 2,
  },
  TEND: { minStage: 'child', requires: (s) => s.structures.some((x) => x.kind === 'field'), duration: () => 1, work: () => 18, range: 2 },
  HARVEST: { minStage: 'child', requires: (s) => s.structures.some((x) => x.kind === 'field' && x.data.ripe === 1), duration: () => 1, work: () => 18, range: 2 },
  HERD: { minStage: 'adult', requires: (s, h) => hasDiscovery(h, 'DOMESTICATION') && s.structures.some((x) => x.kind === 'pen'), duration: () => 1, work: () => 24, range: 4 },
  COOK: {
    minStage: 'child',
    requires: (s, h) =>
      hasDiscovery(h, 'COOKING') &&
      (countItem(h, 'meat') > 0 || countItem(h, 'fish') > 0) &&
      s.structures.some((x) => x.kind === 'fire_pit' && x.litUntilTick !== null && x.litUntilTick > s.tick),
    duration: () => 1,
    work: () => 12,
    range: 2,
  },
  GATHER_WOOD: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 12, range: 1 },
  GATHER_STONE: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 12, range: 1 },
  GATHER_REEDS: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 12, range: 1 },
  GATHER_CLAY: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 12, range: 1 },
  CRAFT: {
    minStage: 'child',
    requires: (_s, h) => toMake(h) !== null || canTryThingsOut(h) || canTryClay(h),
    duration: () => CRAFT_TICKS,
    work: (s, h) => {
      const making = toMake(h);
      return making ? craftTicksFor(s, h, making[0], CRAFT_TICKS) : CRAFT_TICKS;
    },
  },
  // C-STRUCTURES: work counts builder-ticks; one BUILD stint is at most 30 (see tickBuild).
  BUILD: { minStage: 'adult', requires: (s, h, t) => hasBuildWork(s, h, t), duration: () => 1, work: () => 30, range: 1 },
  REPAIR: { minStage: 'child', requires: (s) => s.structures.some((x) => x.builtTick !== null && x.condition < 85), duration: () => 1, work: () => 12, range: 1 },
  MAKE_FIRE: { minStage: 'adult', requires: (s, h) => hasDiscovery(h, 'FIRE') && countItem(h, 'wood') > 0, duration: () => 1, work: () => 12, range: 2 },
  TEND_FIRE: {
    minStage: 'child',
    requires: (s, h) => countItem(h, 'wood') > 0 && s.structures.some((x) => x.kind === 'fire_pit' && x.builtTick !== null),
    duration: () => 1,
    work: () => 6,
    range: 2,
  },
  // C-STRUCTURES: an idol takes stone 4 (or wood 4) and 24 ticks of CARVE.
  CARVE: { minStage: 'adult', requires: (s, h) => hasDiscovery(h, 'CARVING') && countItem(h, 'stone_knife') > 0 && (countItem(h, 'stone') >= 4 || countItem(h, 'wood') >= 4), duration: () => 1, work: () => 24 },
  // C-ACTIONS: WRITE needs WRITING and stone 4 (stele) or clay 2 (tablet).
  WRITE: { minStage: 'adult', requires: (_s, h) => hasDiscovery(h, 'WRITING') && (countItem(h, 'stone') >= 4 || countItem(h, 'clay') >= 2), duration: () => 1, work: () => 18 },
  // ext: r3 C-CANON: COPY an inscription near onto a tablet (clay 2, work 6).
  COPY: {
    minStage: 'adult',
    requires: (s, h) =>
      hasDiscovery(h, 'WRITING') &&
      countItem(h, 'clay') >= 2 &&
      copyableInscriptionNear(s, h, CHECK_COPY_RANGE) !== null,
    duration: () => 1,
    work: () => 6,
  },
  // ext: r3 C-CANON: CHECK_COPY a copy tablet against its original within 2.
  CHECK_COPY: {
    minStage: 'adult',
    requires: (s, h) => hasDiscovery(h, 'WRITING') && checkableCopyNear(s, h, CHECK_COPY_RANGE) !== null,
    duration: () => 1,
    work: () => 6,
  },
  // C-ACTIONS: READ requires WRITING and an inscription within 1 (or an
  // inscription target to walk to, for the reading habit's 2-tile reach).
  READ: {
    minStage: 'child',
    requires: (s, h, t) =>
      hasDiscovery(h, 'WRITING') &&
      (inscriptionNear(s, h, 1) !== null ||
        (t?.kind === 'artifact' &&
          s.artifacts.some(
            (a) =>
              a.id === t.id &&
              (a.kind === 'tablet' || a.kind === 'stele') &&
              typeof a.text === 'string' &&
              a.text.length > 0,
          ))),
    duration: () => 1,
    work: () => 1,
    range: 1,
  },
  // C-DAYS §6: an hour, so that the hourly CONVERSE trigger finds them together and gives them something to say.
  TALK: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6, range: 2 },
  TEACH: {
    minStage: 'adult',
    requires: (s, h, t) =>
      h.knowledge.length > 0 &&
      (t?.kind === 'human'
        ? s.humans.some((o) => o.id === t.id && o.alive && ageOf(o, s.tick) >= 6)
        : s.humans.some((o) => o.id !== h.id && o.alive && ageOf(o, s.tick) >= 6 && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 3)),
    duration: () => 1,
    work: () => 6,
    range: 2,
  },
  TELL_STORY: { minStage: 'adult', requires: (s) => s.stories.length > 0, duration: () => 1, work: () => 8, range: 3 },
  PLAY: { minStage: 'infant', requires: () => true, duration: () => 1, work: () => 6, range: 3 },
  CARE: { minStage: 'adolescent', requires: () => true, duration: () => 1, work: () => 2, range: 1 },
  COURT: {
    minStage: 'adult',
    requires: (s, h, t) => partnerAt(s, h, t, 3) !== null,
    duration: () => 1,
    work: () => 6,
    range: 1,
  },
  BOND: {
    minStage: 'adult',
    requires: (s, h, t) => {
      const other = partnerAt(s, h, t, 1);
      if (!other) return false;
      const tie = tieBetween(s, h.id, other.id);
      const ra = getRegardRaw(s, h.id, other.id).affinity;
      const rb = getRegardRaw(s, other.id, h.id).affinity;
      return (tie?.familiarity ?? 0) >= 45 && ra >= 50 && rb >= 50;
    },
    duration: () => 1,
    work: () => 2,
    range: 1,
  },
  MOURN: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 12 },
  BURY: {
    minStage: 'adult',
    requires: (s) =>
      s.humans.some(
        (o) => !o.alive && o.deathCause !== null && !s.structures.some((st) => st.kind === 'grave' && st.data.bodyId === o.id),
      ),
    duration: () => 1,
    work: () => 10,
    range: 1,
  },
  PRAY: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6, range: 2 },
  // C-HABITS: from up to ten tiles away, when there is a site to walk to.
  WORSHIP: { minStage: 'child', requires: (s, h, t) => ritualSiteFor(s, h, t ? 10 : 2) !== null, duration: () => 1, work: () => 6, range: 2 },
  OFFER: { minStage: 'child', requires: (s, h, t) => ritualSiteFor(s, h, t ? 10 : 2) !== null, duration: () => 1, work: () => 2, range: 2 },
  PREACH: { minStage: 'adult', requires: () => true, duration: () => 1, work: () => 8, range: 4 },
  PROPHESY: { minStage: 'adult', requires: () => true, duration: () => 1, work: () => 8, range: 4 },
  OBSERVE_SKY: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 12 },
  INSPECT: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6, range: 1 },
  BREAK: { minStage: 'adult', requires: () => true, duration: () => 1, work: () => 12, range: 1 },
  LOOK_REFLECTION: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6, range: 1 },
  SIT_BY_WATER: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 6, range: 1 },
  DIG: { minStage: 'adult', requires: () => true, duration: () => 1, work: () => 18, range: 1 },
  ARGUE: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 4, range: 2 },
  FIGHT: { minStage: 'child', requires: () => true, duration: () => 1, work: () => 4, range: 1 },
  THROW_STONE: { minStage: 'adolescent', requires: (_s, h) => countItem(h, 'stone') > 0, duration: () => 1, work: () => 2, range: 6 },
  DEFEND: { minStage: 'adolescent', requires: () => true, duration: () => 1, work: () => 4, range: 1 },
  INCITE: { minStage: 'adult', requires: () => true, duration: () => 1, work: () => 6, range: 4 },
  JOIN_MOB: {
    minStage: 'child',
    requires: (s, h) =>
      (s.pendingMob !== null && !s.pendingMob.joined.includes(h.id)) ||
      s.mobs.some((m) => m.active && !m.memberIds.includes(h.id) && m.targetId !== h.id),
    duration: () => 1,
    work: () => 4,
    range: 8,
  },
  // ext: r2 C-PERSECUTION
  MARK_DOOR: { minStage: 'adult', requires: () => true, duration: () => 1, work: () => 1, range: 4 },
  BURN: { minStage: 'adult', requires: (_s, h) => h.knowledge.includes('FIRE'), duration: () => 1, work: () => 2, range: 4 },
};

export function canStart(state: WorldState, h: Human, kind: ActionKind, target: TargetRef | null): boolean {
  const rule = ACTION_RULES[kind];
  if (!rule) return false;
  if (!h.alive) return false;
  if (!stageAtLeast(stageFor(ageOf(h, state.tick)), rule.minStage)) return false;
  try {
    return rule.requires(state, h, target);
  } catch {
    return false;
  }
}

// Only attempted, failed trips count. A river behind the traveller or a
// passable ford along the way cannot teach them to build a raft.
function riverObstacle(state: WorldState, h: Human, dest: [number, number] | null): void {
  if (!dest || !state.map || hasDiscovery(h, 'RAFT') || countItem(h, 'wood') === 0) return;
  const dx = dest[0] - h.x, dy = dest[1] - h.y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const {size, biome} = state.map;
  if (steps > size || dest[0] < 0 || dest[1] < 0 || dest[0] >= size || dest[1] >= size) return;
  for (let i = 1; i <= steps; i++) {
    const x = Math.round(h.x + dx * i / steps), y = Math.round(h.y + dy * i / steps);
    if (pathFinderFor(state).passable(x, y)) continue;
    const type = biomeNameOf(biome[y * size + x]!);
    if (type === 'river' || type === 'ford') tryDiscover(state, h, 'blocked_by_river', {});
    return;
  }
}

/** Can this person actually walk to the target? (unreachable targets trap the AI) */
export function canReachTarget(state: WorldState, h: Human, kind: ActionKind, target: TargetRef | null): boolean {
  if (!target) return true;
  const tile = targetTile(state, target, h);
  if (!tile) return false;
  const rule = ACTION_RULES[kind];
  // MOVE promises that exact tile. Landing on a nearby bank is not a crossing.
  const dest = kind === 'MOVE'
    ? (pathFinderFor(state).passable(tile[0], tile[1]) ? tile : null)
    : nearestPassable(state, tile, rule?.range ?? 0);
  if (!dest) return false;
  if (kind === 'FISH') {
    if (Math.max(Math.abs(dest[0] - tile[0]), Math.abs(dest[1] - tile[1])) > 1) return false;
    if (Math.max(Math.abs(tile[0] - h.x), Math.abs(tile[1] - h.y)) <= 1) return true;
    return pathFinderFor(state).find([h.x, h.y], dest) !== null;
  }
  if (Math.max(Math.abs(dest[0] - h.x), Math.abs(dest[1] - h.y)) <= (rule?.range ?? 0)) return true;
  return pathFinderFor(state).find([h.x, h.y], dest) !== null;
}

export function startAction(state: WorldState, h: Human, kind: ActionKind, target: TargetRef | null): boolean {
  if (h.action) return false;
  if (!canStart(state, h, kind, target)) return false;
  if (target?.kind === 'structure' && exclusiveWork.has(kind)) {
    const id = target.id;
    const site = state.structures.find(s => s.id === id);
    if (!site || Math.max(Math.abs(site.x-h.homeX), Math.abs(site.y-h.homeY)) > WORK_REACH || occupied(state, h, site.id)) return false;
  }
  const game = kind === 'HUNT' ? nearbyGame(state, h) : undefined;
  if (game) target = { kind: 'tile', x: Math.floor(game.x), y: Math.floor(game.y) };
  if (!canReachTarget(state, h, kind, target)) {
    riverObstacle(state, h, targetTile(state, target, h));
    return false;
  }
  // A known rule may stop the deed before it starts (C-COVENANT).
  const verdict = gateCovenant(state, h, kind, target, (rule) => askKeepRule(state, h, rule));
  if (verdict === 'block') return false;
  const rule = ACTION_RULES[kind];
  const work = rule.work(state, h, target);
  h.action = wholeAction({ kind, target, startedTick: state.tick, durationTicks: work, data: game ? { herdId: game.id } : {} });
  reserveWork(state, h);
  // C-DAYS §4: any stale begun step was interrupted; normal completion marks
  // the exact step done through the action's planIndex.
  for (const step of h.planSteps) if (step.fate === 'begun') step.fate = 'dropped';
  h.recentActions.push({ kind, tick: state.tick });
  h.actionCounts[kind] = (h.actionCounts[kind] ?? 0) + 1;
  if (h.recentActions.length > 40) h.recentActions.shift();
  return true;
}

/**
 * FOCAL and ACTIVE people decide for themselves, at most once per rule a day.
 * The DECIDE request carries the rule; a "keep" choice excludes the deed.
 */
function askKeepRule(state: WorldState, h: Human, rule: CovenantRule): void {
  const day = Math.floor(state.tick / 144);
  const already = state.mindRequests.some(
    (r) =>
      r.kind === 'DECIDE' &&
      r.subjects[0] === h.id &&
      r.payload.ruleId === rule.id &&
      Math.floor(r.createdTick / 144) === day,
  );
  if (already) return;
  void day;
  createMindRequest(
    state,
    'DECIDE',
    [h],
    {
      ruleId: rule.id,
      action: rule.action,
      ruleText: rule.text,
      deadlineTick: state.tick + 12,
    },
    { priority: 1 },
  );
}

/** Force an action even if one is running (used by habits and plans). */
export function replaceAction(state: WorldState, h: Human, kind: ActionKind, target: TargetRef | null): boolean {
  h.action = null;
  h.path = null;
  h.pathIndex = 0;
  return startAction(state, h, kind, target);
}

export interface ActionOutcome {
  kind: ActionKind;
  target: TargetRef | null;
  completed: boolean;
}
const underWay: ActionOutcome = { kind: 'REST', target: null, completed: false };
/** Not finished, or broken off. It is looked at straight away and kept by nobody, so it is always the same object. */
function notDone(a: ActionInstance): ActionOutcome {
  underWay.kind = a.kind;
  underWay.target = a.target;
  return underWay;
}

function markPlan(h: Human, a: ActionInstance, done: boolean): void {
  const idx = a.data?.planIndex;
  if (typeof idx !== 'number') return;
  const step = h.planSteps[idx];
  if (step && step.fate === 'begun') step.fate = done ? 'done' : 'dropped';
}

/** Reused coordinate pairs for the per-tick destination work; they never leave this call. */
const RAW_DEST: [number, number] = [0, 0];
const REACH_DEST: [number, number] = [0, 0];
const SITE_DEST: [number, number] = [0, 0];

/** Advance the current action by one tick. */
export function tickAction(state: WorldState, h: Human, walk: (h: Human, to: [number, number], state: WorldState) => boolean): ActionOutcome | null {
  const a = h.action;
  if (!a) return null;
  const rule = ACTION_RULES[a.kind];
  if (!rule) {
    markPlan(h, a, false);
    h.action = null;
    return null;
  }
  let rawDest: [number, number] | null;
  if (a.kind === 'HUNT' && a.data?.herdId != null) {
    const game = state.herds.find(g => g.id === a.data?.herdId);
    if (!game || game.domesticated || game.size <= 0 || Math.max(Math.abs(game.x-h.x),Math.abs(game.y-h.y)) > 8) {
      markPlan(h, a, false);
      h.action = null;
      emit(state, 'human.hunt_failed', { humanId: h.id, herdId: game?.id ?? null, kind: game?.kind ?? null });
      return notDone(a);
    }
    RAW_DEST[0] = Math.floor(game.x);
    RAW_DEST[1] = Math.floor(game.y);
    rawDest = RAW_DEST;
  } else if (a.target && a.target.kind !== 'human' && typeof a.data?.destX === 'number' && typeof a.data?.destY === 'number') {
    RAW_DEST[0] = a.data.destX;
    RAW_DEST[1] = a.data.destY;
    rawDest = RAW_DEST;
  } else {
    const found = targetTile(state, a.target, h);
    if (found) {
      RAW_DEST[0] = found[0];
      RAW_DEST[1] = found[1];
      if (a.target && a.target.kind !== 'human') {
        (a.data ??= {}).destX = found[0];
        (a.data ??= {}).destY = found[1];
      }
      rawDest = RAW_DEST;
    } else rawDest = null;
  }
  const range = rule.range ?? 0;
  let dest: [number, number] | null = null;
  if (rawDest) {
    if (Math.max(Math.abs(rawDest[0] - h.x), Math.abs(rawDest[1] - h.y)) <= range && pathFinderFor(state).passable(rawDest[0], rawDest[1])) {
      dest = rawDest;
    } else if (a.kind === 'MOVE') {
      dest = rawDest;
    } else {
      const found = nearestPassable(state, rawDest, range);
      if (found) {
        REACH_DEST[0] = found[0];
        REACH_DEST[1] = found[1];
        dest = REACH_DEST;
      }
    }
  }
  if (rawDest && !dest && Math.max(Math.abs(rawDest[0] - h.x), Math.abs(rawDest[1] - h.y)) > range) {
    markPlan(h, a, false);
    h.action = null;
    return notDone(a);
  }
  // A bank tile is already one tile from the school. Do not apply reach twice.
  const reach = a.kind === 'FISH' ? rawDest : dest;
  if (dest && reach && Math.max(Math.abs(reach[0] - h.x), Math.abs(reach[1] - h.y)) > range) {
    const px = h.x;
    const py = h.y;
    if (!walk(h, dest, state)) {
      // C-TECH RAFT: a walk stopped by the river while carrying wood.
      riverObstacle(state, h, dest);
      markPlan(h, a, false);
      h.action = null;
      return notDone(a);
    }
    // C-SURVIVAL: a walk that does not move anyone for six ticks is dropped.
    const still = h.x === px && h.y === py ? Number(a.data?.still ?? 0) + 1 : 0;
    (a.data ??= {}).still = still;
    if (still >= 6) {
      markPlan(h, a, false);
      h.action = null;
      h.path = null;
      h.pathIndex = 0;
    }
    return notDone(a);
  }
  // They are there: the way is behind them.
  h.path = null;
  h.pathIndex = 0;
  // C-DAYS §7: having got there, they take a place of their own beside whoever is there already.
  if (a.data?.settled !== 1 && a.kind !== 'MOVE' && a.kind !== 'FLEE') {
    const site = a.kind === 'BUILD' && !rawDest ? structureNeedingWork(state, h) : null;
    if (site) {
      SITE_DEST[0] = site.x;
      SITE_DEST[1] = site.y;
    }
    standClear(state, h, site ? SITE_DEST : rawDest, range);
    (a.data ??= {}).settled = 1;
  }
  // C-STRUCTURES: building accrues one builder-tick per tick worked.
  if (a.kind === 'BUILD') return tickBuild(state, h, a);
  if (a.kind === 'REPAIR') return tickRepair(state, h, a);
  if (a.kind === 'SLEEP') {
    if (sleepsOn(state, h)) return notDone(a);
    a.durationTicks = 1;
  }
  a.durationTicks -= 1;
  if (a.durationTicks > 0) return notDone(a);
  markPlan(h, a, true);
  h.action = null;
  completeAction(state, h, a.kind, a.target, typeof a.data?.herdId === 'number' ? a.data.herdId : undefined);
  if (a.kind === 'MOVE' && state.flood) arriveCarryUp(state, h);
  return { kind: a.kind, target: a.target, completed: true };
}

/** C-STRUCTURES: REPAIR restores 10% per tick worked. */
function tickRepair(state: WorldState, h: Human, a: ActionInstance): ActionOutcome {
  const s = state.structures.find(
    (x) => (a.target?.kind !== 'structure' || a.target.id === x.id) && x.builtTick !== null && x.condition < 100 && Math.max(Math.abs(x.x - h.x), Math.abs(x.y - h.y)) <= 1,
  );
  if (s) {
    s.condition = Math.min(100, s.condition + 10);
    if (s.condition >= 100) {
      markPlan(h, a, true);
      h.action = null;
      return { kind: a.kind, target: a.target, completed: true };
    }
  }
  a.durationTicks -= 1;
  if (a.durationTicks <= 0) {
    markPlan(h, a, true);
    h.action = null;
    return { kind: a.kind, target: a.target, completed: true };
  }
  return notDone(a);
}

/**
 * C-STRUCTURES: work is counted in builder-ticks — one tick of one builder is
 * 1 builder-tick, so a hut (work 30) takes one builder 30 ticks and two
 * builders 15. A stint lasts up to ACTION_RULES.BUILD.work ticks.
 */
function tickBuild(state: WorldState, h: Human, a: ActionInstance): ActionOutcome {
  let s = typeof a.data?.sid === 'number' ? state.structures.find((x) => x.id === a.data?.sid) : undefined;
  if (!s && a.target?.kind === 'structure' && typeof a.target.id === 'number') {
    s = structureById(state, a.target.id);
    if (s) (a.data ??= {}).sid = s.id;
  }
  if (!s && a.data?.sid === undefined) {
    const tileTarget = a.target?.kind === 'tile' ? a.target : null;
    if (tileTarget && canBuildWellAt(state, tileTarget.x, tileTarget.y)) {
      s =
        state.structures.find((st) => st.kind === 'well' && st.x === tileTarget.x && st.y === tileTarget.y) ??
        createStructure(state, 'well', tileTarget.x, tileTarget.y, h.id);
    } else {
      s = structureNeedingWork(state, h) ?? beginShelter(state, h) ?? undefined;
    }
    if (s) (a.data ??= {}).sid = s.id;
  }
  if (!s) {
    markPlan(h, a, false);
    h.action = null;
    return notDone(a);
  }
  if (s.builtTick !== null || s.progress >= 100) {
    // Another builder finished it while this one was still on the stint.
    markPlan(h, a, true);
    h.action = null;
    return notDone(a);
  }
  // C-REFUGE §3: once the water has reached it or the wonder was sent back,
  // nobody works on the great work any more.
  if (isGreatSite(s) && !isGreatSiteOpen(state, s)) {
    markPlan(h, a, false);
    h.action = null;
    return notDone(a);
  }
  const def = STRUCTURE_DEFS[s.kind];
  if (!def) {
    markPlan(h, a, false);
    h.action = null;
    return notDone(a);
  }
  // Legacy/test-built structures carry no material snapshot: capture it from the
  // first builder at progress 0 (the historical direct-pay path) so existing
  // fixtures keep paying once, while live sites use delivered materials.
  if (s.required === undefined) {
    const needs = s.data.brush === 1 ? [{ item: 'wood', qty: 6 }] : def.needs.map((n) => ({ item: n.item, qty: n.qty }));
    s.required = needs;
    if (s.progress === 0) {
      if (haveAll(h, needs)) {
        takeAll(h, needs);
        s.delivered = needs.map((n) => ({ item: n.item, qty: n.qty }));
      } else {
        s.delivered = [];
      }
    } else {
      s.delivered = needs.map((n) => ({ item: n.item, qty: n.qty }));
    }
  } else if (s.delivered === undefined) {
    s.delivered = [];
  }
  // A builder carrying some of what the site lacks drops it off; work waits
  // until every required unit is on site.
  if (siteMissing(s).length > 0) {
    const delivered = depositToSite(state, s, h);
    if (delivered > 0 && state.flood) creditGreatWork(state, s, h, delivered);
  }
  if (siteMissing(s).length > 0) {
    markPlan(h, a, false);
    h.action = null;
    return notDone(a);
  }
  // Count whole builder-ticks so 30 ticks of a 30-work hut lands exactly on 100%.
  const work = s.data.work ?? def.work;
  if (s.data.workTicks === undefined) s.data.workTicks = Math.round((s.progress * work) / 100);
  const ticks = s.data.workTicks + 1;
  s.data.workTicks = ticks;
  s.progress = Math.min(100, (ticks * 100) / work);
  h.skills.building = Math.min(100, h.skills.building + 0.8 / work);
  if (state.flood) creditGreatWork(state, s, h, 1);
  if (ticks >= work) {
    s.progress = 100;
    s.builtTick = state.tick;
    if (s.kind === 'raft') forgetPaths(state);
    s.builderId = h.id;
    s.delivered = siteRequired(s).map((n) => ({ item: n.item, qty: n.qty }));
    emit(state, 'structure.built', { structureId: s.id, kind: s.kind, x: s.x, y: s.y });
    if (state.flood && isGreatSite(s)) {
      const { ids, knowledge } = finishGreatWork(state, s, h);
      for (const id of ids) {
        const p = state.humans.find((x) => x.id === id);
        if (!p || !p.alive) continue;
        for (const d of knowledge) grant(state, p, d);
      }
      if (!s.refuge) askDoor(state, s);
    }
    if (s.kind === 'lean_to') tryDiscover(state, h, 'lean_to', {});
    markPlan(h, a, true);
    h.action = null;
    return { kind: a.kind, target: a.target, completed: true };
  }
  a.durationTicks -= 1;
  if (a.durationTicks <= 0) {
    // A stint that did real work is a completed plan activity; the next stint
    // is a new decision/step.
    markPlan(h, a, true);
    h.action = null;
    return { kind: a.kind, target: a.target, completed: true };
  }
  return notDone(a);
}

function adjacentNodes(state: WorldState, h: Human, kinds: string[]): Array<{ id: number; kind: string; x: number; y: number; qty: number }> {
  return nodesWithinRadius(state, h.x, h.y, 1, kinds);
}

/** What they came for, if there is any left of it; else the first of its kind beside them. */
function nodeAtHand(state: WorldState, h: Human, target: TargetRef | null, kinds: string[]): WorldState['nodes'][number] | undefined {
  const near = adjacentNodes(state, h, kinds) as WorldState['nodes'];
  return near.find((n) => target?.kind === 'node' && n.id === target.id && n.qty > 0) ?? near[0];
}

/** C-DAYS §3: takes from the place what they carry home, and says how much that was. */
function gather(state: WorldState, h: Human, item: ItemKind, node: WorldState['nodes'][number] | undefined): number {
  const pieces = armful(h, item, node?.qty ?? 0, siteShortfall(state, h, item));
  if (node) node.qty = Math.max(0, node.qty - pieces);
  addItem(state, h, item, pieces);
  return pieces;
}

function oneOf<T>(arr: T[], r: number): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
}

/**
 * C-STRUCTURES: fords flood above FORD_FLOOD_LEVEL; a built raft on a river
 * tile beside the person is the other way across.
 */
function crossAllowed(s: WorldState, h: Human): boolean {
  const day = Math.floor((36 + s.tick) / 144);
  const level = s.weatherTable[day - WARMUP_START]?.riverLevel ?? 0;
  if (s.map!.fords.length > 0 && level < FORD_FLOOD_LEVEL) return true;
  const map = s.map!;
  return s.structures.some(
    (r) =>
      r.kind === 'raft' &&
      r.builtTick !== null &&
      Math.max(Math.abs(r.x - h.x), Math.abs(r.y - h.y)) <= 2 &&
      map.riverMask[r.y * map.size + r.x] === 1,
  );
}

const beside = (h: Human, o: Human): boolean => Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 3;

/** The person an act is aimed at, if they are still there. */
function personAt(state: WorldState, h: Human, target: TargetRef | null): Human | undefined {
  const o = target?.kind === 'human' && target.id !== undefined ? humanById(state, target.id) : undefined;
  return o && o.alive && o.id !== h.id && beside(h, o) ? o : undefined;
}

export function completeAction(state: WorldState, h: Human, kind: ActionKind, target: TargetRef | null, herdId?: number): void {
  const r = state.rng['humans']!;
  const rnd = () => {
    // tiny xorshift helper on the humans stream state
    let x = r[0]! | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    r[0] = x | 0;
    return ((x >>> 0) % 100000) / 100000;
  };
  switch (kind) {
    case 'DRINK': {
      h.needs.hydration = clamp100(h.needs.hydration + 60);
      tryDiscover(state, h, 'drink', {});
      break;
    }
    case 'EAT': {
      // C-FOOD: eat from own basket, a named store, nearby store or household member.
      const food = eatFromSources(state, h, target);
      if (food) {
        h.needs.satiety = clamp100(h.needs.satiety + (NUTRITION[food] ?? 5));
        if (RAW.has(food) && rnd() < 0.05) makeIll(state, h, 4);
        tryDiscover(state, h, 'eat_raw', {});
      }
      break;
    }
    case 'REST': {
      h.needs.energy = clamp100(h.needs.energy + 20);
      break;
    }
    case 'SIT': {
      h.needs.energy = clamp100(h.needs.energy + 5);
      h.emotionBias = Math.min(20, h.emotionBias + 1);
      break;
    }
    case 'WARM': {
      // Only a fire or real shelter restores warmth; standing in the open does not.
      const warm = state.structures.some(
        (s) =>
          ((s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick) || ['lean_to', 'hut'].includes(s.kind)) &&
          Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 2,
      ) || state.map!.landmarks.some((l) => l.kind === 'echo_cave' && Math.max(Math.abs(l.x - h.x), Math.abs(l.y - h.y)) <= 2);
      h.needs.warmth = clamp100(h.needs.warmth + (warm ? 20 : 1));
      break;
    }
    case 'FORAGE': {
      // r7: from the place they went to. Up to 2.1.1 from whichever stood beside them, and one in three who wanted seed came home with berries.
      const node = nodeAtHand(state, h, target, FOOD_NODE_KINDS);
      if (node) {
        node.qty = Math.max(0, node.qty - 1);
        const item = node.kind === 'berry_bush' ? 'berries' : node.kind === 'fruit_tree' || node.kind === 'wonder_tree' ? 'fruit' : node.kind === 'wild_grain' ? 'grain' : node.kind === 'roots' ? 'roots' : 'eggs';
        // C-MIRACLES: a blessed season gives half again.
        const plenty = Math.ceil((8 + Math.floor(h.skills.foraging / 25)) * harvestMultiplier(state, h));
        // C-DAYS §3: nobody throws a stone away for a ninth handful of berries; four always fit.
        addItem(state, h, item as ItemKind, Math.min(plenty, Math.max(4, carryCapacity(h) - carriedUnits(h))));
        h.skills.foraging = Math.min(100, h.skills.foraging + 0.25);
        h.needs.satiety = clamp100(h.needs.satiety + 5);
      }
      break;
    }
    case 'HUNT': {
      const prey = nearbyGame(state, h, 2, herdId);
      if (prey) {
        recordRoleAct(h, 'HUNT', state.tick);
        const spear = countItem(h, 'spear') > 0;
        const p = 0.15 + 0.4 * (h.skills.hunting / 100) + (spear ? 0.25 : 0);
        if (rnd() < p) {
          prey.size = Math.max(0, prey.size - 1);
          addItemForce(state, h, 'meat', spear ? 3 : 2);
          h.skills.hunting = Math.min(100, h.skills.hunting + 0.5);
          emit(state, 'human.hunted', { humanId: h.id, herdId: prey.id, kind: prey.kind, meat: spear ? 3 : 2, x: h.x, y: h.y });
          remember(h, 'You brought down game.');
        } else {
          // C-TECH SPEAR: the one that got away teaches the point.
          tryDiscover(state, h, 'hunt_fail', {});
          emit(state, 'human.hunt_failed', { humanId: h.id, herdId: prey.id, kind: prey.kind });
        }
      } else {
        tryDiscover(state, h, 'hunt_fail', {});
        emit(state, 'human.hunt_failed', { humanId: h.id, herdId: null, kind: null });
      }
      break;
    }
    case 'FISH': {
      const node = nodeAtHand(state, h, target, ['fish']);
      if (node && node.qty > 0 && rnd() < 0.3 + 0.4 * (h.skills.fishing / 100)) {
        node.qty -= 1;
        // C-CONSTRUCTION: a dock or raft makes landing the catch easier.
        const catchQty = dockNear(state, h) ? 4 : 3;
        addItem(state, h, 'fish', catchQty);
        h.skills.fishing = Math.min(100, h.skills.fishing + (dockNear(state, h) ? 0.6 : 0.4));
        emit(state, 'human.fished', { humanId: h.id, nodeId: node.id, qty: catchQty, x: h.x, y: h.y });
        tryDiscover(state, h, 'drink', {});
      } else {
        emit(state, 'human.fish_failed', { humanId: h.id });
      }
      break;
    }
    case 'COOK': {
      const fire = state.structures.find(
        (s) => s.kind === 'fire_pit' && s.litUntilTick !== null && s.litUntilTick > state.tick && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 2,
      );
      if (fire) {
        let cooked: ItemKind | null = null;
        if (removeItem(h, 'meat', 1)) {
          addItemForce(state, h, 'cooked_meat', 1);
          cooked = 'cooked_meat';
        } else if (removeItem(h, 'fish', 1)) {
          addItemForce(state, h, 'cooked_fish', 1);
          cooked = 'cooked_fish';
        }
        if (cooked) emit(state, 'human.cooked', { humanId: h.id, item: cooked, x: h.x, y: h.y });
      }
      break;
    }
    case 'GATHER_WOOD':
      gather(state, h, 'wood', nodeAtHand(state, h, target, ['timber']));
      break;
    case 'GATHER_STONE': {
      const node = nodeAtHand(state, h, target, ['stone', 'flint']);
      const pieces = gather(state, h, node?.kind === 'flint' ? 'flint' : 'stone', node);
      for (let i = 0; i < pieces; i++) tryDiscover(state, h, 'flint', {});
      break;
    }
    case 'GATHER_REEDS': {
      const pieces = gather(state, h, 'reeds', nodeAtHand(state, h, target, ['reeds']));
      if (pieces > 0) tryDiscover(state, h, 'reeds', {});
      break;
    }
    case 'GATHER_CLAY': {
      const pieces = gather(state, h, 'clay', nodeAtHand(state, h, target, ['clay']));
      if (pieces > 0 && state.structures.some(s => s.kind === 'fire_pit' && s.builtTick !== null &&
        (s.litUntilTick ?? 0) > state.tick && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 3)) tryDiscover(state, h, 'clay', {});
      break;
    }
    case 'CRAFT': {
      const making = toMake(h);
      if (making) {
        const [item, recipe] = making;
        takeAll(h, recipe.needs);
        // C-CONSTRUCTION: a kiln fires an extra pot from the same clay.
        addItemForce(state, h, item, 1 + craftBonusFor(state, h, item));
        h.skills.crafting = Math.min(100, h.skills.crafting + 0.5);
        tryDiscover(state, h, item === 'pot' ? 'clay' : 'flint', {});
      } else if (canTryClay(h)) {
        removeItem(h, 'clay', 1);
        tryDiscover(state, h, 'clay', {});
      } else if (canTryThingsOut(h)) {
        for (let i = 0; i < TRIES; i++) tryDiscover(state, h, 'flint', {});
      }
      break;
    }
    case 'MAKE_FIRE': {
      const pit = state.structures.find(
        (s) => s.kind === 'fire_pit' && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 2,
      );
      if (pit) {
        if (pit.builtTick === null) {
          if (haveAll(h, STRUCTURE_DEFS.fire_pit.needs)) {
            takeAll(h, STRUCTURE_DEFS.fire_pit.needs);
            pit.progress = 100;
            pit.builtTick = state.tick;
            emit(state, 'structure.built', { structureId: pit.id, kind: 'fire_pit', x: pit.x, y: pit.y });
          }
        }
        if (removeItem(h, 'wood', 1)) {
          pit.litUntilTick = state.tick + 36;
          tryDiscover(state, h, 'flint', {});
        }
      } else if (removeItem(h, 'wood', 1)) {
        const created = createStructure(state, 'fire_pit', ...openGround(state, h, 'fire'), h.id);
        created.progress = 100;
        created.builtTick = state.tick;
        created.litUntilTick = state.tick + 36;
        emit(state, 'structure.built', { structureId: created.id, kind: 'fire_pit', x: created.x, y: created.y });
        tryDiscover(state, h, 'flint', {});
      }
      break;
    }
    case 'TEND_FIRE': {
      const pit = state.structures.find(
        (s) => s.kind === 'fire_pit' && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 2,
      );
      if (pit && removeItem(h, 'wood', 1)) pit.litUntilTick = Math.max(pit.litUntilTick ?? 0, state.tick + 36);
      break;
    }
    case 'TELL_STORY': {
      // C-STORY: TELL_STORY asks for a RETELL to the listeners within 3 who need it.
      const pick = bestStoryToTell(state, h, 3);
      if (pick) requestRetell(state, h, pick.story, pick.listeners);
      break;
    }
    case 'WRITE': {
      // C-STORY: the writer's version becomes a stele or tablet, word for word.
      writeInscription(state, h);
      break;
    }
    case 'COPY': {
      // ext: r3 C-CANON: copy an inscription near onto a tablet, with drift.
      const parent = copyableInscriptionNear(state, h, CHECK_COPY_RANGE);
      if (parent) copyInscription(state, h, parent);
      break;
    }
    case 'CHECK_COPY': {
      // ext: r3 C-CANON: compare a copy with its original; fix or stay silent.
      const pair = checkableCopyNear(state, h, CHECK_COPY_RANGE);
      if (pair) checkCopy(state, h, pair.tablet, pair.original);
      break;
    }
    case 'READ': {
      const targeted =
        target?.kind === 'artifact'
          ? state.artifacts.find(
              (a) =>
                a.id === target.id &&
                (a.kind === 'tablet' || a.kind === 'stele') &&
                typeof a.text === 'string' &&
                a.text.length > 0,
            )
          : undefined;
      const stone = targeted ?? inscriptionNear(state, h, 1);
      if (stone) readInscription(state, h, stone);
      break;
    }
    case 'TEND': {
      // C-CONSTRUCTION/C-FARM: tending a growing field adds a little to its harvest.
      const field = nearestField(state, h, target?.kind === 'structure' ? target.id : undefined);
      if (field && typeof field.data.plantedDay === 'number' && field.data.ripe !== 1) {
        field.data.tended = Math.min(5, (field.data.tended ?? 0) + 1);
        field.data.tendedDay = Math.floor(state.tick / 144);
        h.skills.farming = Math.min(100, h.skills.farming + 0.3);
      }
      break;
    }
    case 'HERD': {
      // C-CONSTRUCTION/C-FARM: a built pen lets a herder collect milk or eggs and breed goats.
      const pen = state.structures.find((s) => (target?.kind !== 'structure' || s.id === target.id) && s.kind === 'pen' && s.builtTick !== null && Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 12);
      if (pen) {
        const goats = state.herds
          .filter((x) => x.kind === 'goat' && x.size > 0)
          .sort((a, b) => Math.max(Math.abs(a.x - pen.x), Math.abs(a.y - pen.y)) - Math.max(Math.abs(b.x - pen.x), Math.abs(b.y - pen.y)) || a.id - b.id)[0];
        if (goats && Math.max(Math.abs(goats.x - pen.x), Math.abs(goats.y - pen.y)) <= 24) {
          // ext: r5 C-HERDING — owned goats stay tied to this pen, herder and people.
          goats.domesticated = true;
          goats.penId = pen.id;
          goats.ownerId = pen.ownerId ?? h.id;
          goats.peopleId = h.peopleId;
          // C-FOOD: the herder brings the nearest goats toward the pen.
          const dx = Math.sign(pen.x - goats.x);
          const dy = Math.sign(pen.y - goats.y);
          if (dx !== 0 || dy !== 0) {
            goats.x += dx;
            goats.y += dy;
          }
          const day = Math.floor(state.tick / 144);
          if (pen.data.herdedDay !== day) {
            pen.data.herdedDay = day;
            if (day % 2 === 0) addItemForce(state, h, 'milk', 2);
            else addItemForce(state, h, 'eggs', 1);
            pen.data.herdCount = (pen.data.herdCount ?? 0) + 1;
            pen.data.herdYieldDay = day;
            if (pen.data.herdCount >= 20 && goats.size < 14) {
              goats.size += 1;
              pen.data.herdCount = 0;
            }
            h.skills.farming = Math.min(100, h.skills.farming + 0.25);
          }
        }
      }
      break;
    }
    case 'CARVE': {
      // C-STORY/C-RELIGION: the idol appears, inherits any stone flaw, asks a NAME.
      const material = countItem(h, 'stone') >= 4 ? 'stone' : countItem(h, 'wood') >= 4 ? 'wood' : null;
      if (!material) break;
      removeItem(h, material, 4);
      carveIdol(state, h);
      recordRoleAct(h, 'CARVE', state.tick);
      recomputeRoles(state); // C-ROLES: event trigger (3 CARVEs in a year -> carver)
      break;
    }
    case 'WORSHIP': {
      const site = ritualSiteFor(state, h, 2);
      if (site) worshipAt(state, h, site);
      break;
    }
    case 'OFFER': {
      const site = ritualSiteFor(state, h, 2);
      if (site) offerAt(state, h, site);
      break;
    }
    case 'PREACH': {
      // P7.1 C-MESSENGER: listeners within 6 tiles hear the message.
      preach(state, h);
      break;
    }
    case 'MARK_DOOR': {
      // C-PERSECUTION: the mark is recorded by persecutionHourly/markNextDoor.
      break;
    }
    case 'BURN': {
      // C-PERSECUTION: a standalone BURN collapses the targeted structure.
      const s = target?.kind === 'structure' && typeof target.id === 'number'
        ? state.structures.find((x) => x.id === target.id)
        : undefined;
      if (s) {
        const sx = s.x;
        const sy = s.y;
        s.condition = 0;
        if (s.storage) s.storage.length = 0;
        state.structures = state.structures.filter((x) => x.id !== s.id);
        recordBurnedStructure(state, { id: s.id, kind: s.kind, x: sx, y: sy }, null);
        for (const hh of state.households) if (hh.homeStructureId === s.id) hh.homeStructureId = null;
        burnArtifactsAt(state, sx, sy, 1);
      }
      break;
    }
    case 'PROPHESY': {
      // C-CONTEST: a messenger holding a told rain fact names the day in public.
      const namedFact = namedDayOccasion(state, h);
      if (namedFact) {
        nameRainDay(state, h, namedFact);
        break;
      }
      // C-RELIGION: a claim about the future; the prophet's own god (if any) is named.
      const top = maxDevotion(h);
      const deityId = top && top.devotion >= 0.5 ? top.deityId : h.belief.heardVoice ? 'creator' : null;
      claimProphecy(state, h, { kind: 'rain_within', deityId });
      break;
    }
    case 'PRAY': {
      // C-RELIGION: a prayer to an entombed ancestor (target = the tomb).
      if (target?.kind === 'structure' && typeof target.id === 'number') {
        const tomb = state.structures.find((st) => st.id === target.id && st.kind === 'tomb');
        const bodyId = tomb?.data.bodyId;
        if (typeof bodyId === 'number') prayToAncestor(state, h, bodyId);
      }
      break;
    }
    case 'OBSERVE_SKY': {
      // C-AWARE: level 1 only when the sigil itself is seen, not every night.
      trySkySighting(state, h);
      h.emotionBias = Math.min(20, h.emotionBias + 2);
      tryDiscover(state, h, 'sky', {});
      break;
    }
    case 'PLANT': {
      const field = nearestField(state, h, target?.kind === 'structure' ? target.id : undefined);
      // C-FOOD: seed comes from the basket or the communal granary reserve.
      if (field && typeof field.data.plantedDay !== 'number' && takeSeed(state, h)) {
        plantField(state, field);
        h.skills.farming = Math.min(100, h.skills.farming + 0.4);
      }
      break;
    }
    case 'HARVEST': {
      const field = nearestField(state, h, target?.kind === 'structure' ? target.id : undefined);
      if (field) {
        harvestField(state, h, field);
        h.skills.farming = Math.min(100, h.skills.farming + 0.6);
      }
      recordRoleAct(h, 'HARVEST', state.tick);
      break;
    }
    case 'INSPECT': {
      h.emotionBias = Math.min(20, h.emotionBias + 1);
      h.skills.foraging = Math.min(100, h.skills.foraging + 0.1);
      const targeted = target?.kind === 'node' && typeof target.id === 'number' ? nodeById(state, target.id) : undefined;
      const node =
        targeted && Math.max(Math.abs(targeted.x - h.x), Math.abs(targeted.y - h.y)) <= 1
          ? targeted
          : state.nodes.find((n) => n.kind === 'stone' && n.x === h.x && n.y === h.y);
      if (node) {
        revealFact(state, h, { kind: 'node', id: node.id });
        emit(state, 'human.inspected', { humanId: h.id, targetKind: 'node', targetId: node.id, x: h.x, y: h.y });
      } else if (target?.kind === 'landmark' && target.id !== undefined) {
        const lm = state.map!.landmarks.find((l) => l.id === target.id);
        emit(state, 'human.inspected', { humanId: h.id, targetKind: 'landmark', targetId: target.id, x: lm?.x ?? h.x, y: lm?.y ?? h.y });
        remember(h, 'You looked closely at a landmark.');
      } else {
        emit(state, 'human.inspected', { humanId: h.id, targetKind: 'tile', targetId: null, x: h.x, y: h.y });
      }
      break;
    }
    case 'BREAK': {
      if (target?.kind === 'node' && typeof target.id === 'number') {
        revealFact(state, h, { kind: 'node', id: target.id });
        emit(state, 'human.broke_open', { humanId: h.id, targetKind: 'node', targetId: target.id });
      } else if (target?.kind === 'artifact' && typeof target.id === 'number') {
        revealFact(state, h, { kind: 'artifact', id: target.id });
        const artifact = state.artifacts.find((a) => a.id === target.id);
        if (artifact) breakArtifactRelic(state, artifact);
        emit(state, 'human.broke_open', { humanId: h.id, targetKind: 'artifact', targetId: target.id });
      }
      break;
    }
    case 'DIG': {
      const dx = target?.kind === 'tile' ? target.x : h.x;
      const dy = target?.kind === 'tile' ? target.y : h.y;
      revealFact(state, h, { kind: 'tile', x: dx, y: dy });
      h.skills.foraging = Math.min(100, h.skills.foraging + 0.2);
      emit(state, 'human.dug', { humanId: h.id, x: dx, y: dy });
      break;
    }
    case 'INCITE': {
      // C-MOB: incite against a person within reach.
      const victim = state.humans.find((o) => o.id === (target?.kind === 'human' ? target.id : -1) && o.alive);
      if (victim) incite(state, h, victim);
      break;
    }
    case 'DEFEND': {
      // C-MOB: a respected person or kin of the target makes the mob re-decide.
      const mob = state.mobs.find((m) => {
        if (!m.active) return false;
        if (target?.kind === 'human' && (m.targetId === target.id || m.memberIds.includes(target.id ?? -1))) return true;
        const t = state.humans.find((x) => x.id === m.targetId);
        if (t && Math.max(Math.abs(t.x - h.x), Math.abs(t.y - h.y)) <= 3) return true;
        return m.memberIds.some((id) => {
          const mm = state.humans.find((x) => x.id === id);
          return mm !== undefined && Math.max(Math.abs(mm.x - h.x), Math.abs(mm.y - h.y)) <= 3;
        });
      });
      if (mob) defend(state, h, mob);
      break;
    }
    case 'THROW_STONE': {
      const victim = state.humans.find((o) => o.id === (target?.kind === 'human' ? target.id : -1) && o.alive);
      if (victim) throwStone(state, h, victim);
      break;
    }
    case 'CLIMB': {
      h.emotionBias = Math.min(20, h.emotionBias + 3);
      h.skills.foraging = Math.min(100, h.skills.foraging + 0.15);
      emit(state, 'human.climbed', { humanId: h.id, landmarkId: null, x: h.x, y: h.y });
      trySummitSighting(state, h);
      remember(h, 'You climbed high and looked out over the land.');
      break;
    }
    case 'CROSS': {
      if (target?.kind === 'tile') {
        const from = [h.x, h.y] as const;
        if (moveTo(state, h, target.x, target.y)) {
          emit(state, 'human.crossed', { humanId: h.id, fromX: from[0], fromY: from[1], toX: target.x, toY: target.y });
          remember(h, 'You crossed the river.');
        }
      }
      // C-ROLES ferryman: a crossing made with someone else in tow counts.
      const carrying = state.humans.some(
        (o) => o.alive && o.id !== h.id && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 2,
      );
      if (carrying) recordRoleAct(h, 'CROSS_PEOPLE', state.tick);
      break;
    }
    case 'COURT': {
      const other = partnerAt(state, h, target, 2);
      if (other) {
        const ra = getRegardRaw(state, h.id, other.id);
        const rb = getRegardRaw(state, other.id, h.id);
        ra.affinity = Math.min(100, ra.affinity + 8);
        ra.trust = Math.min(100, ra.trust + 4);
        rb.affinity = Math.min(100, rb.affinity + 5);
        rb.trust = Math.min(100, rb.trust + 3);
        const tie = ensureTie(state, h.id, other.id);
        tie.familiarity = Math.min(100, tie.familiarity + 10);
        h.skills.speaking = Math.min(100, h.skills.speaking + 0.3);
        h.needs.social = clamp100(h.needs.social + 4);
        other.needs.social = clamp100(other.needs.social + 3);
        emit(state, 'human.courted', { fromId: h.id, toId: other.id, affinity: ra.affinity, familiarity: tie.familiarity });
        remember(h, `You spent time courting ${other.name}.`);
      }
      break;
    }
    case 'BOND': {
      const other = partnerAt(state, h, target, 1);
      if (other) {
        h.partnerId = other.id;
        other.partnerId = h.id;
        const tie = ensureTie(state, h.id, other.id);
        setBond(state, tie, 'partner');
        bumpRelationshipText(state, h.id);
        bumpRelationshipText(state, other.id);
        let household = state.households.find((hh) => hh.id === h.householdId) ?? state.households.find((hh) => hh.id === other.householdId);
        if (!household) {
          household = { id: state.households.length + 1, peopleId: h.peopleId, memberIds: [], homeStructureId: null, createdTick: state.tick };
          state.households.push(household);
        }
        [other.homeX, other.homeY] = [h.homeX, h.homeY];
        for (const p of [h, other]) {
          if (p.householdId !== household.id) {
            const old = state.households.find((hh) => hh.id === p.householdId);
            if (old) old.memberIds = old.memberIds.filter((id) => id !== p.id);
            p.householdId = household.id;
            if (!household.memberIds.includes(p.id)) household.memberIds.push(p.id);
          }
        }
        emit(state, 'human.bonded', { a: h.id, b: other.id });
        coinBondWord(state, h, other);
        h.emotionBias = Math.min(20, h.emotionBias + 5);
        other.emotionBias = Math.min(20, other.emotionBias + 4);
        remember(h, `You and ${other.name} became partners.`);
        remember(other, `You and ${h.name} became partners.`);
      }
      break;
    }
    case 'MIGRATE': {
      const fromX = h.homeX;
      const fromY = h.homeY;
      let dest: [number, number] | null = target?.kind === 'tile' ? [target.x, target.y] : null;
      if (!dest) dest = h.x !== fromX || h.y !== fromY ? [h.x, h.y] : migrationDestination(state, h);
      if (dest) {
        if (!moveTo(state, h, dest[0], dest[1]) && !isWaterTile(state, dest[0], dest[1])) {
          h.x = dest[0] | 0;
          h.y = dest[1] | 0;
        }
        h.homeX = dest[0] | 0;
        h.homeY = dest[1] | 0;
        emit(state, 'human.migrated', { humanId: h.id, fromX, fromY, toX: dest[0], toY: dest[1] });
        remember(h, `You settled ${fromHome(dest[0], dest[1], fromX, fromY, 'your old home')}.`);
      }
      break;
    }
    case 'JOIN_MOB': {
      if (state.pendingMob && !state.pendingMob.joined.includes(h.id)) {
        state.pendingMob.joined.push(h.id);
        emit(state, 'mob.joined', { humanId: h.id, pending: true });
      } else {
        const mob = state.mobs.find((m) => m.active && !m.memberIds.includes(h.id) && m.targetId !== h.id);
        if (mob) {
          mob.memberIds.push(h.id);
          emit(state, 'mob.joined', { humanId: h.id, mobId: mob.id, pending: false });
        }
      }
      break;
    }
    case 'LOOK_REFLECTION': {
      h.emotionBias = Math.min(20, h.emotionBias + 3);
      break;
    }
    case 'SIT_BY_WATER': {
      h.emotionBias = Math.min(20, h.emotionBias + 2);
      h.needs.social = clamp100(h.needs.social + 3);
      tryDiscover(state, h, 'drink', {}); // C-ACTIONS: whoever sits by the water may see how to fish
      break;
    }
    case 'PLAY': {
      h.emotionBias = Math.min(20, h.emotionBias + 4);
      h.needs.social = clamp100(h.needs.social + 6);
      h.needs.energy = clamp100(h.needs.energy - 1);
      break;
    }
    case 'CARE': {
      // A carer tends the child in front of them and any other small child
      // huddled with them (infants cannot eat or drink on their own).
      const t = state.humans.find((o) => o.id === (target?.kind === 'human' ? target.id : -1));
      if (t && t.alive) {
        if (t.illUntilTick !== null || t.needs.health < 100) {
          recordRoleAct(h, 'CARE_SICK', state.tick);
          tryDiscover(state, h, 'care_sick', {});
          // C-TECH MEDICINE: nursing skill shortens illness and restores health.
          if (hasDiscovery(h, 'MEDICINE')) {
            t.needs.health = clamp100(t.needs.health + 6);
            if (t.illUntilTick !== null) t.illUntilTick = Math.max(state.tick, t.illUntilTick - 72);
          }
        }
        t.needs.satiety = clamp100(t.needs.satiety + 40);
        t.needs.hydration = clamp100(t.needs.hydration + 40);
        t.carerId = h.id;
        h.needs.social = clamp100(h.needs.social + 5);
        // C-FAMILY: care deepens trust and attachment both ways.
        const rc = getRegardRaw(state, h.id, t.id);
        rc.trust = Math.min(100, rc.trust + 2);
        rc.affinity = Math.min(100, rc.affinity + 2);
        const rt = getRegardRaw(state, t.id, h.id);
        rt.trust = Math.min(100, rt.trust + 2);
        rt.affinity = Math.min(100, rt.affinity + 1.5);
        for (const o of state.humans) {
          if (!o.alive || o.id === t.id || ageOf(o, state.tick) >= 3) continue;
          if (Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) > 2) continue;
          o.needs.satiety = clamp100(o.needs.satiety + 25);
          o.needs.hydration = clamp100(o.needs.hydration + 25);
          o.carerId = h.id;
        }
      }
      break;
    }
    case 'TALK': {
      // C-DAYS §6: this is the company; the words come from the CONVERSE scene (C-SOCIAL).
      const other = personAt(state, h, target) ?? state.humans.find((o) => o.id !== h.id && o.alive && beside(h, o));
      if (!other) break;
      if (h.peaceWith === other.id) {
        h.peaceWith = undefined;
        if (tieBetween(state, h.id, other.id)?.quarrel) makePeace(state, h, other);
        else keepCompany(state, h, other);
      } else keepCompany(state, h, other);
      h.skills.speaking = Math.min(100, h.skills.speaking + 0.2);
      break;
    }
    case 'TEACH': {
      const student =
        personAt(state, h, target) ??
        state.humans.find((o) => o.id !== h.id && o.alive && ageOf(o, state.tick) >= 6 && beside(h, o) && h.knowledge.some((d) => !o.knowledge.includes(d)));
      if (student) tryTeach(state, h, student);
      break;
    }
    case 'ARGUE':
    case 'FIGHT': {
      const other = personAt(state, h, target);
      if (!other) break;
      const tie = ensureTie(state, h.id, other.id);
      let cause: QuarrelCause | undefined;
      if (h.grudge && h.grudge.id === other.id) {
        cause = h.grudge.cause;
        h.grudge = undefined;
      } else if (tie.quarrel) cause = tie.quarrel.cause;
      let becameRivals = false;
      // C-QUARREL §2: an ARGUE with a cause makes nobody a rival; a FIGHT and the old habit do so as before.
      const mayRival = kind === 'FIGHT' || cause === undefined;
      for (const [a, b] of [[h, other], [other, h]] as const) {
        const regard = getRegardRaw(state, a.id, b.id);
        regard.affinity = round3(Math.max(-100, regard.affinity - 10));
        regard.trust = round3(Math.max(0, regard.trust - 6));
        if (mayRival && (regard.affinity <= -20 || regard.trust <= 30)) {
          if (tie.bond !== 'rival' && tie.bond !== 'partner') {
            setBond(state, tie, 'rival');
            becameRivals = true;
          }
        }
      }
      if (becameRivals) {
        emit(state, 'relationship.rivals', {
          a: h.id,
          b: other.id,
          affinity: Math.min(getRegardRaw(state, h.id, other.id).affinity, getRegardRaw(state, other.id, h.id).affinity),
          trust: Math.min(getRegardRaw(state, h.id, other.id).trust, getRegardRaw(state, other.id, h.id).trust),
        });
      }
      if (cause !== undefined) {
        tie.quarrel = { tick: state.tick, cause, by: h.id };
        tie.quarrelTick = state.tick;
        h.quarrelTick = state.tick;
        other.quarrelTick = state.tick;
        if (other.grudge?.id === h.id) other.grudge = undefined;
      }
      // A quarrel hurts; it does not kill.
      let damage = 0;
      if (kind === 'FIGHT') {
        const shielded = (other.shieldUntilTick ?? 0) > state.tick;
        damage = shielded ? 0 : Math.min(5 + rnd() * 15, Math.max(0, other.needs.health - 10));
        if (!shielded) injure(other, damage);
      }
      emit(state, kind === 'FIGHT' ? 'human.fought' : 'human.argued', {
        a: h.id,
        b: other.id,
        humanId: h.id,
        otherId: other.id,
        damage,
        ...(cause !== undefined ? { cause } : {}),
      });
      remember(h, kind === 'FIGHT' ? `You fought with ${other.name}.` : `You argued with ${other.name}.`);
      break;
    }
    case 'EXPLORE': {
      h.visited.push(`${h.x},${h.y}`);
      if (h.visited.length > 200) h.visited.shift();
      h.emotionBias = Math.min(20, h.emotionBias + 2);
      h.skills.foraging = Math.min(100, h.skills.foraging + 0.15);
      emit(state, 'human.explored', { humanId: h.id, x: h.x, y: h.y });
      remember(h, `You explored the country ${fromHome(h.x, h.y, h.homeX, h.homeY)}.`);
      break;
    }
    case 'WANDER': {
      if (target) break;
      const dx = Math.floor(rnd() * 3) - 1;
      const dy = Math.floor(rnd() * 3) - 1;
      moveTo(state, h, h.x + dx, h.y + dy);
      break;
    }
    case 'FLEE': {
      h.needs.safety = clamp100(h.needs.safety + 30);
      const dx = Math.sign(h.x - (state.herds[0]?.x ?? h.x));
      moveTo(state, h, h.x + dx * 3, h.y);
      break;
    }
    case 'BURY': {
      const body = state.humans.find(
        (o) => !o.alive && !o.laidToRest && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 1 && !state.structures.some((st) => st.kind === 'grave' && st.data.bodyId === o.id),
      );
      if (body) {
        const respected = respectOf(state, body.id) >= 70;
        const grave = createStructure(state, 'grave', body.x, body.y, h.id);
        grave.progress = 100;
        grave.builtTick = state.tick;
        grave.data.bodyId = body.id;
        h.emotionBias = Math.min(20, h.emotionBias + 3);
        // C-TECH TOMBS: a respected dead person's burial teaches monument-building.
        if (respected) tryDiscover(state, h, 'bury_respected', {});
        // C-CONSTRUCTION: with TOMBS, a stone tomb site is laid out beside the grave.
        if (hasDiscovery(h, 'TOMBS') && !state.structures.some((st) => st.kind === 'tomb' && st.data.bodyId === body.id)) {
          planSite(state, h, 'tomb');
        }
      }
      break;
    }
    case 'MOURN': {
      h.emotionBias = Math.max(-20, h.emotionBias - 2);
      break;
    }
    default:
      break;
  }
}

/** C-SURVIVAL: BUILD needs something to build: a well site, paid or payable work beside you, or a shelter you can pay for. */
export function hasBuildWork(state: WorldState, h: Human, target: TargetRef | null): boolean {
  if (target?.kind === 'tile' && canBuildWellAt(state, target.x, target.y)) return true;
  if (target?.kind === 'structure') {
    const s = structureById(state, target.id);
    return s !== undefined && s.builtTick === null && s.progress < 100 && canPayFor(h, s);
  }
  const near = structureNeedingWork(state, h);
  if (near) return canPayFor(h, near);
  return shelterPlan(state, h) !== null;
}

function canPayFor(h: Human, s: StructureState): boolean {
  if (s.progress > 0) return true;
  if (s.required !== undefined) {
    const missing = siteMissing(s);
    if (missing.length === 0) return true;
    return missing.some((m) => countItem(h, m.item as ItemKind) > 0);
  }
  return haveAll(h, s.data.brush === 1 ? [{ item: 'wood', qty: 6 }] : STRUCTURE_DEFS[s.kind].needs);
}

/** C-DAYS §3: the people whose homes are within eight tiles of here have fewer than one such roof for every five of them. */
function wantsRoof(state: WorldState, h: Human, kinds: readonly StructureKind[]): boolean {
  const around = (x: number, y: number) => Math.abs(x - h.x) <= 8 && Math.abs(y - h.y) <= 8;
  const { humans, structures } = state;
  let people = 0;
  for (let i = 0; i < humans.length; i++) {
    const o = humans[i]!;
    if (o.alive && (o.id === h.id || around(o.homeX, o.homeY))) people++;
  }
  let roofs = 0;
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i]!;
    if (kinds.includes(s.kind) && s.condition > 0 && around(s.x, s.y)) roofs++;
  }
  return roofs * 5 < people;
}

function shelterPlan(state: WorldState, h: Human): { kind: StructureKind; brush: boolean } | null {
  let kind: StructureKind | null = null;
  let brush = false;
  // ext: r3 C-STRUCTURES: a great ship is built on dry land from wood and reeds.
  if (
    STRUCTURE_DEFS.ship.requires?.includes('CARVING') &&
    STRUCTURE_DEFS.ship.requires?.includes('RAFT') &&
    hasDiscovery(h, 'CARVING') &&
    hasDiscovery(h, 'RAFT') &&
    haveAll(h, STRUCTURE_DEFS.ship.needs) &&
    !isWaterTile(state, h.x, h.y)
  ) {
    kind = 'ship';
  } else if (hasDiscovery(h, 'HUT') && haveAll(h, STRUCTURE_DEFS.hut.needs) && wantsRoof(state, h, ['hut'])) kind = 'hut';
  // Where reeds do not grow nearby, a brush lean-to is woven from wood alone.
  else if (hasDiscovery(h, 'SHELTER') && countItem(h, 'wood') >= 6 && wantsRoof(state, h, ['lean_to', 'hut'])) {
    kind = 'lean_to';
    brush = !haveAll(h, STRUCTURE_DEFS.lean_to.needs);
  }
  return kind === null ? null : { kind, brush };
}

/** Somebody who can put up a roof stands where one is missing. */
export const needsRoof = (state: WorldState, h: Human): boolean => hasDiscovery(h, 'SHELTER') && wantsRoof(state, h, ['lean_to', 'hut']);

/** C-DAYS §3: there is something to build beside them, or a roof is missing where they live. */
export function hasBuildingToDo(state: WorldState, h: Human): boolean {
  if (structureNeedingWork(state, h)) return true;
  return Math.max(Math.abs(h.homeX - h.x), Math.abs(h.homeY - h.y)) <= 4 && shelterPlan(state, h) !== null;
}

/** Start a new shelter at the builder's feet when the materials allow (SHELTER/HUT); materials are paid on the first work tick. */
export function beginShelter(state: WorldState, h: Human): StructureState | null {
  const plan = shelterPlan(state, h);
  if (!plan) return null;
  const { kind, brush } = plan;
  const created = createStructure(state, kind, ...openGround(state, h, 'roof'), h.id);
  if (brush) {
    created.condition = 70;
    created.data.brush = 1;
  }
  h.homeX = created.x;
  h.homeY = created.y;
  return created;
}

/** The nearest structure that still needs work (progress < 100) within sight. */
export function structureNeedingWork(state: WorldState, h: Human): StructureState | null {
  for (const s of state.structures) if (s.progress < 100 && Math.abs(s.x - h.x) <= 1 && Math.abs(s.y - h.y) <= 1) return s;
  return null;
}

/** Nearest walkable tile to `tile` (so landmarks inside mountains can be visited). */
export function nearestPassable(state: WorldState, tile: [number, number], range: number): [number, number] | null {
  const finder = pathFinderFor(state);
  if (finder.passable(tile[0], tile[1])) return tile;
  for (let r = 1; r <= Math.max(range, 4); r++) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = tile[0] + dx;
        const y = tile[1] + dy;
        if (Math.abs(dx) < r && Math.abs(dy) < r) continue;
        if (finder.passable(x, y)) return [x, y];
      }
  }
  return null;
}

export function moveTo(state: WorldState, h: Human, x: number, y: number): boolean {
  const size = state.map!.size;
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  if (isWaterTile(state, x, y)) return false;
  h.x = x | 0;
  h.y = y | 0;
  h.visited.push(`${x},${y}`);
  if (h.visited.length > 200) h.visited.shift();
  return true;
}

export function planSummary(steps: PlanStep[]): string {
  if (steps.length === 0) return '';
  return steps.map((s) => `${s.action}${s.target ? '' : ''}`).join(' → ');
}

export { TICKS_PER_DAY, round3, oneOf };
