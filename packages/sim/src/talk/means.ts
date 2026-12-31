import { TICK_MINUTES, VOICE_WORKS, type ActionKind, type ItemKind, type Lack, type VoiceWork } from '@qh/contracts';
import { siteMissing } from '../build/basic.js';
import { activeSiteFor, desiredConstruction, ensureDesiredSite } from '../build/sites.js';
import type { WorldState } from '../core/state.js';
import { canEat, hasSeed } from '../farm/economy.js';
import { canReachTarget, canStart, CRAFT_RECIPES, hasBuildWork, hasDiscovery, nearbyGame, nearestPassable, needsRoof, targetTile } from '../humans/actions.js';
import { hearthOf, HOME_BY, minuteOfDay } from '../humans/days.js';
import { countItem } from '../humans/items.js';
import { ageOf, stageFor, type Human, type TargetRef } from '../humans/model.js';
import { FOOD_NODE_KINDS, nearestLitFire, nearestNode, nearestWater, tooFarInTheCold } from '../humans/utility.js';
import { nearestWork, WORK_REACH, workSites } from '../humans/work.js';
import { summitOf } from '../metrics/summit.js';
import { OFFERING_FOODS } from '../religion/offerings.js';
import { ritualSiteFor } from '../religion/worship.js';
import { lookAround } from '../social/spatial.js';
import { hasReadInscription } from '../writing/read.js';

/**
 * C-ERRAND §5 (round 7): what has to come first. Whoever is asked for a fire fetches wood, whoever is asked to hunt walks to the
 * herd, and what there is no help for has a name (`LACKS`), so that people can say it at once instead of promising it.
 */
export interface Step {
  act: ActionKind;
  target: TargetRef | null;
}

/** As far as somebody goes for it. */
const A_WALK = 40;
/** Nobody asks what time it is for a walk of ten tiles, or at eight in the morning. */
const NEXT_DOOR = 10;
const EARLY = 8 * 60;

type Spot = { x: number; y: number };
const far = (a: Spot, b: Spot): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const structure = (s: { id: number }): TargetRef => ({ kind: 'structure', id: s.id });
const tile = ([x, y]: readonly [number, number]): TargetRef => ({ kind: 'tile', x, y });

/** That step, unless the way there is closed, too cold, or too long for what is left of the day. */
function go(state: WorldState, h: Human, act: ActionKind, target: TargetRef | null): Step | Lack {
  const at = target && targetTile(state, target, h);
  if (at) {
    const d = far(h, { x: at[0], y: at[1] });
    const now = minuteOfDay(state.tick);
    if (d > NEXT_DOOR && now > EARLY && now + 2 * d * TICK_MINUTES > HOME_BY) return 'late';
    if (tooFarInTheCold(state, h, target)) return 'cold';
    if (!canReachTarget(state, h, act, target)) return 'way';
  }
  return { act, target };
}
/** To within reach of a place. */
function walk(state: WorldState, h: Human, to: Spot, range: number): Step | Lack {
  const at = nearestPassable(state, [Math.floor(to.x), Math.floor(to.y)], range);
  return at ? go(state, h, 'MOVE', tile(at)) : 'way';
}

const FROM: Partial<Record<string, readonly [act: ActionKind, node: string]>> = {
  wood: ['GATHER_WOOD', 'timber'], stone: ['GATHER_STONE', 'stone'], flint: ['GATHER_STONE', 'flint'], reeds: ['GATHER_REEDS', 'reeds'], clay: ['GATHER_CLAY', 'clay'], grain: ['FORAGE', 'wild_grain'],
};
/** To the nearest place that has one of these. */
function fetch(state: WorldState, h: Human, items: readonly string[], lack: Lack = 'stuff'): Step | Lack {
  let best: { act: ActionKind; id: number; d: number } | null = null;
  for (const item of items) {
    const from = FROM[item];
    const node = from && nearestNode(state, [from[1]], h.x, h.y, A_WALK);
    if (from && node && (best === null || far(node, h) < best.d)) best = { act: from[0], id: node.id, d: far(node, h) };
  }
  return best ? go(state, h, best.act, { kind: 'node', id: best.id }) : lack;
}
function toNode(state: WorldState, h: Human, act: ActionKind, kinds: readonly string[], lack: Lack): Step | Lack {
  const node = nearestNode(state, kinds, h.x, h.y, A_WALK);
  return node ? go(state, h, act, { kind: 'node', id: node.id }) : lack;
}
const grown = (state: WorldState, h: Human): boolean => ['adult', 'elder'].includes(stageFor(ageOf(h, state.tick)));

/** Where one can kneel or leave a gift: of their own gods, if there is a choice. */
function holyPlace(state: WorldState, h: Human): Spot | null {
  const own = new Set(state.deities.filter((d) => d.peopleId === h.peopleId).map((d) => d.id));
  const some: Array<Spot & { own: boolean }> = state.artifacts.filter((a) => a.kind === 'idol' && a.deityId !== null).map((a) => ({ x: a.x, y: a.y, own: own.has(a.deityId!) }));
  if (own.size > 0 || h.belief.devotions.length > 0) for (const s of state.structures) if ((s.kind === 'temple' || s.kind === 'shrine') && s.builtTick !== null) some.push({ x: s.x, y: s.y, own: true });
  return some.filter((p) => far(p, h) <= A_WALK).sort((a, b) => Number(b.own) - Number(a.own) || far(a, h) - far(b, h))[0] ?? null;
}

function toHunt(state: WorldState, h: Human): Step | Lack {
  if (!hasDiscovery(h, 'STONE_TOOLS') && countItem(h, 'spear') === 0 && countItem(h, 'stone_knife') === 0) return 'tool';
  if (nearbyGame(state, h)) return { act: 'HUNT', target: null };
  const herd = nearbyGame(state, h, A_WALK);
  return herd ? walk(state, h, herd, 2) : 'game';
}

function toLight(state: WorldState, h: Human): Step | Lack {
  if (!hasDiscovery(h, 'FIRE')) return 'how';
  if (countItem(h, 'wood') === 0) return fetch(state, h, ['wood']);
  const hearth = hearthOf(state, h);
  return go(state, h, 'MAKE_FIRE', hearth ? structure(hearth) : null);
}

function toCook(state: WorldState, h: Human): Step | Lack {
  if (!hasDiscovery(h, 'COOKING')) return 'how';
  if (countItem(h, 'meat') + countItem(h, 'fish') === 0) {
    const fish = hasDiscovery(h, 'FISHING') ? toNode(state, h, 'FISH', ['fish'], 'raw') : 'raw';
    if (typeof fish !== 'string') return fish;
    const hunt = grown(state, h) ? toHunt(state, h) : 'raw';
    return typeof hunt === 'string' ? 'raw' : hunt;
  }
  const fire = nearestLitFire(state, h);
  if (fire && far(fire, h) <= WORK_REACH) return go(state, h, 'COOK', structure(fire));
  return grown(state, h) ? toLight(state, h) : 'fire';
}

/** `look`: only find out; nobody begins to build because somebody asked whether there is anything to build. */
function toBuild(state: WorldState, h: Human, look: boolean): Step | Lack {
  if (!grown(state, h)) return 'young';
  // C-WORKS: a building asked for by the voice has its own site, kept in Errand.siteId.
  const voiceKind = h.errand?.act === 'BUILD' && h.errand.target?.kind === 'resourceKind'
    && Object.prototype.hasOwnProperty.call(VOICE_WORKS, h.errand.target.id) ? h.errand.target.id as VoiceWork : null;
  if (voiceKind) {
    const here = h.errand!.siteId !== null ? state.structures.find((s) => s.id === h.errand!.siteId) : undefined;
    const site = here ?? state.structures.find((s) => s.kind === voiceKind && s.builtTick === null
      && Math.max(Math.abs(s.x - h.homeX), Math.abs(s.y - h.homeY)) <= 18);
    if (!site) return 'site';
    if (site.builtTick !== null || site.progress >= 100) return { act: 'BUILD', target: structure(site) };
    const missing = siteMissing(site);
    if (missing.length === 0 || missing.some((m) => countItem(h, m.item as ItemKind) > 0)) return go(state, h, 'BUILD', structure(site));
    return fetch(state, h, missing.map((m) => m.item));
  }
  let site = activeSiteFor(state, h);
  if (!site && desiredConstruction(state, h) !== null) {
    if (look) return { act: 'BUILD', target: null };
    site = ensureDesiredSite(state, h);
  }
  if (site) {
    const missing = siteMissing(site);
    if (missing.length === 0 || missing.some((m) => countItem(h, m.item as ItemKind) > 0)) return go(state, h, 'BUILD', structure(site));
    return fetch(state, h, missing.map((m) => m.item));
  }
  if (hasBuildWork(state, h, null)) return { act: 'BUILD', target: null };
  if (!hasDiscovery(h, 'SHELTER') && !hasDiscovery(h, 'HUT')) return 'how';
  if (!needsRoof(state, h)) return 'site';
  if (countItem(h, 'wood') < 6) return fetch(state, h, ['wood']);
  return walk(state, h, { x: h.homeX, y: h.homeY }, 1);
}

/** What they know how to make and do not have: with what it takes, or on the way to it. */
function toCraft(state: WorldState, h: Human): Step | Lack {
  if (canStart(state, h, 'CRAFT', null)) return { act: 'CRAFT', target: null };
  let lack: Lack = 'made';
  for (const [item, recipe] of Object.entries(CRAFT_RECIPES)) {
    if ((recipe.discovery && !hasDiscovery(h, recipe.discovery)) || countItem(h, item as ItemKind) > 0) continue;
    const step = fetch(state, h, recipe.needs.filter((n) => countItem(h, n.item) < n.qty).map((n) => n.item));
    if (typeof step !== 'string') return step;
    lack = step;
  }
  return lack === 'made' && !(hasDiscovery(h, 'FIRE') && hasDiscovery(h, 'STONE_TOOLS')) ? fetch(state, h, ['flint', 'stone']) : lack;
}

function toCarve(state: WorldState, h: Human): Step | Lack {
  if (!hasDiscovery(h, 'CARVING')) return 'how';
  if (countItem(h, 'stone_knife') === 0) return countItem(h, 'flint') > 0 ? { act: 'CRAFT', target: null } : fetch(state, h, ['flint'], 'tool');
  return countItem(h, 'stone') >= 4 || countItem(h, 'wood') >= 4 ? { act: 'CARVE', target: null } : fetch(state, h, ['stone', 'wood']);
}

function toWrite(state: WorldState, h: Human): Step | Lack {
  if (!hasDiscovery(h, 'WRITING')) return 'how';
  return countItem(h, 'stone') >= 4 || countItem(h, 'clay') >= 2 ? { act: 'WRITE', target: null } : fetch(state, h, ['stone', 'clay']);
}

function toRead(state: WorldState, h: Human): Step | Lack {
  if (!hasDiscovery(h, 'WRITING')) return 'how';
  const stones = state.artifacts.filter((a) => (a.kind === 'tablet' || a.kind === 'stele') && typeof a.text === 'string' && a.text.length > 0 && far(a, h) <= A_WALK);
  const [stone] = stones.map((a) => ({ a, read: hasReadInscription(state, h, a) })).sort((p, q) => Number(p.read) - Number(q.read) || far(p.a, h) - far(q.a, h) || p.a.id - q.a.id);
  return stone ? go(state, h, 'READ', { kind: 'artifact', id: stone.a.id }) : 'written';
}

function toHoly(state: WorldState, h: Human, act: 'WORSHIP' | 'OFFER'): Step | Lack {
  const near = ritualSiteFor(state, h, 10);
  const place = near ?? holyPlace(state, h);
  if (!place) return 'holy';
  if (act === 'OFFER' && !OFFERING_FOODS.some((food) => countItem(h, food) > 0)) return toNode(state, h, 'FORAGE', FOOD_NODE_KINDS, 'gift');
  return near ? go(state, h, act, tile([near.x, near.y])) : walk(state, h, place, 2);
}

function onField(state: WorldState, h: Human, act: 'PLANT' | 'HARVEST'): Step | Lack {
  if (act === 'HARVEST') {
    const ripe = nearestWork(state, h, (s) => s.kind === 'field' && s.builtTick !== null && s.data.ripe === 1, 'HARVEST');
    if (ripe) return go(state, h, act, structure(ripe));
    return workSites(state, 'field').some((s) => s.builtTick !== null && typeof s.data.plantedDay === 'number' && far(s, { x: h.homeX, y: h.homeY }) <= WORK_REACH) ? 'ripe' : 'sown';
  }
  if (!hasDiscovery(h, 'FARMING')) return 'how';
  const field = nearestWork(state, h, (s) => s.kind === 'field' && s.builtTick !== null && typeof s.data.plantedDay !== 'number', 'PLANT');
  if (!field) return 'field';
  return hasSeed(state, h) ? go(state, h, act, structure(field)) : fetch(state, h, ['grain'], 'seed');
}

/** The nearest one who is awake and does not know everything that they know. */
function toTeach(state: WorldState, h: Human): Step | Lack {
  let best: Human | null = null;
  lookAround(state, h, 12, (o) => {
    if (o.action?.kind === 'SLEEP' || ageOf(o, state.tick) < 6 || !h.knowledge.some((d) => !o.knowledge.includes(d))) return;
    if (best === null || far(o, h) < far(best, h) || (far(o, h) === far(best, h) && o.id < best.id)) best = o;
  });
  return best === null ? 'pupil' : { act: 'TEACH', target: { kind: 'human', id: (best as Human).id } };
}

/** Everything the voice can ask for that takes something. */
const TAKES: readonly ActionKind[] = [
  'HUNT', 'FISH', 'FORAGE', 'GATHER_WOOD', 'GATHER_STONE', 'EAT', 'MAKE_FIRE', 'COOK', 'BUILD', 'REPAIR', 'CRAFT', 'CARVE', 'WRITE', 'READ', 'WORSHIP', 'OFFER', 'PLANT', 'HARVEST', 'HERD', 'TEACH', 'CLIMB', 'SIT_BY_WATER',
];
const SEARCHED: ReadonlySet<ActionKind> = new Set(TAKES.filter((act) => act !== 'CLIMB' && act !== 'SIT_BY_WATER'));

/** The next thing to do for an act: the act itself as soon as it can begin, before that what it takes, or what there is no help for. */
export function nextStep(state: WorldState, h: Human, act: ActionKind, target: TargetRef | null, look = false): Step | Lack {
  // Somebody or some place was named: that is where they go. What takes something is done where there is something.
  if (target && (target.kind === 'human' || target.kind === 'resourceKind' || !SEARCHED.has(act))) return { act, target };
  switch (act) {
    case 'HUNT': return toHunt(state, h);
    case 'FISH': return hasDiscovery(h, 'FISHING') ? toNode(state, h, act, ['fish'], 'fish') : 'how';
    case 'FORAGE': return toNode(state, h, act, FOOD_NODE_KINDS, 'food');
    case 'GATHER_WOOD': return fetch(state, h, ['wood']);
    case 'GATHER_STONE': return fetch(state, h, ['stone', 'flint']);
    case 'GATHER_REEDS': return fetch(state, h, ['reeds']);
    case 'GATHER_CLAY': return fetch(state, h, ['clay']);
    case 'EAT': return canEat(state, h, null) ? { act, target } : toNode(state, h, 'FORAGE', FOOD_NODE_KINDS, 'food');
    case 'MAKE_FIRE': return toLight(state, h);
    case 'COOK': return toCook(state, h);
    case 'BUILD': return toBuild(state, h, look);
    case 'REPAIR': {
      const worn = nearestWork(state, h, (s) => s.builtTick !== null && s.condition > 0 && s.condition < 85, 'REPAIR');
      return worn ? go(state, h, act, structure(worn)) : 'whole';
    }
    case 'CRAFT': return toCraft(state, h);
    case 'CARVE': return toCarve(state, h);
    case 'WRITE': return toWrite(state, h);
    case 'READ': return toRead(state, h);
    case 'WORSHIP': case 'OFFER': return toHoly(state, h, act);
    case 'PLANT': case 'HARVEST': return onField(state, h, act);
    case 'HERD': {
      const pen = hasDiscovery(h, 'DOMESTICATION') ? nearestWork(state, h, (s) => s.kind === 'pen' && s.builtTick !== null, 'HERD') : undefined;
      return pen ? go(state, h, act, structure(pen)) : 'pen';
    }
    case 'TEACH': return toTeach(state, h);
    case 'CLIMB': return go(state, h, act, tile(summitOf(state)));
    case 'SIT_BY_WATER': {
      const water = nearestWater(state, h.x, h.y);
      return water ? go(state, h, act, tile(water)) : 'way';
    }
    default: return { act, target };
  }
}

/** What they could not do now if the voice asked for it, and why not. It only looks. */
export function lacksOf(state: WorldState, h: Human): Array<{ act: ActionKind; lack: Lack }> {
  return TAKES.flatMap((act) => {
    const step = nextStep(state, h, act, null, true);
    return typeof step === 'string' ? [{ act, lack: step }] : [];
  });
}
