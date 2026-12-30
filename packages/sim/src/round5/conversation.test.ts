import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type MindRequest, type PersonContext, type PersonFacts } from '@qh/contracts';
import { EcoEngine, asksIn, extractFeatures, factsText, loadCorpus } from '@qh/mind';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { factsFor } from '../creator/facts.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { performMiracle } from '../creator/miracles.js';
import { updateCreatorPromisesDaily } from '../creator/promises.js';
import { familyEducationDaily, registerBirthBonds } from '../family/family.js';
import { giveBirth } from '../humans/life.js';

function makeSim(seed = 85): Sim {
  return Sim.create({ worldId: `w_r5conv_${seed}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed, name: 'conv' } as never });
}

function spawn(sim: Sim, name: string, sex: 'F' | 'M', ageYears = 25): Human {
  const [mx, my] = sim.state.map!.meadow;
  for (let r = 0; r < 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        try {
          const id = sim.createHuman({ name, sex, x: mx + dx, y: my + dy, ageYears, surprise: false }).humanId;
          return sim.state.humans.find((h) => h.id === id)!;
        } catch {
          // next
        }
      }
    }
  }
  throw new Error('no room');
}

const whenOf = new Map(loadCorpus().fragments.map((f) => [f.id, f.when]));
let nextMessage = 1;
/** `said`: which question was answered with which truth, such as "can/yes" or "event.taught/who/got". The words are free to change. */
function ask(sim: Sim, h: Human, message: string): { facts: PersonFacts; reply: string; said: string; request: MindRequest } {
  deliverCreatorMessage(sim.state, {
    threadId: 1,
    messageId: nextMessage++,
    toIds: [h.id],
    text: message,
    kind: 'speech',
    factId: null,
  });
  const request = sim.drainMindRequests().filter((r) => r.kind === 'REPLY').at(-1)!;
  const view = extractFeatures(request, [], 1);
  const out = new EcoEngine().complete(request, [], view) as { reply: string; parts: Array<{ fragmentId: string }> };
  // Round 7: a line of the matters is named by its cell, "day.today/what/did".
  const said = out.parts.flatMap(({ fragmentId }) => {
    if (fragmentId.startsWith('t:')) return [fragmentId.slice(2, fragmentId.lastIndexOf(':'))];
    const when = whenOf.get(fragmentId)!;
    return when.ask ? [`${String(when.ask)}/${String(when.state)}`] : [];
  }).join('+');
  return { facts: request.payload.facts as PersonFacts, reply: out.reply, said, request };
}

const asks = (message: string): string => asksIn(message, 'Ash').questions.map((q) => q.ask).join('+');

describe('R5.6 conversations, memory and understanding', () => {
  it('recognises the full range of plain questions and still refuses unrelated speech', () => {
    const cases: Array<[string, string]> = [
      ['What is your name?', 'name'],
      ['How old are you?', 'age'],
      ['Who is your family?', 'family'],
      ['Who is your mother?', 'mother'],
      ['Who are your children?', 'children'],
      ['Where do you live?', 'home'],
      ['Where is your mother?', 'kin_where'],
      ['What is your occupation?', 'occupation'],
      ['What are you good at?', 'knows'],
      ['What do you know how to do?', 'knows'],
      ['What are you doing?', 'doing'],
      ['What did you do today?', 'today'],
      ['What will you do tomorrow?', 'tomorrow'],
      ['What do you hope to do with your life?', 'ambition'],
      ['What do you believe?', 'belief'],
      ["Why don't you believe me?", 'belief'],
      ['What are you afraid of?', 'fear'],
      ['What happened to your village?', 'events'],
      ['What did the Creator tell you?', 'creator_told'],
      ['What did the Creator previously tell you?', 'creator_told'],
      ['Do you remember what I promised?', 'promise'],
      ['Did your prediction come true?', 'prediction'],
      ['Who taught you that?', 'teacher'],
      ['Can you make fire?', 'can'],
      ['Can you farm?', 'can'],
      ['Who do you trust?', 'friends'],
      ['What are your skills?', 'knows'],
      ['What is your biggest fear?', 'fear'],
      ['What important events happened?', 'events'],
      ['What happened to your mother?', 'mother'],
      ['Who died?', 'dead'],
      ['Do you trust me?', 'belief'],
    ];
    expect(cases.filter(([message, expected]) => asks(message) !== expected).map(([message]) => `${message} -> ${asks(message)}`)).toEqual([]);
    // The locked "say or ask something else" list must remain untouched.
    for (const other of ['Do you believe in me?', 'What can you do?', 'What will you do?', 'Why are you sad?', 'The flood is coming. What will you do?']) {
      expect(asks(other), other).toBe(other === 'What can you do?' ? 'knows' : '');
    }
  });

  it('answers from real state: today, tomorrow, skills, teacher, mother, events, fear and occupation', () => {
    const sim = makeSim(86);
    const h = spawn(sim, 'Ash', 'F', 30);
    const mother = spawn(sim, 'Nia', 'F', 38);
    const teacher = spawn(sim, 'Cedar', 'M', 30);
    h.parents = [mother.id, null];
    mother.x = h.x + 3;
    mother.y = h.y;
    h.knowledge = ['FIRE', 'SHELTER', 'FARMING'];
    h.skills.foraging = 42;
    h.recentActions = [
      { kind: 'GATHER_WOOD', tick: sim.state.tick },
      { kind: 'FISH', tick: sim.state.tick },
    ];
    h.planSteps = [{ action: 'BUILD', target: null, when: 'morning', source: 'template' }];
    h.discoveryTeachers = { FIRE: { teacherId: teacher.id, tick: sim.state.tick } };
    h.needs.satiety = 20;
    sim.state.publicLog.push({ tick: sim.state.tick, text: 'The river rose and carried away the fish racks.', people: [h.peopleId] });

    const facts = factsFor(sim.state, h, 'What did you do today?');
    expect(facts.todayText).toMatch(/gathering wood|fishing/i);
    expect(facts.tomorrowText).toBeTruthy();
    expect(facts.teacherText).toBe('Cedar');
    expect(facts.kinWhere?.mother).toBeTruthy();
    expect(facts.fearText).toBe('hunger');
    expect(facts.eventText).toContain('river rose');
    expect(facts.occupation).toBeTruthy();
    expect(facts.ambitionText).toBeTruthy();

    expect(ask(sim, h, 'What did you do today?').reply).toMatch(/gathering wood|fishing/i);
    expect(ask(sim, h, 'What will you do tomorrow?').reply).toMatch(/building/i);
    expect(ask(sim, h, 'Who taught you that?').reply).toContain('Cedar');
    expect(ask(sim, h, 'Where is your mother?')).toMatchObject({ said: expect.stringMatching(/^person\/where\/(?:here|near)/), reply: expect.stringMatching(/Nia|\bshe\b/i) });
    expect(ask(sim, h, 'What are you afraid of?').reply).toContain('hunger');
    expect(ask(sim, h, 'What happened to your village?').reply).toContain('river rose');
    expect(ask(sim, h, 'What happened to your mother?').reply).toMatch(/mother|Nia/i);
    expect(ask(sim, h, 'Can you make fire?').said).toMatch(/^(?:can\/yes|work\.fire\/is\/can(?!not))/);
    expect(ask(sim, h, 'Can you build a boat?')).toMatchObject({ said: 'can/no', reply: expect.stringMatching(/build a boat/i) });
    expect(ask(sim, h, 'What is your occupation?').reply).toMatch(/gathering food/i);
    expect(ask(sim, h, 'What do you believe?').said).toMatch(/^(?:belief\/(?:faith|doubt)|big\.god\/what)/);
  });

  it('admits ignorance instead of inventing facts', () => {
    const sim = makeSim(87);
    const h = spawn(sim, 'Lone', 'M', 20);
    h.knowledge = [];
    h.skills = { foraging: 0, hunting: 0, fishing: 0, building: 0, crafting: 0, farming: 0, carving: 0, healing: 0, speaking: 0 };
    const facts = factsFor(sim.state, h, 'Can you make fire?');
    expect(facts.mother).toBeNull();
    expect(facts.teacherText).toBeNull();
    expect(facts.promise).toBeNull();
    expect(facts.prediction).toBeNull();
    expect(facts.belief?.heardVoice).toBe(false);
    expect(ask(sim, h, 'Who died?').said).toMatch(/^(?:dead|event\.death\/what)\/none/);
    expect(ask(sim, h, 'Can you make fire?').said).toMatch(/^(?:can\/no|work\.fire\/is\/cannot)/);
    expect(ask(sim, h, 'Where is your mother?').said).toMatch(/^(?:kin_where\/none|person\.none\/what)/);
    expect(ask(sim, h, 'Who taught you that?').said).toMatch(/^(?:teacher|self\.skill\/who)\/none/);
    expect(ask(sim, h, 'Do you remember what I promised?').said).toBe('promise/none');
    expect(ask(sim, h, 'Did your prediction come true?').said).toBe('prediction/none');
    expect(ask(sim, h, 'What happened to your village?').said).toMatch(/^(?:events|village\.news\/what)\/none/);
  });

  it('remembers promises, callbacks and broken promises; and tracks fulfilled and failed predictions', () => {
    const sim = makeSim(88);
    const h = spawn(sim, 'Ash', 'F', 30);
    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: nextMessage++,
      toIds: [h.id],
      text: 'I promise rain will come to your fields.',
      kind: 'speech',
      factId: null,
    });
    sim.drainMindRequests();
    let facts = factsFor(sim.state, h, 'Do you remember what I promised?');
    expect(facts.promise).toMatchObject({ status: 'open' });
    expect(facts.promise?.text).toContain('rain');
    expect(ask(sim, h, 'Do you remember what I promised?').reply.toLowerCase()).toContain('rain');

    performMiracle(sim.state, 'rain', h.id);
    facts = factsFor(sim.state, h, 'Do you remember what I promised?');
    expect(facts.promise?.status).toBe('kept');
    expect(ask(sim, h, 'Do you remember what I promised?').said).toBe('promise/kept');

    deliverCreatorMessage(sim.state, {
      threadId: 1,
      messageId: nextMessage++,
      toIds: [h.id],
      text: 'I promise I will heal the sick before the season turns.',
      kind: 'speech',
      factId: null,
    });
    sim.drainMindRequests();
    sim.state.tick += 31 * TICKS_PER_DAY;
    updateCreatorPromisesDaily(sim.state);
    facts = factsFor(sim.state, h, 'Do you remember what I promised?');
    expect(facts.promise?.status).toBe('broken');
    expect(facts.promise?.text).toContain('heal the sick');
    expect(ask(sim, h, 'Do you remember what I promised?').said).toBe('promise/broken');

    // The memory of the promise survives a save/restore cycle.
    const restored = Sim.restore(sim.snapshot());
    const rh = restored.state.humans.find((x) => x.id === h.id)!;
    expect(factsFor(restored.state, rh, '').promise?.status).toBe('broken');

    sim.state.prophecies.push({
      id: 1, claimantId: h.id, text: 'Rain will come in three days.', kind: 'rain_within', dueTick: sim.state.tick + 300,
      deityId: null, resolved: true, fulfilled: true, witnessIds: [], claimTick: sim.state.tick,
    });
    facts = factsFor(sim.state, h, 'Did your prediction come true?');
    expect(facts.prediction).toMatchObject({ status: 'fulfilled' });
    expect(ask(sim, h, 'Did your prediction come true?').reply.toLowerCase()).toContain('rain will come');
    expect(ask(sim, h, 'Did your prediction come true?').said).toBe('prediction/fulfilled');
    sim.state.prophecies[0]!.fulfilled = false;
    expect(ask(sim, h, 'Did your prediction come true?').said).toBe('prediction/failed');
  });

  it('gives a factual reason for doubt and answers Creator-told and trust questions', () => {
    const sim = makeSim(89);
    const h = spawn(sim, 'Ash', 'F', 32);
    const friend = spawn(sim, 'Briar', 'M', 34);
    h.belief.heardVoice = true;
    h.belief.faith = 25;
    h.belief.trustInVoice = 0.2;
    h.belief.doubts = ['A promise was not kept.'];
    sim.state.prayers.push({
      id: 1, humanId: h.id, tick: sim.state.tick - 5 * TICKS_PER_DAY, text: 'Please send rain.', status: 'open', chargedThroughDay: 0,
    });
    const facts = factsFor(sim.state, h, "Why don't you believe me?");
    expect(facts.belief?.doubtReason).toBe('you never answered when I asked: "Please send rain."');
    expect(ask(sim, h, "Why don't you believe me?")).toMatchObject({ said: expect.stringMatching(/^(?:belief\/doubt|voice\.trust\/why\/prayer)/), reply: expect.stringContaining('Please send rain') });

    deliverCreatorMessage(sim.state, {
      threadId: 1, messageId: nextMessage++, toIds: [h.id], text: 'The river is a gift. Keep the old paths.', kind: 'speech', factId: null,
    });
    sim.drainMindRequests();
    const told = factsFor(sim.state, h, 'What did the Creator tell you?');
    expect(told.creatorToldText).toContain('The river is a gift');
    expect(ask(sim, h, 'What did the Creator tell you?').reply).toContain('river is a gift');
    expect(friend.id).toBeGreaterThan(0);
  });

  it('records who taught a child, lets children answer in short words and joins family conversations', () => {
    const sim = makeSim(90);
    const mother = spawn(sim, 'Ash', 'F', 30);
    const father = spawn(sim, 'Briar', 'M', 31);
    mother.pregnantUntilTick = sim.state.tick;
    giveBirth(sim.state, mother);
    const child = sim.state.humans[sim.state.humans.length - 1]!;
    child.birthTick = sim.state.tick - 7 * TICKS_PER_YEAR;
    registerBirthBonds(sim.state, child, mother, father);
    child.x = mother.x;
    child.y = mother.y;
    child.homeX = mother.homeX;
    child.homeY = mother.homeY;
    mother.knowledge = ['FIRE', 'SHELTER'];
    mother.traits.curiosity = 0.8;
    child.knowledge = [];
    for (let i = 0; i < 120 && child.knowledge.length === 0; i++) {
      sim.state.tick += 5 * TICKS_PER_DAY;
      familyEducationDaily(sim.state);
    }
    const taught = child.knowledge[0];
    expect(taught).toBeDefined();
    expect(child.discoveryTeachers?.[taught!]?.teacherId).toBe(mother.id);
    const facts = factsFor(sim.state, child, 'Who taught you that?');
    expect(facts.teacherText).toBe('Ash');
    deliverCreatorMessage(sim.state, {
      threadId: 1, messageId: nextMessage++, toIds: [child.id], text: 'Who taught you that?', kind: 'speech', factId: null,
    });
    const request = sim.drainMindRequests().filter((r) => r.kind === 'REPLY').at(-1)!;
    expect(request.persons[0]!.stage).toBe('child');
    const out = new EcoEngine().complete(request, [], extractFeatures(request, [], 1)) as { reply: string };
    expect(out.reply).toContain('Ash');
    // At most seven words, or twelve when nobody has written it shorter (round 7).
    expect(out.reply.trim().split(/\s+/).length).toBeLessThanOrEqual(12);

    // The child can take part in a family conversation scene (learned in her own words nearby).
    const sim2 = makeSim(91);
    const parent = spawn(sim2, 'Ash', 'F', 30);
    parent.pregnantUntilTick = sim2.state.tick;
    giveBirth(sim2.state, parent);
    const kid = sim2.state.humans[sim2.state.humans.length - 1]!;
    kid.birthTick = sim2.state.tick - 6 * TICKS_PER_YEAR;
    registerBirthBonds(sim2.state, kid, parent, null);
    kid.x = parent.x;
    kid.y = parent.y;
    kid.homeX = parent.homeX;
    kid.homeY = parent.homeY;
    sim2.setMindRuntime({ maxFocal: 6 });
    sim2.step(6);
    const scenes = sim2.state.mindRequests.filter((r) => r.kind === 'CONVERSE_SCENE');
    expect(scenes.some((r) => r.subjects.includes(kid.id))).toBe(true);
  });

  it('tells an AI provider the same optional facts so replies stay grounded', () => {
    const sim = makeSim(92);
    const h = spawn(sim, 'Ash', 'F', 34);
    h.knowledge = ['FIRE'];
    h.recentActions = [{ kind: 'COOK', tick: sim.state.tick }];
    h.planSteps = [{ action: 'FISH', target: null, when: 'morning', source: 'template' }];
    h.needs.satiety = 20;
    h.belief.heardVoice = true;
    h.belief.faith = 60;
    const facts = factsFor(sim.state, h, 'What did you do today?');
    const text = factsText(facts);
    expect(text).toContain('today you were');
    expect(text).toContain('tomorrow you mean to be');
    expect(text).toContain('you fear hunger');
    expect(text).toContain('you have heard the voice');
  });

  it('answers a pronoun follow-up from the earlier question in the same conversation', () => {
    const sim = makeSim(93);
    const h = spawn(sim, 'Ash', 'F', 30);
    const mother = spawn(sim, 'Nia', 'F', 38);
    h.parents = [mother.id, null];
    const facts = factsFor(sim.state, h, 'Where is she?');
    const person: PersonContext = {
      id: h.id, name: h.name, sex: h.sex, ageYears: 30, stage: 'adult', peopleName: 'the people', traitsText: '', needsText: '',
      mood: 0, knowledge: h.knowledge, roles: [], inventoryText: '', planText: null, creatorText: '', deitiesText: '',
      relationshipsText: '', sharedWords: [], lifeSummary: '',
    };
    const request = {
      id: 'follow', worldId: 'w', kind: 'REPLY', tier: 'smart', priority: 0, createdTick: 0, expiresTick: null, subjects: [h.id],
      persons: [person], situation: null,
      payload: { creatorMessage: 'Where is she?', priorContacts: ['Who is your mother?'], facts },
      memoryQuery: '',
    } as unknown as MindRequest;
    const view = extractFeatures(request, [], 1);
    expect(view.answers.some((a) => a.ask === 'kin_where' && a.state === 'alive')).toBe(true);
    expect(facts.kinWhere?.mother).toBeTruthy();
  });
});

describe('Eco answers the question asked', () => {
  it.each([
    ['Can you keep a secret?', /keep animals/i],
    ['Can you count on me?', /count marks/i],
    ['Can you do something for me?', /learned do|how to do something/i],
    ['What do you believe happens after death?', /prayer|unanswered/i],
    ['What did you do yesterday?', /today/i],
    ['Did you keep your promise?', /rain|kept|promise was/i],
  ] as const)('leaves %s to the general reply', (question, wrong) => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 'F');
    ask(sim, h, 'I promise rain.');
    h.recentActions = [{ kind: 'FISH', tick: sim.state.tick }];
    const { reply } = ask(sim, h, question);
    expect(asks(question)).toBe('');
    expect(reply.trim()).toBeTruthy();
    expect(reply).not.toMatch(wrong);
  });

  it('Who taught you to make fire? names the teacher of fire only', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 'F');
    h.discoveryTeachers = {
      FIRE: { teacherId: spawn(sim, 'Cedar', 'M').id, tick: 1 },
      COOKING: { teacherId: spawn(sim, 'Rowan', 'M').id, tick: 2 },
    };
    expect(ask(sim, h, 'Who taught you to make fire?').reply).toContain('Cedar');
    expect(ask(sim, h, 'Who taught you to fish?').facts.teacherText).toBeNull();
    expect(ask(sim, h, 'Who taught you that?').reply).toContain('Rowan');
  });

  it('What do you remember most? prefers a life event over a later craft', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 'F');
    const question = 'What do you remember most?';
    sim.state.publicLog.push({ tick: 1, text: 'Rowan died.', people: [h.id] },
      { tick: 2, text: 'Rowan learned MEDICINE.', people: [h.id] });
    expect(ask(sim, h, question).reply).toMatch(/Rowan died\.(?!\.)/);
    sim.state.publicLog.splice(0, 1);
    expect(ask(sim, h, question).reply).toMatch(/Rowan learned medicine\.(?!\.)/);
  });

  it('What did I tell you? keeps I capitalised and uses a single full stop', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 'F');
    ask(sim, h, 'I promise that I will stay with you.');
    expect(ask(sim, h, 'What did I tell you?').reply).toMatch(/I promise that I will stay with you\.(?!\.)/);
  });

  it('Where is your brother? has a grammatical answer without siblings', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 'F');
    const { reply } = ask(sim, h, 'Where is your brother?');
    expect(reply).not.toMatch(/a siblings/);
    expect(reply).toMatch(/sibling|brother/i);
  });

  it('does not judge a promise that no wonder can fulfil', () => {
    const sim = makeSim();
    const h = spawn(sim, 'Ash', 'F');
    ask(sim, h, 'I promise that I will stay with you.');
    const doubts = [...h.belief.doubts];
    sim.state.tick += 40 * TICKS_PER_DAY;
    updateCreatorPromisesDaily(sim.state);
    expect(factsFor(sim.state, h, '').promise?.status).toBe('open');
    expect(h.belief.doubts).toEqual(doubts);
  });
});
