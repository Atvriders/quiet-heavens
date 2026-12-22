import {
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_DAY,
  TICKS_PER_YEAR,
  calendarAt,
  type ActionKind,
  type MindRequest,
} from '@qh/contracts';
import { EcoEngine, extractFeatures, loadCorpus } from '@qh/mind';
import {
  Sim,
  addRegardFor,
  checkKingdoms,
  createDeity,
  createStructure,
  followChance,
  foundPeople,
  huntDaily,
  kingdomDaily,
  kingdomOf,
  noteChiefChange,
  preach,
  requestHideDecisions,
  startAction,
  startHunt,
  type Human,
  type WorldState,
} from '@qh/sim';
import { describe, expect, it } from 'vitest';


function makeSim(seed = 26): Sim {
  return Sim.create({ worldId: 'w_kingdom', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
}

function citizenName(i: number): string {
  const a = String.fromCharCode(65 + (i % 26));
  const b = String.fromCharCode(65 + Math.floor(i / 26));
  return `Citizen ${a}${b}`;
}

function spawnAt(sim: Sim, name: string, ageYears = 30): Human {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
  const h = sim.state.humans.find((p) => p.id === id)!;
  h.birthTick = sim.state.tick - ageYears * 17_280;
  return h;
}

function makeKingdom(sim: Sim): { king: Human; founder: Human; people: Human[] } {
  const all: Human[] = [];
  for (let i = 0; i < 61; i++) all.push(spawnAt(sim, citizenName(i), i === 0 ? 70 : 30));
  const founder = all[0]!;
  const child = all[1]!;
  const grand = all[2]!;
  const eldest = all[3]!;
  const younger = all[4]!;
  child.parents = [founder.id, null];
  grand.parents = [child.id, null];
  eldest.parents = [grand.id, null];
  younger.parents = [grand.id, null];
  grand.children = [eldest.id, younger.id];
  eldest.birthTick = sim.state.tick - 32 * 17_280;
  younger.birthTick = sim.state.tick - 20 * 17_280;
  founder.alive = false;
  founder.deathTick = sim.state.tick;
  founder.deathCause = 'old_age';
  founder.belief.heardVoice = true;
  const tomb = createStructure(sim.state, 'tomb', sim.state.map!.meadow[0], sim.state.map!.meadow[1], founder.id);
  tomb.progress = 100;
  tomb.builtTick = 0;
  tomb.condition = 100;
  tomb.data.bodyId = founder.id;
  sim.state.settlements.push({
    id: (sim.state.counters.settlement ?? 0) + 1,
    peopleId: 1,
    name: 'the First People',
    x: sim.state.map!.meadow[0],
    y: sim.state.map!.meadow[1],
    foundedTick: 0,
    lastDwellingTick: 0,
  });
  sim.state.counters.settlement = sim.state.settlements[0]!.id;
  noteChiefChange(sim.state, 1, founder.id);
  noteChiefChange(sim.state, 1, child.id);
  noteChiefChange(sim.state, 1, grand.id);
  grand.roles = ['chief'];
  checkKingdoms(sim.state);
  sim.state.eventBuffer.splice(0);
  return { king: grand, founder, people: all };
}

function ecoChoice(
  state: WorldState,
  req: MindRequest,
  want: string,
  tries = 400,
): Record<string, unknown> {
  const engine = new EcoEngine(loadCorpus());
  for (let i = 0; i < tries; i++) {
    const candidate: MindRequest = i === 0 ? req : { ...req, id: `${req.id}:eco${i}` };
    const view = extractFeatures(candidate, [], state.worldSeed);
    const out = engine.complete(candidate, [], view) as Record<string, unknown>;
    if (out.choice === want) return out;
  }
  throw new Error(`Eco never chose ${want}`);
}

describe('P12.6 C-KINGDOM: kingdoms', () => {
  it("founding conditions; succession to the eldest living child; the divine-right claim halves p_follow unless the king follows", () => {
    const sim = makeSim();
    const all: Human[] = [];
    for (let i = 0; i < 62; i++) all.push(spawnAt(sim, citizenName(i), i === 0 ? 70 : 30));
    const founder = all[0]!;
    const child = all[1]!;
    const grand = all[2]!;
    const eldest = all[3]!;
    const younger = all[4]!;
    child.parents = [founder.id, null];
    grand.parents = [child.id, null];
    eldest.parents = [grand.id, null];
    younger.parents = [grand.id, null];
    grand.children = [eldest.id, younger.id];
    eldest.birthTick = sim.state.tick - 32 * 17_280;
    younger.birthTick = sim.state.tick - 20 * 17_280;
    founder.alive = false;
    founder.deathTick = sim.state.tick;
    founder.deathCause = 'old_age';
    founder.belief.heardVoice = true;
    const [mx, my] = sim.state.map!.meadow;
    const tomb = createStructure(sim.state, 'tomb', mx, my, founder.id);
    tomb.progress = 100;
    tomb.builtTick = 0;
    tomb.condition = 100;
    tomb.data.bodyId = founder.id;
    sim.state.settlements.push({
      id: (sim.state.counters.settlement ?? 0) + 1,
      peopleId: 1,
      name: 'the First People',
      x: mx,
      y: my,
      foundedTick: 0,
      lastDwellingTick: 0,
    });
    sim.state.counters.settlement = sim.state.settlements[0]!.id;

    // Two parent-to-child chiefly passings are needed.
    noteChiefChange(sim.state, 1, founder.id);
    noteChiefChange(sim.state, 1, child.id);
    grand.roles = ['chief'];
    sim.state.eventBuffer.splice(0);
    checkKingdoms(sim.state);
    expect(sim.state.eventBuffer.some((e) => e.type === 'kingdom.founded')).toBe(false);
    expect(kingdomOf(sim.state, 1)).toBeUndefined();

    noteChiefChange(sim.state, 1, grand.id);
    checkKingdoms(sim.state);
    const founded = sim.state.eventBuffer.find((e) => e.type === 'kingdom.founded');
    expect(founded).toMatchObject({ peopleId: 1, kingId: grand.id });
    const people = sim.state.people.find((p) => p.id === 1)!;
    expect(people.kingId).toBe(grand.id);
    expect(grand.roles).toContain('king');
    expect(grand.roles).not.toContain('chief');
    expect(kingdomOf(sim.state, 1)!.divineRight).toBe(true);

    // Succession goes to the eldest living child, not the younger.
    grand.alive = false;
    grand.deathTick = sim.state.tick;
    grand.deathCause = 'old_age';
    kingdomDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    expect(people.kingId).toBe(eldest.id);
    expect(eldest.roles).toContain('king');
    expect(younger.roles).not.toContain('king');

    // Divine right: subjects' p_follow is halved unless the king follows.
    const listener = all[5]!;
    const messenger = spawnAt(sim, 'Messenger');
    listener.belief.trustInVoice = 0.5;
    listener.belief.faith = 50;
    addRegardFor(sim.state, listener.id, messenger.id).affinity = 20;
    listener.belief.messenger = { messengerId: null, status: 'undecided' };
    // When the king follows, subjects follow normally; without the king
    // following, a subject drops to x0.5.
    eldest.belief.messenger = { messengerId: messenger.id, status: 'follower' };
    const raw = followChance(sim.state, listener, messenger);
    expect(raw).toBeGreaterThan(0);
    eldest.belief.messenger = { messengerId: null, status: 'undecided' };
    expect(followChance(sim.state, listener, messenger)).toBeCloseTo(raw * 0.5, 6);
  });

  it("servants: conditions, work goes to the kingdom's store, no migration, end below 30", () => {
    const sim = makeSim();
    const { king } = makeKingdom(sim);
    const neighbor: Human[] = [];
    for (let i = 0; i < 5; i++) neighbor.push(spawnAt(sim, citizenName(100 + i), 30));
    foundPeople(sim.state, {
      parentId: 1,
      leaderId: neighbor[0]!.id,
      memberIds: neighbor.map((h) => h.id),
      name: 'the Small Folk',
      gloss: 'the small folk',
    });
    sim.drainMindRequests();
    const [mx, my] = sim.state.map!.meadow;
    sim.state.settlements.push({
      id: (sim.state.counters.settlement ?? 0) + 1,
      peopleId: 2,
      name: 'the Small Folk',
      x: mx + 5,
      y: my,
      foundedTick: 0,
      lastDwellingTick: 0,
    });
    // scarcity: no food in the kingdom
    for (const h of sim.state.humans) {
      if (h.alive && h.peopleId === 1) h.inventory = [];
    }
    sim.state.eventBuffer.splice(0);
    kingdomDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    const req = sim.state.mindRequests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'make_servants',
    )!;
    expect(req).toBeDefined();
    expect(req.payload.targetPeopleId).toBe(2);
    expect(Number(req.payload.makeServantsChance)).toBeCloseTo(0.02, 6);
    expect(String(req.payload.questionText)).toContain('the Small Folk');
    expect((req.payload.options as Array<{ id: string }>).map((o) => o.id)).toEqual([
      'make_servants',
      'leave_them',
    ]);

    sim.state.eventBuffer.splice(0);
    const out = ecoChoice(sim.state, req, 'make_servants', 800);
    const events = sim.applyMindResult({
      requestId: req.id,
      worldId: 'w_kingdom',
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: out,
      memoriesWritten: [],
    });
    expect(events.find((e) => e.type === 'made_servants')).toMatchObject({
      kingdomPeopleId: 1,
      servantPeopleId: 2,
    });
    for (const h of neighbor) expect(h.status).toBe('servant');
    expect(sim.state.people.find((p) => p.id === 2)!.servantToKingdomId).toBe(1);
    expect(kingdomOf(sim.state, 1)!.servantPeopleIds).toContain(2);
    const regard = sim.state.regards.find((r) => r.from === neighbor[0]!.id && r.to === king.id);
    expect(regard?.affinity).toBe(-20);

    // What they gather beyond their own need goes to the kingdom's store (C-KINGDOM-R4).
    const timber = sim.state.nodes.find((n) => n.kind === 'timber' && n.qty > 0);
    expect(timber).toBeDefined();
    const servant = neighbor[0]!;
    servant.x = timber!.x;
    servant.y = timber!.y;
    servant.action = null;
    servant.path = null;
    servant.pathIndex = 0;
    servant.inventory = [{ item: 'wood', qty: 6, acquiredTick: 0 }];
    servant.action = null;
    sim.state.tick = 0;
    expect(startAction(sim.state, servant, 'GATHER_WOOD' as ActionKind, null)).toBe(true);
    sim.step(12);
    expect(servant.inventory.find((i) => i.item === 'wood')?.qty ?? 0).toBe(6);
    const kingdom = kingdomOf(sim.state, 1)!;
    expect(kingdom.store.find((s) => s.item === 'wood')?.qty ?? 0).toBeGreaterThan(0);
    expect(startAction(sim.state, servant, 'MIGRATE' as ActionKind, null)).toBe(false);

    // When the kingdom falls below 30, servitude ends.
    const living = sim.state.humans.filter((h) => h.alive && h.peopleId === 1 && h.id !== king.id);
    for (const h of living.slice(0, 35)) {
      h.alive = false;
      h.deathTick = sim.state.tick;
      h.deathCause = 'old_age';
    }
    kingdomDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    for (const h of neighbor) expect(h.status).not.toBe('servant');
    expect(sim.state.people.find((p) => p.id === 2)!.servantToKingdomId ?? null).toBeNull();
    expect(kingdomOf(sim.state, 1)!.servantPeopleIds).not.toContain(2);
  });

  it('tribute: spring, one young adult from the poorest household, unharmed', () => {
    const sim = makeSim(27);
    const priest = spawnAt(sim, 'Priest', 40);
    priest.roles = ['priest'];
    priest.traits.pride = 0.6;
    const mother = spawnAt(sim, 'Mother', 40);
    const young = spawnAt(sim, 'Young', 20);
    const richA = spawnAt(sim, 'Rich One', 40);
    const richYoung = spawnAt(sim, 'Rich Young', 22);
    const witness = spawnAt(sim, 'Witness', 30);
    const temple = createStructure(sim.state, 'temple', sim.state.map!.meadow[0], sim.state.map!.meadow[1], priest.id);
    temple.progress = 100;
    temple.builtTick = 0;
    temple.condition = 100;
    const deity = createDeity(sim.state, {
      name: 'River God',
      gloss: 'a river god',
      domain: 'river',
      peopleId: 1,
      origin: { kind: 'ancestor', humanId: mother.id },
    });
    priest.belief.devotions.push({ deityId: deity.id, devotion: 0.75 });
    richA.inventory.push({ item: 'grain', qty: 40, acquiredTick: 0 });
    sim.state.households.push(
      {
        id: 1,
        peopleId: 1,
        memberIds: [mother.id, young.id],
        homeStructureId: null,
        createdTick: 0,
      },
      {
        id: 2,
        peopleId: 1,
        memberIds: [richA.id, richYoung.id],
        homeStructureId: null,
        createdTick: 0,
      },
    );
    mother.householdId = 1;
    young.householdId = 1;
    richA.householdId = 2;
    richYoung.householdId = 2;
    sim.state.murmur.whispers.push({
      id: 1,
      targetId: priest.id,
      targetName: priest.name,
      text: 'They are afraid.',
      tactic: 'fear',
      rationale: '',
      placedTick: TICKS_PER_YEAR - 100,
      day: 110,
      perceived: true,
      perceivedTick: TICKS_PER_YEAR - 100,
      dissolved: false,
      delivered: true,
      injectedTick: null,
      faithBefore: 50,
      faithAfter10d: null,
    });
    // Not spring: no decision.
    sim.state.tick = TICKS_PER_YEAR - TICKS_PER_DAY;
    kingdomDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    expect(
      sim.state.mindRequests.some(
        (r) => r.kind === 'DECIDE' && r.payload.decision === 'take_tribute',
      ),
    ).toBe(false);

    sim.state.tick = TICKS_PER_YEAR; // Year 2, spring, day 1
    expect(calendarAt(sim.state.tick).season).toBe('spring');
    expect(calendarAt(sim.state.tick).dayOfSeason).toBe(1);
    kingdomDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    const req = sim.state.mindRequests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'take_tribute' && r.subjects.includes(priest.id),
    )!;
    expect(req).toBeDefined();
    expect(Number(req.payload.takeChance)).toBeCloseTo(0.3, 6);
    expect(String(req.payload.questionText)).toContain('Spring has come');
    expect((req.payload.options as Array<{ id: string }>).map((o) => o.id)).toEqual([
      'take',
      'let_it_pass',
    ]);

    const beforeHealth = young.needs.health;
    sim.state.eventBuffer.splice(0);
    const out = ecoChoice(sim.state, req, 'take', 200);
    const events = sim.applyMindResult({
      requestId: req.id,
      worldId: 'w_kingdom',
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: out,
      memoriesWritten: [],
    });
    expect(events.find((e) => e.type === 'taken_to_serve')).toMatchObject({
      priestId: priest.id,
      personId: young.id,
    });
    expect(young.status).toBe('temple_servant');
    expect(young.alive).toBe(true);
    expect(young.needs.health).toBe(beforeHealth);
    expect(Math.max(Math.abs(young.x - temple.x), Math.abs(young.y - temple.y))).toBeLessThanOrEqual(2);
    // Witnesses feel fear.
    const dayKey = `${calendarAt(sim.state.tick).dayIndex}:${witness.id}`;
    expect(sim.state.mindTagsDaily[dayKey]?.emotions.fear ?? 0).toBeGreaterThan(0);
    // The household grieves.
    const grief = events.find(
      (e) =>
        e.type === 'memory.write' &&
        (e.humanId === mother.id || e.humanId === young.id) &&
        (e.tags as string[]).includes('grief'),
    );
    expect(grief).toBeDefined();
  });

  it('missionaries: conditions and effects', () => {
    const sim = makeSim(28);
    const priest = spawnAt(sim, 'Priest', 40);
    priest.roles = ['priest'];
    const missionary = spawnAt(sim, 'Missionary', 30);
    const targetOne = spawnAt(sim, 'Target One', 30);
    const targetTwo = spawnAt(sim, 'Target Two', 30);
    const farPeople = [targetOne, targetTwo];
    foundPeople(sim.state, {
      parentId: 1,
      leaderId: targetOne.id,
      memberIds: farPeople.map((h) => h.id),
      name: 'the Far Folk',
      gloss: 'the far folk',
    });
    sim.drainMindRequests();
    const deity = createDeity(sim.state, {
      name: 'Sky God',
      gloss: 'a sky god',
      domain: 'sky',
      peopleId: 1,
      origin: { kind: 'ancestor', humanId: priest.id },
    });
    priest.belief.devotions.push({ deityId: deity.id, devotion: 0.4 });
    missionary.belief.devotions.push({ deityId: deity.id, devotion: 0.7 });
    for (const t of farPeople) t.belief.faith = 40;
    const [mx, my] = sim.state.map!.meadow;
    sim.state.settlements.push(
      {
        id: (sim.state.counters.settlement ?? 0) + 1,
        peopleId: 2,
        name: 'the Far Folk',
        x: mx,
        y: my,
        foundedTick: 0,
        lastDwellingTick: 0,
      },
      {
        id: (sim.state.counters.settlement ?? 0) + 2,
        peopleId: 1,
        name: 'the First People',
        x: mx,
        y: my,
        foundedTick: 0,
        lastDwellingTick: 0,
      },
    );
    // Faith below 30%: no decision.
    for (const t of farPeople) t.belief.faith = 20;
    const summerStart = (1440 * 30 - 360) / 10;
    sim.state.tick = summerStart;
    expect(calendarAt(sim.state.tick).season).toBe('summer');
    expect(calendarAt(sim.state.tick).dayOfSeason).toBe(1);
    kingdomDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    expect(
      sim.state.mindRequests.some(
        (r) => r.kind === 'DECIDE' && r.payload.decision === 'send_missionary',
      ),
    ).toBe(false);

    for (const t of farPeople) t.belief.faith = 40;
    kingdomDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    const req = sim.state.mindRequests.find(
      (r) =>
        r.kind === 'DECIDE' &&
        r.payload.decision === 'send_missionary' &&
        r.subjects.includes(priest.id),
    )!;
    expect(req).toBeDefined();
    expect(req.payload.targetPeopleId).toBe(2);
    expect(Number(req.payload.missionaryChance)).toBeCloseTo(0.05, 6);
    expect(String(req.payload.questionText)).toContain('the Far Folk');
    expect((req.payload.options as Array<{ id: string }>).map((o) => o.id)).toEqual([
      'send',
      'let_them_be',
    ]);

    // A follower of the current messenger is unaffected.
    const messenger = spawnAt(sim, 'Current Messenger');
    sim.state.messengerId = messenger.id;
    targetTwo.belief.messenger = { messengerId: messenger.id, status: 'follower' };
    sim.state.rng.religion = [0, 0, 0, 0];
    sim.state.eventBuffer.splice(0);
    const out = ecoChoice(sim.state, req, 'send', 600);
    const events = sim.applyMindResult({
      requestId: req.id,
      worldId: 'w_kingdom',
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: out,
      memoriesWritten: [],
    });
    expect(events.find((e) => e.type === 'missionary_preached')).toMatchObject({
      missionaryId: missionary.id,
      peopleId: 2,
    });
    expect(Math.max(Math.abs(missionary.x - mx), Math.abs(missionary.y - my))).toBeLessThanOrEqual(2);
    const gained = targetOne.belief.devotions.find((d) => d.deityId === deity.id)?.devotion ?? 0;
    expect(gained).toBeCloseTo(0.05, 6);
    expect(targetTwo.belief.devotions.find((d) => d.deityId === deity.id)?.devotion ?? 0).toBe(0);
  });

  it('hunts: the search, punished households, hiding, all three end reasons, a found messenger becomes a servant', () => {
    const sim = makeSim(29);
    const { king } = makeKingdom(sim);
    const [mx, my] = sim.state.map!.meadow;
    const target = spawnAt(sim, 'Target Messenger');
    target.roles = ['messenger'];
    sim.state.messengerId = target.id;
    simulationPreachNearKing(sim, target);
    const huntReq = sim.state.mindRequests.find(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'hunt_fugitive',
    )!;
    expect(huntReq).toBeDefined();
    expect(Number(huntReq.payload.huntChance)).toBeCloseTo(0.5, 6);
    expect(String(huntReq.payload.questionText)).toContain('preaching against your house');
    expect((huntReq.payload.options as Array<{ id: string }>).map((o) => o.id)).toEqual([
      'hunt',
      'ignore',
    ]);
    sim.state.eventBuffer.splice(0);
    const out = ecoChoice(sim.state, huntReq, 'hunt');
    const startEvents = sim.applyMindResult({
      requestId: huntReq.id,
      worldId: 'w_kingdom',
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: out,
      memoriesWritten: [],
    });
    expect(startEvents.find((e) => e.type === 'hunt.started')).toMatchObject({
      kingId: king.id,
      targetId: target.id,
    });
    const hunt = sim.state.hunts!.find((h) => h.active)!;
    expect(hunt).toBeDefined();
    expect(hunt.searcherIds.length).toBeGreaterThan(0);
    expect(hunt.searcherIds.length).toBeLessThanOrEqual(6);

    // Households near the last sighting and a known follower's household are
    // punished with p 0.3.
    const nearMembers = [spawnAt(sim, 'Near One'), spawnAt(sim, 'Near Two')];
    const follower = spawnAt(sim, 'Follower');
    const followerHouse = spawnAt(sim, 'Follower Kin');
    follower.belief.messenger = { messengerId: target.id, status: 'follower' };
    followerHouse.belief.messenger = { messengerId: target.id, status: 'follower' };
    sim.state.households.push(
      { id: 10, peopleId: 1, memberIds: nearMembers.map((h) => h.id), homeStructureId: null, createdTick: 0 },
      { id: 11, peopleId: 1, memberIds: [follower.id, followerHouse.id], homeStructureId: null, createdTick: 0 },
    );
    for (const h of nearMembers) h.peopleId = 1;
    follower.peopleId = 1;
    followerHouse.peopleId = 1;
    target.x = mx;
    target.y = my;
    hunt.lastSighting = { x: mx, y: my, tick: sim.state.tick };
    // Keep searchers out of find range for this punishment day.
    for (const id of hunt.searcherIds) {
      const s = sim.state.humans.find((h) => h.id === id)!;
      s.x = mx + 20;
      s.y = my + 20;
    }
    sim.state.rng.social = [0, 0, 0, 0];
    sim.state.eventBuffer.splice(0);
    huntDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    const punished = sim.state.eventBuffer.find((e) => e.type === 'household_punished') as
      | { householdIds: number[]; huntId: number }
      | undefined;
    expect(punished).toBeDefined();
    expect(punished!.householdIds).toEqual(expect.arrayContaining([10, 11]));
    expect(nearMembers[0]!.status).toBe('servant');
    expect(nearMembers[0]!.servantUntilTick).toBeGreaterThan(sim.state.tick);

    // Hiding: a follower decides to hide the messenger; a searcher in range
    // does not find them that day.
    const hider = spawnAt(sim, 'Hider');
    hider.peopleId = 1;
    hider.belief.messenger = { messengerId: target.id, status: 'follower' };
    hider.belief.faith = 60;
    addRegardFor(sim.state, hider.id, target.id).affinity = 50;
    hider.x = mx;
    hider.y = my;
    const searcher = sim.state.humans.find((h) => h.id === hunt.searcherIds[0])!;
    searcher.x = mx;
    searcher.y = my;
    requestHideDecisions(sim.state, hunt);
    const hideReq = sim.state.mindRequests.find(
      (r) =>
        r.kind === 'DECIDE' &&
        r.payload.decision === 'hide_messenger' &&
        r.subjects.includes(hider.id),
    )!;
    expect(hideReq).toBeDefined();
    expect(Number(hideReq.payload.hideChance)).toBeCloseTo(0.2 + 0.4 * 0.5 + 0.2 * 0.6, 6);
    const hideOut = ecoChoice(sim.state, hideReq, 'hide');
    sim.state.eventBuffer.splice(0);
    sim.applyMindResult({
      requestId: hideReq.id,
      worldId: 'w_kingdom',
      kind: 'DECIDE',
      ok: true,
      source: 'template',
      output: hideOut,
      memoriesWritten: [],
    });
    huntDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    expect(hunt.active).toBe(true);
    expect(sim.state.eventBuffer.some((e) => e.type === 'hunt.ended')).toBe(false);

    // The next day the hiding has expired and the searcher finds them: taken
    // to the king's settlement as a servant, not killed.
    sim.state.tick += TICKS_PER_DAY;
    sim.state.eventBuffer.splice(0);
    huntDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    expect(sim.state.eventBuffer.find((e) => e.type === 'hunt.ended')).toMatchObject({
      huntId: hunt.id,
      reason: 'found',
    });
    expect(target.alive).toBe(true);
    expect(target.status).toBe('servant');
    expect(Math.max(Math.abs(target.x - mx), Math.abs(target.y - my))).toBeLessThanOrEqual(2);

    // Timeout after 30 days.
    const target2 = spawnAt(sim, 'Target Two');
    target2.roles = ['messenger'];
    const hunt2 = startHunt(sim.state, king, target2.id)!;
    hunt2.startedTick = sim.state.tick - 30 * TICKS_PER_DAY;
    sim.state.eventBuffer.splice(0);
    huntDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    expect(sim.state.eventBuffer.find((e) => e.type === 'hunt.ended')).toMatchObject({
      huntId: hunt2.id,
      reason: 'timeout',
    });

    // The king dies: the hunt ends king_dead.
    const target3 = spawnAt(sim, 'Target Three');
    target3.roles = ['messenger'];
    const hunt3 = startHunt(sim.state, king, target3.id)!;
    king.alive = false;
    king.deathTick = sim.state.tick;
    king.deathCause = 'old_age';
    sim.state.eventBuffer.splice(0);
    huntDaily(sim.state, calendarAt(sim.state.tick).dayIndex);
    expect(sim.state.eventBuffer.find((e) => e.type === 'hunt.ended')).toMatchObject({
      huntId: hunt3.id,
      reason: 'king_dead',
    });
  });
});

/** Put the messenger within 10 tiles of the king's settlement and trigger the hunt decision. */
function simulationPreachNearKing(sim: Sim, target: Human): void {
  const [mx, my] = sim.state.map!.meadow;
  target.x = mx;
  target.y = my;
  sim.state.settlements.push({
    id: (sim.state.counters.settlement ?? 0) + 1,
    peopleId: 1,
    name: 'the First People',
    x: mx,
    y: my,
    foundedTick: 0,
    lastDwellingTick: 0,
  });
  sim.state.counters.settlement = sim.state.settlements.at(-1)!.id;
  // Preach triggers both the closed-canon and hunt checks; hunt decision is
  // created by the kingdom module.
  preach(sim.state, target);
  // If the preach route did not create it (e.g. no listeners' events), call
  // the hunt trigger directly through a second preach path.
  if (
    !sim.state.mindRequests.some(
      (r) => r.kind === 'DECIDE' && r.payload.decision === 'hunt_fugitive',
    )
  ) {
    throw new Error('no hunt decision after preach');
  }
}
