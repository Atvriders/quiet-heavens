import {
  DOOR_RULES,
  DOOR_RULE_LABELS,
  HIGH_HOUSE_CAPACITY,
  Rng,
  type DoorRule,
} from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, clamp100 } from '../humans/model.js';
import type { StructureState } from '../build/basic.js';
import { SHIP_CAPACITY } from '../build/basic.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';
import { getRegardRaw } from '../social/relationships.js';
import { covered, heightsOf, levelAt, reachable } from './level.js';
import { waterMoment } from './moments.js';
import { isRefugeBuilding, worksContributors } from './works.js';
import { doorPathFinderFor } from '../humans/path.js';
import { wholeAction } from '../core/shapes.js';

/** One hour: the length of a door decision, and the last stretch before home is covered. */
const HOUR = 6;
export const DOOR_AHEAD = 12 * HOUR;
const RESERVE_UNTIL = 2 * HOUR;

const PLACES: Record<string, number> = { ship: SHIP_CAPACITY, high_house: HIGH_HOUSE_CAPACITY };

export function placeCount(s: StructureState): number {
  return PLACES[s.kind] ?? 0;
}

/** C-REFUGE §4: the four weights, in proportion. */
export function doorChances(state: WorldState, owner: Human | number, openMore = 0): Record<DoorRule, number> {
  const o = typeof owner === 'number' ? state.humans.find((h) => h.id === owner) : owner;
  if (!o) return { everyone: 1, own_people: 0, same_belief: 0, helpers: 0 };
  const raw: Record<DoorRule, number> = {
    everyone: Math.max(0, 0.4 + 0.6 * o.traits.empathy + openMore),
    own_people: Math.max(0, 0.3 + 0.4 * o.traits.pride),
    same_belief: Math.max(0, (0.6 * o.belief.faith) / 100),
    helpers: Math.max(0, 0.2 + 0.3 * o.traits.diligence),
  };
  const sum = raw.everyone + raw.own_people + raw.same_belief + raw.helpers;
  if (sum <= 0) return { everyone: 1, own_people: 0, same_belief: 0, helpers: 0 };
  return {
    everyone: raw.everyone / sum,
    own_people: raw.own_people / sum,
    same_belief: raw.same_belief / sum,
    helpers: raw.helpers / sum,
  };
}

/** C-REFUGE §4: whoever did most of the work, skipping the dead before the door is decided. */
export function doorOwner(state: WorldState, s: StructureState): Human | null {
  const by = state.flood?.works?.[s.id]?.by ?? {};
  let bestId = -1;
  let bestQty = -1;
  for (const [idText, qty] of Object.entries(by)) {
    const id = Number(idText);
    if (!(qty > 0)) continue;
    const h = state.humans.find((x) => x.id === id);
    if (!h || !h.alive) continue;
    if (qty > bestQty || (qty === bestQty && id < bestId)) {
      bestQty = qty;
      bestId = id;
    }
  }
  if (bestId >= 0) return state.humans.find((h) => h.id === bestId) ?? null;
  const builder = s.builderId !== null ? state.humans.find((h) => h.id === s.builderId && h.alive) : undefined;
  return builder ?? null;
}

/** After the rule is set, if its owner dies the next builder keeps the rule. */
export function refreshDoorOwner(state: WorldState, s: StructureState): Human | null {
  const existing = s.refuge?.ownerId !== null && s.refuge?.ownerId !== undefined ? state.humans.find((h) => h.id === s.refuge!.ownerId) : undefined;
  if (existing && existing.alive) return existing;
  const next = doorOwner(state, s);
  if (next && s.refuge) s.refuge.ownerId = next.id;
  return next ?? existing ?? null;
}

function insideCount(state: WorldState, s: StructureState): number {
  let n = 0;
  for (const h of state.humans) if (h.alive && (h.refugeId === s.id || h.houseGuestId === s.id)) n++;
  return n;
}

function helperIds(state: WorldState, s: StructureState): number[] {
  if (s.refuge?.helpers?.length) {
    return [...new Set([...s.refuge.helpers, ...worksContributors(state, s)])].filter((id) =>
      state.humans.some((h) => h.id === id && h.alive),
    );
  }
  return worksContributors(state, s);
}

function isFamily(owner: Human, h: Human): boolean {
  if (h.id === owner.id) return true;
  if (owner.partnerId === h.id || h.partnerId === owner.id) return true;
  if (owner.parents.includes(h.id) || h.parents.includes(owner.id)) return true;
  if (owner.children.includes(h.id) || h.children.includes(owner.id)) return true;
  return false;
}

function isHelper(state: WorldState, s: StructureState, h: Human): boolean {
  return helperIds(state, s).includes(h.id);
}

function sameBelief(owner: Human, h: Human): boolean {
  if (
    owner.religiousAffiliation !== undefined &&
    owner.religiousAffiliation !== null &&
    owner.religiousAffiliation === h.religiousAffiliation
  ) return true;
  const shared = owner.belief.devotions.some(
    (a) => a.devotion >= 0.25 && h.belief.devotions.some((b) => b.deityId === a.deityId && b.devotion >= 0.25),
  );
  if (shared) return true;
  if (
    (owner.religiousAffiliation === undefined || owner.religiousAffiliation === null) &&
    (h.religiousAffiliation === undefined || h.religiousAffiliation === null) &&
    owner.belief.devotions.every((d) => d.devotion < 0.25) &&
    h.belief.devotions.every((d) => d.devotion < 0.25) &&
    owner.belief.faith >= 60 &&
    Math.abs(owner.belief.faith - h.belief.faith) < 1
  ) return true;
  return false;
}

/** C-REFUGE §5: children under twelve, the owner's family, then the rule. */
export function mayComeIn(state: WorldState, s: StructureState, h: Human): boolean {
  if (!h.alive || !s.refuge) return false;
  if (ageOf(h, state.tick) < 12) return true;
  const owner = refreshDoorOwner(state, s);
  if (owner && isFamily(owner, h)) return true;
  switch (s.refuge.rule) {
    case 'everyone':
      return true;
    case 'own_people':
      return owner !== null && h.peopleId === owner.peopleId;
    case 'same_belief':
      return owner !== null && sameBelief(owner, h);
    case 'helpers':
      return isHelper(state, s, h) || (owner !== null && h.id === owner.id);
  }
}

/** The home they left, not the high place floodTick has moved them to. */
function originalHome(state: WorldState, h: Human): [number, number] {
  const saved = state.flood?.homes[h.id];
  return saved ? [saved[0], saved[1]] : [h.homeX, h.homeY];
}

function homeElevation(state: WorldState, h: Human): number {
  const size = state.map!.size;
  const [hx, hy] = originalHome(state, h);
  return heightsOf(state).bytes[Math.round(hy) * size + Math.round(hx)]!;
}

function homeCoveredNow(state: WorldState, h: Human): boolean {
  const [hx, hy] = originalHome(state, h);
  return covered(state, Math.round(hx), Math.round(hy));
}

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

/** Will this person's home be covered within `ticks`? */
export function homeCoveredWithin(state: WorldState, h: Human, ticks: number): boolean {
  const f = state.flood;
  if (!f) return false;
  if (homeCoveredNow(state, h)) return true;
  const level = levelAt(state, f, state.tick + ticks);
  return level >= 0 && homeElevation(state, h) <= level;
}

interface RefugeCache {
  tick: number;
  len: number;
  list: StructureState[];
}
const refugeCache = new WeakMap<WorldState, RefugeCache>();

function finishedRefuges(state: WorldState): StructureState[] {
  const hit = refugeCache.get(state);
  if (hit && hit.tick === state.tick && hit.len === state.structures.length) return hit.list;
  const list = state.structures.filter((s) => isRefugeBuilding(s) && s.builtTick !== null && s.condition > 0);
  refugeCache.set(state, { tick: state.tick, len: state.structures.length, list });
  return list;
}

function helpedBuild(state: WorldState, s: StructureState, h: Human): boolean {
  if (s.builderId === h.id) return true;
  if (s.refuge?.helpers?.includes(h.id)) return true;
  return (state.flood?.works?.[s.id]?.by[h.id] ?? 0) > 0;
}

/**
 * C-REFUGE §5: the door they helped to build, else the nearest within 20 tiles of their home. Once their home is
 * under water they only go where there is room and where they can walk on dry land. Whoever was sent away also looks
 * around where they stand, and never goes to the same door again.
 */
function chooseRefuge(state: WorldState, h: Human): StructureState | null {
  const [hx, hy] = originalHome(state, h);
  const late = h.doorTurnedAway === true || homeCoveredNow(state, h);
  const list = finishedRefuges(state).filter((s) => {
    return !late || (!s.refuge?.turnedAway.includes(h.id) && insideCount(state, s) < placeCount(s) && reachable(state, h, s.x, s.y));
  });
  const helped = list.filter((s) => helpedBuild(state, s, h));
  const near = helped.length > 0 ? helped : list.filter((s) => far(s, hx, hy) <= 20 || (h.doorTurnedAway && far(s, h.x, h.y) <= 20));
  return near.sort((a, b) => far(a, hx, hy) - far(b, hx, hy) || a.id - b.id)[0] ?? null;
}

/** The first places are for the owner's family and for every child, wherever they live. */
function isCoreGuest(state: WorldState, h: Human, owner: Human | null): boolean {
  return (owner !== null && isFamily(owner, h)) || ageOf(h, state.tick) < 12;
}

/** Outside still, with a home that the water will reach, and this door is the one they go to. */
function stillComes(state: WorldState, s: StructureState, h: Human): boolean {
  if (h.refugeId || h.houseGuestId) return false;
  if (h.doorGoalId) return h.doorGoalId === s.id;
  return homeCoveredWithin(state, h, Math.max(DOOR_AHEAD, state.flood!.highTick - state.tick)) && chooseRefuge(state, h)?.id === s.id;
}

/** Seats kept for those who have not arrived yet: children/family first, then helpers. */
function reservedPending(state: WorldState, s: StructureState, exclude: Human, withHelpers: boolean): { core: number; helpers: number } {
  const owner = refreshDoorOwner(state, s);
  const r = s.refuge!;
  const places = placeCount(s);
  const inside = insideCount(state, s);
  const helped = new Set(helperIds(state, s));
  let core = 0;
  let helpers = 0;
  for (const h of state.humans) {
    if (!h.alive || h.id === exclude.id) continue;
    if (r.guests.includes(h.id) || r.turnedAway.includes(h.id)) continue;
    const first = isCoreGuest(state, h, owner);
    if ((!first && !helped.has(h.id)) || !stillComes(state, s, h)) continue;
    if (first) core++;
    else helpers++;
  }
  const room = Math.max(0, places - inside - core);
  return { core, helpers: withHelpers ? Math.min(helpers, room) : 0 };
}

function canEnter(state: WorldState, s: StructureState, h: Human): boolean {
  if (!mayComeIn(state, s, h)) return false;
  const inside = insideCount(state, s);
  const places = placeCount(s);
  if (inside >= places) return false;
  const owner = refreshDoorOwner(state, s);
  const core = isCoreGuest(state, h, owner);
  const helper = isHelper(state, s, h);
  // Until two hours before the highest water, the owner's family and helpers
  // keep their places against the crowd; children under twelve and family
  // have the first seats of all.
  const untilHigh = state.flood !== undefined && state.tick < state.flood.highTick - RESERVE_UNTIL;
  if (untilHigh && !core) {
    const kept = reservedPending(state, s, h, !helper);
    // A helper may take a seat above the core reservations; anyone else must
    // leave the helpers' kept seats too.
    if (inside + 1 + kept.core + kept.helpers > places) return false;
  }
  return true;
}

function enterRefuge(state: WorldState, s: StructureState, h: Human): void {
  const r = s.refuge!;
  h.refugeId = s.id;
  h.x = s.x;
  h.y = s.y;
  h.path = null;
  h.pathIndex = 0;
  h.action = null;
  h.forcedAction = null;
  h.forcedTarget = undefined;
  h.doorGoalId = null;
  if (s.kind === 'high_house') h.houseGuestId = s.id;
  else h.houseGuestId = undefined;
  if (!r.guests.includes(h.id)) r.guests.push(h.id);
  // Let in after all, by a door that was opened later.
  r.turnedAway = r.turnedAway.filter((id) => id !== h.id);
  emit(state, 'refuge.entered', { structureId: s.id, humanId: h.id });
  waterMoment(state, s.kind === 'ship' ? 'came_aboard' : 'let_in', h);
}

function turnAway(state: WorldState, s: StructureState, h: Human): void {
  const r = s.refuge!;
  h.doorGoalId = null;
  h.doorTurnedAway = true;
  // Each door says it once, also when it was opened later and is full now.
  if (r.turnedAway.includes(h.id)) return;
  const owner = refreshDoorOwner(state, s);
  r.turnedAway.push(h.id);
  h.action = null;
  h.path = null;
  h.pathIndex = 0;
  h.forcedAction = null;
  h.forcedTarget = undefined;
  emit(state, 'refuge.turned_away', { structureId: s.id, humanId: h.id, ownerId: owner?.id ?? r.ownerId ?? 0 });
  if (owner) {
    const regard = getRegardRaw(state, h.id, owner.id);
    regard.affinity = Math.max(-100, regard.affinity - 40);
    regard.trust = clamp100(regard.trust - 40);
    emitMemoryWrite(state, h.id, {
      kind: 'observation',
      text: `${owner.name} sent you away from the door.`,
      importance: 8,
      core: false,
      tags: ['great_water'],
    });
    waterMoment(state, 'turned_away', h, owner);
    waterMoment(state, 'sent_away', owner, h);
  }
}

/** Per-tick door handling: 0 = no door claim, 1 = walking, 2 = inside (stay put). */
export function doorStep(state: WorldState, h: Human): 0 | 1 | 2 {
  const f = state.flood;
  if (!f || !h.alive) return 0;
  if (h.refugeId) {
    const s = state.structures.find((x) => x.id === h.refugeId);
    if (s && isRefugeBuilding(s) && s.builtTick !== null) {
      if (s.kind === 'high_house') return 0;
      h.x = s.x;
      h.y = s.y;
      h.action = null;
      h.path = null;
      return 2;
    }
    h.refugeId = null;
  }
  if (h.houseGuestId !== null && h.houseGuestId !== undefined) return 0;
  let goal: StructureState | undefined;
  if (h.doorGoalId !== null && h.doorGoalId !== undefined) {
    goal = state.structures.find((x) => x.id === h.doorGoalId && isRefugeBuilding(x) && x.builtTick !== null && x.refuge);
    if (!goal) h.doorGoalId = null;
  }
  if (!goal) {
    if (state.tick < f.riseTick - DOOR_AHEAD) return 0;
    if (finishedRefuges(state).length === 0) return 0;
    if (!homeCoveredWithin(state, h, DOOR_AHEAD)) return 0;
    // Whoever is outside by now looks for another door once an hour.
    if (state.tick % HOUR !== 0 && (h.doorTurnedAway || homeCoveredNow(state, h))) return 0;
    const chosen = chooseRefuge(state, h);
    if (!chosen) return 0;
    h.doorGoalId = chosen.id;
    goal = chosen;
  }
  if (!goal.refuge) return 0;
  if (Math.max(Math.abs(h.x - goal.x), Math.abs(h.y - goal.y)) <= 1) {
    if (canEnter(state, goal, h)) {
      enterRefuge(state, goal, h);
      return 2;
    }
    turnAway(state, goal, h);
    return 0;
  }
  const tile = { kind: 'tile' as const, x: goal.x, y: goal.y };
  if (h.action?.kind !== 'MOVE' || !h.action.target || h.action.target.kind !== 'tile' || h.action.target.x !== goal.x || h.action.target.y !== goal.y) {
    h.action = null;
    h.path = null;
    h.pathIndex = 0;
    h.forcedAction = 'MOVE';
    h.forcedTarget = tile;
    const found = doorPathFinderFor(state).find([h.x, h.y], [goal.x, goal.y]);
    if (found) {
      h.path = found.tiles;
      h.pathIndex = 0;
      h.forcedAction = null;
      h.forcedTarget = undefined;
      h.action = wholeAction({ kind: 'MOVE', target: tile, startedTick: state.tick, durationTicks: 1, data: {} });
    }
  }
  return 1;
}

function rollDoor(state: WorldState, s: StructureState, chances?: Record<string, unknown>): DoorRule {
  const owner = refreshDoorOwner(state, s) ?? doorOwner(state, s);
  const c = chances && typeof chances === 'object'
    ? (chances as Partial<Record<DoorRule, number>>)
    : (owner ? doorChances(state, owner) : null);
  if (!c) return 'everyone';
  const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
  const roll = rng.next();
  state.rng.social = rng.s;
  let sum = 0;
  for (const rule of DOOR_RULES) {
    sum += Math.max(0, Number(c[rule] ?? 0));
    if (roll < sum) return rule;
  }
  return DOOR_RULES[DOOR_RULES.length - 1]!;
}

/** C-REFUGE §4: write the rule; an unanswered request is rolled after an hour. */
export function resolveDoor(state: WorldState, s: StructureState, rule: string, ownerArg?: Human | number): DoorRule {
  const finalRule: DoorRule = (DOOR_RULES as readonly string[]).includes(rule) ? (rule as DoorRule) : 'everyone';
  let owner: Human | null = null;
  if (ownerArg !== undefined) {
    owner = typeof ownerArg === 'number' ? state.humans.find((h) => h.id === ownerArg) ?? null : ownerArg;
  }
  if (!owner && s.refuge?.ownerId !== null && s.refuge?.ownerId !== undefined) {
    const cur = state.humans.find((h) => h.id === s.refuge!.ownerId);
    if (cur && cur.alive) owner = cur;
  }
  owner ??= doorOwner(state, s);
  const existing = s.refuge;
  const contributors = worksContributors(state, s);
  const helpers = contributors.length > 0 ? contributors : [...(existing?.helpers ?? [])];
  s.refuge = {
    rule: finalRule,
    ownerId: owner?.id ?? null,
    helpers,
    guests: [...(existing?.guests ?? [])],
    turnedAway: [...(existing?.turnedAway ?? [])],
  };
  emit(state, 'refuge.rule', { structureId: s.id, ownerId: owner?.id ?? existing?.ownerId ?? 0, rule: finalRule });
  if (existing && existing.rule !== finalRule) callBack(state, s);
  return finalRule;
}

/** The rule has changed: whom it had kept out, and whom it lets in now, comes to the door once more. */
function callBack(state: WorldState, s: StructureState): void {
  for (const h of state.humans) {
    if (!h.alive || h.refugeId || h.houseGuestId || !s.refuge!.turnedAway.includes(h.id)) continue;
    if (mayComeIn(state, s, h) && reachable(state, h, s.x, s.y)) h.doorGoalId = s.id;
  }
}

function doorQuestion(state: WorldState, s: StructureState, messageText?: string): string {
  const thing = s.kind === 'ship' ? 'The ship' : 'The high house';
  const places = placeCount(s);
  const people = state.humans.filter((h) => h.alive).length;
  const base = `${thing} is finished, and you did most of the work. There is room for ${places}, and ${people} live here. Whom will you let in when the water comes?`;
  return messageText ? `The voice said: '${messageText}' ${base}` : base;
}

/** C-REFUGE §4: DECIDE `door_rule` to the owner, one hour to answer. */
export function askDoor(state: WorldState, s: StructureState, openMore = 0, messageText?: string, ownerArg?: Human | number) {
  if (!isRefugeBuilding(s) || s.builtTick === null) return null;
  let owner: Human | null = null;
  if (ownerArg !== undefined) {
    owner = typeof ownerArg === 'number' ? state.humans.find((h) => h.id === ownerArg) ?? null : ownerArg;
  }
  owner ??= refreshDoorOwner(state, s) ?? doorOwner(state, s);
  if (!owner) return null;
  const chances = doorChances(state, owner, openMore);
  const deadlineTick = state.tick + HOUR;
  // A newer message to the owner replaces the question still waiting.
  const keep = (r: { kind: string; payload: Record<string, unknown> }) =>
    !(r.kind === 'DECIDE' && r.payload.decision === 'door_rule' && Number(r.payload.structureId) === s.id);
  state.mindRequests = state.mindRequests.filter(keep);
  state.newMindRequests = state.newMindRequests.filter(keep);
  const req = createMindRequest(
    state,
    'DECIDE',
    [owner],
    {
      decision: 'door_rule',
      structureId: s.id,
      questionText: doorQuestion(state, s, messageText),
      options: DOOR_RULES.map((id) => ({ id, label: DOOR_RULE_LABELS[id] })),
      chances,
      deadlineTick,
      openMore,
    },
    { priority: 1 },
  );
  return req;
}

export function expireDoorRequest(state: WorldState, req: { kind: string; payload: Record<string, unknown> }): void {
  if (req.kind !== 'DECIDE' || req.payload.decision !== 'door_rule') return;
  const s = state.structures.find((x) => x.id === Number(req.payload.structureId));
  if (!s || !isRefugeBuilding(s) || s.builtTick === null) return;
  const chances = req.payload.chances as Record<string, unknown> | undefined;
  resolveDoor(state, s, rollDoor(state, s, chances));
}

/** Hourly: roll expired door questions, settle dead owners, and start the walk to the doors. */
export function doorTick(state: WorldState): void {
  if (!state.flood) return;
  for (const req of [...state.mindRequests]) {
    if (req.kind !== 'DECIDE' || req.payload.decision !== 'door_rule') continue;
    const deadline = Number(req.payload.deadlineTick ?? 0);
    if (deadline > 0 && state.tick >= deadline) {
      state.mindRequests = state.mindRequests.filter((r) => r !== req);
      state.newMindRequests = state.newMindRequests.filter((r) => r !== req);
      expireDoorRequest(state, req);
      emit(state, 'mind.expired', { requestId: req.id, kind: req.kind });
    }
  }
  for (const s of state.structures) {
    if (isRefugeBuilding(s) && s.builtTick !== null && s.refuge) refreshDoorOwner(state, s);
  }
  if (finishedRefuges(state).length === 0) return;
  for (const h of state.humans) {
    if (h.alive) doorStep(state, h);
  }
}

