import {
  BIOMES,
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_DAY,
  type ActionKind,
  type MindRequest,
} from '@qh/contracts';
import { EcoEngine, extractFeatures, loadCorpus } from '@qh/mind';
import {
  Sim,
  addRegardFor,
  deliverCreatorMessage,
  followChance,
  formMobFromPending,
  preach,
  startAction,
  type Human,
} from '@qh/sim';
import { describe, expect, it } from 'vitest';
import type { WorldState } from '@qh/sim';

type Artifact = WorldState['artifacts'][number];
type Story = WorldState['stories'][number];

const MESSAGE = 'Remember me and do not eat from the violet tree beside the river.';

function makeSim(seed = 24): Sim {
  return Sim.create({ worldId: 'w_canon', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function landNearMeadow(sim: Sim, k: number, minDistance = 0): [number, number] {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  let seen = 0;
  for (let r = 0; r <= 18; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (r < minDistance) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(BIOMES[map.biome[y * map.size + x]!] ?? '')) continue;
        if (seen === k) return [x, y];
        seen += 1;
      }
    }
  }
  throw new Error('no land');
}

function spawn(sim: Sim, name: string, k: number, ageYears = 30): Human {
  const [x, y] = landNearMeadow(sim, k);
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
  const h = sim.state.humans.find((p) => p.id === id)!;
  h.birthTick = sim.state.tick - ageYears * 17_280;
  return h;
}

function addSettlement(sim: Sim, x: number, y: number): WorldState['settlements'][number] {
  const settlement = {
    id: (sim.state.counters.settlement ?? 0) + 1,
    peopleId: 1,
    name: 'the First People',
    x,
    y,
    foundedTick: sim.state.tick,
    lastDwellingTick: sim.state.tick,
  };
  sim.state.counters.settlement = settlement.id;
  sim.state.settlements.push(settlement);
  return settlement;
}

function addStele(sim: Sim, story: Story, makerId: number, x: number, y: number, text = story.originalText): Artifact {
  const stele: Artifact = {
    id: ++sim.state.counters.artifact!,
    kind: 'stele',
    makerId,
    x,
    y,
    createdTick: sim.state.tick,
    deityId: null,
    text,
    storyId: story.id,
  };
  sim.state.artifacts.push(stele);
  return stele;
}

function addVersion(story: Story, holderId: number, text: string, fidelity: number): void {
  story.versions.push({
    holderId,
    text,
    fidelity,
    generation: 0,
    learnedTick: 1,
    fromId: null,
    written: false,
  });
}

function setStoryDevotion(h: Human, storyId: number, devotion: number): void {
  const b = h.belief as unknown as {
    storyDevotions?: Array<{ storyId: number; devotion: number }>;
  };
  const list = (b.storyDevotions ??= []);
  const existing = list.find((d) => d.storyId === storyId);
  if (existing) existing.devotion = devotion;
  else list.push({ storyId, devotion });
}

function voiceFinished(h: Human): boolean {
  return (h.belief as unknown as { voiceFinished?: boolean }).voiceFinished === true;
}

function ecoChoice(state: WorldState, req: MindRequest, want: string): Record<string, unknown> {
  const engine = new EcoEngine(loadCorpus());
  for (let i = 0; i < 120; i++) {
    const candidate: MindRequest = i === 0 ? req : { ...req, id: `${req.id}:eco${i}` };
    const view = extractFeatures(candidate, [], state.worldSeed);
    const out = engine.complete(candidate, [], view) as Record<string, unknown>;
    if (out.choice === want) return out;
  }
  throw new Error(`Eco never chose ${want}`);
}

function closedCanonSim(): {
  sim: Sim;
  old: Human;
  elder: Human;
  others: Human[];
  story: Story;
} {
  const sim = makeSim(25);
  const old = spawn(sim, 'Old Messenger', 0, 40);
  const elder = spawn(sim, 'Elder', 1, 60);
  const others = [
    spawn(sim, 'One', 2, 30),
    spawn(sim, 'Two', 3, 30),
    spawn(sim, 'Three', 4, 30),
    spawn(sim, 'Four', 5, 30),
  ];
  sim.state.messengerId = old.id;
  deliverCreatorMessage(sim.state, {
    threadId: 1,
    messageId: 1,
    toIds: [old.id],
    text: MESSAGE,
    kind: 'speech',
    factId: null,
  });
  const story = sim.state.stories[0]!;
  old.alive = false;
  old.deathTick = sim.state.tick;
  old.deathCause = 'old_age';
  sim.drainMindRequests();
  elder.roles = ['elder'];
  for (const h of [elder, others[0]!, others[1]!]) addVersion(story, h.id, MESSAGE, 0.8);
  addVersion(story, others[2]!.id, 'Remember me.', 0.4);
  addVersion(story, others[3]!.id, 'Remember me.', 0.4);
  setStoryDevotion(elder, story.id, 0.6);
  return { sim, old, elder, others, story };
}

function mobFor(sim: Sim, inciter: Human, target: Human, joiners: Human[]): void {
  sim.state.pendingMob = {
    inciterId: inciter.id,
    targetId: target.id,
    joined: joiners.map((j) => j.id),
    pending: 0,
  };
  formMobFromPending(sim.state);
}

describe('P12.4 C-CANON: recitation and copies', () => {
  it("a settlement with a messenger's stele recites at dawn, once a day, and attendees' fidelity becomes 1", () => {
    const sim = makeSim();
    const messenger = spawn(sim, 'Messenger', 0, 40);
    const ash = spawn(sim, 'Ash', 1, 30);
    const cedar = spawn(sim, 'Cedar', 2, 30);
    const [fx, fy] = landNearMeadow(sim, 0, 12);
    const far = (() => {
      const id = sim.createHuman({ name: 'Far', sex: 'M', x: fx, y: fy, surprise: true, ageYears: 30 }).humanId;
      const h = sim.state.humans.find((p) => p.id === id)!;
      h.birthTick = sim.state.tick - 30 * 17_280;
      return h;
    })();
    expect(Math.max(Math.abs(far.x - ash.x), Math.abs(far.y - ash.y))).toBeGreaterThan(10);

    // Two Creator messages: one is the dead messenger's message, one another
    // Creator message. Both steles sit in the same settlement.
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: 1,
      toIds: [messenger.id],
      text: MESSAGE,
      kind: 'speech',
      factId: null,
    });
    const story = sim.state.stories[0]!;
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: 2,
      toIds: [ash.id],
      text: 'Keep the ford clean.',
      kind: 'speech',
      factId: null,
    });
    const second = sim.state.stories[1]!;
    sim.state.messengerId = messenger.id;
    messenger.alive = false;
    messenger.deathTick = sim.state.tick;
    messenger.deathCause = 'old_age';
    sim.drainMindRequests();

    const settlement = addSettlement(sim, ash.x, ash.y);
    addStele(sim, story, messenger.id, ash.x, ash.y);
    addStele(sim, second, ash.id, ash.x, ash.y);

    // ash and cedar hold the messenger's story badly; far holds it badly too
    // but is out of the gathering range.
    addVersion(story, ash.id, 'Remember me and do not eat', 0.4);
    addVersion(story, cedar.id, 'Remember me and do not eat', 0.4);
    addVersion(story, far.id, 'Remember me and do not eat', 0.4);

    sim.step(143);
    sim.state.rng.utility = [0, 0, 0, 0]; // p 0.5: every adult in range attends
    const events = sim.step(1); // tick 144: dawn
    const recitations = events.filter((e) => e.type === 'recitation');
    expect(recitations).toHaveLength(1); // at most once per settlement per day
    const rec = recitations[0]!;
    expect(rec.settlementId).toBe(settlement.id);
    expect(rec.storyId).toBe(story.id);
    expect(rec.attendeeIds).toContain(ash.id);
    expect(rec.attendeeIds).toContain(cedar.id);
    expect(rec.attendeeIds).not.toContain(far.id);
    expect(rec.attendeeIds).not.toContain(messenger.id);

    for (const id of [ash.id, cedar.id]) {
      const v = story.versions.find((x) => x.holderId === id)!;
      expect(v.fidelity).toBe(1);
      expect(v.text).toBe(MESSAGE);
    }
    // far did not hear it and keeps the degraded version.
    expect(story.versions.find((x) => x.holderId === far.id)!.fidelity).toBe(0.4);
  });

  it('COPY makes a tablet with lower fidelity; CHECK_COPY finds and fixes differences, a clean check emits nothing', () => {
    const sim = makeSim();
    const writer = spawn(sim, 'Writer', 0, 30);
    const checker = spawn(sim, 'Checker', 1, 30);
    const witness = spawn(sim, 'Witness', 2, 30);
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: 1,
      toIds: [writer.id],
      text: MESSAGE,
      kind: 'speech',
      factId: null,
    });
    const story = sim.state.stories[0]!;
    sim.drainMindRequests();
    const stele = addStele(sim, story, writer.id, writer.x, writer.y);
    writer.knowledge.push('WRITING');
    checker.knowledge.push('WRITING');
    writer.traits.diligence = 0.5;
    writer.inventory.push({ item: 'clay', qty: 2, acquiredTick: sim.tick });

    expect(startAction(sim.state, writer, 'COPY' as ActionKind, null)).toBe(true);
    sim.step(6);
    const tablet = sim.state.artifacts.find((a) => a.kind === 'tablet')!;
    expect(tablet).toBeDefined();
    expect(tablet.makerId).toBe(writer.id);
    expect(tablet.storyId).toBe(story.id);
    expect((tablet as Artifact & { copyOfArtifactId?: number }).copyOfArtifactId).toBe(stele.id);
    expect(tablet.text).not.toBe(stele.text);
    expect((tablet as Artifact & { fidelity?: number }).fidelity).toBeCloseTo(
      1 - 0.03 - 0.05 * (1 - 0.5),
      6,
    );
    expect(writer.inventory.find((i) => i.item === 'clay')?.qty ?? 0).toBe(0);

    // CHECK_COPY against the tablet and its original within 2 tiles: it finds
    // the difference and corrects the copy to 1.0.
    const curiosityBefore = checker.traits.curiosity;
    checker.action = null;
    checker.path = null;
    checker.pathIndex = 0;
    expect(startAction(sim.state, checker, 'CHECK_COPY' as ActionKind, null)).toBe(true);
    const checkEvents = sim.step(6);
    const found = checkEvents.find((e) => e.type === 'copy_error_found');
    expect(found).toMatchObject({ checkerId: checker.id, tabletId: tablet.id });
    expect(checker.traits.curiosity).toBeCloseTo(curiosityBefore + 0.05, 6);
    const regard = sim.state.regards.find((r) => r.from === witness.id && r.to === checker.id);
    expect(regard?.respect).toBe(5);
    expect(tablet.text).toBe(stele.text);
    expect((tablet as Artifact & { fidelity?: number }).fidelity).toBe(1);

    // A clean check emits nothing and changes nothing.
    checker.action = null;
    checker.path = null;
    checker.pathIndex = 0;
    expect(startAction(sim.state, checker, 'CHECK_COPY' as ActionKind, null)).toBe(true);
    const cleanEvents = sim.step(6);
    expect(cleanEvents).toHaveLength(0);
    expect(checker.traits.curiosity).toBeCloseTo(curiosityBefore + 0.05, 6);
    const regardAfter = sim.state.regards.find((r) => r.from === witness.id && r.to === checker.id);
    expect(regardAfter?.respect).toBe(5);
  });

  it("voiceFinished when >= 60% hold the old story at >= 0.8 and the elder's devotion >= 0.6", () => {
    const { sim, elder, others, story } = closedCanonSim();
    // 3 of 5 living adults hold the story at 0.8 (exactly 60%), but the
    // elder's devotion is only 0.5: not closed yet.
    setStoryDevotion(elder, story.id, 0.5);
    sim.step(TICKS_PER_DAY);
    for (const h of [elder, ...others]) expect(voiceFinished(h)).toBe(false);

    // Devotion 0.6 closes the canon for the whole people.
    setStoryDevotion(elder, story.id, 0.6);
    sim.step(TICKS_PER_DAY);
    for (const h of [elder, ...others]) expect(voiceFinished(h)).toBe(true);
  });

  it('elders may denounce a new messenger; p_follow x 0.3 for 60 days; a witness may incite', () => {
    const { sim, elder, others } = closedCanonSim();
    sim.step(TICKS_PER_DAY);
    for (const h of [elder, ...others]) expect(voiceFinished(h)).toBe(true);

    const messenger = spawn(sim, 'New Messenger', 6, 30);
    sim.state.messengerId = messenger.id;
    elder.traits.pride = 0.5;
    setStoryDevotion(elder, sim.state.stories[0]!.id, 0.6);
    preach(sim.state, messenger);
    const req = sim.state.mindRequests.find(
      (r) =>
        r.kind === 'DECIDE' &&
        r.payload.decision === 'denounce_messenger' &&
        r.subjects.includes(elder.id),
    )!;
    expect(req).toBeDefined();
    expect(Number(req.payload.denounceChance)).toBeCloseTo(0.3 + 0.4 * 0.5 + 0.2 * 0.6, 6);

    const listener = others[2]!;
    listener.belief.trustInVoice = 0.5;
    listener.belief.faith = 50;
    addRegardFor(sim.state, listener.id, messenger.id).affinity = 20;
    listener.belief.messenger = { messengerId: null, status: 'undecided' };
    const before = followChance(sim.state, listener, messenger);
    expect(before).toBeGreaterThan(0);

    sim.state.eventBuffer.splice(0);
    sim.state.rng.social = [0, 0, 0, 0]; // witness incite roll < 0.3
    const out = ecoChoice(sim.state, req, 'denounce');
    const applied = sim.applyMindResult({
      requestId: req.id,
      worldId: 'w_canon',
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: out,
      memoriesWritten: [],
    });
    expect(applied.find((e) => e.type === 'messenger_denounced')).toMatchObject({
      elderId: elder.id,
      messengerId: messenger.id,
    });
    const incited = applied.find((e) => e.type === 'mob.incited');
    expect(incited).toBeDefined();
    expect(incited!.targetId).toBe(messenger.id);
    expect([listener.id, ...others.map((o) => o.id)]).toContain(incited!.inciterId);

    // Listeners' p_follow is x 0.3 for 60 days, then returns.
    const after = followChance(sim.state, listener, messenger);
    expect(after).toBeCloseTo(before * 0.3, 6);
    sim.state.tick += 60 * TICKS_PER_DAY + 1;
    // faith/trust unchanged by time; fear is absent; the multiplier expires.
    expect(followChance(sim.state, listener, messenger)).toBeCloseTo(before, 6);
  });

  it('rescuers (at most 3) pull the target away and the mob disperses target_gone', () => {
    const sim = makeSim(25);
    const target = spawn(sim, 'Target', 0, 30);
    target.roles = ['messenger'];
    sim.state.messengerId = target.id;
    const inciter = spawn(sim, 'Inciter', 1, 30);
    const joiners = [
      spawn(sim, 'Joiner One', 2, 30),
      spawn(sim, 'Joiner Two', 3, 30),
      spawn(sim, 'Joiner Three', 4, 30),
      spawn(sim, 'Joiner Four', 5, 30),
    ];
    // Five eligible rescuers: 3 by affinity, 1 by witnessing a copy check,
    // 1 as a servant. One far person is not eligible.
    const byAffinity = [
      spawn(sim, 'Rescuer One', 6, 30),
      spawn(sim, 'Rescuer Two', 7, 30),
      spawn(sim, 'Rescuer Three', 8, 30),
    ];
    for (const r of byAffinity) addRegardFor(sim.state, r.id, target.id).affinity = 35;
    const witness = spawn(sim, 'Rescuer Four', 9, 30);
    (sim.state.copyCheckLog ??= []).push({
      checkerId: target.id,
      tabletId: 1,
      tick: sim.tick,
      witnessIds: [witness.id],
    });
    const servant = spawn(sim, 'Rescuer Five', 10, 30);
    (servant as unknown as { status?: string }).status = 'servant';
    const [fx, fy] = landNearMeadow(sim, 0, 12);
    const far = sim.createHuman({ name: 'Far', sex: 'M', x: fx, y: fy, surprise: true, ageYears: 30 }).humanId;
    const farH = sim.state.humans.find((h) => h.id === far)!;
    addRegardFor(sim.state, farH.id, target.id).affinity = 35;
    expect(Math.max(Math.abs(farH.x - target.x), Math.abs(farH.y - target.y))).toBeGreaterThan(10);

    mobFor(sim, inciter, target, joiners);
    const formed = sim.state.eventBuffer.splice(0);
    expect(formed.find((e) => e.type === 'mob.formed')).toMatchObject({ targetId: target.id });
    const mob = sim.state.mobs.find((m) => m.active)!;
    expect(mob).toBeDefined();

    const rescues = sim.state.mindRequests.filter(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'rescue_messenger',
    );
    expect(rescues.length).toBe(3); // at most 3 rescuers
    for (const r of rescues) expect(Number(r.payload.rescueChance)).toBeCloseTo(0.15, 6);
    expect(rescues.some((r) => r.subjects.includes(farH.id))).toBe(false);

    const req = rescues[0]!;
    const beforeX = target.x;
    const beforeY = target.y;
    const out = ecoChoice(sim.state, req, 'rescue');
    const events = sim.applyMindResult({
      requestId: req.id,
      worldId: 'w_canon',
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: out,
      memoriesWritten: [],
    });
    const rescued = events.find((e) => e.type === 'rescued');
    expect(rescued).toMatchObject({ targetId: target.id });
    expect(rescued!.rescuerIds.length).toBeLessThanOrEqual(3);
    expect(rescued!.rescuerIds).toContain(req.subjects[0]);
    expect(events.find((e) => e.type === 'mob.dispersed')).toMatchObject({
      mobId: mob.id,
      reason: 'target_gone',
    });
    expect(mob.active).toBe(false);
    expect(Math.max(Math.abs(target.x - beforeX), Math.abs(target.y - beforeY))).toBeGreaterThan(4);
  });
});
