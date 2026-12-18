import { calendarAt, DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, TICKS_PER_YEAR, tickAt, type RngState } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { createMindRequest } from '../mind/triggers.js';
import { createDeity } from '../religion/deities.js';
import { getRegard } from '../social/relationships.js';
import { ensureWeatherThrough, WARMUP_START } from '../weather/table.js';
import {
  isProxyEligible, maybeAttachProxyIdea, placeWhispers, PROXY_IDEA_HINT, queueMurmurPlan, wakeMurmur,
} from '../index.js';
import { personContext } from '../mind/context.js';
import { addItem } from '../humans/items.js';

function makeSim(): Sim {
  const cfg = {
    ...DEFAULT_WORLD_CONFIG,
    seed: 17,
    size: 'S' as const,
    murmur: { ...DEFAULT_WORLD_CONFIG.murmur, enabled: true, whispersPerDay: 5 as const },
  };
  return Sim.create({ worldId: 'w_p63proxy', config: cfg });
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
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function rngStateMatching(preds: Array<(v: number) => boolean>): RngState {
  for (let seed = 1; seed < 500_000; seed++) {
    const base = Rng.fromSeed(seed, 'proxy-test');
    const probe = new Rng([...base.s] as [number, number, number, number]);
    let ok = true;
    for (const pred of preds) if (!pred(probe.next())) ok = false;
    if (ok) return [...base.s] as RngState;
  }
  throw new Error('no rng seed found');
}

function giveWhisper(sim: Sim, target: string, tactic: string, perceive: boolean) {
  sim.state.rng.murmur = rngStateMatching([(v) => (perceive ? v < 0.1 : v > 0.99)]);
  queueMurmurPlan(sim.state, {
    whispers: [{ target, text: `A ${tactic} whisper for ${target}.`, tactic, rationale: 'test' }],
  });
  return placeWhispers(sim.state)[0]!;
}

describe('P6.3 proxy prophecy eligibility', () => {
  it('needs pride > 0.6 with a priest/chief/prophet role, or influence ≥ 0.5, and adulthood', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const b = spawn(sim, 'Cedar', 1);
    const c = spawn(sim, 'Rowan', 2);

    // proud priest → eligible
    a.roles = ['priest'];
    a.traits.pride = 0.8;
    a.influence = 0.1;
    expect(isProxyEligible(sim.state, a)).toBe(true);
    // humble priest → not eligible
    a.traits.pride = 0.3;
    expect(isProxyEligible(sim.state, a)).toBe(false);
    // proud chief → eligible
    b.roles = ['chief'];
    b.traits.pride = 0.65;
    b.influence = 0.1;
    expect(isProxyEligible(sim.state, b)).toBe(true);
    // proud nobody → not eligible
    c.roles = [];
    c.traits.pride = 0.9;
    c.influence = 0.2;
    expect(isProxyEligible(sim.state, c)).toBe(false);
    // ambitious nobody → eligible
    c.influence = 0.5;
    expect(isProxyEligible(sim.state, c)).toBe(true);
    // a child never is, however proud and ambitious
    b.roles = ['prophet'];
    b.traits.pride = 0.9;
    b.influence = 0.9;
    b.birthTick = sim.state.tick - 10 * TICKS_PER_YEAR;
    expect(isProxyEligible(sim.state, b)).toBe(false);
  });
});

describe('P6.3 proxy idea hint', () => {
  it('a perceived weather whisper to an eligible priest arms the hint for the next PLAN, once', () => {
    const sim = makeSim();
    const priest = spawn(sim, 'Ash', 0);
    priest.roles = ['priest'];
    priest.traits.pride = 0.8;
    priest.influence = 0.1;
    wakeMurmur(sim.state);

    // A fear whisper does not arm it; neither does a weather whisper to an ineligible person.
    const low = spawn(sim, 'Cedar', 1);
    low.traits.pride = 0.3;
    low.roles = [];
    low.influence = 0.1;
    const fear = giveWhisper(sim, 'Ash', 'fear', true);
    expect(fear.perceived).toBe(true);
    expect(priest.proxyIdea).toBeUndefined();
    const ineligible = giveWhisper(sim, 'Cedar', 'weather', true);
    expect(ineligible.perceived).toBe(true);
    expect(low.proxyIdea).toBeUndefined();
    // A dissolved weather whisper never arms it.
    const dissolved = giveWhisper(sim, 'Ash', 'weather', false);
    expect(dissolved.perceived).toBe(false);
    expect(priest.proxyIdea).toBeUndefined();
    // The guard itself: a dissolved weather whisper never arms the hint.
    expect(maybeAttachProxyIdea(sim.state, priest, { tactic: 'weather', perceived: false })).toBe(false);
    expect(priest.proxyIdea).toBeUndefined();

    // The weather whisper as instructed: a real perceived whisper to the eligible priest.
    sim.state.rng.murmur = rngStateMatching([(v) => v < 0.1]);
    queueMurmurPlan(sim.state, {
      whispers: [{ target: 'Ash', text: 'A hard sky is coming within days.', tactic: 'weather', rationale: 'test' }],
    });
    const placed = placeWhispers(sim.state)[0]!;
    expect(placed.tactic).toBe('weather');
    expect(placed.perceived).toBe(true);
    expect(priest.proxyIdea).toBe(PROXY_IDEA_HINT);
    expect(personContext(sim.state, priest).ideaHint).toBe(PROXY_IDEA_HINT);

    // The next PLAN request carries it and consumes it.
    const planReq = createMindRequest(sim.state, 'PLAN', [priest]);
    expect(planReq.persons[0]!.ideaHint).toBe(PROXY_IDEA_HINT);
    expect(priest.proxyIdea).toBeUndefined();
    const second = createMindRequest(sim.state, 'PLAN', [priest]);
    expect(second.persons[0]!.ideaHint).toBeNull();
  });

  it('is consumed by the next REACT too', () => {
    const sim = makeSim();
    const priest = spawn(sim, 'Ash', 0);
    priest.roles = ['prophet'];
    priest.traits.pride = 0.7;
    priest.influence = 0.1;
    wakeMurmur(sim.state);
    const placed = giveWhisper(sim, 'Ash', 'weather', true);
    expect(placed.perceived).toBe(true);
    expect(priest.proxyIdea).toBe(PROXY_IDEA_HINT);
    const react = createMindRequest(sim.state, 'REACT', [priest], { eventText: 'Rain.' });
    expect(react.persons[0]!.ideaHint).toBe(PROXY_IDEA_HINT);
    expect(priest.proxyIdea).toBeUndefined();
  });
});

describe('P6.3 chain: weather whisper → idea hint → PLAN PROPHESY → prophecy resolved', () => {
  it('claims "rain within 3 days" and resolves fulfilled at dueTick with devotion +0.1 and respect +10', () => {
    const sim = makeSim();
    const priest = spawn(sim, 'Ash', 0);
    const witnessA = spawn(sim, 'Cedar', 1);
    const witnessB = spawn(sim, 'Rowan', 2);
    priest.roles = ['priest'];
    priest.traits.pride = 0.8;
    priest.influence = 0.1;
    for (const h of [priest, witnessA, witnessB]) {
      h.needs = { satiety: 85, hydration: 85, energy: 90, warmth: 85, health: 90, social: 80, safety: 85 };
      addItem(sim.state, h, 'berries', 6);
    }
    // The priest already honors a god, so a fulfilled prophecy feeds devotion.
    const deity = createDeity(sim.state, {
      name: 'Kara', gloss: 'the river mother', domain: 'river', peopleId: priest.peopleId,
      origin: { kind: 'idol', artifactId: 0 },
    });
    priest.belief.devotions = [{ deityId: deity.id, devotion: 0.7 }];
    witnessA.belief.devotions = [{ deityId: deity.id, devotion: 0.2 }];
    witnessB.belief.devotions = [{ deityId: deity.id, devotion: 0.2 }];
    wakeMurmur(sim.state);
    sim.state.eventBuffer.length = 0;

    // 1. A perceived weather whisper to the eligible priest.
    const placed = giveWhisper(sim, 'Ash', 'weather', true);
    expect(placed.perceived).toBe(true);
    expect(priest.proxyIdea).toBe(PROXY_IDEA_HINT);

    // 2. Their next PLAN carries the idea hint.
    const planReq = createMindRequest(sim.state, 'PLAN', [priest]);
    expect(planReq.persons[0]!.ideaHint).toBe(PROXY_IDEA_HINT);

    // 3. A scripted PLAN includes PROPHESY with the claim "rain in three days".
    const events = sim.applyMindResult({
      requestId: planReq.id,
      worldId: planReq.worldId,
      kind: 'PLAN',
      ok: true,
      source: 'llm',
      output: {
        thought: 'The sky told me to speak.',
        intentions: [{ action: 'PROPHESY', target: null, when: 'morning', why: 'announce what you sensed' }],
        prayer: null, prayerTo: null, idea: null, coin: [],
        tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
      },
      memoriesWritten: [],
    }) as unknown as Array<Record<string, unknown>>;
    expect(events.length).toBeGreaterThanOrEqual(0);

    // 4. The sim performs the planned PROPHESY: prophecy.claimed fires.
    let claimed: Record<string, unknown> | undefined;
    const all: Array<Record<string, unknown>> = [];
    for (let i = 0; i < 60 && !claimed; i++) {
      const tickEvents = sim.step(1);
      all.push(...(tickEvents as unknown as Array<Record<string, unknown>>));
      claimed = all.find((e) => e.type === 'prophecy.claimed');
    }
    expect(claimed, 'PROPHESY was performed from the scripted plan').toBeDefined();
    expect(claimed!.claimantId).toBe(priest.id);
    const prophecy = sim.state.prophecies[0]!;
    expect(prophecy.kind).toBe('rain_within');
    expect(prophecy.text).toBe('rain within 3 days');
    expect(prophecy.dueTick).toBe(prophecy.claimTick + 3 * TICKS_PER_DAY);
    expect(prophecy.witnessIds.sort()).toEqual([witnessA.id, witnessB.id].sort());

    // Witness baseline before resolution.
    const respectBefore = getRegard(sim.state, witnessA.id, priest.id).respect;
    const respectBeforeB = getRegard(sim.state, witnessB.id, priest.id).respect;
    expect(witnessA.belief.devotions[0]!.devotion).toBeCloseTo(0.2, 5);

    // The forecast table says rain within the window (from the forecast the Murmur read).
    const dueDay = calendarAt(prophecy.dueTick).dayIndex;
    ensureWeatherThrough(sim.state, dueDay + 1);
    const row = sim.state.weatherTable[dueDay - WARMUP_START]!;
    row.precipMm = 2.5;
    row.regime = 'wet';
    row.sky = 'rain';

    // 5. At the first daily tick at/after dueTick the prophecy resolves fulfilled.
    sim.state.tick = tickAt(dueDay + 1, 0) - 2;
    sim.state.eventBuffer.length = 0;
    let resolved: Record<string, unknown> | undefined;
    for (let i = 0; i < 8 && !resolved; i++) {
      const tickEvents = sim.step(1);
      resolved = (tickEvents as unknown as Array<Record<string, unknown>>).find((e) => e.type === 'prophecy.resolved');
    }
    expect(resolved).toBeDefined();
    expect(resolved!.fulfilled).toBe(true);
    expect(prophecy.resolved).toBe(true);
    expect(prophecy.fulfilled).toBe(true);

    // Witnesses' devotion +0.1 (0.2 − 0.005 midnight decay + 0.1 = 0.295) and the claimant's respect +10.
    expect(witnessA.belief.devotions[0]!.devotion).toBeCloseTo(0.295, 6);
    expect(witnessB.belief.devotions[0]!.devotion).toBeCloseTo(0.295, 6);
    expect(getRegard(sim.state, witnessA.id, priest.id).respect).toBeCloseTo(Math.min(100, respectBefore + 10), 5);
    expect(getRegard(sim.state, witnessB.id, priest.id).respect).toBeCloseTo(Math.min(100, respectBeforeB + 10), 5);
  });
});
