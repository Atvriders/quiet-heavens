import {
  BIOMES,
  Rng,
  TICKS_PER_YEAR,
  type HavenLink,
  type WorldConfig,
} from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { fullNeeds, moveIn } from '../humans/model.js';
import { buildHuman } from '../humans/utility.js';
import { createStructure } from '../build/basic.js';
import { Sim } from '../sim.js';
import { wholeBelief, wholeRegard, wholeTie } from '../core/shapes.js';

/** C-HAVEN: seed = hash(parent seed, humanId). */
export function havenSeed(parentSeed: number, humanId: number): number {
  let h = (parentSeed ^ Math.imul(humanId, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** True when a person was a messenger (current or ended age) and is dead. */
export function isDeadMessenger(state: WorldState, humanId: number): boolean {
  const h = state.humans.find((x) => x.id === humanId);
  if (!h || h.alive) return false;
  if (state.messengerId === humanId) return true;
  if ((state.messengerLog ?? []).some((m) => m.messengerId === humanId)) return true;
  return (h.roles ?? []).includes('messenger');
}

/** True when a dead follower belonged to that messenger's age. */
export function isDeadFollowerOf(state: WorldState, humanId: number, messengerId: number): boolean {
  const h = state.humans.find((x) => x.id === humanId);
  if (!h || h.alive) return false;
  return h.belief.messenger.messengerId === messengerId && h.belief.messenger.status === 'follower';
}

/** A dead messenger, or a dead follower of a dead messenger, is haven-eligible. */
export function havenEligible(state: WorldState, humanId: number): boolean {
  const h = state.humans.find((x) => x.id === humanId);
  if (!h || h.alive) return false;
  if (isDeadMessenger(state, humanId)) return true;
  const mid = h.belief.messenger.messengerId;
  return (
    mid !== null &&
    h.belief.messenger.status === 'follower' &&
    isDeadMessenger(state, mid)
  );
}

export function eligibleHavenCompanions(state: WorldState, messengerId: number): number[] {
  return state.humans
    .filter((h) => isDeadFollowerOf(state, h.id, messengerId))
    .map((h) => h.id)
    .sort((a, b) => a - b);
}

export interface HavenConfigOptions {
  parentConfig: WorldConfig;
  principalId: number;
  principalName: string;
  havenWorldId: string;
  parentWorldId: string;
  humanIds: number[];
  grantedTick: number;
}

/** C-HAVEN: the config of a haven world. */
export function havenConfig(opts: HavenConfigOptions): WorldConfig {
  const link: HavenLink = {
    havenWorldId: opts.havenWorldId,
    parentWorldId: opts.parentWorldId,
    humanIds: [...opts.humanIds],
    grantedTick: opts.grantedTick,
  };
  const p = opts.parentConfig;
  return {
    ...p,
    name: `Haven of ${opts.principalName}`,
    seed: havenSeed(p.seed, opts.principalId),
    size: 'S',
    // Vows are inherited; the address mode is always "anyone" in a haven.
    vows: { ...p.vows, addressMode: 'anyone' },
    murmur: { ...p.murmur, enabled: false },
    memoryDecay: false,
    creationWindow: 'until_first_birth',
    kind: 'haven',
    parentWorldId: opts.parentWorldId,
    havenLink: link,
  };
}

function walkable(state: WorldState, x: number, y: number): boolean {
  const map = state.map!;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= map.size || y >= map.size) return false;
  const name = BIOMES[map.biome[y * map.size + x]!];
  return name !== undefined && !['ocean', 'shallows', 'lake', 'river'].includes(name);
}

function tilesAround(state: WorldState, cx: number, cy: number, radius: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (walkable(state, x, y)) out.push([x, y]);
    }
  }
  out.sort(
    (a, b) =>
      Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy) ||
      a[1] - b[1] ||
      a[0] - b[0],
  );
  return out;
}

function adjacentToWater(state: WorldState, x: number, y: number): boolean {
  const map = state.map!;
  const wet = (px: number, py: number) => {
    if (px < 0 || py < 0 || px >= map.size || py >= map.size) return false;
    const name = BIOMES[map.biome[py * map.size + px]!];
    return name === 'river' || name === 'lake' || name === 'ocean' || name === 'shallows';
  };
  return wet(x + 1, y) || wet(x - 1, y) || wet(x, y + 1) || wet(x, y - 1);
}

/**
 * C-HAVEN: re-create the chosen dead people in a haven state. IDs are local to
 * the haven, so the same person ids are kept (which preserves relationships,
 * memories and voice profile).
 */
export function populateHavenSim(state: WorldState, parentState: WorldState, humanIds: number[]): Map<number, number> {
  const wanted = new Set(humanIds);
  const oldPeople = parentState.humans
    .filter((h) => wanted.has(h.id))
    .sort((a, b) => a.id - b.id);
  const idMap = new Map<number, number>();
  const byOld = new Map<number, Human>();
  const map = state.map!;
  const [mx, my] = map.meadow;
  const candidates = tilesAround(state, mx, my, 7);
  const free = [...candidates];
  const rng = new Rng([...state.rng.worldgen!] as [number, number, number, number]);
  const takeTile = (): [number, number] => {
    const pool = free.slice(0, Math.min(free.length, 12));
    const pick = pool[Math.min(pool.length - 1, rng.int(0, Math.max(0, pool.length - 1)))]!;
    const idx = free.findIndex(([x, y]) => x === pick[0] && y === pick[1]);
    free.splice(Math.max(0, idx), 1);
    return [pick[0], pick[1]];
  };

  for (const old of oldPeople) {
    const diedAt = old.deathTick ?? parentState.tick;
    const ageAtDeath = (diedAt - old.birthTick) / TICKS_PER_YEAR;
    const ageYears = Math.max(16, Math.min(35, ageAtDeath));
    // buildHuman allocates the next human counter; put it on this person's old id.
    state.counters.human = old.id - 1;
    const savedHumans = state.rng.humans!;
    state.rng.humans = state.rng.worldgen!;
    const h = buildHuman(state, {
      name: old.name,
      sex: old.sex,
      traits: { ...old.traits },
      surprise: false,
      ageYears,
      x: mx,
      y: my,
    });
    state.rng.worldgen = state.rng.humans!;
    state.rng.humans = savedHumans;
    h.appearance = { ...old.appearance };
    h.traits = { ...old.traits };
    h.generation = old.generation;
    h.knowledge = [...old.knowledge];
    h.skills = { ...old.skills };
    h.roles = [];
    h.lifeSummary = old.lifeSummary ?? '';
    h.needs = fullNeeds();
    h.belief = wholeBelief(structuredClone(old.belief));
    h.belief.conception = old.belief.conception;
    h.belief.faith = Math.max(old.belief.faith, 80);
    h.belief.trustInVoice = Math.max(old.belief.trustInVoice, 0.8);
    h.belief.messenger = { messengerId: null, status: 'unaware' };
    h.belief.pendingFacts = [];
    h.belief.knownRules = [];
    h.belief.devotions = [];
    h.householdId = null;
    h.partnerId = null;
    h.children = [];
    h.parents = [null, null];
    h.x = mx | 0;
    h.y = my | 0;
    state.humans.push(h);
    byOld.set(old.id, h);
    idMap.set(old.id, h.id);
  }
  rng.s = [...state.rng.worldgen!] as [number, number, number, number];
  state.counters.human = Math.max(0, ...oldPeople.map((h) => h.id));

  // One hut per former household, all together in the meadow by a spring.
  const groups = new Map<string, Human[]>();
  for (const old of oldPeople) {
    const key = old.householdId !== null ? `h:${old.householdId}` : `p:${old.id}`;
    const list = groups.get(key) ?? [];
    list.push(byOld.get(old.id)!);
    groups.set(key, list);
  }
  const orderedGroups = [...groups.entries()].sort((a, b) => a[1][0]!.id - b[1][0]!.id);
  for (const [, members] of orderedGroups) {
    const [hx, hy] = takeTile();
    const householdId = state.households.length + 1;
    const hut = createStructure(state, 'hut', hx, hy, members[0]!.id);
    hut.progress = 100;
    hut.builtTick = 0;
    hut.condition = 100;
    hut.ownerId = members[0]!.id;
    state.households.push({
      id: householdId,
      peopleId: state.people[0]?.id ?? 1,
      memberIds: members.map((m) => m.id),
      homeStructureId: hut.id,
      createdTick: 0,
    });
    for (const m of members) {
      m.householdId = householdId;
      // Put each person on a free tile closest to their household's hut.
      const near = free
        .map((t, i) => ({ t, i, d: Math.hypot(t[0] - hx, t[1] - hy) }))
        .sort((a, b) => a.d - b.d || a.i - b.i)[0];
      const pos = near ? near.t : takeTile();
      if (near) free.splice(near.i, 1);
      moveIn(m, pos[0], pos[1]);
    }
  }

  // A spring beside the meadow (nearest water-adjacent land tile if none nearby).
  const springNear = map.landmarks.some(
    (l) =>
      (l.kind === 'twin_springs' || l.kind === 'hot_spring') &&
      Math.hypot(l.x - mx, l.y - my) <= 8,
  );
  if (!springNear) {
    const springTile =
      candidates.find(([x, y]) => adjacentToWater(state, x, y)) ??
      candidates[0] ??
      [mx, my] as [number, number];
    const hasTwin = map.landmarks.some((l) => l.kind === 'twin_springs');
    map.landmarks.push({
      id: hasTwin ? 'twin_springs_haven' : 'twin_springs',
      kind: 'twin_springs',
      displayName: 'Twin Springs',
      x: springTile[0],
      y: springTile[1],
    });
  }

  // Relationships among the haven's people are kept.
  const kept = new Set(oldPeople.map((h) => h.id));
  for (const old of oldPeople) {
    const nh = byOld.get(old.id)!;
    nh.partnerId = old.partnerId !== null && kept.has(old.partnerId) ? old.partnerId : null;
    nh.children = old.children.filter((id) => kept.has(id));
    nh.parents = [
      old.parents[0] !== null && kept.has(old.parents[0]) ? old.parents[0] : null,
      old.parents[1] !== null && kept.has(old.parents[1]) ? old.parents[1] : null,
    ];
  }
  state.ties = parentState.ties
    .filter((t) => kept.has(t.a) && kept.has(t.b))
    .map(wholeTie);
  state.regards = parentState.regards
    .filter((r) => kept.has(r.from) && kept.has(r.to))
    .map(wholeRegard);
  state.rng.worldgen = rng.s;

  return idMap;
}

export interface CreateHavenOptions {
  worldId: string;
  parentWorldId: string;
  parentConfig: WorldConfig;
  parentState: WorldState;
  humanIds: number[];
}

export interface CreateHavenResult {
  sim: Sim;
  config: WorldConfig;
  idMap: Map<number, number>;
}

/** C-HAVEN: build the haven world for the chosen dead people. */
export function createHavenSim(opts: CreateHavenOptions): CreateHavenResult {
  const principalId =
    opts.humanIds.find((id) => isDeadMessenger(opts.parentState, id)) ?? opts.humanIds[0]!;
  const principal = opts.parentState.humans.find((h) => h.id === principalId);
  const config = havenConfig({
    parentConfig: opts.parentConfig,
    principalId,
    principalName: principal?.name ?? 'the dead',
    havenWorldId: opts.worldId,
    parentWorldId: opts.parentWorldId,
    humanIds: opts.humanIds,
    grantedTick: opts.parentState.tick,
  });
  const sim = Sim.create({ worldId: opts.worldId, config });
  const idMap = populateHavenSim(sim.state, opts.parentState, opts.humanIds);
  return { sim, config, idMap };
}
