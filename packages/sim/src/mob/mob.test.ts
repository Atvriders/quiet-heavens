import { DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR, type MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { startAction, tickAction } from '../humans/actions.js';
import { getRegard } from '../social/relationships.js';
import { recomputeRoles } from '../roles/roles.js';
import { ecoJoinChance } from './incite.js';
import { mobTick, throwStone, MOB_TIMEOUT_TICKS } from './mob.js';

function makeSim(seed = 2): Sim {
  return Sim.create({ worldId: 'w_p56mob', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function landTiles(sim: Sim, n: number): Array<[number, number]> {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  const out: Array<[number, number]> = [];
  for (let r = 0; r <= 10 && out.length < n; r++) {
    for (let dy = -r; dy <= r && out.length < n; dy++) {
      for (let dx = -r; dx <= r && out.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[y * map.size + x]!))) continue;
        if (out.some(([px, py]) => px === x && py === y)) continue;
        out.push([x, y]);
      }
    }
  }
  if (out.length < n) throw new Error('not enough land');
  return out;
}

function spawnAt(sim: Sim, name: string, x: number, y: number, ageYears = 30): Human {
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears }).humanId;
  const h = sim.state.humans.find((p) => p.id === id)!;
  h.birthTick = sim.state.tick - ageYears * TICKS_PER_YEAR;
  return h;
}

const idle = () => false;

function work(sim: Sim, h: Human, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    sim.state.tick += 1;
    tickAction(sim.state, h, idle);
  }
}

function decide(sim: Sim, req: MindRequest, choice: string): Array<Record<string, unknown>> {
  return sim.applyMindResult({
    requestId: req.id,
    worldId: req.worldId,
    kind: req.kind,
    ok: true,
    source: 'template',
    output: {
      choice,
      reason: 'so it is',
      says: null,
      tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
    },
    memoriesWritten: [],
  }) as unknown as Array<Record<string, unknown>>;
}

describe('P5.6 S13: a mob forms, a father defends, the mob disperses', () => {
  it('priest incites, 5 of 7 join, the father (respect 80) defends, 3 refuse and the mob disperses', () => {
    const sim = makeSim();
    const tiles = landTiles(sim, 11);
    const target = spawnAt(sim, 'Ash', tiles[0]![0], tiles[0]![1]); // the messenger
    sim.state.messengerId = target.id;
    const priest = spawnAt(sim, 'Cedar', tiles[1]![0], tiles[1]![1]);
    const father = spawnAt(sim, 'Birch', tiles[2]![0], tiles[2]![1]);
    target.parents = [father.id, null];
    const crowd = tiles.slice(3, 10).map(([x, y], i) => spawnAt(sim, String.fromCharCode(68 + i), x, y));
    expect(crowd).toHaveLength(7);
    // nearby to the priest (all within 8): landTiles returns a compact ring
    for (const c of crowd) {
      expect(Math.max(Math.abs(c.x - priest.x), Math.abs(c.y - priest.y))).toBeLessThanOrEqual(8);
    }
    for (const c of crowd) c.lod = 'FOCAL';
    // the father is respected: mean respect 80
    getRegard(sim.state, priest.id, father.id).respect = 80;
    recomputeRoles(sim.state);
    sim.state.eventBuffer.splice(0);
    // 1. INCITE
    expect(startAction(sim.state, priest, 'INCITE', { kind: 'human', id: target.id })).toBe(true);
    work(sim, priest, 6);
    const incited = sim.state.eventBuffer.filter((e) => e.type === 'mob.incited');
    expect(incited).toHaveLength(1);
    const joinReqs = sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'join_mob');
    expect(joinReqs).toHaveLength(7);
    // 2. 5 of 7 join
    const events: Array<Record<string, unknown>> = [];
    joinReqs.slice(0, 5).forEach((r, i) => events.push(...decide(sim, r, i < 5 ? 'join' : 'refuse')));
    joinReqs.slice(5).forEach((r) => events.push(...decide(sim, r, 'refuse')));
    const formed = events.filter((e) => e.type === 'mob.formed');
    expect(formed).toHaveLength(1);
    expect((formed[0]!.memberIds as number[]).length).toBe(5);
    expect(sim.state.mobs).toHaveLength(1);
    const mob = sim.state.mobs[0]!;
    expect(mob.active).toBe(true);
    // 3. the father (kin, respect 80) DEFENDs
    expect(startAction(sim.state, father, 'DEFEND', null)).toBe(true);
    work(sim, father, 4);
    const reReqs = sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'defend_mob');
    expect(reReqs).toHaveLength(5);
    for (const r of reReqs) expect(r.payload.joinChance).toBeCloseTo(0.2, 12); // 1 - 80/100
    // 3 refuse, 2 stay -> fewer than 3 members
    const reEvents: Array<Record<string, unknown>> = [];
    reReqs.slice(0, 3).forEach((r) => reEvents.push(...decide(sim, r, 'refuse')));
    reReqs.slice(3).forEach((r) => reEvents.push(...decide(sim, r, 'join')));
    // 4. dispersed {reason:'defended'}
    const dispersed = reEvents.filter((e) => e.type === 'mob.dispersed');
    expect(dispersed).toHaveLength(1);
    expect(dispersed[0]!.reason).toBe('defended');
    expect(mob.active).toBe(false);
    expect(mob.memberIds).toHaveLength(2);
  });
});

describe('P5.6 Eco join rule', () => {
  it('is 0.6 when affinity(P) - affinity(V) > 20 and (anger or shared devotion > 0.5), else 0', () => {
    const sim = makeSim();
    const [a, b, c] = landTiles(sim, 3).map(([x, y], i) => spawnAt(sim, String.fromCharCode(65 + i), x, y));
    const joiner = a!;
    const inciter = b!;
    const target = c!;
    // affinity difference below the threshold: never join
    getRegard(sim.state, joiner.id, inciter.id).affinity = 10;
    expect(ecoJoinChance(sim.state, joiner, inciter, target)).toBe(0);
    // above the threshold but neither angry nor devoted: 0
    getRegard(sim.state, joiner.id, inciter.id).affinity = 30;
    getRegard(sim.state, joiner.id, target.id).affinity = 0;
    expect(ecoJoinChance(sim.state, joiner, inciter, target)).toBe(0);
    // anger in recent emotions: 0.6
    const day = Math.floor((36 + sim.state.tick) / 144);
    sim.state.mindTagsDaily[`${day}:${joiner.id}`] = {
      count: 1,
      stanceSum: 0,
      mentions: 0,
      thinks: 0,
      emotions: { anger: 1 },
      signatures: {},
    };
    expect(ecoJoinChance(sim.state, joiner, inciter, target)).toBe(0.6);
    // without anger but with shared devotion to the inciter's deity: 0.6
    sim.state.mindTagsDaily[`${day}:${joiner.id}`]!.emotions = {};
    inciter.belief.devotions.push({ deityId: 1, devotion: 0.9 });
    joiner.belief.devotions.push({ deityId: 1, devotion: 0.6 });
    expect(ecoJoinChance(sim.state, joiner, inciter, target)).toBe(0.6);
  });
});

describe('P5.6 dispersal and stones', () => {
  it('a mob whose target has fled disperses after 6 game hours (timeout)', () => {
    const sim = makeSim();
    const tiles = landTiles(sim, 5);
    const target = spawnAt(sim, 'Ash', tiles[0]![0], tiles[0]![1]);
    const members = tiles.slice(1).map(([x, y], i) => spawnAt(sim, String.fromCharCode(66 + i), x, y));
    sim.state.mobs.push({
      id: ++sim.state.counters.mob!,
      inciterId: members[0]!.id,
      targetId: target.id,
      memberIds: members.map((m) => m.id),
      formedTick: sim.state.tick,
      active: true,
      defending: false,
      pendingReDecisions: 0,
    });
    const mob = sim.state.mobs[0]!;
    // the target flees far beyond range
    target.x = target.x + 60;
    if (target.x >= sim.state.map!.size) target.x = target.x - 60 - 30 > 0 ? target.x - 30 : 0;
    sim.state.eventBuffer.splice(0);
    expect(MOB_TIMEOUT_TICKS).toBe(36); // 6 game hours at 6 ticks an hour
    for (let t = 1; t < 36; t++) {
      sim.state.tick += 1;
      mobTick(sim.state);
      expect(mob.active).toBe(true);
    }
    sim.state.tick += 1;
    mobTick(sim.state);
    expect(mob.active).toBe(false);
    const dispersed = sim.state.eventBuffer.filter((e) => e.type === 'mob.dispersed');
    expect(dispersed).toHaveLength(1);
    expect(dispersed[0]!.reason).toBe('timeout');
  });

  it('stone hits land at 0.35 over 1,000 throws (within 3σ) and a stoning death is violence', () => {
    const sim = makeSim();
    const [a, b] = landTiles(sim, 2).map(([x, y], i) => spawnAt(sim, String.fromCharCode(65 + i), x, y));
    const thrower = a!;
    const victim = b!;
    thrower.inventory.push({ item: 'stone', qty: 1000, acquiredTick: 0 });
    let hits = 0;
    for (let i = 0; i < 1000; i++) {
      victim.needs.health = 100;
      if (throwStone(sim.state, thrower, victim)) hits += 1;
    }
    const p = hits / 1000;
    const sigma = Math.sqrt((0.35 * 0.65) / 1000);
    expect(p).toBeGreaterThan(0.35 - 3 * sigma);
    expect(p).toBeLessThan(0.35 + 3 * sigma);
    // stoning death
    victim.needs.health = 1;
    thrower.inventory.push({ item: 'stone', qty: 200, acquiredTick: 0 });
    sim.state.eventBuffer.splice(0);
    let killed = false;
    for (let i = 0; i < 200 && !killed; i++) {
      victim.needs.health = 1;
      if (throwStone(sim.state, thrower, victim)) killed = !victim.alive;
    }
    expect(victim.alive).toBe(false);
    expect(victim.deathCause).toBe('violence');
    const died = sim.state.eventBuffer.filter((e) => e.type === 'human.died');
    expect(died.some((e) => e.humanId === victim.id && e.cause === 'violence')).toBe(true);
  });
});
