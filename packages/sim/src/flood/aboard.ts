import { BIOMES, FLOOD_WATER_BIOMES, Rng, TICKS_PER_DAY, calendarAt, type ActionKind } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human, TargetRef } from '../humans/model.js';
import { clamp100 } from '../humans/model.js';
import { structureMoved, type StructureState } from '../build/basic.js';
import { emit } from '../core/events.js';
import { addItemForce, bestFood, NUTRITION, removeItem } from '../humans/items.js';
import { bestStoredFood, removeFromStorage } from '../farm/economy.js';
import { DOOR_AHEAD, homeCoveredWithin } from './door.js';
import { covered } from './level.js';
import { weatherNow } from '../weather/now.js';
import { isRefugeBuilding } from './works.js';
import { wholeAction } from '../core/shapes.js';

const STATIC_WATER = new Set<string>([...FLOOD_WATER_BIOMES, 'marsh']);
const HOUR = 6;
const DAY = TICKS_PER_DAY;

function setAction(state: WorldState, h: Human, kind: ActionKind, target: TargetRef | null): void {
  if (h.action?.kind === kind) return;
  h.action = wholeAction({ kind, target, startedTick: state.tick, durationTicks: 1, data: {} });
}

function eatFromStore(state: WorldState, s: StructureState, h: Human): boolean {
  const item = bestStoredFood(s);
  if (!item) return false;
  if (!removeFromStorage(s, item, 1)) return false;
  h.needs.satiety = clamp100(h.needs.satiety + (NUTRITION[item] ?? 5));
  emit(state, 'food.withdrawn', { humanId: h.id, structureId: s.id, item, qty: 1 });
  return true;
}

function eatOwn(state: WorldState, h: Human): boolean {
  const item = bestFood(h);
  if (!item) return false;
  if (!removeItem(h, item, 1)) return false;
  h.needs.satiety = clamp100(h.needs.satiety + (NUTRITION[item] ?? 5));
  return true;
}

/** A ship's store first, then what they carry, then a line in the water. */
function feedAboard(state: WorldState, s: StructureState, h: Human): 'EAT' | 'FISH' | null {
  if (eatOwn(state, h)) return 'EAT';
  if (eatFromStore(state, s, h)) return 'EAT';
  addItemForce(state, h, 'fish', 3);
  emit(state, 'human.fished', { humanId: h.id, nodeId: -1, qty: 3, x: s.x, y: s.y });
  return 'FISH';
}

function stayWarmAndDry(h: Human): void {
  h.needs.warmth = Math.max(h.needs.warmth, 65);
}

function shipStep(state: WorldState, h: Human, s: StructureState): 2 {
  h.x = s.x;
  h.y = s.y;
  h.path = null;
  h.pathIndex = 0;
  h.forcedAction = null;
  h.forcedTarget = undefined;
  h.planSteps = [];
  stayWarmAndDry(h);
  let kind: ActionKind | null = null;
  if (h.needs.hydration < 55) {
    h.needs.hydration = clamp100(h.needs.hydration + 60);
    kind = 'DRINK';
  }
  if (h.needs.satiety < 65) {
    const fed = feedAboard(state, s, h);
    if (fed) kind = fed;
  }
  const minute = calendarAt(state.tick).minuteOfDay;
  const night = minute >= 21 * 60 || minute < 6 * 60;
  if (night) {
    if (h.needs.satiety < 55) feedAboard(state, s, h);
    setAction(state, h, 'SLEEP', { kind: 'structure', id: s.id });
    return 2;
  }
  if (kind) {
    setAction(state, h, kind, kind === 'EAT' ? { kind: 'structure', id: s.id } : null);
    return 2;
  }
  const peer = state.humans.find((o) => o.alive && o.id !== h.id && o.refugeId === s.id) ?? null;
  const hour = Math.floor(state.tick / HOUR);
  const choices: ActionKind[] = peer ? ['TALK', 'TELL_STORY', 'PLAY', 'PRAY'] : ['TELL_STORY', 'PLAY', 'PRAY'];
  const choice = choices[(hour + h.id) % choices.length]!;
  if (choice === 'TALK' || choice === 'TELL_STORY' || choice === 'PLAY') {
    h.needs.social = Math.min(100, h.needs.social + 2);
  }
  setAction(state, h, choice, choice === 'TALK' && peer ? { kind: 'human', id: peer.id } : null);
  return 2;
}

/** High house guests: inside at night, out for water and food by day. */
function highHouseStep(state: WorldState, h: Human, s: StructureState): 0 | 1 | 2 {
  if (!h.houseGuestId) h.houseGuestId = s.id;
  if (!state.flood) {
    if (h.refugeId === s.id) emit(state, 'refuge.left', { structureId: s.id, humanId: h.id });
    h.refugeId = null;
    h.houseGuestId = null;
    h.action = null;
    h.path = null;
    return 0;
  }
  const minute = calendarAt(state.tick).minuteOfDay;
  const night = minute >= 21 * 60 || minute < 6 * 60 || minute >= 20 * 60;
  if (night) {
    if (h.refugeId !== s.id) {
      if (Math.max(Math.abs(h.x - s.x), Math.abs(h.y - s.y)) <= 1) {
        h.refugeId = s.id;
        h.x = s.x;
        h.y = s.y;
        h.action = null;
        h.path = null;
        h.forcedAction = null;
        h.forcedTarget = undefined;
        stayWarmAndDry(h);
        if (h.needs.satiety < 65) {
          if (!eatOwn(state, h)) eatFromStore(state, s, h);
        }
        setAction(state, h, 'SLEEP', { kind: 'structure', id: s.id });
        return 2;
      }
      if (
        h.action?.kind !== 'MOVE' ||
        !h.action.target ||
        h.action.target.kind !== 'tile' ||
        h.action.target.x !== s.x ||
        h.action.target.y !== s.y
      ) {
        h.action = null;
        h.path = null;
        h.forcedAction = 'MOVE';
        h.forcedTarget = { kind: 'tile', x: s.x, y: s.y };
      }
      return 1;
    }
    h.x = s.x;
    h.y = s.y;
    h.path = null;
    h.forcedAction = null;
    h.forcedTarget = undefined;
    stayWarmAndDry(h);
    if (h.needs.satiety < 65) {
      if (!eatOwn(state, h)) eatFromStore(state, s, h);
    }
    setAction(state, h, 'SLEEP', { kind: 'structure', id: s.id });
    return 2;
  }
  // Day: a guest in the house goes out when water or food is needed.
  if (h.refugeId === s.id) {
    const hasStoreFood = bestStoredFood(s) !== null;
    if (h.needs.hydration < 40 || (h.needs.satiety < 50 && !hasStoreFood)) {
      h.refugeId = null;
      h.action = null;
      h.path = null;
      return 0;
    }
    h.x = s.x;
    h.y = s.y;
    h.path = null;
    stayWarmAndDry(h);
    if (h.needs.satiety < 65) {
      if (eatOwn(state, h) || eatFromStore(state, s, h)) setAction(state, h, 'EAT', { kind: 'structure', id: s.id });
    }
    return 2;
  }
  return 0;
}

/** Per-tick refuge handling for ship guests and high house guests. */
export function aboardStep(state: WorldState, h: Human): 0 | 1 | 2 {
  if (!h.alive) return 0;
  if (h.refugeId) {
    const s = state.structures.find((x) => x.id === h.refugeId);
    if (s && isRefugeBuilding(s) && s.builtTick !== null) {
      if (s.kind === 'ship') return shipStep(state, h, s);
      return highHouseStep(state, h, s);
    }
    h.refugeId = null;
  }
  if (h.houseGuestId !== null && h.houseGuestId !== undefined) {
    const s = state.structures.find((x) => x.id === h.houseGuestId && x.kind === 'high_house' && x.builtTick !== null);
    if (s) return highHouseStep(state, h, s);
    h.houseGuestId = null;
  }
  return 0;
}

function releaseOccupants(state: WorldState, s: StructureState, who: (h: Human) => boolean = () => true): void {
  for (const h of state.humans) {
    if (!h.alive) continue;
    if (h.refugeId !== s.id && h.houseGuestId !== s.id) continue;
    if (!who(h)) continue;
    if (h.refugeId === s.id) {
      emit(state, 'refuge.left', { structureId: s.id, humanId: h.id });
      h.x = s.x;
      h.y = s.y;
    }
    h.refugeId = null;
    if (h.houseGuestId === s.id) h.houseGuestId = null;
    h.action = null;
    h.path = null;
    h.pathIndex = 0;
    h.forcedAction = null;
    h.forcedTarget = undefined;
  }
}

/** Whoever leaves before their home is dry finds nothing to eat out there and only comes back; whoever stays longer starves when the store is empty. */
const canGoHome = (state: WorldState, h: Human): boolean => !homeCoveredWithin(state, h, DOOR_AHEAD);

function landShip(state: WorldState, s: StructureState): void {
  s.data.landedTick = state.tick;
  s.data.floating = 0;
  emit(state, 'ship.landed', { structureId: s.id, x: s.x, y: s.y });
}

function windStep(state: WorldState): [number, number] {
  const wind = weatherNow(state).day.wind;
  switch (wind) {
    case 'W':
      return [-1, 0];
    case 'N':
      return [0, -1];
    case 'S':
      return [0, 1];
    case 'E':
    default:
      return [1, 0];
  }
}

function coveredLand(state: WorldState, x: number, y: number): boolean {
  const map = state.map;
  if (!map || x < 0 || y < 0 || x >= map.size || y >= map.size) return false;
  if (!covered(state, x, y)) return false;
  const biome = BIOMES[map.biome[y * map.size + x]!] ?? 'ocean';
  return !STATIC_WATER.has(biome);
}

function drift(state: WorldState, s: StructureState, dx: number, dy: number): void {
  const nx = s.x + dx;
  const ny = s.y + dy;
  if (!coveredLand(state, nx, ny)) return;
  s.x = nx | 0;
  s.y = ny | 0;
  structureMoved(state);
  for (const h of state.humans) {
    if (!h.alive || h.refugeId !== s.id) continue;
    h.x = s.x;
    h.y = s.y;
    h.action = null;
    h.path = null;
    h.pathIndex = 0;
  }
}

/** C-REFUGE §6: once an hour, ships float, drift with the wind, land, and let guests go. */
export function aboardHourly(state: WorldState): void {
  for (const s of state.structures) {
    if (s.builtTick === null) continue;
    if (s.kind === 'high_house') {
      if (!state.flood) releaseOccupants(state, s);
      else if (state.flood.phase === 'falling') releaseOccupants(state, s, (h) => canGoHome(state, h));
      continue;
    }
    if (s.kind !== 'ship' || s.data.great !== 1) continue;
    if (!state.flood) {
      const hadAfloat = s.data.afloat === 1;
      s.data.floating = 0;
      if (hadAfloat && s.data.landedTick === undefined) landShip(state, s);
      releaseOccupants(state, s);
      continue;
    }
    const wet = covered(state, s.x, s.y);
    if (wet) {
      s.data.floating = 1;
      s.data.afloat = 1;
      if (state.tick % HOUR === 0) {
        const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
        const roll = rng.next();
        state.rng.social = rng.s;
        if (roll < 0.3) {
          const [dx, dy] = windStep(state);
          drift(state, s, dx, dy);
        }
      }
    } else {
      s.data.floating = 0;
      if (s.data.afloat === 1) {
        if (s.data.landedTick === undefined) landShip(state, s);
        if (s.data.landedTick !== undefined && state.tick >= s.data.landedTick + DAY) releaseOccupants(state, s, (h) => canGoHome(state, h));
      }
    }
  }
}
