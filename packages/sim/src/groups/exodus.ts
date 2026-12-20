import { calendarAt, Rng, TICKS_PER_DAY } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { ExodusState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { respectOf } from '../social/relationships.js';
import { siteScore } from './siteSearch.js';
import { foundPeople } from './peoples.js';
import { revealFact } from '../facts/reveal.js';
import { buildWellAt } from '../facts/water.js';
import { biomeNameOf } from '../humans/path.js';
import { createMindRequest } from '../mind/triggers.js';
import { startAction } from '../humans/actions.js';
import { partingToolsAtExodus, relicsLeftByExodus } from '../items/relics.js';

/** C-EXODUS constants. */
export const EXODUS_HARM_DAYS = 10;
export const EXODUS_DIRECTION_DAYS = 3;
export const EXODUS_SITE_DISTANCE = 25;
export const EXODUS_DIRECTION_BONUS = 30;
export const EXODUS_LEAD_CHANCE = 0.4;
export const EXODUS_JOIN_CHANCE = 0.4;
export const EXODUS_JOIN_CONDITION_CHANCE = 0.85;
export const EXODUS_GOAT_RANGE = 15;
export const EXODUS_SHADE_TILES = 2;

const WATER_BIOMES = new Set(['ocean', 'shallows', 'lake', 'river', 'marsh']);
const SHADE_NODES = new Set(['stone', 'timber', 'fruit_tree']);

const DIR_VECTORS: Record<string, { dx: number; dy: number }> = {
  north: { dx: 0, dy: -1 },
  south: { dx: 0, dy: 1 },
  east: { dx: 1, dy: 0 },
  west: { dx: -1, dy: 0 },
  northeast: { dx: 1, dy: -1 },
  northwest: { dx: -1, dy: -1 },
  southeast: { dx: 1, dy: 1 },
  southwest: { dx: -1, dy: 1 },
};

export interface DirectionInfo {
  name: string;
  dx: number;
  dy: number;
  tick: number;
}

function rngReligion(state: WorldState): Rng {
  return new Rng([...state.rng.religion!] as [number, number, number, number]);
}

function saveReligion(state: WorldState, rng: Rng): void {
  state.rng.religion = rng.s;
}

/** C-EXODUS: the messenger, or if dead the most respected living follower. */
export function exodusLeader(state: WorldState): Human | null {
  if (state.messengerId !== null) {
    const m = state.humans.find((h) => h.id === state.messengerId && h.alive);
    if (m) return m;
  }
  const followers = state.humans.filter(
    (h) => h.alive && h.id !== state.messengerId && h.belief.messenger.status === 'follower',
  );
  if (followers.length === 0) return null;
  return [...followers].sort(
    (a, b) => respectOf(state, b.id) - respectOf(state, a.id) || a.id - b.id,
  )[0]!;
}

function directionFromText(text: string): string | null {
  const m = text.match(/\b(north[- ]?east|north[- ]?west|south[- ]?east|south[- ]?west|north|south|east|west)\b/i);
  if (!m) return null;
  return m[1]!.toLowerCase().replace(/[- ]/g, '');
}

/** C-EXODUS: a Creator message to the leader with a compass direction in the last 3 days. */
export function exodusDirectionFor(state: WorldState, leader: Human): DirectionInfo | null {
  let best: DirectionInfo | null = null;
  for (const log of state.exodusDirectionLog ?? []) {
    if (log.humanId !== leader.id || state.tick - log.tick > EXODUS_DIRECTION_DAYS * TICKS_PER_DAY) continue;
    const v = DIR_VECTORS[log.direction];
    if (!v) continue;
    if (!best || log.tick >= best.tick) best = { name: log.direction, ...v, tick: log.tick };
  }
  if (best) return best;
  for (const story of state.stories) {
    if (story.originKind !== 'creator_message') continue;
    if (!story.versions.some((v) => v.holderId === leader.id)) continue;
    if (state.tick - story.originTick > EXODUS_DIRECTION_DAYS * TICKS_PER_DAY) continue;
    const name = directionFromText(story.originalText);
    if (!name) continue;
    const v = DIR_VECTORS[name];
    if (!v) continue;
    if (!best || story.originTick >= best.tick) best = { name, ...v, tick: story.originTick };
  }
  return best;
}

/** A told, unexpired hidden-water fact held by the leader. */
export function toldWaterFactFor(state: WorldState, leader: Human): WorldState['facts'][number] | null {
  for (const pending of leader.belief.pendingFacts) {
    const fact = state.facts.find((f) => f.id === pending.factId);
    if (!fact || fact.kind !== 'water' || fact.revealed) continue;
    if (fact.object.kind !== 'tile' || fact.object.x === undefined || fact.object.y === undefined) continue;
    return fact;
  }
  return null;
}

export function recentFollowerHarm(state: WorldState): boolean {
  const cutoff = state.tick - EXODUS_HARM_DAYS * TICKS_PER_DAY;
  return (state.exodusHarm ?? []).some((e) => e.tick >= cutoff);
}

/** C-EXODUS rule 3: harm in the last 10 days plus a told water fact or direction message. */
export function exodusTriggered(state: WorldState, leader = exodusLeader(state)): boolean {
  if (!leader || !leader.alive) return false;
  if (!recentFollowerHarm(state)) return false;
  return toldWaterFactFor(state, leader) !== null || exodusDirectionFor(state, leader) !== null;
}

function angleBonus(leader: Human, x: number, y: number, dir: DirectionInfo): number {
  const dx = x - leader.x;
  const dy = y - leader.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return 0;
  const dLen = Math.hypot(dir.dx, dir.dy);
  const cos = (dx * dir.dx + dy * dir.dy) / (len * dLen);
  return cos >= Math.cos(Math.PI / 4) ? EXODUS_DIRECTION_BONUS : 0;
}

/** C-EXODUS rule 4: told water tile, else best site >=25 from every settlement (+30 in named direction). */
export function findExodusDestination(
  state: WorldState,
  leader: Human,
  opts: { waterFact?: WorldState['facts'][number] | null; direction?: DirectionInfo | null } = {},
): { x: number; y: number; score: number; waterFactId: number | null } | null {
  const waterFact = opts.waterFact !== undefined ? opts.waterFact : toldWaterFactFor(state, leader);
  if (waterFact && waterFact.object.kind === 'tile') {
    const x = waterFact.object.x;
    const y = waterFact.object.y;
    if (x !== undefined && y !== undefined) return { x, y, score: Number.POSITIVE_INFINITY, waterFactId: waterFact.id };
  }
  const map = state.map;
  if (!map) return null;
  const direction = opts.direction !== undefined ? opts.direction : exodusDirectionFor(state, leader);
  let best: { x: number; y: number; score: number; waterFactId: null } | null = null;
  for (let y = 0; y < map.size; y++) {
    for (let x = 0; x < map.size; x++) {
      const biome = biomeNameOf(map.biome[y * map.size + x]!);
      if (WATER_BIOMES.has(biome)) continue;
      let legal = true;
      for (const s of state.settlements) {
        if (Math.hypot(x - s.x, y - s.y) < EXODUS_SITE_DISTANCE) {
          legal = false;
          break;
        }
      }
      if (!legal) continue;
      let score = siteScore(state, leader.peopleId, x, y);
      if (direction) score += angleBonus(leader, x, y, direction);
      if (!best || score > best.score) best = { x, y, score, waterFactId: null };
    }
  }
  return best;
}

function isKin(a: Human, b: Human): boolean {
  return (
    a.partnerId === b.id ||
    b.partnerId === a.id ||
    a.parents.includes(b.id) ||
    b.parents.includes(a.id) ||
    a.children.includes(b.id) ||
    b.children.includes(a.id)
  );
}

function isMarkedOrBurned(state: WorldState, h: Human): boolean {
  for (const p of state.persecutions) {
    if (p.marks.some((m) => m.targetId === h.id)) return true;
  }
  return (state.exodusHarm ?? []).some((e) => e.humanId === h.id && e.kind === 'burned');
}

function motherOf(state: WorldState, h: Human): Human | null {
  for (const pid of h.parents) {
    if (pid === null) continue;
    const p = state.humans.find((x) => x.id === pid && x.alive);
    if (p && p.sex === 'F') return p;
  }
  return null;
}

function goatHerdsFor(state: WorldState, goers: Human[]): number[] {
  const goerIds = new Set(goers.map((g) => g.id));
  const pens = state.structures.filter(
    (s) => s.kind === 'pen' && (s.ownerId !== null && goerIds.has(s.ownerId)),
  );
  return state.herds
    .filter(
      (h) =>
        h.kind === 'goat' &&
        (goers.some((g) => Math.max(Math.abs(g.x - h.x), Math.abs(g.y - h.y)) <= EXODUS_GOAT_RANGE) ||
          pens.some((p) => Math.max(Math.abs(p.x - h.x), Math.abs(p.y - h.y)) <= EXODUS_GOAT_RANGE)),
    )
    .map((h) => h.id);
}

function createJoinDecision(
  state: WorldState,
  h: Human,
  ex: ExodusState,
  joinChance: number,
): void {
  createMindRequest(
    state,
    'DECIDE',
    [h],
    {
      decision: 'join_exodus',
      exodusId: ex.id,
      leaderId: ex.leaderId,
      joinChance,
      questionText: `${state.humans.find((x) => x.id === ex.leaderId)?.name ?? 'The leader'} is leaving tonight for ${ex.waterFactId !== null ? 'the water that was told' : ex.direction !== null ? `the ${ex.direction} country` : 'the far country'}, with those who follow. Will you go?`,
      options: [
        { id: 'go', label: 'go' },
        { id: 'stay', label: 'stay' },
      ],
      deadlineTick: state.tick + TICKS_PER_DAY,
    },
    { priority: 2 },
  );
}

/** C-EXODUS rules 3,5: choose goers, goats and destination, then depart. */
export function startExodus(
  state: WorldState,
  leader: Human,
  opts: { destination?: { x: number; y: number }; decisions?: Record<number, 'go' | 'stay'> } = {},
): ExodusState | null {
  if (!leader.alive) return null;
  if (state.exoduses.some((e) => e.arrivedTick === null)) return null;
  const waterFact = toldWaterFactFor(state, leader);
  const direction = exodusDirectionFor(state, leader);
  const dest = opts.destination ?? findExodusDestination(state, leader, { waterFact, direction });
  if (!dest) return null;
  const ageMessengerId = state.messengerId ?? leader.belief.messenger.messengerId ?? leader.id;
  const followers = state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== leader.id &&
        h.belief.messenger.messengerId === ageMessengerId &&
        h.belief.messenger.status === 'follower',
    )
    .sort((a, b) => a.id - b.id);
  const adults = followers.filter((h) => ageOf(h, state.tick) >= 16);
  const minors = followers.filter((h) => ageOf(h, state.tick) < 16);
  const going = new Set<number>([leader.id]);
  const decided = new Set<number>();
  const deferred = new Map<number, number>(); // humanId -> joinChance
  const rng = rngReligion(state);
  const explicit = opts.decisions ?? {};
  for (const h of adults) {
    // C-KINGDOM 2: servants do not migrate away (Eco or otherwise).
    if (h.status === 'servant' || h.status === 'temple_servant') {
      decided.add(h.id);
      continue;
    }
    if (explicit[h.id] === 'go') {
      going.add(h.id);
      decided.add(h.id);
    } else if (explicit[h.id] === 'stay') {
      decided.add(h.id);
    }
  }
  // First the marked/burned; FOCAL/ACTIVE get DECIDE join_exodus instead of an Eco roll.
  for (const h of adults) {
    if (decided.has(h.id) || !isMarkedOrBurned(state, h)) continue;
    if (h.lod === 'FOCAL' || h.lod === 'ACTIVE') {
      deferred.set(h.id, EXODUS_JOIN_CONDITION_CHANCE);
      decided.add(h.id);
      continue;
    }
    decided.add(h.id);
    if (rng.next() < EXODUS_JOIN_CONDITION_CHANCE) going.add(h.id);
  }
  // Kin of someone going get p 0.85 (iterate to closure).
  let changed = true;
  while (changed) {
    changed = false;
    for (const h of adults) {
      if (decided.has(h.id)) continue;
      const kinGoing = [...going].some((id) => {
        const o = state.humans.find((x) => x.id === id && x.alive);
        return o !== undefined && isKin(h, o);
      });
      if (!kinGoing) continue;
      if (h.lod === 'FOCAL' || h.lod === 'ACTIVE') {
        deferred.set(h.id, EXODUS_JOIN_CONDITION_CHANCE);
        decided.add(h.id);
        continue;
      }
      decided.add(h.id);
      if (rng.next() < EXODUS_JOIN_CONDITION_CHANCE) {
        going.add(h.id);
        changed = true;
      }
    }
  }
  // Everyone else p 0.4.
  for (const h of adults) {
    if (decided.has(h.id)) continue;
    decided.add(h.id);
    if (h.lod === 'FOCAL' || h.lod === 'ACTIVE') {
      deferred.set(h.id, EXODUS_JOIN_CHANCE);
      continue;
    }
    if (rng.next() < EXODUS_JOIN_CHANCE) going.add(h.id);
  }
  saveReligion(state, rng);
  // Minors follow their mother; recanted people never go.
  for (const h of minors) {
    if (h.belief.messenger.status === 'recanted') continue;
    const mother = motherOf(state, h);
    if (mother && going.has(mother.id)) going.add(h.id);
  }
  const members = [...going]
    .map((id) => state.humans.find((h) => h.id === id && h.alive))
    .filter((h): h is Human => h !== undefined)
    .sort((a, b) => a.id - b.id);
  const ex: ExodusState = {
    id: ++state.counters.exodus!,
    leaderId: leader.id,
    sourcePeopleId: leader.peopleId,
    memberIds: members.map((h) => h.id),
    goatHerdIds: goatHerdsFor(state, members),
    fromX: leader.x,
    fromY: leader.y,
    toX: dest.x,
    toY: dest.y,
    waterFactId: waterFact?.id ?? null,
    direction: direction?.name ?? null,
    startedTick: state.tick,
    arrivedTick: null,
    settlementId: null,
    peopleId: null,
  };
  state.exoduses.push(ex);
  relicsLeftByExodus(state, ex.memberIds);
  partingToolsAtExodus(state, ex.memberIds);
  emit(state, 'exodus.departed', {
    leaderId: leader.id,
    memberIds: [...ex.memberIds],
    toX: dest.x,
    toY: dest.y,
  });
  for (const [id, chance] of deferred) {
    const h = state.humans.find((x) => x.id === id && x.alive);
    if (h) createJoinDecision(state, h, ex, chance);
  }
  return ex;
}

/** DECIDE join_exodus result. */
export function resolveExodusJoin(
  state: WorldState,
  h: Human,
  exodusId: number,
  choice: string,
): void {
  const ex = state.exoduses.find((e) => e.id === exodusId);
  if (!ex) return;
  if (h.status === 'servant' || h.status === 'temple_servant') return;
  if (/go/i.test(choice) && !/stay|no|refuse/i.test(choice)) {
    if (!ex.memberIds.includes(h.id)) ex.memberIds.push(h.id);
  } else if (h.id !== ex.leaderId) {
    ex.memberIds = ex.memberIds.filter((id) => id !== h.id);
  }
}

/** C-EXODUS rule 6: ×1.5 thirst by day in desert/scrub for active exodus members. */
export function exodusThirstMultiplier(state: WorldState, h: Human): number {
  const ex = state.exoduses.find((e) => e.arrivedTick === null && e.memberIds.includes(h.id));
  if (!ex || !state.map) return 1;
  const cal = calendarAt(state.tick);
  if (cal.hour < 7 || cal.hour >= 20) return 1;
  if (cal.season !== 'summer') return 1;
  const biome = biomeNameOf(state.map.biome[h.y * state.map.size + h.x]!);
  return biome === 'desert' || biome === 'scrub' ? 1.5 : 1;
}

/** C-EXODUS rule 6: desert/scrub summer day rest within 2 tiles of shade. */
function inDesertSummerDay(state: WorldState, h: Human): boolean {
  if (!state.map) return false;
  const biome = biomeNameOf(state.map.biome[h.y * state.map.size + h.x]!);
  const cal = calendarAt(state.tick);
  return (biome === 'desert' || biome === 'scrub') && cal.season === 'summer' && cal.hour >= 7 && cal.hour < 20;
}

function nearestShade(state: WorldState, x: number, y: number): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const n of state.nodes) {
    if (!SHADE_NODES.has(n.kind)) continue;
    const d = Math.max(Math.abs(n.x - x), Math.abs(n.y - y));
    if (d < bestD) {
      bestD = d;
      best = { x: n.x, y: n.y };
    }
  }
  return best;
}

function walkable(state: WorldState, x: number, y: number): boolean {
  const map = state.map;
  if (!map || x < 0 || y < 0 || x >= map.size || y >= map.size) return false;
  return !WATER_BIOMES.has(biomeNameOf(map.biome[y * map.size + x]!));
}

function stepToward(state: WorldState, pos: { x: number; y: number }, tx: number, ty: number): boolean {
  const dx = Math.sign(tx - pos.x);
  const dy = Math.sign(ty - pos.y);
  if (dx === 0 && dy === 0) return false;
  if (walkable(state, pos.x + dx, pos.y + dy)) {
    pos.x += dx;
    pos.y += dy;
    return true;
  }
  if (dx !== 0 && walkable(state, pos.x + dx, pos.y)) {
    pos.x += dx;
    return true;
  }
  if (dy !== 0 && walkable(state, pos.x, pos.y + dy)) {
    pos.y += dy;
    return true;
  }
  return false;
}

/** C-EXODUS rule 7: dig at a told water fact, build a well, found settlement/new people. */
export function arriveExodus(state: WorldState, ex: ExodusState): void {
  if (ex.arrivedTick !== null) return;
  const members = ex.memberIds
    .map((id) => state.humans.find((h) => h.id === id && h.alive))
    .filter((h): h is Human => h !== undefined);
  const leader = members.find((h) => h.id === ex.leaderId) ?? members[0];
  if (!leader) return;
  for (const h of members) {
    h.x = ex.toX;
    h.y = ex.toY;
    h.action = null;
  }
  for (const herd of state.herds) {
    if (ex.goatHerdIds.includes(herd.id)) {
      herd.x = ex.toX;
      herd.y = ex.toY;
    }
  }
  const fact = ex.waterFactId !== null ? state.facts.find((f) => f.id === ex.waterFactId) : undefined;
  if (fact && !fact.revealed) {
    revealFact(state, leader, { kind: 'tile', x: ex.toX, y: ex.toY });
  }
  buildWellAt(state, leader, ex.toX, ex.toY);
  const adults = members.filter((h) => ageOf(h, state.tick) >= 16);
  const peoples = new Set(adults.map((h) => h.peopleId));
  const messengerLed =
    leader.id === state.messengerId || leader.roles.includes('messenger') || leader.belief.messenger.messengerId === leader.id;
  let peopleId = leader.peopleId;
  if (peoples.size > 1 || messengerLed) {
    const parent = state.people.find((p) => p.id === leader.peopleId);
    const people = foundPeople(state, {
      parentId: leader.peopleId,
      leaderId: leader.id,
      memberIds: members.map((h) => h.id),
      name: `${parent?.name ?? 'The people'} of the way`,
      gloss: 'a people of the exodus',
    });
    peopleId = people.id;
  }
  const settlementId = ++state.counters.settlement!;
  state.settlements.push({
    id: settlementId,
    peopleId,
    name: state.people.find((p) => p.id === peopleId)?.name ?? 'the settlement',
    x: ex.toX,
    y: ex.toY,
    foundedTick: state.tick,
    lastDwellingTick: state.tick,
  });
  ex.arrivedTick = state.tick;
  ex.settlementId = settlementId;
  ex.peopleId = peopleId;
  emit(state, 'exodus.arrived', {
    leaderId: ex.leaderId,
    memberIds: [...ex.memberIds],
    settlementId,
    peopleId,
  });
}

/** C-EXODUS rule 6: travel by night, rest in shade by day in desert summer, then arrive. */
export function exodusTravelTick(state: WorldState): void {
  for (const ex of state.exoduses) {
    if (ex.arrivedTick !== null) continue;
    const members = ex.memberIds
      .map((id) => state.humans.find((h) => h.id === id && h.alive))
      .filter((h): h is Human => h !== undefined);
    if (members.length === 0) continue;
    let leader = members.find((h) => h.id === ex.leaderId);
    if (!leader) {
      leader = members[0]!;
      ex.leaderId = leader.id;
    }
    const mode = inDesertSummerDay(state, leader);
    if (mode) {
      for (const h of members) {
        const shade = nearestShade(state, h.x, h.y);
        if (shade) {
          const d = Math.max(Math.abs(shade.x - h.x), Math.abs(shade.y - h.y));
          if (d > EXODUS_SHADE_TILES) {
            stepToward(state, h, shade.x, shade.y);
          } else if (!h.action) {
            startAction(state, h, 'REST', null);
          }
        } else if (!h.action) {
          startAction(state, h, 'REST', null);
        }
      }
      continue;
    }
    for (const h of members) stepToward(state, h, ex.toX, ex.toY);
    for (const herd of state.herds) {
      if (!ex.goatHerdIds.includes(herd.id)) continue;
      stepToward(state, herd, leader.x, leader.y);
    }
    if (Math.max(Math.abs(leader.x - ex.toX), Math.abs(leader.y - ex.toY)) <= 1) {
      arriveExodus(state, ex);
    }
  }
}

/** C-EXODUS rule 8: discoveries known to a people's living members. */
export function peopleKnowledge(state: WorldState, peopleId: number): Set<string> {
  const out = new Set<string>();
  for (const h of state.humans) {
    if (!h.alive || h.peopleId !== peopleId) continue;
    for (const k of h.knowledge) out.add(k);
  }
  return out;
}

/** Daily: C-EXODUS trigger for the leader (FOCAL/ACTIVE DECIDE, Eco p 0.4). */
export function exodusDaily(state: WorldState, _dayIndex: number): void {
  if (state.exoduses.some((e) => e.arrivedTick === null)) return;
  const leader = exodusLeader(state);
  if (!leader || !exodusTriggered(state, leader)) return;
  if (leader.lod === 'FOCAL' || leader.lod === 'ACTIVE') {
    const pending = state.mindRequests.some(
      (r) =>
        r.kind === 'DECIDE' &&
        r.payload.decision === 'lead_exodus' &&
        r.subjects.includes(leader.id) &&
        (r.expiresTick === null || r.expiresTick === undefined || r.expiresTick > state.tick),
    );
    if (!pending) {
      createMindRequest(
        state,
        'DECIDE',
        [leader],
        {
          decision: 'lead_exodus',
          leaderId: leader.id,
          questionText: 'The followers are hurt and afraid. The voice spoke of a place beyond the old homes. Will you lead the ones who follow away, tonight?',
          options: [
            { id: 'lead', label: 'lead them out' },
            { id: 'stay', label: 'stay' },
          ],
          deadlineTick: state.tick + TICKS_PER_DAY,
        },
        { priority: 2 },
      );
    }
    return;
  }
  const rng = rngReligion(state);
  const roll = rng.next();
  saveReligion(state, rng);
  if (roll < EXODUS_LEAD_CHANCE) startExodus(state, leader);
}
