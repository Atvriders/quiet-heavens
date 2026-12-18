import { DAYS_PER_YEAR, DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, tickAt, type MindRequest, type RngState } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { createMindRequest } from '../mind/triggers.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import {
  MURMUR_WAKE_DAY, perceptionChance, placeWhispers, queueMurmurPlan, murmurPressure,
  rollPerception, type MurmurPlanInput,
} from '../index.js';

function makeSim(over: { enabled?: boolean; whispersPerDay?: 1 | 2 | 3 | 4 | 5 } = {}): Sim {
  const cfg = {
    ...DEFAULT_WORLD_CONFIG,
    seed: 11,
    size: 'S' as const,
    murmur: {
      ...DEFAULT_WORLD_CONFIG.murmur,
      enabled: over.enabled ?? true,
      whispersPerDay: over.whispersPerDay ?? 3,
    },
  };
  return Sim.create({ worldId: 'w_p61murmur', config: cfg });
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

function spawn(sim: Sim, name: string, k: number): Human {
  const [x, y] = landNearMeadow(sim, k);
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

/** A murmur-stream state whose successive draws satisfy the predicates. */
function rngStateMatching(preds: Array<(v: number) => boolean>): RngState {
  for (let seed = 1; seed < 500_000; seed++) {
    const base = Rng.fromSeed(seed, 'murmur-test');
    const probe = new Rng([...base.s] as [number, number, number, number]);
    let ok = true;
    for (const pred of preds) if (!pred(probe.next())) ok = false;
    if (ok) return [...base.s] as RngState;
  }
  throw new Error('no rng seed found');
}
const rngStateWithFirstDraw = (pred: (v: number) => boolean): RngState => rngStateMatching([pred]);

function creatorMessage(sim: Sim, toIds: number[]) {
  deliverCreatorMessage(sim.state, {
    threadId: 1,
    messageId: 1,
    toIds,
    text: 'Do you hear me?',
    kind: 'speech',
    factId: null,
  });
}

function planRequest(sim: Sim): MindRequest {
  return createMindRequest(sim.state, 'MURMUR_PLAN', []);
}

function applyPlan(sim: Sim, req: MindRequest, plan: MurmurPlanInput) {
  return sim.applyMindResult({
    requestId: req.id,
    worldId: req.worldId,
    kind: req.kind,
    ok: true,
    source: 'template',
    output: plan,
    memoriesWritten: [],
  }) as unknown as Array<Record<string, unknown>>;
}

describe('P6.1 wake', () => {
  it('a disabled Murmur never wakes, not on a message and not at Year 2 Day 1', () => {
    const sim = makeSim({ enabled: false });
    const a = spawn(sim, 'Ash', 0);
    creatorMessage(sim, [a.id]);
    expect(sim.state.murmurAwakeTick).toBeNull();
    sim.state.tick = tickAt(MURMUR_WAKE_DAY, 0) - 2;
    sim.step(4);
    expect(sim.state.murmurAwakeTick).toBeNull();
    expect(sim.state.eventBuffer.some((e) => e.type === 'murmur.awake')).toBe(false);
  });

  it('wakes on the tick of the first creator.message', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    sim.step(5);
    expect(sim.state.murmurAwakeTick).toBeNull();
    sim.state.eventBuffer.length = 0;
    creatorMessage(sim, [a.id]);
    expect(sim.state.murmurAwakeTick).toBe(sim.state.tick);
    const first = sim.step(1);
    expect(first.filter((e) => e.type === 'murmur.awake')).toHaveLength(1);
    const second = sim.step(1);
    expect(second.some((e) => e.type === 'murmur.awake')).toBe(false);
  });

  it('with silence wakes at Year 2 Day 1 and emits murmur.awake', () => {
    expect(MURMUR_WAKE_DAY).toBe(DAYS_PER_YEAR);
    const sim = makeSim();
    spawn(sim, 'Ash', 0);
    const wakeTick = tickAt(MURMUR_WAKE_DAY, 0);
    sim.state.tick = wakeTick - 3;
    expect(sim.state.murmurAwakeTick).toBeNull();
    const events = sim.step(5);
    expect(sim.state.murmurAwakeTick).toBe(wakeTick);
    expect(events.some((e) => e.type === 'murmur.awake')).toBe(true);
  });
});

describe('P6.1 S5: perception, injection and pressure', () => {
  it('uses the C-MURMUR formula and the murmur stream, exactly one roll per whisper', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    a.traits.anxiety = 0.5;
    a.traits.diligence = 0.4;
    a.needs.satiety = 80;
    a.belief.faith = 40;
    a.kinDeathTick = undefined;
    // 0.25 + 0.5*(1 - 40/100) + 0.2*0.5 - 0.15*0.4 + 0 = 0.59
    expect(perceptionChance(sim.state, a)).toBeCloseTo(0.59, 6);
    a.needs.satiety = 20;
    expect(perceptionChance(sim.state, a)).toBeCloseTo(0.74, 6);
    a.needs.satiety = 80;
    a.kinDeathTick = sim.state.tick - 2 * TICKS_PER_DAY;
    expect(perceptionChance(sim.state, a)).toBeCloseTo(0.74, 6);
    a.kinDeathTick = sim.state.tick - 11 * TICKS_PER_DAY;
    expect(perceptionChance(sim.state, a)).toBeCloseTo(0.59, 6);

    // One whisper = one draw from the murmur stream.
    sim.state.rng.murmur = rngStateWithFirstDraw((v) => v < 0.5);
    const stream = [...sim.state.rng.murmur] as RngState;
    const probe = new Rng([...stream] as [number, number, number, number]);
    const expectedRoll = probe.next();
    expect(rollPerception(sim.state, a)).toBe(expectedRoll < 0.59);
    expect(sim.state.rng.murmur).toEqual(probe.s);

    // Place two whispers through the real path: two rolls, two whisper events.
    sim.state.murmur.whispers.length = 0;
    sim.state.eventBuffer.length = 0;
    creatorMessage(sim, [a.id]);
    sim.state.eventBuffer.length = 0;
    // First roll perceived (p = 0.59), second roll dissolved.
    sim.state.rng.murmur = rngStateMatching([(v) => v < 0.5, (v) => v >= 0.8]);
    queueMurmurPlan(sim.state, {
      whispers: [
        { target: 'Ash', text: 'They fear what you carry.', tactic: 'fear', rationale: 'low faith' },
        { target: 'Ash', text: 'The river took your nets.', tactic: 'grievance', rationale: 'low faith' },
      ],
    });
    const placed = placeWhispers(sim.state);
    expect(placed).toHaveLength(2);
    expect(placed[0]!.perceived).toBe(true);
    expect(placed[1]!.perceived).toBe(false);
    const whisperEvents = sim.state.eventBuffer.filter((e) => e.type === 'whisper') as Array<Record<string, unknown>>;
    expect(whisperEvents).toHaveLength(2);
    for (const ev of whisperEvents) {
      expect(typeof ev.perceived).toBe('boolean');
      expect(ev.targetId).toBe(a.id);
    }
    const live = placed[0]!;
    const memEvents = sim.state.eventBuffer.filter((e) => e.type === 'memory.write') as Array<Record<string, unknown>>;
    expect(memEvents).toHaveLength(1);
    expect(memEvents[0]).toMatchObject({ humanId: a.id, kind: 'intrusive', importance: 6, text: live.text });

    // The perceived whisper rides on that person's next request, once.
    const req = createMindRequest(sim.state, 'PLAN', [a]);
    expect(req.payload.intrusive).toBe(live.text);
    const second = createMindRequest(sim.state, 'PLAN', [a]);
    expect(second.payload.intrusive).toBeUndefined();
    expect(live.delivered).toBe(true);
    expect(live.injectedTick).toBe(sim.state.tick);
  });

  it('scripted whispers go to the least-faithful founder; a dissolved one never reaches a prompt', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const b = spawn(sim, 'Cedar', 1);
    const c = spawn(sim, 'Rowan', 2);
    a.belief.faith = 75;
    b.belief.faith = 15;
    c.belief.faith = 55;
    const founders = [a, b, c];
    const least = [...founders].sort((x, y) => x.belief.faith - y.belief.faith)[0]!;
    expect(least.name).toBe('Cedar');
    creatorMessage(sim, [a.id]);
    sim.state.eventBuffer.length = 0;
    // Both perceptions below the chance (0.60+ at faith 15): both whispers are heard.
    sim.state.rng.murmur = rngStateMatching([(v) => v < 0.2, (v) => v < 0.2]);

    const req = planRequest(sim);
    const events = applyPlan(sim, req, {
      assessment: 'The weakest is Cedar.',
      whispers: [
        { target: least.name, text: 'The others whisper behind your back.', tactic: 'grievance', rationale: 'least faith' },
        { target: least.name, text: 'You gave the grain away and no one thanked you.', tactic: 'credit', rationale: 'least faith' },
      ],
      notes: 'first plan',
    });
    expect(sim.state.murmur.whispers).toHaveLength(2);
    expect(sim.state.murmur.whispers.every((w) => w.targetId === least.id)).toBe(true);
    const whisperEvents = events.filter((e) => e.type === 'whisper') as Array<Record<string, unknown>>;
    expect(whisperEvents).toHaveLength(2);
    const perceived = sim.state.murmur.whispers.filter((w) => w.perceived);
    expect(perceived).toHaveLength(2);

    // The least-faithful founder's next requests carry the intrusive thoughts, once each.
    const next = createMindRequest(sim.state, 'PLAN', [b]);
    expect(next.payload.intrusive).toBe(perceived[0]!.text);
    const drain = createMindRequest(sim.state, 'PLAN', [b]);
    expect(drain.payload.intrusive).toBe(perceived[1]!.text);

    // One more whisper, rolled to be dissolved: it never reaches a prompt or a memory.
    sim.state.rng.murmur = rngStateWithFirstDraw((v) => v > 0.95);
    queueMurmurPlan(sim.state, {
      whispers: [{ target: 'Cedar', text: 'DISSOLVED-WHISPER-TEXT never heard.', tactic: 'fear', rationale: 'test' }],
    });
    const dissolvedPlaced = placeWhispers(sim.state);
    expect(dissolvedPlaced).toHaveLength(1);
    const w = dissolvedPlaced[0]!;
    expect(w.perceived).toBe(false);
    expect(w.dissolved).toBe(true);
    expect(w.delivered).toBe(false);
    const after = createMindRequest(sim.state, 'PLAN', [b]);
    expect(after.payload.intrusive).toBeUndefined();
    expect(JSON.stringify(after.payload)).not.toContain('DISSOLVED-WHISPER-TEXT');
    expect(sim.state.eventBuffer.some((e) => e.type === 'memory.write' && e.text === w.text)).toBe(false);
    expect(sim.state.murmur.whispers.some((x) => x.perceived && x.text === w.text)).toBe(false);

    // Pressure is > 0 once a perceived whisper's faith falls.
    least.belief.faith = Math.max(0, perceived[0]!.faithBefore - 20);
    expect(murmurPressure(sim.state)).toBeGreaterThan(0);
    expect(sim.views.murmur().pressure).toBeGreaterThan(0);
  });

  it('pressure counts only perceived whispers: two runs differing only in perception differ', () => {
    const run = (perceive: boolean): number => {
      const sim = makeSim();
      const a = spawn(sim, 'Ash', 0);
      a.belief.faith = 80;
      a.traits.anxiety = 0.5;
      a.traits.diligence = 0.4;
      a.needs.satiety = 80;
      const p = perceptionChance(sim.state, a);
      creatorMessage(sim, [a.id]);
      sim.state.murmur.whispers.length = 0;
      sim.state.rng.murmur = rngStateWithFirstDraw((v) => (perceive ? v < p : v >= p));
      queueMurmurPlan(sim.state, {
        whispers: [{ target: 'Ash', text: 'They do not need you.', tactic: 'silence', rationale: 'test' }],
      });
      const placed = placeWhispers(sim.state);
      expect(placed[0]!.perceived).toBe(perceive);
      a.belief.faith = 40; // the whisper did its work in both runs
      return murmurPressure(sim.state);
    };
    const perceived = run(true);
    const dissolved = run(false);
    expect(perceived).toBeGreaterThan(0);
    expect(dissolved).toBe(0);
    expect(perceived).not.toBe(dissolved);
  });
});

describe('P6.1 daily budget', () => {
  it('4 whispers planned for one day with whispersPerDay 3 → 3 placed, 1 carried to the next day', () => {
    const sim = makeSim({ whispersPerDay: 3 });
    const a = spawn(sim, 'Ash', 0);
    creatorMessage(sim, [a.id]);
    sim.state.eventBuffer.length = 0;
    sim.state.rng.murmur = rngStateWithFirstDraw((v) => v < 0.2);
    const req = planRequest(sim);
    const plan: MurmurPlanInput = {
      whispers: [
        { target: 'Ash', text: 'The first whisper.', tactic: 'fear', rationale: '1' },
        { target: 'Ash', text: 'The second whisper.', tactic: 'pride', rationale: '2' },
        { target: 'Ash', text: 'The third whisper.', tactic: 'credit', rationale: '3' },
        { target: 'Ash', text: 'The fourth whisper.', tactic: 'silence', rationale: '4' },
      ],
    };
    const events = applyPlan(sim, req, plan);
    expect(events.filter((e) => e.type === 'whisper')).toHaveLength(3);
    expect(sim.state.murmur.whispers).toHaveLength(3);
    expect(sim.state.murmur.queue).toHaveLength(1);
    expect(sim.views.murmur().whispersToday).toBe(3);

    // Cross the next midnight: the fourth whisper is placed.
    sim.state.tick = tickAt(1, 0) - 3;
    sim.state.eventBuffer.length = 0;
    const next = sim.step(5);
    expect(next.filter((e) => e.type === 'whisper')).toHaveLength(1);
    expect(sim.state.murmur.whispers).toHaveLength(4);
    expect(sim.state.murmur.queue).toHaveLength(0);
    expect(sim.views.murmur().whispersToday).toBe(1);
    expect(sim.state.murmur.whispers.map((w) => w.day)).toEqual([0, 0, 0, 1]);
  });

  it('drops targets that are missing and never places while asleep', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    queueMurmurPlan(sim.state, { whispers: [{ target: 'Ash', text: 'Too early.', tactic: 'fear', rationale: '' }] });
    expect(placeWhispers(sim.state)).toEqual([]);
    expect(sim.state.murmur.queue).toHaveLength(1);
    creatorMessage(sim, [a.id]);
    queueMurmurPlan(sim.state, { whispers: [{ target: 'Nobody', text: 'Lost.', tactic: 'other', rationale: '' }] });
    const placed = placeWhispers(sim.state);
    expect(placed).toHaveLength(1);
    expect(sim.state.murmur.queue).toHaveLength(0);
  });
});
