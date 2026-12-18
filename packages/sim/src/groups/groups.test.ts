import { BIOMES, CONCEPTS, DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, TICKS_PER_YEAR, type MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { addItem } from '../humans/items.js';
import { getRegard } from '../social/relationships.js';
import { recomputeRoles } from '../roles/roles.js';
import { tensionFor, tensionDaily } from './tension.js';
import { crossesRiver, findSplitSite, siteScore } from './siteSearch.js';
import { settlementsDaily, mergeDaily } from './peoples.js';
import { ensurePhonology, makeWord, type Phonology } from '../lexicon/phonology.js';
import { copyWithDrift } from '../lexicon/drift.js';
import { forkPeopleLexicon } from '../lexicon/fork.js';
import { intelligibility } from '../lexicon/intelligibility.js';

function makeSim(seed = 2): Sim {
  return Sim.create({ worldId: 'w_p55groups', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function landNearMeadow(sim: Sim, k: number): [number, number] {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  let seen = 0;
  for (let r = 0; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[y * map.size + x]!))) continue;
        if (seen === k) return [x, y];
        seen += 1;
      }
    }
  }
  throw new Error('no land near the meadow');
}

function spawn(sim: Sim, name: string, k: number, ageYears = 30): Human {
  const [x, y] = landNearMeadow(sim, k);
  const id = sim.createHuman({
    name,
    sex: 'F',
    x,
    y,
    surprise: true,
    ageYears: Math.max(16, Math.min(40, ageYears)),
  }).humanId;
  const h = sim.state.humans.find((z) => z.id === id)!;
  h.birthTick = sim.state.tick - ageYears * TICKS_PER_YEAR;
  return h;
}

const NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function adultBlock(sim: Sim, n: number, ageYears = 30): Human[] {
  const out: Human[] = [];
  for (let i = 0; i < n; i++) out.push(spawn(sim, NAMES[i % NAMES.length]!, i, ageYears));
  return out;
}

function decideResult(sim: Sim, req: MindRequest, choice: string): Array<Record<string, unknown>> {
  return sim.applyMindResult({
    requestId: req.id,
    worldId: req.worldId,
    kind: req.kind,
    ok: true,
    source: 'template',
    output: { choice, reason: 'so it is', says: null, tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] } },
    memoriesWritten: [],
  }) as unknown as Array<Record<string, unknown>>;
}

describe('P5.5 tension', () => {
  it('equals the C-GROUPS formula for a fixture people', () => {
    const sim = makeSim();
    const adults = adultBlock(sim, 4);
    // beliefDiv: 2 of 4 devoted (p = .5 -> 4p(1-p) = 1), all faith 0 -> sd 0
    adults[0]!.belief.devotions.push({ deityId: 1, devotion: 0.6 });
    adults[1]!.belief.devotions.push({ deityId: 1, devotion: 0.6 });
    // conflict: 2 quarrels in the last 30 days / 4 adults = 0.5
    adults[0]!.recentActions.push({ kind: 'ARGUE', tick: sim.state.tick - 100 });
    adults[1]!.recentActions.push({ kind: 'FIGHT', tick: sim.state.tick - 100 });
    // food: 4 adults x 5 = 20 / 40 = 0.5 -> scarcity 0.5; crowding 0 (4 adults)
    for (const h of adults) addItem(sim.state, h, 'berries', 5);
    // 0.4·1 + 0.3·0.5 + 0.2·0 + 0.1·0.5 = 0.6
    expect(tensionFor(sim.state, 1)).toBeCloseTo(0.6, 12);
  });
});

describe('P5.5 site search', () => {
  function craftedMap(sim: Sim, withRiver: boolean): { cx: number; cy: number } {
    const map = sim.state.map!;
    const size = map.size;
    const cx = Math.floor(size / 2);
    const grass = BIOMES.indexOf('grass');
    map.biome = new Array(size * size).fill(grass);
    map.riverMask = new Array(size * size).fill(0);
    if (withRiver) {
      const river = BIOMES.indexOf('river');
      for (let y = 0; y < size; y++) {
        map.biome[y * size + cx + 10] = river;
        map.riverMask[y * size + cx + 10] = 1;
      }
    }
    sim.state.nodes = [];
    // the settlement sits near the northern shore so the 15-tile rule bites
    sim.state.settlements = [{ id: 1, peopleId: 1, name: 'home', x: cx, y: 5, foundedTick: 0, lastDwellingTick: 0 }];
    return { cx, cy: 5 };
  }

  it('is deterministic, keeps 15 tiles from every settlement and the across-river +20 changes the choice', () => {
    const sim = makeSim();
    const { cx, cy } = craftedMap(sim, true);
    const site = findSplitSite(sim.state, 1)!;
    expect(site).not.toBeNull();
    expect(findSplitSite(sim.state, 1)).toEqual(site);
    // legal distance from the settlement
    expect(Math.hypot(site.x - cx, site.y - cy)).toBeGreaterThanOrEqual(15);
    // the +20 puts the across-river tile at the top: 30 (water within 3) + 20
    expect(crossesRiver(sim.state, cx, cy, site.x, site.y)).toBe(true);
    expect(site).toEqual({ x: cx + 13, y: 13, score: 50 });
    // a tile 12 tiles out would be illegal: the best 50-score tile under 15 is not chosen
    expect(Math.hypot(cx + 11 - cx, 0 - cy)).toBeLessThan(15);
    // the same water bonus on the home side scores 30: the +20 is what changes the pick
    expect(siteScore(sim.state, 1, cx + 7, 0)).toBe(30);
    // without a river the first legal tile in y·size+x order wins (0,0)
    const dry = makeSim();
    craftedMap(dry, false);
    expect(findSplitSite(dry.state, 1)).toEqual({ x: 0, y: 0, score: 0 });
  });
});

describe('P5.5 settlements', () => {
  function dwelling(sim: Sim, kind: 'lean_to' | 'hut', x: number, y: number, builderId: number): void {
    sim.state.structures.push({
      id: ++sim.state.counters.structure!,
      kind,
      x,
      y,
      condition: 100,
      progress: 100,
      builtTick: sim.state.tick,
      builderId,
      data: {},
    } as never);
  }

  it('the first dwelling founds a settlement', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 0);
    dwelling(sim, 'lean_to', h.x, h.y, h.id);
    settlementsDaily(sim.state, 1);
    expect(sim.state.settlements).toHaveLength(1);
    expect(sim.state.settlements[0]!.peopleId).toBe(1);
  });

  it('a dwelling 13 tiles away founds a second settlement with a NAME job; 11 tiles does not', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 0);
    dwelling(sim, 'lean_to', h.x, h.y, h.id);
    settlementsDaily(sim.state, 1);
    expect(sim.state.settlements).toHaveLength(1);
    sim.drainMindRequests();
    dwelling(sim, 'hut', h.x + 11, h.y, h.id);
    settlementsDaily(sim.state, 2);
    expect(sim.state.settlements).toHaveLength(1);
    dwelling(sim, 'hut', h.x + 13, h.y, h.id);
    settlementsDaily(sim.state, 3);
    expect(sim.state.settlements).toHaveLength(2);
    const names = sim.drainMindRequests().filter((r) => r.kind === 'NAME');
    expect(names).toHaveLength(1);
    expect(typeof names[0]!.payload.settlementId).toBe('number');
  });

  it('a settlement with no dwelling for 30 days is abandoned', () => {
    const sim = makeSim();
    sim.state.settlements.push({ id: 1, peopleId: 1, name: 'old camp', x: 10, y: 10, foundedTick: 0, lastDwellingTick: 0 });
    sim.state.tick = 29 * TICKS_PER_DAY;
    settlementsDaily(sim.state, 29);
    expect(sim.state.settlements).toHaveLength(1);
    sim.state.tick = 30 * TICKS_PER_DAY;
    settlementsDaily(sim.state, 30);
    expect(sim.state.settlements).toHaveLength(0);
  });
});

describe('P5.5 merging', () => {
  it('a people reduced to 3 members joins the nearest people the next day', () => {
    const sim = makeSim();
    const a = adultBlock(sim, 6);
    // a second people with 3 adults
    sim.state.people.push({
      id: 2,
      name: 'the Hill folk',
      gloss: 'hill',
      hue: 100,
      foundedTick: 0,
      parentId: 1,
      consonants: [],
      vowels: [],
      soundRules: [],
      lexicon: {},
    });
    const movers = [spawn(sim, 'G', 6), spawn(sim, 'H', 7), spawn(sim, 'J', 8)];
    for (const m of movers) m.peopleId = 2;
    sim.state.settlements.push({ id: 1, peopleId: 1, name: 'home', x: a[0]!.x, y: a[0]!.y, foundedTick: 0, lastDwellingTick: 0 });
    sim.state.settlements.push({ id: 2, peopleId: 2, name: 'hill camp', x: movers[0]!.x, y: movers[0]!.y, foundedTick: 0, lastDwellingTick: 0 });
    mergeDaily(sim.state, 1);
    expect(sim.state.people.map((p) => p.id)).toEqual([1]);
    for (const m of movers) expect(m.peopleId).toBe(1);
    expect(sim.state.settlements.every((s) => s.peopleId === 1)).toBe(true);
  });
});

describe('P5.5 S8: tension, leave_people, follow_leader, a new people', () => {
  function splitSetup(): { sim: Sim; adults: Human[]; leader: Human; mother: Human; child: Human } {
    const sim = makeSim();
    const adults = adultBlock(sim, 6);
    const leader = adults[0]!;
    // the leader is respected enough to have influence >= 0.4
    for (const o of adults.slice(1)) getRegard(sim.state, o.id, leader.id).respect = 100;
    recomputeRoles(sim.state);
    expect(leader.influence).toBeGreaterThanOrEqual(0.4);
    const mother = adults[1]!;
    const child = spawn(sim, 'K', 8, 4);
    child.parents = [mother.id, null];
    // fill the parent lexicon so the fork has something to drift
    const ph = ensurePhonology(sim.state, 1);
    const rng = Rng.fromSeed(7, 'p55|lexicon');
    const lexicon: Record<string, string> = {};
    for (const c of CONCEPTS.slice(0, 40)) lexicon[c] = makeWord(ph, rng);
    sim.state.people[0]!.lexicon = lexicon;
    sim.state.settlements.push({ id: 1, peopleId: 1, name: 'home', x: leader.x, y: leader.y, foundedTick: 0, lastDwellingTick: 0 });
    return { sim, adults, leader, mother, child };
  }

  it('a forced tension of 0.6 for 30 days asks the leader to leave; followers, minors and the fork follow', () => {
    const { sim, adults, leader, mother, child } = splitSetup();
    sim.state.forcedTension[1] = 0.6;
    for (let day = 1; day <= 30; day++) {
      sim.state.tick = day * TICKS_PER_DAY;
      tensionDaily(sim.state, day);
      // invariant every day: everyone belongs to exactly one existing people
      const ids = new Set(sim.state.people.map((p) => p.id));
      for (const h of sim.state.humans) if (h.alive) expect(ids.has(h.peopleId)).toBe(true);
    }
    const leave = sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'leave_people');
    expect(leave).toHaveLength(1);
    expect(leave[0]!.subjects).toEqual([leader.id]);
    // scripted: leave
    decideResult(sim, leave[0]!, 'leave');
    const follows = sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'follow_leader');
    expect(follows.length).toBeGreaterThanOrEqual(5);
    // two follow (mother and one other), the rest stay
    const motherReq = follows.find((r) => r.subjects[0] === mother.id)!;
    const otherReq = follows.find((r) => r.subjects[0] !== mother.id)!;
    const madeEvents: Array<Record<string, unknown>> = [];
    madeEvents.push(...decideResult(sim, motherReq, 'follow'));
    madeEvents.push(...decideResult(sim, otherReq, 'follow'));
    for (const r of follows) if (r !== motherReq && r !== otherReq) madeEvents.push(...decideResult(sim, r, 'stay'));
    expect(sim.state.people).toHaveLength(2);
    const daughter = sim.state.people[1]!;
    expect(daughter.parentId).toBe(1);
    expect(daughter.name).not.toBe('');
    // forked lexicon: one drift pass, so similarity < 1
    expect(intelligibility(sim.state.people[0]!.lexicon, daughter.lexicon)).toBeLessThan(1);
    // the daughter has a settlement
    expect(sim.state.settlements.filter((s) => s.peopleId === daughter.id)).toHaveLength(1);
    // people.founded lists every member, including the minor who followed her mother
    const founded = madeEvents.filter((e) => e.type === 'people.founded');
    expect(founded).toHaveLength(1);
    const members = founded[0]!.memberIds as number[];
    expect(members).toContain(leader.id);
    expect(members).toContain(mother.id);
    expect(members).toContain(child.id);
    expect(child.peopleId).toBe(daughter.id);
    // nobody belongs to two peoples: every human is in at most one member list
    const seen = new Set<number>();
    for (const id of members) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
    expect(adults.filter((a) => a.peopleId === daughter.id).length).toBe(3);
  });
});

describe('P5.5 budding and MAX_PEOPLES', () => {
  function budSetup(n: number): { sim: Sim; leader: Human } {
    const sim = makeSim();
    const adults = adultBlock(sim, n);
    const leader = adults[0]!;
    for (const o of adults.slice(1)) getRegard(sim.state, o.id, leader.id).respect = 100;
    recomputeRoles(sim.state);
    sim.state.settlements.push({ id: 1, peopleId: 1, name: 'home', x: leader.x, y: leader.y, foundedTick: 0, lastDwellingTick: 0 });
    return { sim, leader };
  }

  it('a harmonious people with 30+ adults and crowding >= 0.8 for 60 days buds off a daughter people', () => {
    // crowding = (adults - 12) / 24: 32 adults gives 0.833 (30 adults is only 0.75 by the formula)
    const { sim } = budSetup(32);
    for (let day = 1; day <= 60; day++) {
      sim.state.tick = day * TICKS_PER_DAY;
      tensionDaily(sim.state, day);
    }
    const leave = sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'leave_people');
    expect(leave).toHaveLength(1);
    expect(sim.state.tension[1]!.budDays).toBe(60);
  });

  it('29 adults (and 31: crowding 0.79) never bud even after 60 days', () => {
    for (const n of [29, 31]) {
      const { sim } = budSetup(n);
      for (let day = 1; day <= 60; day++) {
        sim.state.tick = day * TICKS_PER_DAY;
        tensionDaily(sim.state, day);
      }
      expect(sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'leave_people')).toHaveLength(0);
    }
  });

  it('MAX_PEOPLES: an S island already holding 6 peoples cannot split even when tension is forced', () => {
    const sim = makeSim();
    const adults = adultBlock(sim, 6);
    const leader = adults[0]!;
    for (const o of adults.slice(1)) getRegard(sim.state, o.id, leader.id).respect = 100;
    recomputeRoles(sim.state);
    for (let i = 2; i <= 6; i++) {
      sim.state.people.push({
        id: i,
        name: `people ${i}`,
        gloss: 'x',
        hue: i * 40,
        foundedTick: 0,
        parentId: null,
        consonants: [],
        vowels: [],
        soundRules: [],
        lexicon: {},
      });
    }
    expect(sim.state.people).toHaveLength(6);
    sim.state.forcedTension[1] = 0.6;
    for (let day = 1; day <= 30; day++) {
      sim.state.tick = day * TICKS_PER_DAY;
      tensionDaily(sim.state, day);
    }
    expect(sim.drainMindRequests().filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'leave_people')).toHaveLength(0);
    expect(sim.state.people).toHaveLength(6);
  });
});

describe('P5.5 C-LEXICON: a split-off language diverges', () => {
  it('the daughter rules differ from the parent in >= 2 of 3 and 3 generations of drift diverge further than a control', () => {
    const sim = makeSim();
    const ph = ensurePhonology(sim.state, 1);
    const parentLexicon: Record<string, string> = {};
    const rng = Rng.fromSeed(11, 'p55|parent');
    for (const c of CONCEPTS.slice(0, 40)) parentLexicon[c] = makeWord(ph, rng);
    sim.state.people[0]!.lexicon = parentLexicon;
    const { phonology: daughterPhon, lexicon: daughterLexicon } = forkPeopleLexicon(sim.state, 1, 2);
    const differing = daughterPhon.soundRules.filter((r) => !ph.soundRules.includes(r)).length;
    expect(differing).toBeGreaterThanOrEqual(2);
    const drift = (phon: Phonology, start: Record<string, string>, salt: string): Record<string, string> => {
      let lex = start;
      for (let g = 0; g < 3; g++) {
        const r = Rng.fromSeed(13, `p55|drift|${salt}|${g}`);
        lex = copyWithDrift(phon, lex, r);
      }
      return lex;
    };
    const control = drift(ph, parentLexicon, 'control');
    const daughterGen3 = drift(daughterPhon, daughterLexicon, 'daughter');
    const simControl = intelligibility(parentLexicon, control);
    const simDaughter = intelligibility(parentLexicon, daughterGen3);
    expect(simDaughter).toBeLessThan(simControl);
  });
});
